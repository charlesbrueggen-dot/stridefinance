// src/lib/freeInsight.js
// Picks the ONE most interesting insight for a free user from their own data
// (Phase 4). Pure JS — runs in the browser (instant fallback text) and in the
// server route api/free-insight.js (which asks Claude to phrase it and saves
// it once per month). Every number in the result comes straight from the
// user's transactions; nothing is estimated or invented.
//
// Sign convention: same as src/lib/recurring.js — amounts are made positive,
// rows with no `kind` (manual `expenses` table) count as spending, income and
// transfers are ignored.
import { findRecurringCharges, localToday } from './recurring.js'

const MIN_EXPENSES = 5 // below this there isn't enough to say anything real

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const money = n => `$${Math.round(n).toLocaleString('en-US')}`
const money2 = n => `$${n.toFixed(2)}`

export function prevMonthKey(key) {
  const [y, m] = key.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}
export const monthName = key => MONTHS[Number(key.slice(5, 7)) - 1]

// Bank descriptors are often ALL CAPS ("BEAN BOX WEEKLY") — show "Bean Box Weekly".
export function tidyName(name) {
  const s = String(name || '').trim()
  if (s !== s.toUpperCase() || !/[A-Z]/.test(s)) return s
  return s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase())
}

// "Dining" beats "Wants"; fall back to the top-level category.
function categoryOf(t) {
  if (t.subcategory && t.subcategory !== 'Other') return t.subcategory
  return t.category || 'Other'
}

function spendingRows(rows) {
  const out = []
  for (const r of rows || []) {
    if ((r.kind ?? 'expense') !== 'expense' || !r.date) continue
    const amount = Math.abs(Number(r.amount))
    if (!Number.isFinite(amount) || amount === 0) continue
    out.push({ ...r, amount })
  }
  return out
}

function totalsByCategory(rows, monthKey) {
  const totals = {}
  for (const r of rows) {
    if (r.date.slice(0, 7) !== monthKey) continue
    const c = categoryOf(r)
    totals[c] = (totals[c] || 0) + r.amount
  }
  return totals
}

// Returns null when there isn't enough data, otherwise:
// { kind, period, headline numbers…, fallbackText, proAngle, score }
export function buildFreeInsightFacts({ rows, today = localToday() }) {
  const spend = spendingRows(rows)
  if (spend.length < MIN_EXPENSES) return null

  // Analyse last full month; if it's nearly empty, use this month so far.
  const thisMonth = today.slice(0, 7)
  const lastMonth = prevMonthKey(thisMonth)
  const lastMonthCount = spend.filter(r => r.date.slice(0, 7) === lastMonth).length
  const fullMonth = lastMonthCount >= 3
  const month = fullMonth ? lastMonth : thisMonth
  const periodLabel = fullMonth ? `in ${monthName(month)}` : 'so far this month'

  const candidates = []

  // 1) Recurring charges (subscriptions/bills) — the Pro auto-tracking pitch.
  const recurring = findRecurringCharges(spend, { today })
  if (recurring.length >= 2) {
    const monthly = recurring.reduce((s, r) => s + r.monthlyAmount, 0)
    if (monthly >= 20) {
      const examples = recurring.slice(0, 3).map(r => tidyName(r.merchant))
      candidates.push({
        kind: 'subscriptions',
        count: recurring.length,
        monthlyTotal: Math.round(monthly * 100) / 100,
        yearlyTotal: Math.round(monthly * 12),
        examples,
        fallbackText: `You're paying about ${money2(monthly)} a month for ${recurring.length} recurring charges, like ${examples.join(', ')}. That's about ${money(monthly * 12)} a year.`,
        proAngle: 'Stride Pro tracks these automatically and reminds you before each one renews.',
        score: monthly * 1.5,
      })
    }
  }

  // 2) Biggest month-over-month category jump (full months only).
  if (fullMonth) {
    const cur = totalsByCategory(spend, month)
    const prev = totalsByCategory(spend, prevMonthKey(month))
    let best = null
    for (const [cat, amt] of Object.entries(cur)) {
      if (cat === 'Other') continue // a jump in "uncategorized" isn't a useful insight
      const before = prev[cat] || 0
      const jump = amt - before
      if (before >= 20 && jump >= 50 && amt / before >= 1.25 && (!best || jump > best.jump)) {
        best = { cat, amt, before, jump }
      }
    }
    if (best) {
      const pct = Math.round((best.jump / best.before) * 100)
      candidates.push({
        kind: 'category_jump',
        category: best.cat,
        thisMonthAmount: Math.round(best.amt * 100) / 100,
        previousMonthAmount: Math.round(best.before * 100) / 100,
        increase: Math.round(best.jump * 100) / 100,
        increasePercent: pct,
        previousMonthName: monthName(prevMonthKey(month)),
        fallbackText: `You spent ${money(best.amt)} on ${best.cat} ${periodLabel}, ${money(best.jump)} more than ${monthName(prevMonthKey(month))} (up ${pct}%).`,
        proAngle: "Stride Pro's AI Coach can show you what drove the jump and help you plan next month.",
        score: best.jump,
      })
    }
  }

  // 3) Fallback: biggest spending category in the period.
  const totals = Object.entries(totalsByCategory(spend, month)).sort((a, b) => b[1] - a[1])
  if (totals.length > 0) {
    const [cat, amt] = totals[0]
    const all = totals.reduce((s, [, v]) => s + v, 0)
    const share = Math.round((amt / all) * 100)
    candidates.push({
      kind: 'top_category',
      category: cat,
      amount: Math.round(amt * 100) / 100,
      sharePercent: share,
      fallbackText: `Your biggest spending category ${periodLabel} was ${cat} at ${money(amt)}, ${share}% of everything you spent.`,
      proAngle: "Stride Pro's AI Coach can suggest realistic ways to trim it.",
      score: 0,
    })
  }

  if (candidates.length === 0) return null
  const pick = candidates.sort((a, b) => b.score - a.score)[0]
  return { ...pick, month, period: periodLabel }
}
