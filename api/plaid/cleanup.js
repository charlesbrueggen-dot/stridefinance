// api/plaid/cleanup.js
// Daily Vercel Cron job (see vercel.json). Plaid bills per connected bank
// (Item) per month, so this removes connections nobody is getting value from:
//
//   1. Users who haven't opened the app for 30+ days.
//   2. Users who are no longer Pro (a safety net in case the Stripe webhook's
//      own clean-up failed or was missed).
//
// "Last seen" is the later of user_preferences.last_seen_at (written by the
// app at most once a day, see src/App.jsx) and Supabase Auth's
// last_sign_in_at. The sign-in time alone isn't enough: people who stay
// logged in never sign in again, so they'd look inactive.
//
// Transaction history is kept; accounts become manual accounts and the user
// can reconnect their bank any time.
//
// Requires the `Authorization: Bearer <CRON_SECRET>` header Vercel Cron sends.
import { getServiceClient } from './_supabase.js'
import { removeAllPlaidItemsForUser } from './_remove-items.js'

const INACTIVE_DAYS = 30
const DAY_MS = 86_400_000
// Same idea as api/webhook.js: past_due is still being retried by Stripe.
const KEEP_STATUSES = new Set(['active', 'trialing', 'past_due'])

export default async function handler(req, res) {
  if (!process.env.CRON_SECRET) return res.status(500).json({ error: 'CRON_SECRET is not set' })
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    const supabase = getServiceClient()
    const { data: items, error } = await supabase
      .from('plaid_items')
      .select('user_id, created_at')
    if (error) throw error

    // Newest connection per user
    const newestItem = new Map()
    for (const it of items || []) {
      const t = new Date(it.created_at).getTime() || 0
      newestItem.set(it.user_id, Math.max(newestItem.get(it.user_id) || 0, t))
    }
    const userIds = [...newestItem.keys()]
    if (!userIds.length) return res.status(200).json({ checked: 0, removedUsers: 0 })

    const [{ data: subs }, { data: prefs }] = await Promise.all([
      supabase.from('subscriptions').select('user_id, status').in('user_id', userIds),
      supabase.from('user_preferences').select('user_id, last_seen_at').in('user_id', userIds),
    ])
    const statusOf = new Map((subs || []).map(s => [s.user_id, s.status]))
    const seenOf = new Map((prefs || []).map(p => [p.user_id, p.last_seen_at]))

    const cutoff = Date.now() - INACTIVE_DAYS * DAY_MS
    const summary = { checked: userIds.length, removedUsers: 0, removedItems: 0, failedItems: 0 }

    for (const userId of userIds) {
      let reason = null
      if (!KEEP_STATUSES.has(statusOf.get(userId))) {
        reason = 'not Pro'
      } else {
        const { data: authUser } = await supabase.auth.admin.getUserById(userId)
        const lastSeen = Math.max(
          new Date(seenOf.get(userId) || 0).getTime() || 0,
          new Date(authUser?.user?.last_sign_in_at || 0).getTime() || 0,
          newestItem.get(userId) || 0, // a bank connected recently counts as activity
        )
        if (lastSeen < cutoff) reason = `inactive ${INACTIVE_DAYS}+ days`
      }
      if (!reason) continue

      console.log(`[plaid:cleanup] user ${userId}: removing bank connections (${reason})`)
      const { removed, failed } = await removeAllPlaidItemsForUser(supabase, userId)
      if (removed) summary.removedUsers++
      summary.removedItems += removed
      summary.failedItems += failed
    }

    console.log('[plaid:cleanup] done', summary)
    res.status(200).json(summary)
  } catch (err) {
    console.error('plaid/cleanup error:', err.message)
    res.status(500).json({ error: err.message })
  }
}
