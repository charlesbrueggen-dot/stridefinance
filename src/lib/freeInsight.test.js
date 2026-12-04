import { describe, it, expect } from 'vitest'
import { buildFreeInsightFacts, prevMonthKey } from './freeInsight'
import { FIXTURE_ROWS, FIXTURE_TODAY } from './recurring.fixtures'

const exp = (description, amount, date, subcategory = 'Other', category = 'Wants') =>
  ({ kind: 'expense', description, amount, date, category, subcategory })

describe('buildFreeInsightFacts', () => {
  it('returns null when there is not enough data', () => {
    expect(buildFreeInsightFacts({ rows: [], today: FIXTURE_TODAY })).toBeNull()
    expect(buildFreeInsightFacts({ rows: [exp('A', 5, '2026-11-02')], today: FIXTURE_TODAY })).toBeNull()
  })

  it('picks recurring charges when they add up to real money', () => {
    const f = buildFreeInsightFacts({ rows: FIXTURE_ROWS, today: FIXTURE_TODAY })
    expect(f.kind).toBe('subscriptions')
    expect(f.count).toBe(6)
    expect(f.monthlyTotal).toBeCloseTo(241.15, 1)
    expect(f.fallbackText).toMatch(/\$241\.15 a month for 6 recurring charges/)
    expect(f.proAngle).toMatch(/Pro/)
  })

  it('picks a big category jump over small subscriptions', () => {
    const rows = [
      exp('Chipotle', 40, '2026-10-03', 'Dining'), exp('Thai Place', 40, '2026-10-17', 'Dining'),
      exp('Chipotle', 120, '2026-11-03', 'Dining'), exp('Steakhouse', 180, '2026-11-14', 'Dining'),
      exp('Sushi', 100, '2026-11-21', 'Dining'),
      exp('Kroger', 300, '2026-10-05', 'Groceries', 'Needs'), exp('Kroger', 310, '2026-11-05', 'Groceries', 'Needs'),
    ]
    const f = buildFreeInsightFacts({ rows, today: '2026-12-03' })
    expect(f).toMatchObject({ kind: 'category_jump', category: 'Dining', thisMonthAmount: 400, previousMonthAmount: 80, increase: 320, increasePercent: 400 })
    expect(f.fallbackText).toBe('You spent $400 on Dining in November, $320 more than October (up 400%).')
  })

  it('falls back to the top category, using this month if last month is empty', () => {
    const rows = [
      exp('Kroger', 50, '2026-12-01', 'Groceries', 'Needs'), exp('Aldi', 30, '2026-12-02', 'Groceries', 'Needs'),
      exp('Shell', 40, '2026-12-02', 'Transportation', 'Needs'), exp('Movie', 15, '2026-12-03', 'Entertainment'),
      exp('Coffee', 5, '2026-12-03', 'Dining'),
    ]
    const f = buildFreeInsightFacts({ rows, today: '2026-12-03' })
    expect(f).toMatchObject({ kind: 'top_category', category: 'Groceries', amount: 80, period: 'so far this month' })
    expect(f.fallbackText).toContain('so far this month was Groceries at $80')
  })

  it('handles negative spending amounts and ignores income', () => {
    const rows = [
      ...[1, 2, 3, 4, 5].map(d => exp('Store', -20, `2026-11-0${d}`, 'Shopping')),
      { kind: 'income', description: 'Payroll', amount: 5000, date: '2026-11-01' },
    ]
    const f = buildFreeInsightFacts({ rows, today: '2026-12-03' })
    expect(f).toMatchObject({ kind: 'top_category', category: 'Shopping', amount: 100, sharePercent: 100 })
  })
})

describe('prevMonthKey', () => {
  it('wraps across years', () => {
    expect(prevMonthKey('2026-01')).toBe('2025-12')
    expect(prevMonthKey('2026-12')).toBe('2026-11')
  })
})
