import { describe, it, expect } from 'vitest'
import { computeSafeToSpend, expectedMonthlyIncome } from './safeToSpend'
import { buildMonthlyRecap, prevMonthKey } from './monthlyRecap'

describe('safe to spend', () => {
  const today = new Date(2026, 10, 10, 12) // Nov 10, 2026

  it('converts recurring income to a monthly figure', () => {
    expect(expectedMonthlyIncome([{ amount: 1000, frequency: 'biweekly' }])).toBeCloseTo(2166.67, 1)
  })

  it('subtracts spending, upcoming bills, debt minimums and goals', () => {
    const r = computeSafeToSpend({
      today,
      manualIncome: [{ amount: 4000, frequency: 'monthly' }],
      allIncome: [{ amount: 4000, date: '2026-11-01' }],
      allExpenses: [{ amount: 1000, date: '2026-11-05' }, { amount: 999, date: '2026-10-30' }],
      trackedSubs: [
        { name: 'Netflix', amount: 15, status: 'active', frequency: 'monthly', next_billing_date: '2026-11-20' },
        { name: 'Paid already', amount: 50, status: 'active', frequency: 'monthly', next_billing_date: '2026-12-02' },
      ],
      debts: [{ id: 'd1', name: 'Visa', balance: 2000, minimum_payment: 60, due_day: 25 }],
      goals: [{ title: 'Trip', target_amount: 1200, current_amount: 0, target_date: '2027-04-15' }],
      includeGoals: true,
    })
    expect(r.spent).toBe(1000)
    expect(r.billsTotal).toBe(15)
    expect(r.debtTotal).toBe(60)
    expect(r.goalsTotal).toBeCloseTo(200, 5) // 1200 over Nov..Apr = 6 months
    expect(r.safe).toBeCloseTo(4000 - 1000 - 15 - 60 - 200, 5)
    expect(r.daysLeft).toBe(21)
  })

  it('leaves out goals by default when they would swamp the month', () => {
    const r = computeSafeToSpend({
      today,
      manualIncome: [{ amount: 3000, frequency: 'monthly' }],
      goals: [{ title: 'House', target_amount: 100000, current_amount: 0, target_date: '2027-10-01' }],
    })
    expect(r.goalsIncluded).toBe(false)
    expect(r.goalsTooBig).toBe(true)
    expect(r.safe).toBe(3000)
  })

  it('skips a debt minimum already paid this month', () => {
    const r = computeSafeToSpend({
      today, debts: [{ id: 'd1', name: 'Visa', balance: 2000, minimum_payment: 60, due_day: 25 }],
      debtPayments: [{ debt_id: 'd1', paid_on: '2026-11-03', amount: 60 }],
    })
    expect(r.debtTotal).toBe(0)
  })
})

describe('monthly recap', () => {
  it('finds previous month across a year boundary', () => {
    expect(prevMonthKey('2026-01')).toBe('2025-12')
  })
  it('summarizes the month', () => {
    const r = buildMonthlyRecap({
      month: '2026-10',
      allIncome: [{ amount: 5000, date: '2026-10-01' }],
      allExpenses: [
        { amount: 300, date: '2026-10-02', category: 'Wants', subcategory: 'Dining' },
        { amount: 1500, date: '2026-10-03', category: 'Needs', subcategory: 'Rent', description: 'Rent' },
        { amount: 600, date: '2026-09-02', category: 'Wants', subcategory: 'Dining' },
      ],
      budgets: [{ category: 'Wants', subcategory: 'Dining', monthly_limit: 400 }],
    })
    expect(r.spent).toBe(1800)
    expect(r.savingsRate).toBe(64)
    expect(r.topCategories[0].name).toBe('Rent')
    expect(r.biggestDecrease.name).toBe('Dining')
    expect(r.largestPurchase.amount).toBe(1500)
    expect(r.budgetsKept).toBe(1)
  })
})
