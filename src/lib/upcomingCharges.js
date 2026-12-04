// src/lib/upcomingCharges.js
// Phase 7: what's about to be charged? Pure JS, no React/Supabase.
//
// Combines two sources:
//   1. Recurring charges detected from the user's own transaction history
//      (src/lib/recurring.js), projected forward on their usual cycle.
//   2. Subscriptions the user tracks on the Subscriptions page
//      (tracked_subscriptions), e.g. ones they added by hand.
// Anything the user marked as cancelled is left out.
//
// Everything here is a PREDICTION from past charges. The UI says so, and it
// only knows what's been imported, so free users are told Pro keeps it fresh.
import { findRecurringCharges, addInterval, rollForward, daysUntil, localToday } from './recurring.js'

export const UPCOMING_WINDOW_DAYS = 30
export const ALERT_MIN_DAYS = 1
export const ALERT_MAX_DAYS = 3

const round2 = n => Math.round(n * 100) / 100

// Every date a charge will land on between today and the window's end.
function datesInWindow(firstDate, frequency, today, lastDay) {
  const out = []
  let d = rollForward(firstDate, frequency, today)
  let guard = 0
  while (d && d <= lastDay && guard < 60) { out.push(d); d = addInterval(d, frequency); guard++ }
  return out
}

// Returns upcoming charges in the next `days` days, soonest first:
// [{ key, merchantKey, name, amount, date, daysAway, frequency, kind, category, cancelUrl, source }]
// kind: 'subscription' for a recognised subscription service, otherwise 'bill'.
export function buildUpcomingCharges({ rows = [], tracked = [], today = localToday(), days = UPCOMING_WINDOW_DAYS } = {}) {
  const lastDay = addDays(today, days)
  const cancelled = new Set(tracked.filter(t => t.status === 'cancelled').map(t => t.merchant_key))
  const out = []
  const seenMerchants = new Set()

  for (const c of findRecurringCharges(rows, { today })) {
    if (!c.nextChargeDate || cancelled.has(c.merchantKey)) continue
    seenMerchants.add(c.merchantKey)
    for (const date of datesInWindow(c.nextChargeDate, c.frequency, today, lastDay)) {
      out.push({
        key: `${c.merchantKey}|${date}`,
        merchantKey: c.merchantKey,
        name: c.merchant,
        amount: round2(c.typicalAmount),
        date,
        daysAway: daysUntil(date, today),
        frequency: c.frequency,
        kind: c.category && c.category !== 'Other' ? 'subscription' : 'bill',
        category: c.category || 'Other',
        cancelUrl: c.cancelUrl || null,
        source: 'detected',
      })
    }
  }

  for (const t of tracked) {
    if (t.status !== 'active' || !t.next_billing_date || seenMerchants.has(t.merchant_key)) continue
    const amount = Math.abs(Number(t.amount)) || 0
    if (!amount) continue
    for (const date of datesInWindow(t.next_billing_date, t.frequency || 'monthly', today, lastDay)) {
      out.push({
        key: `${t.merchant_key}|${date}`,
        merchantKey: t.merchant_key,
        name: t.name,
        amount: round2(amount),
        date,
        daysAway: daysUntil(date, today),
        frequency: t.frequency || 'monthly',
        kind: 'subscription',
        category: t.category || 'Other',
        cancelUrl: t.cancel_url || null,
        source: 'tracked',
      })
    }
  }

  return out.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount)
}

// The charges worth a heads-up right now: 1–3 days away.
export function chargeAlerts(upcoming) {
  return upcoming.filter(c => c.daysAway >= ALERT_MIN_DAYS && c.daysAway <= ALERT_MAX_DAYS)
}

// How many alerts the user hasn't looked at yet (for the bell's badge).
export function unseenCount(alerts, seenKeys) {
  const seen = new Set(seenKeys)
  return alerts.filter(a => !seen.has(a.key)).length
}

export function whenLabel(daysAway) {
  if (daysAway === 0) return 'Today'
  if (daysAway === 1) return 'Tomorrow'
  return `In ${daysAway} days`
}

function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return localToday(d)
}
