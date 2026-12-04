import { describe, it, expect } from 'vitest'
import { buildTxnDetails, formatFullDate, hasValue } from './txnDetails'

describe('formatFullDate', () => {
  it('formats a date-only string as a local date (no off-by-one)', () => {
    expect(formatFullDate('2026-12-03')).toBe('Thursday, Dec 3, 2026')
  })
  it('returns null for empty/garbage input', () => {
    expect(formatFullDate(null)).toBeNull()
    expect(formatFullDate('')).toBeNull()
    expect(formatFullDate('not a date')).toBeNull()
  })
})

describe('hasValue', () => {
  it('rejects null-ish and blank values', () => {
    for (const v of [null, undefined, '', '   ', 'null', 'undefined']) expect(hasValue(v)).toBe(false)
    expect(hasValue('x')).toBe(true)
    expect(hasValue(0)).toBe(true)
  })
})

describe('buildTxnDetails', () => {
  it('lists the useful fields of an imported expense', () => {
    const rows = buildTxnDetails({
      kind: 'expense', date: '2026-12-03', category: 'Wants', subcategory: 'Dining',
      merchant: 'Chipotle', description: 'CHIPOTLE 1234 AUSTIN TX', status: 'pending',
      source_type: 'csv_import', notes: 'Team lunch', accounts: { name: 'Chase Checking' },
    }, { title: 'CHIPOTLE 1234 AUSTIN TX', amountText: '-$14.20', amountColor: 'red' })
    const map = Object.fromEntries(rows.map(r => [r.label, r.value]))
    expect(map).toMatchObject({
      Amount: '-$14.20', Date: 'Thursday, Dec 3, 2026', Type: 'Expense',
      Category: 'Wants › Dining', Account: 'Chase Checking', Merchant: 'Chipotle',
      Status: 'Pending', Source: 'Imported from file', Notes: 'Team lunch',
    })
    expect(rows.find(r => r.label === 'Amount').color).toBe('red')
  })

  it('hides empty fields and a merchant identical to the title', () => {
    const rows = buildTxnDetails({
      kind: 'income', date: '2026-11-01', source: 'Salary', merchant: 'ACME', notes: null,
      label: '', card_last4: undefined,
    }, { title: 'acme' })
    const labels = rows.map(r => r.label)
    expect(labels).toEqual(['Date', 'Type', 'Category'])
    for (const r of rows) {
      expect(r.value).not.toMatch(/undefined|null/)
      expect(r.value.trim()).not.toBe('')
    }
  })
})
