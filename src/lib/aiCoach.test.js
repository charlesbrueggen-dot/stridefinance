import { describe, it, expect } from 'vitest'
import { buildCoachSummary, buildCoachSystemPrompt } from './aiCoach.js'

const now = new Date('2026-12-15T12:00:00Z')
const base = {
  income: [
    { amount: 3000, date: '2026-12-01', source: 'Salary' },
    { amount: 999, date: '2026-11-01', source: 'Salary' }, // last month: ignored
  ],
  expenses: [
    { amount: 50, date: '2026-12-02', category: 'Wants', subcategory: 'Dining' },
    { amount: 25, date: '2026-12-03', category: 'Wants', subcategory: 'Dining' },
    { amount: 1200, date: '2026-12-01', category: 'Needs', subcategory: 'Rent' },
    { amount: 400, date: '2026-11-20', category: 'Needs', subcategory: 'Rent' },
  ],
  accounts: [{ name: 'Checking', type: 'Checking', balance: 2500.5, notes: 'secret' }],
  goals: [{ title: 'Trip', target_amount: 2000, current_amount: 500 }],
  debts: [{ name: 'Visa', kind: 'credit_card', balance: 800, apr: 22 }],
  iouCount: 1, savingsRate: 18,
  debtLabel: () => 'Credit Card', minPaymentOf: () => 25, now,
}

describe('buildCoachSummary', () => {
  it('sends only this month\'s totals, never raw transactions', () => {
    const s = buildCoachSummary(base)
    expect(s.monthIncomeTotal).toBe(3000)
    expect(s.monthSpendingTotal).toBe(1275)
    expect(s.monthSpendingByCategory).toEqual([['Needs / Rent', 1200], ['Wants / Dining', 75]])
    expect(s.accounts).toEqual([{ name: 'Checking', type: 'Checking', balance: 2500.5 }])
    expect(JSON.stringify(s)).not.toContain('2026-12-02')
  })
})

describe('buildCoachSystemPrompt', () => {
  it('includes the summary numbers', () => {
    const p = buildCoachSystemPrompt(buildCoachSummary(base), now)
    expect(p).toContain('$1,275.00')
    expect(p).toContain('Checking (Checking): $2,500.50')
    expect(p).toContain('Trip (target $2,000.00, saved $500.00)')
  })

  it('caps list sizes no matter what the browser sends', () => {
    const huge = {
      monthSpendingByCategory: Array.from({ length: 5000 }, (_, i) => [`cat${i}`.repeat(50), i]),
      accounts: Array.from({ length: 5000 }, (_, i) => ({ name: `a${i}`, type: 'x', balance: i })),
    }
    expect(buildCoachSystemPrompt(huge, now).length).toBeLessThan(5000)
  })

  it('survives a missing or malformed summary', () => {
    expect(buildCoachSystemPrompt(undefined, now)).toContain('No accounts added yet')
    expect(buildCoachSystemPrompt({ goals: 'nope', debts: [null] }, now)).toContain('GOALS')
  })
})
