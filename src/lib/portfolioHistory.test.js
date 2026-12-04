import { describe, it, expect } from 'vitest'
import { boughtOn, buildPortfolioSeries, historySymbol, fetchRangeFor, rangeStart } from './portfolioHistory'

const ts = s => new Date(s + 'T16:00:00').getTime() / 1000
const now = new Date(2026, 11, 3, 12)

describe('historySymbol', () => {
  it('maps tickers, adds -USD for crypto, skips bonds', () => {
    expect(historySymbol({ type: 'Stock', symbol: 'aapl' })).toBe('AAPL')
    expect(historySymbol({ type: 'Crypto', symbol: 'BTC' })).toBe('BTC-USD')
    expect(historySymbol({ type: 'Bond', symbol: 'X' })).toBe(null)
    expect(historySymbol({ type: 'Mutual Fund', symbol: '' })).toBe(null)
  })
})

describe('fetchRangeFor / rangeStart', () => {
  it('fetches enough history for the oldest purchase', () => {
    expect(fetchRangeFor(null, now)).toBe('1y')
    expect(fetchRangeFor('2025-06-01', now)).toBe('2y')
    expect(fetchRangeFor('2022-01-01', now)).toBe('5y')
  })
  it('All starts at the earliest purchase', () => {
    expect(rangeStart('all', [{ purchase_date: '2026-03-02' }, { purchase_date: '2025-07-09' }], now)).toBe('2025-07-09')
    expect(rangeStart('1m', [], now)).toBe('2026-11-03')
  })
})

describe('buildPortfolioSeries', () => {
  const holdings = [
    { type: 'Stock', symbol: 'AAA', shares: 10, avg_cost: 10, current_price: 13, purchase_date: '2026-11-25' },
    { type: 'Bond', avg_cost: 500, purchase_date: '2026-11-27' },
  ]
  const histories = { AAA: [[ts('2026-11-24'), 9], [ts('2026-11-25'), 10], [ts('2026-11-26'), 11], [ts('2026-12-02'), 12]] }

  it('multiplies shares by past closes and only counts holdings after purchase', () => {
    const s = buildPortfolioSeries({ holdings, histories, start: '2026-11-24', now })
    const at = d => s.find(p => p.date === d)
    expect(at('2026-11-24').value).toBe(0)          // nothing bought yet
    expect(at('2026-11-25').value).toBe(100)        // 10 × 10
    expect(at('2026-11-26').value).toBe(110)
    expect(at('2026-11-27').value).toBe(610)        // + bond at cost
    expect(at('2026-12-02').value).toBe(620)
    expect(s[s.length - 1]).toMatchObject({ date: '2026-12-03', value: 630, invested: 600 }) // today = live total
  })

  it('still draws a line with no price history', () => {
    const s = buildPortfolioSeries({ holdings, histories: {}, start: '2026-11-01', now })
    expect(s.length).toBeGreaterThan(2)
    expect(s[s.length - 1].value).toBe(630)
  })

  it('thins long series but keeps both ends', () => {
    const many = Array.from({ length: 400 }, (_, i) => [ts('2025-12-01') + i * 86400, 10 + i])
    const s = buildPortfolioSeries({ holdings: [{ ...holdings[0], purchase_date: null }], histories: { AAA: many }, start: '2025-12-03', now, maxPoints: 50 })
    expect(s.length).toBe(50)
    expect(s[0].date).toBe('2025-12-03')
    expect(s[49].date).toBe('2026-12-03')
  })
})

describe('boughtOn (no purchase date saved)', () => {
  it('prefers the purchase date, else the day it was added', () => {
    expect(boughtOn({ purchase_date: '2025-03-01', created_at: '2026-07-18T23:19:57Z' })).toBe('2025-03-01')
    expect(boughtOn({ created_at: '2026-07-18T12:00:00' })).toBe('2026-07-18')
    expect(boughtOn({})).toBe(null)
  })
  it('"All" starts the day holdings were added, not a year back', () => {
    const now = new Date(2026, 11, 3, 12)
    const holdings = [{ symbol: 'SPY', type: 'ETF', shares: 10, avg_cost: 743, current_price: 739, created_at: '2026-07-18T12:00:00' }]
    expect(rangeStart('all', holdings, now)).toBe('2026-07-18')
    const series = buildPortfolioSeries({ holdings, histories: {}, start: '2026-07-18', now })
    expect(series[0].date).toBe('2026-07-18')
    expect(series[0].invested).toBe(7430)
  })
})
