import { describe, it, expect } from 'vitest'
import { computeStrideSavings } from './savings'
import { detectRecurring, merchantKeyOf } from './recurring'
import { FIXTURE_ROWS, FIXTURE_TODAY } from './recurring.fixtures'

const TODAY = FIXTURE_TODAY // 2026-12-03

const netflix = (over = {}) => ({
  merchant_key: 'known-netflix', name: 'Netflix', amount: 15.49, frequency: 'monthly',
  status: 'cancelled', cancelled_at: '2026-09-20T15:00:00Z', next_billing_date: '2026-10-18', ...over,
})
const charge = (description, date, amount = 15.49) => ({ description, amount, date, kind: 'expense' })

describe('merchantKeyOf', () => {
  it('gives the same key detection uses', () => {
    for (const d of detectRecurring(FIXTURE_ROWS, { today: TODAY })) {
      const row = FIXTURE_ROWS.find(r => merchantKeyOf(r) === d.merchantKey)
      expect(row).toBeTruthy()
    }
  })
})

describe('computeStrideSavings', () => {
  it('counts only billing dates after cancelling that have already passed', () => {
    // Cancelled Sep 20. Billing dates Oct 18 and Nov 18 have passed; Dec 18 has not.
    const s = computeStrideSavings({ tracked: [netflix()], rows: [], today: TODAY })
    expect(s.total).toBe(30.98)
    expect(s.items[0]).toMatchObject({ name: 'Netflix', skipped: 2, saved: 30.98, stillCharging: false })
  })

  it('waits a few days after a billing date before counting it', () => {
    const s = computeStrideSavings({ tracked: [netflix()], rows: [], today: '2026-11-19' })
    expect(s.items[0].skipped).toBe(1) // Nov 18 is only 1 day old, so not counted yet
  })

  it('counts $0 if the company charged again after the cancel date', () => {
    const rows = [charge('NETFLIX.COM 866-579-7172', '2026-10-18')]
    const s = computeStrideSavings({ tracked: [netflix()], rows, today: TODAY })
    expect(s.total).toBe(0)
    expect(s.items[0]).toMatchObject({ stillCharging: true, saved: 0 })
  })

  it('ignores charges from before the cancel date', () => {
    const rows = [charge('NETFLIX.COM 866-579-7172', '2026-09-18')]
    expect(computeStrideSavings({ tracked: [netflix()], rows, today: TODAY }).total).toBe(30.98)
  })

  it('never counts "want to cancel" or active subscriptions', () => {
    const s = computeStrideSavings({ tracked: [
      netflix({ status: 'active', cancelled_at: null, cancel_intent_at: '2026-11-01T00:00:00Z' }),
      netflix({ merchant_key: 'x', status: 'active', cancelled_at: null }),
    ], today: TODAY })
    expect(s.total).toBe(0)
    expect(s.items).toEqual([])
    expect(s.planned).toEqual([expect.objectContaining({ name: 'Netflix', monthly: 15.49, since: '2026-11-01' })])
  })

  it('is $0 for something cancelled just now', () => {
    const s = computeStrideSavings({ tracked: [netflix({ cancelled_at: '2026-12-02T00:00:00Z' })], today: TODAY })
    expect(s.total).toBe(0)
    expect(s.items).toEqual([])
  })

  it('falls back to the last charge date when there is no next billing date', () => {
    const s = computeStrideSavings({ tracked: [netflix({ next_billing_date: null, last_charge_date: '2026-09-18' })], today: TODAY })
    expect(s.total).toBe(30.98)
    expect(computeStrideSavings({ tracked: [netflix({ next_billing_date: null })], today: TODAY }).total).toBe(0)
  })
})
