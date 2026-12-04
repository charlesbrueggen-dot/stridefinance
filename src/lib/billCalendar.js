// src/lib/billCalendar.js
// Pure helpers for the Subscriptions › Calendar tab (src/components/BillCalendar.jsx).
import { localDateKey } from './format'

// Words that mark a recurring charge as a BILL rather than a subscription
// (insurance, utilities, phone/internet, housing, loans). Only a fallback for
// subscriptions left as "Other" (see calendarKind below).
const BILL_WORDS = [
  'insurance', 'state farm', 'geico', 'progressive', 'allstate', 'farmers ins', 'liberty mutual', 'usaa', 'nationwide',
  'electric', 'energy', 'power', 'utility', 'utilities', 'water', 'sewer', 'gas co', 'natural gas', 'pg&e', 'duke energy', 'con ed',
  'internet', 'comcast', 'xfinity', 'spectrum', 'cox comm', 'verizon', 'at&t', 't-mobile', 'tmobile', 'sprint', 'wireless', 'phone',
  'rent', 'mortgage', 'hoa', 'property tax', 'loan', 'car payment', 'auto pay', 'tuition', 'daycare', 'trash', 'waste',
]

/** True when a recurring charge reads like a bill (e.g. "State Farm Auto Insurance"). */
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Whole words only, so "Parent Portal" isn't a bill because it contains "rent".
const BILL_RE = new RegExp(`(^|[^a-z])(${BILL_WORDS.map(escapeRe).join('|')})([^a-z]|$)`)
export function isBillLike(name = '') {
  return BILL_RE.test(String(name).toLowerCase())
}

export const BILL_CATEGORY = 'Bills & Utilities'

/**
 * Calendar kind for a tracked subscription. The user's own category wins:
 * "Bills & Utilities" → a Bill, any other real category → a Subscription.
 * Only when it's left as "Other" (or blank) do we guess from the name.
 */
export function calendarKind(sub = {}) {
  if (sub.category === BILL_CATEGORY) return 'expense'
  if (sub.category && sub.category !== 'Other') return 'subscription'
  return isBillLike(sub.name) ? 'expense' : 'subscription'
}

const STEP = {
  weekly:    d => d.setDate(d.getDate() + 7),
  biweekly:  d => d.setDate(d.getDate() + 14),
  monthly:   d => d.setMonth(d.getMonth() + 1),
  quarterly: d => d.setMonth(d.getMonth() + 3),
  yearly:    d => d.setFullYear(d.getFullYear() + 1),
  annually:  d => d.setFullYear(d.getFullYear() + 1),
}

/**
 * Every date an event lands on inside `monthKey` ('YYYY-MM'). A repeating
 * event (weekly, monthly…) is projected forward from its next date, never
 * backward — so a weekly paycheck shows on each Friday of a future month.
 */
export function occurrencesInMonth(event, monthKey) {
  if (!event?.date) return []
  const start = String(event.date).slice(0, 10)
  if (start.slice(0, 7) > monthKey) return []
  const step = STEP[event.frequency]
  if (!step) return start.slice(0, 7) === monthKey ? [start] : []
  const [y, m, d] = start.split('-').map(Number)
  const cur = new Date(y, m - 1, d, 12)
  const out = []
  for (let guard = 0; guard < 600; guard++) {
    const key = localDateKey(cur)
    const km = key.slice(0, 7)
    if (km > monthKey) break
    if (km === monthKey) out.push(key)
    step(cur)
  }
  return out
}

/** Groups events into { [dayOfMonth]: [event…] } for one month. */
export function eventsByDay(events, monthKey) {
  const map = {}
  for (const e of events || []) {
    for (const key of occurrencesInMonth(e, monthKey)) {
      const day = Number(key.slice(8, 10))
      ;(map[day] = map[day] || []).push({ ...e, date: key, day })
    }
  }
  return map
}
