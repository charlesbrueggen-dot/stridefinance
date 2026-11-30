import { describe, it, expect } from 'vitest'
import { payoffSingle, paymentForMonths, simulatePlan, orderDebts, minPaymentOf, utilization, aprForMonth } from './debtPayoff'

const start = new Date(2026, 0, 1)

describe('payoffSingle', () => {
  it('pays off a 0% debt in balance / payment months', () => {
    const r = payoffSingle({ balance: 1000, apr: 0 }, 100, { start })
    expect(r.months).toBe(10)
    expect(r.totalInterest).toBe(0)
  })
  it('matches standard amortization', () => {
    const pay = paymentForMonths(10000, 6, 120)
    expect(pay).toBeCloseTo(111.02, 1)
    const r = payoffSingle({ balance: 10000, apr: 6 }, pay, { start })
    expect(r.months).toBe(120)
  })
  it('flags a payment that never covers interest', () => {
    const r = payoffSingle({ balance: 10000, apr: 24 }, 150, { start })
    expect(r.neverPaysOff).toBe(true)
  })
  it('uses the promo APR until it ends', () => {
    const d = { balance: 1200, apr: 25, promo_apr: 0, promo_end_date: '2026-07-01' }
    expect(aprForMonth(d, 0, start)).toBe(0)
    expect(aprForMonth(d, 7, start)).toBe(25)
  })
})

describe('simulatePlan', () => {
  const debts = [
    { id: 'a', balance: 500, apr: 10, minimum_payment: 25 },
    { id: 'b', balance: 5000, apr: 25, minimum_payment: 150 },
  ]
  it('avalanche targets highest APR, snowball smallest balance', () => {
    expect(orderDebts(debts, 'avalanche').map(d => d.id)).toEqual(['b', 'a'])
    expect(orderDebts(debts, 'snowball').map(d => d.id)).toEqual(['a', 'b'])
  })
  it('extra payments finish sooner and avalanche pays least interest', () => {
    const base = simulatePlan(debts, { extra: 0, rollover: false, start })
    const ava = simulatePlan(debts, { extra: 200, strategy: 'avalanche', start })
    const snow = simulatePlan(debts, { extra: 200, strategy: 'snowball', start })
    expect(ava.months).toBeLessThan(base.months)
    expect(ava.totalInterest).toBeLessThanOrEqual(snow.totalInterest)
    expect(snow.perDebt.a.paidOffMonth).toBeLessThan(ava.perDebt.a.paidOffMonth)
  })
})

describe('helpers', () => {
  it('estimates a card minimum when none is entered', () => {
    expect(minPaymentOf({ kind: 'credit_card', balance: 1000, apr: 24 })).toBeCloseTo(30, 0)
    expect(minPaymentOf({ kind: 'credit_card', balance: 100, apr: 24 })).toBe(25)
  })
  it('computes utilization', () => {
    expect(utilization(300, 1000)).toBe(30)
    expect(utilization(300, 0)).toBe(null)
  })
})
