import { describe, it, expect } from 'vitest'
import { buildWeeklyRecap, renderRecapEmail } from './weeklyRecap'

const TODAY = '2026-12-06' // a Sunday → recap covers Sun Nov 29 – Sat Dec 5
const spend = (date, amount, subcategory = 'Dining', extra = {}) => ({ kind: 'expense', date, amount, category: 'Wants', subcategory, description: 'X', ...extra })

describe('buildWeeklyRecap', () => {
  const rows = [
    spend('2026-11-29', 40), spend('2026-12-02', 60, 'Groceries'), spend('2026-12-05', 25),
    spend('2026-12-06', 999),                  // today: not part of last week
    spend('2026-11-24', 150),                  // the week before
    { kind: 'income', date: '2026-12-01', amount: 2000 },
    { kind: 'transfer', date: '2026-12-01', amount: 500 },
  ]
  const r = buildWeeklyRecap({ rows, today: TODAY })

  it('totals last week only, ignoring income and transfers', () => {
    expect(r).toMatchObject({ weekStart: '2026-11-29', weekEnd: '2026-12-05', spent: 125, prevSpent: 150, change: -25, transactions: 3 })
  })
  it('lists the top categories', () => {
    expect(r.topCategories).toEqual([{ name: 'Dining', amount: 65 }, { name: 'Groceries', amount: 60 }])
  })
  it('knows when there is nothing worth sending', () => {
    expect(r.hasData).toBe(true)
    expect(buildWeeklyRecap({ rows: [spend('2026-09-01', 10)], today: TODAY }).hasData).toBe(false)
  })
})

describe('renderRecapEmail', () => {
  const recap = buildWeeklyRecap({ rows: [spend('2026-12-01', 50, 'Dining <script>')], today: TODAY })
  const email = renderRecapEmail(recap, { appUrl: 'https://app.test', unsubscribeUrl: 'https://app.test/u?x=1', settingsUrl: 'https://app.test/settings' })

  it('has a clear subject, an unsubscribe link and a plain-text version', () => {
    expect(email.subject).toBe('Your Stride week: $50.00 spent (Nov 29 – Dec 5)')
    expect(email.html).toContain('https://app.test/u?x=1')
    expect(email.text).toContain('Unsubscribe: https://app.test/u?x=1')
  })
  it('escapes text so data can never inject HTML', () => {
    expect(email.html).not.toContain('<script>')
    expect(email.html).toContain('Dining &lt;script&gt;')
  })
  it('marks test emails', () => {
    const t = renderRecapEmail(recap, { appUrl: 'a', unsubscribeUrl: 'b', settingsUrl: 'c', isTest: true })
    expect(t.subject.startsWith('[Test] ')).toBe(true)
  })
})
