// api/plaid/_product-import.js
// Imports the two optional, separately billed Plaid products into the app:
//   - Investments → `investments` table (Investments page)
//   - Liabilities → `debts` table       (Loans & Debts page)
//
// Runs only for items whose plaid_items.products include that product, i.e.
// after the user pressed "Connect brokerage" / "Connect loans". Called from:
//   - enroll.js   once, right after the user connects the product
//   - webhook.js  on Plaid's HOLDINGS / DEFAULT_UPDATE and
//                 LIABILITIES / DEFAULT_UPDATE webhooks
// There is no manual refresh button, same as transactions.
//
// The mapping helpers are pure (no Supabase, no Plaid) so they can be tested.
import { getHoldings, getLiabilities } from './_plaid-client.js'

export const hasProduct = (item, product) =>
  Array.isArray(item?.products) && item.products.includes(product)

// ── Investments ──────────────────────────────────────────────────────────────
// Plaid security.type → the app's holding types (see EMPTY in
// src/pages/Investments.jsx). Plaid gives no face value / coupon for bonds, and
// the app's 'Bond' type is built around those, so fixed-income holdings are
// stored like a fund (units × price), which keeps value and gain/loss right.
const SECURITY_TYPE_MAP = {
  equity: 'Stock',
  etf: 'ETF',
  'mutual fund': 'Mutual Fund',
  'fixed income': 'Mutual Fund',
  cryptocurrency: 'Crypto',
}

// Plaid's sector names (e.g. "Electronic Technology") → the app's sectors.
export function mapSector(plaidSector, appType) {
  if (appType === 'Crypto') return 'Crypto'
  const s = (plaidSector || '').toLowerCase()
  if (!s) return 'Other'
  if (s.includes('financ')) return 'Finance'
  if (s.includes('health')) return 'Healthcare' // before "technology": "Health Technology"
  if (s.includes('technology')) return 'Technology'
  if (s.includes('energy') || s.includes('mineral')) return 'Energy'
  if (s.includes('communication')) return 'Communication'
  if (s.includes('consumer') || s.includes('retail')) return 'Consumer'
  if (s.includes('industrial') || s.includes('manufactur') || s.includes('transportation')) return 'Industrials'
  return 'Other'
}

// One holding = one security in one account, so the key is both ids.
export const holdingKey = h => `${h.account_id}:${h.security_id}`

// /investments/holdings/get response → rows for the `investments` table.
// Cash (money-market sweep) is skipped: it's not something you "hold" in the
// app's sense and would show up as a fake $1 "stock".
export function mapHoldings({ holdings = [], securities = [] }, { userId, itemId }) {
  const secById = Object.fromEntries(securities.map(s => [s.security_id, s]))
  const rows = []
  for (const h of holdings) {
    const sec = secById[h.security_id] || {}
    if (sec.type === 'cash' || sec.is_cash_equivalent) continue
    const shares = Number(h.quantity) || 0
    if (shares <= 0) continue
    const type = SECURITY_TYPE_MAP[sec.type] || 'Stock'
    const price = Number(h.institution_price) || Number(sec.close_price) || 0
    // cost_basis is the TOTAL cost of the position (may be null)
    const avgCost = h.cost_basis != null && shares > 0 ? Number(h.cost_basis) / shares : price
    rows.push({
      user_id: userId,
      plaid_item_id: itemId,
      plaid_holding_id: holdingKey(h),
      symbol: (sec.ticker_symbol || '').toUpperCase(),
      name: sec.name || sec.ticker_symbol || 'Holding',
      type,
      sector: mapSector(sec.sector, type),
      shares: round(shares, 4),
      avg_cost: round(avgCost, 4),
      current_price: round(price, 4),
      portfolio_pct: 0,
    })
  }
  return rows
}

