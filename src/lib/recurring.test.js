import { describe, it, expect } from 'vitest'
import { findRecurringCharges, detectRecurring, rollForward, daysUntil } from './recurring'
import { FIXTURE_ROWS, FIXTURE_TODAY } from './recurring.fixtures'

const found = findRecurringCharges(FIXTURE_ROWS, { today: FIXTURE_TODAY })
const by = name => found.find(r => r.merchant === name)

describe('findRecurringCharges', () => {
  it('finds a known monthly subscription with the right next date', () => {
    expect(by('Netflix')).toMatchObject({
      typicalAmount: 15.49, frequency: 'monthly',
      lastChargeDate: '2026-11-18', nextChargeDate: '2026-12-18', confidence: 'confirmed',
    })
  })

  it('finds an unknown merchant from its pattern, using the median amount', () => {
    expect(by('IRON TEMPLE GYM')).toMatchObject({
      typicalAmount: 40, frequency: 'monthly', nextChargeDate: '2026-12-05', occurrences: 4,
    })
  })

  it('handles weekly charges, including one due today', () => {
    const r = by('BEAN BOX WEEKLY')
    expect(r).toMatchObject({ frequency: 'weekly', nextChargeDate: '2026-12-03' })
    expect(r.monthlyAmount).toBeCloseTo(12 * 52 / 12, 2)
  })

  it('handles yearly charges with only two data points as "likely"', () => {
    expect(by('NAMECHEAP DOMAIN RENEWAL')).toMatchObject({
      frequency: 'yearly', confidence: 'likely', nextChargeDate: '2026-12-10', monthlyAmount: 1.67,
    })
    const strict = findRecurringCharges(FIXTURE_ROWS, { today: FIXTURE_TODAY, includeLikely: false })
    expect(strict.find(r => r.merchant === 'NAMECHEAP DOMAIN RENEWAL')).toBeUndefined()
  })

  it('treats negative spending amounts the same as positive ones', () => {
    expect(by('Spotify')).toMatchObject({ typicalAmount: 11.99, frequency: 'monthly' })
  })

  it('treats rows with no kind (manual expenses) as spending', () => {
    expect(by('Car insurance')).toMatchObject({ typicalAmount: 120, frequency: 'monthly' })
  })

  it('ignores irregular spending, one-offs, income and transfers', () => {
    const names = found.map(r => r.merchant)
    for (const n of ['KROGER #1234', 'BEST BUY 00123', 'ACME PAYROLL', 'TRANSFER TO SAVINGS']) {
      expect(names).not.toContain(n)
    }
    expect(found).toHaveLength(6)
  })

  it('never predicts a next charge in the past', () => {
    for (const r of found) expect(r.nextChargeDate >= FIXTURE_TODAY).toBe(true)
  })

  it('leaves out charges that seem to have stopped, unless asked', () => {
    const old = [
      { kind: 'expense', description: 'OLD GYM', amount: 30, date: '2026-01-10' },
      { kind: 'expense', description: 'OLD GYM', amount: 30, date: '2026-02-10' },
      { kind: 'expense', description: 'OLD GYM', amount: 30, date: '2026-03-10' },
    ]
    expect(findRecurringCharges(old, { today: FIXTURE_TODAY })).toEqual([])
    expect(findRecurringCharges(old, { today: FIXTURE_TODAY, includeStopped: true })).toHaveLength(1)
  })

  it('returns an empty list for no data', () => {
    expect(findRecurringCharges([])).toEqual([])
    expect(findRecurringCharges(null)).toEqual([])
  })
})

describe('detectRecurring (existing Subscriptions-page API)', () => {
  it('still returns its original fields', () => {
    const r = detectRecurring(FIXTURE_ROWS, { today: FIXTURE_TODAY }).find(d => d.name === 'Netflix')
    expect(r).toMatchObject({ merchantKey: 'known-netflix', amount: 15.49, lastDate: '2026-11-18', nextDate: '2026-12-18' })
    expect(r.cancelUrl).toContain('netflix.com')
  })
  it('still reports single charges as "possible" for monitoring', () => {
    const r = detectRecurring(FIXTURE_ROWS, { today: FIXTURE_TODAY }).find(d => d.name === 'BEST BUY 00123')
    expect(r).toMatchObject({ confidence: 'possible', nextDate: null })
  })
})

describe('date helpers', () => {
  it('rollForward moves past dates up to today or later', () => {
    expect(rollForward('2026-10-05', 'monthly', '2026-12-03')).toBe('2026-12-05')
    expect(rollForward('2026-12-03', 'monthly', '2026-12-03')).toBe('2026-12-03')
  })
  it('daysUntil counts calendar days', () => {
    expect(daysUntil('2026-12-04', '2026-12-03')).toBe(1)
    expect(daysUntil('2026-12-03', '2026-12-03')).toBe(0)
  })
})
