import { describe, it, expect } from 'vitest'
import { isBillLike, calendarKind, occurrencesInMonth, eventsByDay } from './billCalendar'

describe('isBillLike', () => {
  it('spots insurance, utilities and phone bills', () => {
    expect(isBillLike('State Farm Auto Insurance')).toBe(true)
    expect(isBillLike('PG&E Electric')).toBe(true)
    expect(isBillLike('Verizon Wireless')).toBe(true)
    expect(isBillLike('Rent')).toBe(true)
  })
  it('leaves real subscriptions alone', () => {
    expect(isBillLike('Netflix')).toBe(false)
    expect(isBillLike('Spotify')).toBe(false)
    expect(isBillLike('Parent Portal')).toBe(false)
  })
})

describe('occurrencesInMonth', () => {
  it('one-time events show only in their own month', () => {
    expect(occurrencesInMonth({ date: '2026-12-10' }, '2026-12')).toEqual(['2026-12-10'])
    expect(occurrencesInMonth({ date: '2026-12-10' }, '2027-01')).toEqual([])
  })
  it('projects repeating events forward, never backward', () => {
    expect(occurrencesInMonth({ date: '2026-12-04', frequency: 'weekly' }, '2026-12'))
      .toEqual(['2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25'])
    expect(occurrencesInMonth({ date: '2026-12-15', frequency: 'monthly' }, '2027-02')).toEqual(['2027-02-15'])
    expect(occurrencesInMonth({ date: '2026-12-15', frequency: 'monthly' }, '2026-11')).toEqual([])
  })
  it('groups by day', () => {
    const map = eventsByDay([{ date: '2026-12-03', label: 'A' }, { date: '2026-12-03', label: 'B' }], '2026-12')
    expect(map[3].map(e => e.label)).toEqual(['A', 'B'])
  })
})

describe('calendarKind', () => {
  it('uses the Bills & Utilities category', () => {
    expect(calendarKind({ name: 'Gym', category: 'Bills & Utilities' })).toBe('expense')
  })
  it('trusts any other chosen category over the name', () => {
    expect(calendarKind({ name: 'Phone case club', category: 'Shopping & Delivery' })).toBe('subscription')
  })
  it('falls back to the name when left as Other or blank', () => {
    expect(calendarKind({ name: 'State Farm Auto Insurance', category: 'Other' })).toBe('expense')
    expect(calendarKind({ name: 'Netflix' })).toBe('subscription')
  })
})
