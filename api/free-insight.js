// api/free-insight.js
// Phase 4: ONE free AI insight per month for free users.
//
// COST CONTROL — Claude is called at most once per user per calendar month:
//   1. If this month's row in `free_insights` exists, return it (no AI call).
//   2. Otherwise insert a 'pending' row FIRST (unique on user_id+month), and
//      only the request that wins that insert calls Claude. Parallel page
//      loads can't double-call.
//   3. If Claude fails or refuses, the plain-English template sentence is
//      saved instead, so a failure never causes repeat calls.
// Users can only READ their row (RLS); only this route writes, with the
// service-role key, so the limit can't be bypassed from the browser.
//
// The numbers come from the user's own transactions on the server (not from
// the request body) via the shared src/lib/freeInsight.js logic.
import Anthropic from '@anthropic-ai/sdk'
import { verifyCaller, getServiceClient } from './_supabase.js'
import { isUserPro } from './_requirePro.js'
import { buildFreeInsightFacts } from '../src/lib/freeInsight.js'
import { localToday } from '../src/lib/recurring.js'

const MODEL = 'claude-opus-5-5'
const STALE_PENDING_MS = 5 * 60 * 1000 // a crashed request's claim expires after 5 min

const SYSTEM_PROMPT = `You write one short insight for the home screen of a personal budgeting app.
Rules:
- Use ONLY the facts in the JSON you are given. Never invent numbers, merchants or dates.
- Write 2 sentences, 45 words maximum in total. Friendly, plain English, second person.
- Sentence 1: the insight, with the real dollar amounts.
- Sentence 2: say how Stride Pro helps, based on "pro_angle".
- No emojis, no markdown, no headings, no quotation marks around the answer, no investment advice.`

// Only the fields Claude needs — keeps the prompt small and free of IDs.
function factsForPrompt(facts) {
  const { score, fallbackText, ...rest } = facts
  return { ...rest, pro_angle: facts.proAngle }
}

async function phraseWithClaude(facts) {
  if (!process.env.ANTHROPIC_API_KEY) return null
  const client = new Anthropic()
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: 'low' },
      // Server-side refusal fallback (Anthropic-recommended default for this model).
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: JSON.stringify(factsForPrompt(facts)) }],
    })
    if (response.stop_reason === 'refusal') return null
    const text = response.content.filter(b => b.type === 'text').map(b => b.text).join(' ').trim()
    // Sanity checks: non-empty, short, and still contains a dollar figure.
    if (!text || text.length > 400 || !/\$\d/.test(text)) return null
    return text
  } catch (err) {
    if (err instanceof Anthropic.APIError) console.error('free-insight: Claude API error', err.status, err.message)
    else console.error('free-insight: Claude call failed', err)
    return null
  }
}

async function loadSpendingRows(supabase, userId, today) {
  // ~13 months back so yearly charges can be detected.
  const since = new Date(new Date(today + 'T12:00:00').getTime() - 400 * 86400000).toISOString().slice(0, 10)
  const [txns, manual] = await Promise.all([
    supabase.from('account_transactions')
      .select('kind, amount, date, category, subcategory, merchant, description')
      .eq('user_id', userId).gte('date', since),
    supabase.from('expenses')
      .select('amount, date, category, subcategory, description')
      .eq('user_id', userId).gte('date', since),
  ])
  if (txns.error) throw txns.error
  if (manual.error) throw manual.error
  return [...(txns.data || []), ...(manual.data || [])]
}

const publicRow = row => ({ insight: row.insight, kind: row.kind, month: row.month, source: row.source })

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { userId } = req.body || {}
  if (!(await verifyCaller(req, userId))) return res.status(401).json({ error: 'Not authenticated as this user' })
  if (await isUserPro(userId)) return res.json({ pro: true }) // Pro users use the full AI Coach instead

  try {
    const supabase = getServiceClient()
    const today = localToday(new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' })))
    const month = today.slice(0, 7)

    // 1) Already have this month's insight? Return it — no AI call.
    const { data: existing, error: readErr } = await supabase.from('free_insights')
      .select('*').eq('user_id', userId).eq('month', month).maybeSingle()
    if (readErr) throw readErr
    if (existing?.status === 'ready') return res.json(publicRow(existing))

    const rows = await loadSpendingRows(supabase, userId, today)
    const facts = buildFreeInsightFacts({ rows, today })
    if (!facts) return res.json({ empty: true }) // nothing saved — they just need to import
    const template = `${facts.fallbackText} ${facts.proAngle}`

    if (existing) {
      // Another request is generating it right now — show the template meanwhile.
      const age = Date.now() - new Date(existing.created_at).getTime()
      if (age < STALE_PENDING_MS) return res.json({ pending: true, insight: template, kind: facts.kind })
      // A stale claim (crashed request): finish it with the template, never re-call Claude.
      const { data: fixed } = await supabase.from('free_insights')
        .update({ status: 'ready', insight: template, kind: facts.kind, facts, source: 'template', updated_at: new Date().toISOString() })
        .eq('id', existing.id).select().single()
      return res.json(publicRow(fixed || { ...existing, insight: template, kind: facts.kind, source: 'template' }))
    }

    // 2) Claim this month's slot before calling Claude.
    const { data: claimed, error: claimErr } = await supabase.from('free_insights')
      .upsert({ user_id: userId, month, status: 'pending', kind: facts.kind, facts },
        { onConflict: 'user_id,month', ignoreDuplicates: true })
      .select()
    if (claimErr) throw claimErr
    if (!claimed || claimed.length === 0) {
      return res.json({ pending: true, insight: template, kind: facts.kind }) // lost the race
    }

    // 3) We own the slot: one Claude call, template on any failure.
    const aiText = await phraseWithClaude(facts)
    const insight = aiText || template
    const { data: saved, error: saveErr } = await supabase.from('free_insights')
      .update({ status: 'ready', insight, source: aiText ? 'ai' : 'template', updated_at: new Date().toISOString() })
      .eq('id', claimed[0].id).select().single()
    if (saveErr) throw saveErr
    return res.json(publicRow(saved))
  } catch (err) {
    console.error('free-insight failed:', err)
    return res.status(500).json({ error: 'Could not load insight' })
  }
}