export async function importHoldings(supabase, item) {
  if (!hasProduct(item, 'investments')) return { holdings: 0, skipped: true }
  const data = await getHoldings(item.access_token)
  const rows = mapHoldings(data, { userId: item.user_id, itemId: item.id })

  if (rows.length > 0) {
    const { error } = await supabase
      .from('investments')
      .upsert(rows, { onConflict: 'user_id,plaid_holding_id' })
    if (error) throw new Error(`Holdings upsert failed: ${error.message}`)
  }

  // Positions that are gone at the brokerage (sold) are removed here too.
  const { data: existing } = await supabase
    .from('investments')
    .select('id, plaid_holding_id')
    .eq('user_id', item.user_id)
    .eq('plaid_item_id', item.id)
  const keep = new Set(rows.map(r => r.plaid_holding_id))
  const stale = (existing || []).filter(r => r.plaid_holding_id && !keep.has(r.plaid_holding_id)).map(r => r.id)
  if (stale.length > 0) {
    await supabase.from('investments').delete().in('id', stale).eq('user_id', item.user_id)
  }

  console.log(`[plaid:import] item ${item.id}: ${rows.length} holdings imported, ${stale.length} removed`)
  return { holdings: rows.length, removed: stale.length, skipped: false }
}

// ── Liabilities ──────────────────────────────────────────────────────────────
const STUDENT_STATUS_MAP = {
  repayment: 'repayment',
  'in school': 'in_school',
  'in grace': 'grace',
  deferment: 'deferment',
  forbearance: 'forbearance',
  'charged off': 'default',
  claim: 'default',
}

const REPAYMENT_PLAN_MAP = {
  standard: 'standard',
  graduated: 'graduated',
  'extended standard': 'extended',
  'extended graduated': 'extended',
  'income-based repayment': 'ibr',
  'pay as you earn': 'paye',
  'income-contingent repayment': 'icr',
  'revised pay as you earn': 'save',
  'saving on a valuable education': 'save',
}

export function studentLoanType(loanName) {
  const n = (loanName || '').toLowerCase()
  if (n.includes('unsubsidized')) return 'federal_unsubsidized'
  if (n.includes('subsidized')) return 'federal_subsidized'
  if (n.includes('consolidat')) return 'federal_consolidation'
  if (n.includes('perkins')) return 'perkins'
  if (n.includes('grad plus')) return 'grad_plus'
  if (n.includes('plus')) return 'federal_plus'
  return null
}

const dayOf = date => {
  const d = date ? Number(String(date).slice(8, 10)) : NaN
  return d >= 1 && d <= 31 ? d : null
}

const termMonths = loanTerm => {
  const m = String(loanTerm || '').match(/(\d+)\s*year/i)
  return m ? Number(m[1]) * 12 : null
}

const num = v => (v == null || v === '' ? null : Number(v))
const round = (v, places = 2) => Math.round(v * 10 ** places) / 10 ** places

// Drops undefined/null values so an update never blanks a field the bank
// didn't send (or one the user filled in by hand).
const compact = obj => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null))

