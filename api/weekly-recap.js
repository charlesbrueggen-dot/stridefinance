// api/weekly-recap.js
// Phase 8: weekly recap email, sent with Resend (https://resend.com).
//
// One function, three jobs (kept to one file so the project stays within
// Vercel's function limit):
//   GET  (Vercel Cron, Sundays; see vercel.json)  → send everyone their recap
//        Requires the `Authorization: Bearer <CRON_SECRET>` header Vercel adds.
//   POST { userId, action: 'test' }                → send the signed-in user a
//        test recap to their own email (at most once every 2 minutes)
//   GET/POST ?action=unsubscribe&u=<id>&t=<token> → turn recaps off (the
//        link in every email; POST is Gmail/Apple one-click unsubscribe)
//
// Env vars (server-only, never in frontend code):
//   RESEND_API_KEY     from resend.com → API Keys
//   RECAP_FROM_EMAIL   e.g. "Stride <recap@yourdomain.com>" (a domain verified in Resend)
//   CRON_SECRET        any long random string; Vercel sends it with cron calls,
//                      and it also signs unsubscribe links
//   NEXT_PUBLIC_URL    already set (used for links back to the app)
//   SUPABASE_URL / SUPABASE_SERVICE_KEY  already set
import crypto from 'node:crypto'
import { verifyCaller, getServiceClient } from './_supabase.js'
import { buildWeeklyRecap, renderRecapEmail, addDays } from '../src/lib/weeklyRecap.js'
import { localToday } from '../src/lib/recurring.js'

const HISTORY_DAYS = 400          // enough history to spot yearly charges
const MIN_DAYS_BETWEEN_RECAPS = 6 // never two recaps in the same week
const TEST_COOLDOWN_MS = 2 * 60 * 1000
const SEND_GAP_MS = 600           // stay under Resend's default rate limit

