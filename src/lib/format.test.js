import { describe, it, expect } from 'vitest'
import { fmtCurrency, fmtCompact } from './format'

describe('fmtCurrency', () => {
  it('formats a positive amount as USD', () => {
    expect(fmtCurrency(1234.5)).toBe('$1,234.50')
  })

  it('treats null/undefined/NaN-ish input as zero', () => {
    expect(fmtCurrency(null)).toBe('$0.00')
    expect(fmtCurrency(undefined)).toBe('$0.00')
    expect(fmtCurrency(0)).toBe('$0.00')
  })

  it('formats negative amounts', () => {
    expect(fmtCurrency(-42)).toBe('-$42.00')
  })
})

describe('fmtCompact', () => {
  it('keeps full precision under $10,000', () => {
    expect(fmtCompact(9999.99)).toBe('$9,999.99')
    expect(fmtCompact(0)).toBe('$0.00')
  })

  it('abbreviates the 10K-100K range with one decimal', () => {
    expect(fmtCompact(12400)).toBe('$12.4K')
    expect(fmtCompact(10000)).toBe('$10.0K')
  })

  it('abbreviates values at or above 100K with no decimal', () => {
    expect(fmtCompact(125000)).toBe('$125K')
    expect(fmtCompact(999999)).toBe('$1000K')
  })

  it('abbreviates values at or above 1M', () => {
    expect(fmtCompact(1250000)).toBe('$1.3M')
    expect(fmtCompact(2000000)).toBe('$2.0M')
  })

  it('preserves the sign for negative amounts', () => {
    expect(fmtCompact(-12400)).toBe('-$12.4K')
    expect(fmtCompact(-1250000)).toBe('-$1.3M')
  })
})

import { fmtDate, localDateKey, localMonthKey, parseLocalDate, plural } from './format'

describe('dates', () => {
  const now = new Date(2026, 11, 3, 21, 30) // Dec 3 2026, 9:30pm local
  it('localDateKey uses the local calendar day', () => {
    expect(localDateKey(now)).toBe('2026-12-03')
    expect(localMonthKey(now)).toBe('2026-12')
  })
  it('parseLocalDate reads date-only strings as local days', () => {
    expect(parseLocalDate('2026-06-11').getDate()).toBe(11)
    expect(parseLocalDate('')).toBe(null)
    expect(parseLocalDate('nope')).toBe(null)
  })
  it('fmtDate drops the year only for this year', () => {
    expect(fmtDate('2026-06-11', now)).toBe('Jun 11')
    expect(fmtDate('2025-01-02', now)).toBe('Jan 2, 2025')
    expect(fmtDate(null, now)).toBe('')
  })
})

describe('plural', () => {
  it('picks singular for exactly one', () => {
    expect(plural(1, 'account')).toBe('1 account')
    expect(plural(0, 'card')).toBe('0 cards')
    expect(plural(2, 'entry', 'entries')).toBe('2 entries')
  })
})