// /liabilities/get response → debt records. Each comes back as
//   { plaidAccountId, fresh, onInsert }
// `fresh` is what the bank knows and is refreshed on every import; `onInsert`
// (name, kind…) is only written the first time so the user can rename etc.
export function mapLiabilities({ accounts = [], liabilities = {} }, { lender } = {}) {
  const accById = Object.fromEntries(accounts.map(a => [a.account_id, a]))
  const balanceOf = id => Math.abs(Number(accById[id]?.balances?.current) || 0)
  const out = []

  for (const c of liabilities.credit || []) {
    const acc = accById[c.account_id] || {}
    const purchase = (c.aprs || []).find(a => a.apr_type === 'purchase_apr') || (c.aprs || [])[0]
    out.push({
      plaidAccountId: c.account_id,
      fresh: compact({
        balance: balanceOf(c.account_id),
        apr: num(purchase?.apr_percentage),
        minimum_payment: num(c.minimum_payment_amount),
        due_day: dayOf(c.next_payment_due_date),
        credit_limit: num(acc.balances?.limit),
      }),
      onInsert: compact({ kind: 'credit_card', name: acc.name || 'Credit card', lender }),
    })
  }

  for (const s of liabilities.student || []) {
    const acc = accById[s.account_id] || {}
    const status = s.loan_status?.type
    out.push({
      plaidAccountId: s.account_id,
      fresh: compact({
        balance: balanceOf(s.account_id),
        apr: num(s.interest_rate_percentage),
        minimum_payment: num(s.minimum_payment_amount),
        due_day: dayOf(s.next_payment_due_date),
        loan_status: STUDENT_STATUS_MAP[status],
        qualifying_payments: num(s.pslf_status?.payments_made),
        paid_off: status === 'paid in full' ? true : undefined,
      }),
      onInsert: compact({
        kind: 'student_loan',
        name: s.loan_name || acc.name || 'Student loan',
        lender,
        original_balance: num(s.origination_principal_amount),
        start_date: s.origination_date || null,
        loan_type: studentLoanType(s.loan_name),
        repayment_plan: REPAYMENT_PLAN_MAP[s.repayment_plan?.type],
      }),
    })
  }

  for (const m of liabilities.mortgage || []) {
    const acc = accById[m.account_id] || {}
    out.push({
      plaidAccountId: m.account_id,
      fresh: compact({
        balance: balanceOf(m.account_id),
        apr: num(m.interest_rate?.percentage),
        minimum_payment: num(m.next_monthly_payment),
        due_day: dayOf(m.next_payment_due_date),
      }),
      onInsert: compact({
        kind: 'mortgage',
        name: acc.name || 'Mortgage',
        lender,
        original_balance: num(m.origination_principal_amount),
        start_date: m.origination_date || null,
        term_months: termMonths(m.loan_term),
      }),
    })
  }
  return out
}

export async function importLiabilities(supabase, item) {
  if (!hasProduct(item, 'liabilities')) return { debts: 0, skipped: true }
  const data = await getLiabilities(item.access_token)
  const records = mapLiabilities(data, { lender: item.institution_name || null })
  if (records.length === 0) return { debts: 0, added: 0, skipped: false }

  const ids = records.map(r => r.plaidAccountId)

  // Credit cards whose bank account is already in the app (from the
  // Transactions connection) get linked to it, so the balance stays in step.
  const { data: linkedAccounts } = await supabase
    .from('accounts')
    .select('id, plaid_account_id')
    .eq('user_id', item.user_id)
    .in('plaid_account_id', ids)
  const appAccountId = Object.fromEntries((linkedAccounts || []).map(a => [a.plaid_account_id, a.id]))

  const { data: existingDebts } = await supabase
    .from('debts')
    .select('id, plaid_account_id, account_id')
    .eq('user_id', item.user_id)
  const byPlaidId = Object.fromEntries((existingDebts || []).filter(d => d.plaid_account_id).map(d => [d.plaid_account_id, d]))
  // A debt the user typed in by hand and linked to the same card account
  const manualByAccount = Object.fromEntries((existingDebts || []).filter(d => !d.plaid_account_id && d.account_id).map(d => [d.account_id, d]))

  let added = 0
  for (const r of records) {
    const accountId = appAccountId[r.plaidAccountId] || null
    const existing = byPlaidId[r.plaidAccountId] || (accountId && manualByAccount[accountId])
    const link = { plaid_item_id: item.id, plaid_account_id: r.plaidAccountId, ...(accountId ? { account_id: accountId } : {}) }

    if (existing) {
      const { error } = await supabase.from('debts')
        .update({ ...r.fresh, ...link, updated_at: new Date().toISOString() })
        .eq('id', existing.id).eq('user_id', item.user_id)
      if (error) throw new Error(`Debt update failed: ${error.message}`)
    } else {
      const { error } = await supabase.from('debts')
        .insert({ user_id: item.user_id, ...r.onInsert, ...r.fresh, ...link })
      if (error) throw new Error(`Debt insert failed: ${error.message}`)
      added++
    }
  }

  console.log(`[plaid:import] item ${item.id}: ${records.length} debts imported (${added} new)`)
  return { debts: records.length, added, skipped: false }
}

// Runs the import for one product. Used by enroll.js.
export function importProduct(supabase, item, product) {
  if (product === 'investments') return importHoldings(supabase, item)
  if (product === 'liabilities') return importLiabilities(supabase, item)
  throw new Error(`Unknown Plaid product: ${product}`)
}