const chicagoToday = () => localToday(new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' })))
const sleep = ms => new Promise(r => setTimeout(r, ms))

function appUrl(req) {
  return (process.env.NEXT_PUBLIC_URL || `https://${req.headers.host}`).replace(/\/$/, '')
}

// ── Unsubscribe tokens: HMAC of the user id, so links can't be forged ──
export function unsubscribeToken(userId, secret = process.env.CRON_SECRET) {
  return crypto.createHmac('sha256', `unsubscribe:${secret}`).update(String(userId)).digest('hex').slice(0, 32)
}
function validToken(userId, token) {
  if (!process.env.CRON_SECRET || !userId || !token) return false
  const a = Buffer.from(unsubscribeToken(userId))
  const b = Buffer.from(String(token))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
function unsubscribeUrl(base, userId) {
  return `${base}/api/weekly-recap?action=unsubscribe&u=${encodeURIComponent(userId)}&t=${unsubscribeToken(userId)}`
}

function missingEnv() {
  return ['RESEND_API_KEY', 'RECAP_FROM_EMAIL', 'CRON_SECRET'].filter(k => !process.env[k])
}

async function sendEmail({ to, subject, html, text, unsubUrl }) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.RECAP_FROM_EMAIL,
      to: [to],
      subject, html, text,
      headers: { 'List-Unsubscribe': `<${unsubUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    }),
  })
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 300)}`)
}

// Everything one user's recap needs, read with the service client.
async function loadUserData(db, userId, today) {
  const since = addDays(today, -HISTORY_DAYS)
  const [{ data: txns }, { data: manual }, { data: tracked }] = await Promise.all([
    db.from('account_transactions').select('kind, amount, date, category, subcategory, merchant, description')
      .eq('user_id', userId).gte('date', since),
    db.from('expenses').select('amount, date, category, subcategory, description').eq('user_id', userId).gte('date', since),
    db.from('tracked_subscriptions').select('*').eq('user_id', userId),
  ])
  return { rows: [...(txns || []), ...(manual || [])], tracked: tracked || [] }
}

async function buildFor(db, req, user, today, isTest) {
  const { rows, tracked } = await loadUserData(db, user.id, today)
  const recap = buildWeeklyRecap({ rows, tracked, today })
  const base = appUrl(req)
  const unsubUrl = unsubscribeUrl(base, user.id)
  const email = renderRecapEmail(recap, { appUrl: base, unsubscribeUrl: unsubUrl, settingsUrl: `${base}/settings`, isTest })
  return { recap, email, unsubUrl }
}

function page(res, title, body, status = 200) {
  res.status(status).setHeader('Content-Type', 'text/html; charset=utf-8')
  res.send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#f3f6fa;margin:0;padding:40px 16px;">
<div style="max-width:440px;margin:0 auto;background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;">
<h1 style="font-size:20px;margin:0 0 8px;color:#111827;">${title}</h1><p style="color:#374151;font-size:15px;line-height:1.5;margin:0;">${body}</p>
</div></body></html>`)
}

// GET only shows a confirm button: email security scanners open every link
// in a message, and that must not unsubscribe anyone. The change happens on
// POST, which is what the button and Gmail/Apple one-click unsubscribe send.
async function handleUnsubscribe(req, res) {
  const { u, t } = req.query || {}
  if (!validToken(u, t)) return page(res, 'Link not valid', 'This unsubscribe link is invalid or expired. You can turn weekly emails off in Stride → Settings.', 400)
  if (req.method !== 'POST') {
    const action = `/api/weekly-recap?action=unsubscribe&u=${encodeURIComponent(u)}&t=${encodeURIComponent(t)}`
    return page(res, 'Unsubscribe from weekly recaps?', `You'll stop getting the Sunday recap email. You can turn it back on anytime in Stride → Settings.
<form method="POST" action="${action}" style="margin-top:16px;"><button type="submit" style="background:#1f6fb2;color:#fff;border:0;border-radius:10px;padding:11px 18px;font-weight:700;font-size:14px;cursor:pointer;">Unsubscribe</button></form>`)
  }
  const { error } = await getServiceClient().from('user_preferences')
    .upsert({ user_id: u, weekly_email_enabled: false, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) return page(res, 'Something went wrong', 'We couldn\'t update your settings. Please try again, or turn weekly emails off in Stride → Settings.', 500)
  return page(res, "You're unsubscribed", 'You won\'t get weekly recap emails anymore. You can turn them back on anytime in Stride → Settings.')
}

async function handleTest(req, res) {
  const { userId } = req.body || {}
  if (!(await verifyCaller(req, userId))) return res.status(401).json({ error: 'Not authenticated as this user' })
  const missing = missingEnv()
  if (missing.length) return res.status(503).json({ error: `Email isn't set up yet. Missing: ${missing.join(', ')}` })

  const db = getServiceClient()
  const { data: pref } = await db.from('user_preferences').select('last_test_email_at').eq('user_id', userId).maybeSingle()
  if (pref?.last_test_email_at && Date.now() - new Date(pref.last_test_email_at).getTime() < TEST_COOLDOWN_MS) {
    return res.status(429).json({ error: 'You just sent one. Please wait a couple of minutes.' })
  }
  const { data: { user }, error: userErr } = await db.auth.admin.getUserById(userId)
  if (userErr || !user?.email) return res.status(400).json({ error: 'No email address on this account.' })

  await db.from('user_preferences').upsert({ user_id: userId, last_test_email_at: new Date().toISOString() }, { onConflict: 'user_id' })
  try {
    const { email, unsubUrl } = await buildFor(db, req, user, chicagoToday(), true)
    await sendEmail({ to: user.email, ...email, unsubUrl })
  } catch (e) {
    console.error('Test recap failed:', e.message)
    return res.status(502).json({ error: "The email service didn't accept the message. Check RESEND_API_KEY and RECAP_FROM_EMAIL." })
  }
  return res.json({ ok: true, sentTo: user.email })
}

async function handleCron(req, res) {
  const missing = missingEnv()
  if (missing.length) return res.status(503).json({ error: `Missing env: ${missing.join(', ')}` })
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' })

  const db = getServiceClient()
  const today = chicagoToday()
  const { data: prefs } = await db.from('user_preferences').select('user_id, weekly_email_enabled, last_weekly_email_at')
  const prefBy = Object.fromEntries((prefs || []).map(p => [p.user_id, p]))
  const recentCutoff = Date.now() - MIN_DAYS_BETWEEN_RECAPS * 86400000

  const stats = { sent: 0, skippedOff: 0, skippedNoData: 0, skippedRecent: 0, failed: 0 }
  for (let pageNum = 1; ; pageNum++) {
    const { data, error } = await db.auth.admin.listUsers({ page: pageNum, perPage: 200 })
    if (error) { console.error('listUsers failed:', error.message); break }
    const users = data?.users || []
    for (const user of users) {
      if (!user.email || !user.email_confirmed_at) continue
      const pref = prefBy[user.id]
      if (pref && pref.weekly_email_enabled === false) { stats.skippedOff++; continue }
      if (pref?.last_weekly_email_at && new Date(pref.last_weekly_email_at).getTime() > recentCutoff) { stats.skippedRecent++; continue }
      try {
        const { recap, email, unsubUrl } = await buildFor(db, req, user, today, false)
        if (!recap.hasData) { stats.skippedNoData++; continue }
        await sendEmail({ to: user.email, ...email, unsubUrl })
        await db.from('user_preferences').upsert({ user_id: user.id, last_weekly_email_at: new Date().toISOString() }, { onConflict: 'user_id' })
        stats.sent++
        await sleep(SEND_GAP_MS)
      } catch (e) {
        stats.failed++
        console.error(`Recap failed for ${user.id}:`, e.message)
      }
    }
    if (users.length < 200) break
  }
  console.log('Weekly recap run', today, stats)
  return res.json({ ok: true, ...stats })
}

export default async function handler(req, res) {
  try {
    if (req.query?.action === 'unsubscribe') return await handleUnsubscribe(req, res)
    // Lets Settings show the email controls only once email is set up.
    // Says yes/no only; never reveals which settings exist or their values.
    if (req.query?.action === 'status') return res.json({ ready: missingEnv().length === 0 })
    if (req.method === 'POST' && req.body?.action === 'test') return await handleTest(req, res)
    if (req.method === 'GET') return await handleCron(req, res)
    return res.status(405).end()
  } catch (e) {
    console.error('weekly-recap error:', e)
    return res.status(500).json({ error: 'Something went wrong' })
  }
}
