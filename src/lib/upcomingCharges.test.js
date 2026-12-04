import { describe, it, expect } from 'vitest'
import { buildUpcomingCharges, chargeAlerts, unseenCount, whenLabel } from './upcomingCharges'
import { FIXTURE_ROWS, FIXTURE_TODAY } from './recurring.fixtures'

const TODAY = FIXTURE_TODAY // 2026-12-03

describe('buildUpcomingCharges', () => {
  const upcoming = buildUpcomingCharges({ rows: FIXTURE_ROWS, today: TODAY })
  const by = name => upcoming.filter(c => c.name.toLowerCase().includes(name))

  it('projects each recurring charge into the next 30 days, soonest first', () => {
    expect(by('netflix').map(c => c.date)).toEqual(['2026-12-18'])
    expect(by('gym').map(c => c.date)).toEqual(['2026-12-05'])
    expect(by('car insurance')[0]).toMatchObject({ date: '2026-12-15', amount: 120, kind: 'bill' })
    const dates = upcoming.map(c => c.date)
    expect([...dates].sort()).toEqual(dates)
  })

  it('repeats weekly charges inside the window', () => {
    expect(by('bean box').map(c => c.date)).toEqual(['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31'])
  })

  it('includes the last day of the window but nothing after it', () => {
    expect(by('spotify').map(c => c.date)).toEqual(['2027-01-02'])
    expect(upcoming.every(c => c.date <= '2027-01-02')).toBe(true)
  })

  it('never lists groceries, one-off purchases, income or transfers', () => {
    expect(by('kroger')).toEqual([])
    expect(by('best buy')).toEqual([])
    expect(by('payroll')).toEqual([])
    expect(by('transfer')).toEqual([])
  })

  it('leaves out anything the user marked as cancelled', () => {
    const netflixKey = by('netflix')[0].merchantKey
    const out = buildUpcomingCharges({ rows: FIXTURE_ROWS, today: TODAY,
      tracked: [{ merchant_key: netflixKey, status: 'cancelled' }] })
    expect(out.some(c => c.merchantKey === netflixKey)).toBe(false)
  })

  it('adds hand-tracked subscriptions that are not in the transaction history', () => {
    const out = buildUpcomingCharges({ rows: [], today: TODAY, tracked: [
      { merchant_key: 'manual-gym', name: 'Gym', amount: 30, frequency: 'monthly', status: 'active', next_billing_date: '2026-11-20' },
      { merchant_key: 'manual-old', name: 'Old', amount: 9, frequency: 'monthly', status: 'cancelled', next_billing_date: '2026-12-05' },
    ] })
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ name: 'Gym', date: '2026-12-20', amount: 30, source: 'tracked' })
  })

  it('does not double-list a subscription that is both detected and tracked', () => {
    const netflix = by('netflix')[0]
    const out = buildUpcomingCharges({ rows: FIXTURE_ROWS, today: TODAY, tracked: [
      { merchant_key: netflix.merchantKey, name: 'Netflix', amount: 15.49, status: 'active', frequency: 'monthly', next_billing_date: '2026-12-18' },
    ] })
    expect(out.filter(c => c.merchantKey === netflix.merchantKey)).toHaveLength(1)
  })
})

describe('chargeAlerts', () => {
  it('only flags charges 1 to 3 days away', () => {
    const alerts = chargeAlerts(buildUpcomingCharges({ rows: FIXTURE_ROWS, today: TODAY }))
    expect(alerts.map(a => a.date)).toEqual(['2026-12-05'])   // gym, in 2 days (not today's coffee)
  })
  it('counts only alerts not seen yet', () => {
    const alerts = [{ key: 'a' }, { key: 'b' }]
    expect(unseenCount(alerts, ['a'])).toBe(1)
    expect(unseenCount(alerts, ['a', 'b'])).toBe(0)
  })
  it('labels days in plain words', () => {
    expect(whenLabel(1)).toBe('Tomorrow')
    expect(whenLabel(3)).toBe('In 3 days')
  })
})
