import { describe, it, expect } from 'vitest'
import { daysSince, shouldShowImportReminder, daysAgoLabel } from './importReminder'

const now = new Date(2026, 11, 3, 15, 0) // Dec 3 2026, 3pm local

describe('daysSince', () => {
  it('counts calendar days', () => {
    expect(daysSince(new Date(2026, 11, 3, 1).toISOString(), now)).toBe(0)
    expect(daysSince(new Date(2026, 10, 10, 23).toISOString(), now)).toBe(23)
    expect(daysSince(null, now)).toBeNull()
    expect(daysSince('garbage', now)).toBeNull()
  })
})

describe('shouldShowImportReminder', () => {
  const daysAgo = n => new Date(2026, 11, 3 - n, 12).toISOString()
  it('stays hidden for people who never imported or imported within a week', () => {
    expect(shouldShowImportReminder({ lastImportAt: null, now })).toBe(false)
    expect(shouldShowImportReminder({ lastImportAt: daysAgo(7), now })).toBe(false)
  })
  it('shows after more than 7 days', () => {
    expect(shouldShowImportReminder({ lastImportAt: daysAgo(8), now })).toBe(true)
  })
  it('stays hidden for 3 days after dismissing, then comes back', () => {
    const lastImportAt = daysAgo(23)
    const hoursAgo = h => new Date(now.getTime() - h * 3600000).toISOString()
    expect(shouldShowImportReminder({ lastImportAt, dismissedAt: hoursAgo(1), now })).toBe(false)
    expect(shouldShowImportReminder({ lastImportAt, dismissedAt: hoursAgo(71), now })).toBe(false)
    expect(shouldShowImportReminder({ lastImportAt, dismissedAt: hoursAgo(73), now })).toBe(true)
  })
  it('labels days nicely', () => {
    expect(daysAgoLabel(1)).toBe('1 day ago')
    expect(daysAgoLabel(23)).toBe('23 days ago')
  })
})
