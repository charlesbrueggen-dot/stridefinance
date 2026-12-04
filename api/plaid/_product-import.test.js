import { describe, it, expect, vi } from 'vitest'
import { mapHoldings, mapLiabilities, mapSector, studentLoanType, importHoldings, importLiabilities, hasProduct } from './_product-import.js'
import { mockHoldings, mockLiabilities } from './_mock-data.js'

describe('mapHoldings', () => {
  const rows = mapHoldings(mockHoldings(), { userId: 'u1', itemId: 'i1' })

  it('skips cash and maps security types', () => {
    expect(rows.map(r => r.symbol)).toEqual(['VTI', 'AAPL', 'MSFT', 'VFIAX'])
    expect(rows.map(r => r.type)).toEqual(['ETF', 'Stock', 'Stock', 'Mutual Fund'])
  })

  it('turns total cost basis into a per-share cost', () => {
    const vti = rows.find(r => r.symbol === 'VTI')
    expect(vti.shares).toBe(40)
    expect(vti.avg_cost).toBeCloseTo(235.5, 4)
    expect(vti.current_price).toBe(289.42)
    expect(vti.plaid_holding_id).toBe('plaid_mock_brokerage01:sec_mock_vti')
    expect(vti.plaid_item_id).toBe('i1')
  })

  it('maps Plaid sectors to app sectors', () => {
    expect(rows.find(r => r.symbol === 'AAPL').sector).toBe('Technology')
    expect(mapSector('Health Technology', 'Stock')).toBe('Healthcare')
    expect(mapSector('Finance', 'Stock')).toBe('Finance')
    expect(mapSector(null, 'Crypto')).toBe('Crypto')
    expect(mapSector(undefined, 'ETF')).toBe('Other')
  })
})

describe('mapLiabilities', () => {
  const recs = mapLiabilities(mockLiabilities(), { lender: 'Chase' })
  const by = id => recs.find(r => r.plaidAccountId === id)

  it('maps a credit card with its purchase APR and limit', () => {
    const card = by('plaid_mock_credit01')
    expect(card.onInsert).toMatchObject({ kind: 'credit_card', name: 'Chase Freedom Unlimited', lender: 'Chase' })
    expect(card.fresh).toMatchObject({ balance: 486.29, apr: 24.99, minimum_payment: 35, credit_limit: 5000 })
    expect(card.fresh.due_day).toBeGreaterThanOrEqual(1)
  })

  it('maps a federal student loan', () => {
    const loan = by('plaid_mock_student01')
    expect(loan.onInsert).toMatchObject({
      kind: 'student_loan', loan_type: 'federal_unsubsidized', repayment_plan: 'standard',
      original_balance: 27000, start_date: '2019-08-15',
    })
    expect(loan.fresh).toMatchObject({ apr: 5.5, minimum_payment: 212.6, loan_status: 'repayment', qualifying_payments: 26 })
  })

  it('maps a mortgage with its term in months', () => {
    const m = by('plaid_mock_mortgage01')
    expect(m.onInsert).toMatchObject({ kind: 'mortgage', term_months: 360, original_balance: 250000 })
    expect(m.fresh).toMatchObject({ apr: 6.125, minimum_payment: 1823.45 })
  })

  it('never sends null fields that would blank user data', () => {
    for (const r of recs) {
      for (const v of [...Object.values(r.fresh), ...Object.values(r.onInsert)]) expect(v).not.toBeNull()
    }
  })

  it('guesses student loan types from the loan name', () => {
    expect(studentLoanType('Direct Subsidized Loan')).toBe('federal_subsidized')
    expect(studentLoanType('Direct Consolidation Loan')).toBe('federal_consolidation')
    expect(studentLoanType('Grad PLUS')).toBe('grad_plus')
    expect(studentLoanType('Sallie Mae Smart Option')).toBeNull()
  })
})

describe('imports only run for products the user added', () => {
  it('does nothing (no Plaid call) without the product', async () => {
    const supabase = { from: vi.fn() }
    const item = { id: 'i1', user_id: 'u1', products: ['transactions'] }
    expect(hasProduct(item, 'investments')).toBe(false)
    expect(await importHoldings(supabase, item)).toMatchObject({ skipped: true })
    expect(await importLiabilities(supabase, item)).toMatchObject({ skipped: true })
    expect(supabase.from).not.toHaveBeenCalled()
  })
})
