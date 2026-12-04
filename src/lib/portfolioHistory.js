// src/lib/portfolioHistory.js
// Builds the "portfolio value over time" line for the Investments page.
//
// Stride doesn't store past portfolio totals, so the line is rebuilt from what
// it does know: the shares you hold, the day you bought them, and real past
// daily closing prices (fetched by symbol from /api/stock-price?history=…).
//   value on day D = Σ shares × that holding's closing price on D
// A holding only counts from its purchase date (or, when none was saved, the
// day it was added to Stride — see boughtOn). Holdings with no price history
// (bonds, funds without a ticker, lookups that failed) count at today's value.
// The last point is always today's real total, so it matches the stat card.
import { localDateKey, parseLocalDate } from './format'

export const RANGES = [
  { value: '1m', label: '1M', months: 1 },
  { value: '3m', label: '3M', months: 3 },
  { value: '6m', label: '6M', months: 6 },
  { value: '1y', label: '1Y', months: 12 },
  { value: 'all', label: 'All' },
]

/** The Yahoo symbol to look up for a holding, or null when it has none. */
export function historySymbol(h) {
  if (!h?.symbol || h.type === 'Bond') return null
  const s = String(h.symbol).trim().toUpperCase()
  if (!s) return null
  if (h.type === 'Crypto') return s.includes('-') ? s : `${s}-USD`
  return s
}

export const holdingValue = h => h.type === 'Bond'
  ? Number(h.avg_cost || 0)
  : Number(h.shares || 0) * Number(h.current_price || h.avg_cost || 0)

export const holdingCost = h => h.type === 'Bond'
  ? Number(h.avg_cost || 0)
  : Number(h.shares || 0) * Number(h.avg_cost || 0)

/**
 * The day a holding started counting: its purchase date, or the day it was added
 * to Stride when no purchase date was saved. Without this fallback the graph
 * assumed every holding was owned for the whole range, so "All" started a year
 * back at a value far below what was actually invested.
 */
export function boughtOn(h) {
  if (h?.purchase_date) return String(h.purchase_date).slice(0, 10)
  if (h?.created_at) {
    const d = new Date(h.created_at)
    if (!Number.isNaN(d.getTime())) return localDateKey(d)
  }
  return null
}

/** Which Yahoo range covers everything back to `earliest` (a 'YYYY-MM-DD' or null). */
export function fetchRangeFor(earliest, now = new Date()) {
  if (!earliest) return '1y'
  const d = parseLocalDate(earliest)
  if (!d) return '1y'
  const years = (now - d) / (365.25 * 24 * 3600 * 1000)
  if (years <= 1) return '1y'
  if (years <= 2) return '2y'
  if (years <= 5) return '5y'
  return '10y'
}

/** First day shown for a range. 'all' starts at the earliest purchase (or 1 year back). */
export function rangeStart(range, holdings, now = new Date()) {
  const r = RANGES.find(x => x.value === range)
  if (r?.months) {
    const d = new Date(now.getFullYear(), now.getMonth() - r.months, now.getDate(), 12)
    return localDateKey(d)
  }
  const dates = holdings.map(boughtOn).filter(Boolean).sort()
  if (dates.length) return dates[0]
  return localDateKey(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate(), 12))
}

// [[unixSeconds, close]] → sorted [['YYYY-MM-DD', close]]
function toDaily(points) {
  return (points || [])
    .map(([t, c]) => [localDateKey(new Date(t * 1000)), c])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
}

/**
 * holdings: investments rows. histories: { [yahooSymbol]: [[unixSeconds, close], …] }.
 * Returns [{ date, value, invested }] from `start` to today, at most `maxPoints` long.
 */
export function buildPortfolioSeries({ holdings = [], histories = {}, start, now = new Date(), maxPoints = 160 }) {
  const today = localDateKey(now)
  if (!holdings.length || !start || start > today) return []

  const daily = {}
  for (const [sym, pts] of Object.entries(histories)) daily[sym] = toDaily(pts)

  // Every day we have a price for (inside the window), plus purchase days, start and today.
  const dateSet = new Set([start, today])
  for (const list of Object.values(daily)) for (const [d] of list) if (d >= start && d <= today) dateSet.add(d)
  for (const h of holdings) {
    const p = boughtOn(h)
    if (p && p > start && p <= today) dateSet.add(p)
  }
  // No prices at all → a point every week so the line still has a shape.
  if (dateSet.size <= 2) {
    const d = parseLocalDate(start)
    while (d && localDateKey(d) < today) { dateSet.add(localDateKey(d)); d.setDate(d.getDate() + 7) }
  }
  let dates = [...dateSet].sort()

  // Walk forward once, carrying each symbol's latest close.
  const cursor = {}
  const lastClose = {}
  const series = dates.map(date => {
    let value = 0
    let invested = 0
    for (const h of holdings) {
      const bought = boughtOn(h)
      if (bought && bought > date) continue
      invested += holdingCost(h)
      const sym = historySymbol(h)
      const list = sym && daily[sym]
      if (list && list.length && h.type !== 'Bond') {
        let i = cursor[sym] ?? 0
        while (i < list.length && list[i][0] <= date) { lastClose[sym] = list[i][1]; i++ }
        cursor[sym] = i
        // Before the first known close, use the earliest close we have.
        const price = lastClose[sym] ?? list[0][1]
        value += Number(h.shares || 0) * price
      } else {
        value += holdingValue(h)
      }
    }
    return { date, value, invested }
  })

  // Today is always the real current total (same as the Portfolio Value card).
  const last = series[series.length - 1]
  last.value = holdings.reduce((s, h) => s + holdingValue(h), 0)
  last.invested = holdings.reduce((s, h) => s + holdingCost(h), 0)

  if (series.length <= maxPoints) return series
  // Thin out evenly, always keeping the first and last point.
  const step = (series.length - 1) / (maxPoints - 1)
  const out = []
  for (let k = 0; k < maxPoints; k++) out.push(series[Math.round(k * step)])
  return out
}
