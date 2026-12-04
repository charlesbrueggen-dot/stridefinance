export const fmtCurrency = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n || 0)

// Abbreviates large amounts (e.g. 12.4K, 125K, 1.2M) so they don't overflow fixed-width containers.
// Anything under $10,000 keeps full precision.
export const fmtCompact = n => {
  const v    = n || 0
  const abs  = Math.abs(v)
  const sign = v < 0 ? '-' : ''
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`
  if (abs >= 100_000)   return `${sign}$${Math.round(abs / 1000)}K`
  if (abs >= 10_000)    return `${sign}$${(abs / 1000).toFixed(1)}K`
  return fmtCurrency(v)
}

// ── Dates ────────────────────────────────────────────────────────────────────
// Every "today" in the app uses the phone's LOCAL date. `toISOString()` is UTC,
// which after ~4–7pm in US time zones already says tomorrow.

/** A Date → 'YYYY-MM-DD' in local time. */
export const localDateKey = (d = new Date()) => {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** A Date → 'YYYY-MM' in local time. */
export const localMonthKey = (d = new Date()) => localDateKey(d).slice(0, 7)

/** 'YYYY-MM-DD' (or longer ISO string) → a local Date at noon, or null. */
export function parseLocalDate(value) {
  if (!value) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value))
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** '2026-06-11' → 'Jun 11' (this year) or 'Jun 11, 2025' (any other year). */
export function fmtDate(value, now = new Date()) {
  const d = parseLocalDate(value)
  if (!d) return ''
  const base = `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`
  return d.getFullYear() === now.getFullYear() ? base : `${base}, ${d.getFullYear()}`
}

// ── Words ────────────────────────────────────────────────────────────────────
/** plural(1, 'account') → '1 account'; plural(3, 'entry', 'entries') → '3 entries'. */
export function plural(count, one, many = `${one}s`) {
  const n = Number(count) || 0
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
}
