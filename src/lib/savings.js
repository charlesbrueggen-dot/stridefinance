// src/lib/savings.js
// Phase 8: an HONEST "Stride helped you save $X". Pure JS, shared by the Home
// card and the weekly recap email.
//
// The only thing counted is money from subscriptions the user told Stride
// they cancelled, and only for billing dates that:
//   • came AFTER the day they cancelled,
//   • have already passed (plus a few days for the bank to post), and
//   • weren't followed by a new charge from that company (if one shows up,
//     the subscription clearly isn't cancelled, so it counts $0).
// "I want to cancel" is a reminder only. It never counts toward the total.
import { addInterval, computeNextBillingDate, merchantKeyOf, monthlyEquivalent, rollForward, localToday } from './recurring.js'

// A charge expected on day X can take a few days to show up in a bank feed,
// so a billing date only counts as "skipped" once it is this many days old.
export const POSTING_GRACE_DAYS = 3

const round2 = n => Math.round(n * 100) / 100
const day = s => (s || '').slice(0, 10)

function minusDays(dateStr, n) {
  const d = new Date(dateStr + 'T12:00:00')
  d.setDate(d.getDate() - n)
  return localToday(d)
}

// Returns {
//   total,                    // dollars actually saved so far
//   items: [{ merchantKey, name, amount, frequency, cancelledOn, skipped, saved, stillCharging }],
//   planned: [{ merchantKey, name, amount, frequency, monthly, since }],   // "want to cancel", not counted
// }
export function computeStrideSavings({ tracked = [], rows = [], today = localToday() } = {}) {
  const cutoff = minusDays(today, POSTING_GRACE_DAYS)

  // Latest charge date per merchant key, from the user's spending rows.
  const lastChargeByKey = {}
  for (const r of rows) {
    if ((r.kind ?? 'expense') !== 'expense' || !r.date) continue
    const key = merchantKeyOf(r)
    if (!key) continue
    const d = day(r.date)
    if (!lastChargeByKey[key] || d > lastChargeByKey[key]) lastChargeByKey[key] = d
  }

  const items = []
  for (const t of tracked) {
    if (t.status !== 'cancelled' || !t.cancelled_at) continue
    const amount = Math.abs(Number(t.amount)) || 0
    const frequency = t.frequency || 'monthly'
    const cancelledOn = day(t.cancelled_at)
    if (!amount || !cancelledOn) continue

    const stillCharging = (lastChargeByKey[t.merchant_key] || '') > cancelledOn
    let skipped = 0
    if (!stillCharging) {
      const base = t.next_billing_date || (t.last_charge_date ? computeNextBillingDate(day(t.last_charge_date), frequency) : null)
      if (base) {
        // First billing date on or after the cancel day, then every cycle after.
        let d = rollForward(day(base), frequency, cancelledOn)
        let guard = 0
        while (d && d <= cutoff && guard < 500) { skipped++; d = addInterval(d, frequency); guard++ }
      }
    }
    items.push({
      merchantKey: t.merchant_key,
      name: t.name,
      amount: round2(amount),
      frequency,
      cancelledOn,
      skipped,
      saved: round2(skipped * amount),
      stillCharging,
    })
  }

  const planned = tracked
    .filter(t => t.status === 'active' && t.cancel_intent_at)
    .map(t => {
      const amount = Math.abs(Number(t.amount)) || 0
      const frequency = t.frequency || 'monthly'
      return {
        merchantKey: t.merchant_key, name: t.name, amount: round2(amount), frequency,
        monthly: round2(monthlyEquivalent({ amount, frequency })),
        since: day(t.cancel_intent_at),
      }
    })

  return {
    total: round2(items.reduce((s, i) => s + i.saved, 0)),
    items: items.filter(i => i.saved > 0 || i.stillCharging).sort((a, b) => b.saved - a.saved),
    planned,
  }
}
