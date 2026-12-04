// src/lib/debtPayoff.js
// Pure math for the Loans & Debts page: per-debt payoff timelines, credit-card
// minimum-payment traps, and the multi-debt Avalanche/Snowball payoff plan.
// All amounts are dollars; APRs are percents (e.g. 24.99). Simulation runs month by
// month: interest accrues on the opening balance, then payments come off.

export const MAX_MONTHS = 600 // 50 years — anything longer is reported as "never"

export const DEBT_KINDS = {
  credit_card:   { label: 'Credit Card',   plural: 'Credit Cards' },
  student_loan:  { label: 'Student Loan',  plural: 'Student Loans' },
  auto_loan:     { label: 'Auto Loan',     plural: 'Auto Loans' },
  mortgage:      { label: 'Mortgage',      plural: 'Mortgages' },
  personal_loan: { label: 'Personal Loan', plural: 'Personal Loans' },
  medical:       { label: 'Medical Debt',  plural: 'Medical Debt' },
  other:         { label: 'Other Debt',    plural: 'Other Debt' },
}

// Loans & Debts is free for credit cards, personal loans, medical and other
// debt. The bigger loans — and their extra tools (forgiveness tracking,
// amortization) — plus importing loans from the bank (Plaid) are Pro.
export const PRO_DEBT_KINDS = ['student_loan', 'mortgage', 'auto_loan']
export const isProDebtKind = kind => PRO_DEBT_KINDS.includes(kind)
export const BIG_LOANS_FEATURE = 'Student loans, mortgages & auto loans'

export const STUDENT_LOAN_TYPES = [
  { value: 'federal_subsidized',   label: 'Federal Direct Subsidized' },
  { value: 'federal_unsubsidized', label: 'Federal Direct Unsubsidized' },
  { value: 'federal_plus',         label: 'Federal Parent PLUS' },
  { value: 'grad_plus',            label: 'Federal Grad PLUS' },
  { value: 'federal_consolidation', label: 'Federal Direct Consolidation' },
  { value: 'perkins',              label: 'Federal Perkins' },
  { value: 'private',              label: 'Private loan' },
]

export const REPAYMENT_PLANS = [
  { value: 'standard',   label: 'Standard (10-year)' },
  { value: 'graduated',  label: 'Graduated' },
  { value: 'extended',   label: 'Extended (up to 25-year)' },
  { value: 'rap',        label: 'Repayment Assistance Plan (RAP)' },
  { value: 'ibr',        label: 'Income-Based (IBR)' },
  { value: 'paye',       label: 'Pay As You Earn (PAYE)' },
  { value: 'icr',        label: 'Income-Contingent (ICR)' },
  { value: 'save',       label: 'SAVE (discontinued)' },
  { value: 'private',    label: 'Private lender plan' },
]

export const LOAN_STATUSES = [
  { value: 'repayment',   label: 'In repayment' },
  { value: 'in_school',   label: 'In school' },
  { value: 'grace',       label: 'Grace period' },
  { value: 'deferment',   label: 'Deferment' },
  { value: 'forbearance', label: 'Forbearance' },
  { value: 'default',     label: 'In default' },
]

export const FORGIVENESS_PROGRAMS = [
  { value: 'none',    label: 'None',                                    target: 0 },
  { value: 'pslf',    label: 'Public Service Loan Forgiveness (PSLF)',  target: 120 },
  { value: 'idr',     label: 'Income-driven plan forgiveness',          target: 240 },
  { value: 'teacher', label: 'Teacher Loan Forgiveness',                target: 60 },
]

export const forgivenessTarget = program =>
  FORGIVENESS_PROGRAMS.find(p => p.value === program)?.target || 0

const num = v => Number(v) || 0

// Interest rate that applies in a given simulated month (0-based, counted from `start`).
// A credit card's 0% (or low) intro APR applies until its promo end date.
export function aprForMonth(debt, monthIndex, start = new Date()) {
  if (debt.promo_apr != null && debt.promo_apr !== '' && debt.promo_end_date) {
    const d = new Date(start.getFullYear(), start.getMonth() + monthIndex, 1)
    if (d < new Date(debt.promo_end_date + 'T12:00:00')) return num(debt.promo_apr)
  }
  return num(debt.apr)
}

// The required monthly payment. Card issuers usually charge 1% of the balance plus
// that month's interest, with a floor around $25-$35; if the user hasn't entered one,
// use that rule of thumb so the math never stalls at $0.
export function minPaymentOf(debt) {
  const stored = num(debt.minimum_payment)
  if (stored > 0) return stored
  const bal = num(debt.balance)
  if (bal <= 0) return 0
  if (debt.kind === 'credit_card') {
    return Math.min(bal, Math.max(25, bal * 0.01 + bal * num(debt.apr) / 100 / 12))
  }
  return Math.min(bal, Math.max(25, bal * 0.02))
}

export const monthlyInterest = (balance, apr) => num(balance) * num(apr) / 100 / 12
export const dailyInterest = (balance, apr) => num(balance) * num(apr) / 100 / 365

// Payoff timeline for a single debt at a fixed monthly payment.
// Returns { months, totalInterest, totalPaid, schedule, neverPaysOff }.
export function payoffSingle(debt, payment, { start = new Date(), oneTime = 0 } = {}) {
  let balance = Math.max(0, num(debt.balance) - num(oneTime))
  const schedule = [{ month: 0, balance, interest: 0, principal: 0 }]
  let totalInterest = 0
  let totalPaid = num(oneTime)
  let month = 0
  const pay = num(payment)

  while (balance > 0.005 && month < MAX_MONTHS) {
    const interest = monthlyInterest(balance, aprForMonth(debt, month, start))
    const due = balance + interest
    const paid = Math.min(pay, due)
    if (paid <= interest && interest > 0 && month > 24) {
      // Payment doesn't even cover interest outside any promo — balance grows forever.
      return { months: null, totalInterest: null, totalPaid: null, schedule, neverPaysOff: true }
    }
    balance = due - paid
    totalInterest += interest
    totalPaid += paid
    month++
    schedule.push({ month, balance, interest, principal: paid - interest })
  }
  if (balance > 0.005) return { months: null, totalInterest: null, totalPaid: null, schedule, neverPaysOff: true }
  return { months: month, totalInterest, totalPaid, schedule, neverPaysOff: false }
}

// Monthly payment that clears `balance` in exactly `months` months at `apr` (standard
// amortization). Used for "pay off by date" and "clear before promo ends" targets.
export function paymentForMonths(balance, apr, months) {
  const b = num(balance), n = Math.max(1, Math.round(num(months)))
  const r = num(apr) / 100 / 12
  if (b <= 0) return 0
  if (r === 0) return b / n
  return (b * r) / (1 - Math.pow(1 + r, -n))
}

export function monthsBetween(from, to) {
  return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth())
}

export function addMonthsTo(date, months) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1)
}

export const monthYearLabel = date =>
  date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })

// Orders debts for a strategy.
//  avalanche — highest APR first (saves the most interest)
//  snowball  — smallest balance first (fastest early wins)
//  custom    — the order of `customOrder` (array of ids)
export function orderDebts(debts, strategy, customOrder = []) {
  const list = [...debts]
  if (strategy === 'snowball') {
    return list.sort((a, b) => num(a.balance) - num(b.balance) || num(b.apr) - num(a.apr))
  }
  if (strategy === 'custom' && customOrder.length) {
    const pos = id => { const i = customOrder.indexOf(id); return i === -1 ? 1e9 : i }
    return list.sort((a, b) => pos(a.id) - pos(b.id))
  }
  return list.sort((a, b) => num(b.apr) - num(a.apr) || num(a.balance) - num(b.balance))
}

// Multi-debt payoff simulation.
//  extra    — dollars per month on top of all minimums
//  rollover — when a debt is paid off, its minimum rolls into the next target
//             (true for Avalanche/Snowball; false gives the "minimums only" baseline)
// Returns { months, totalInterest, debtFree, perDebt, series, neverPaysOff, order }.
export function simulatePlan(debts, { extra = 0, strategy = 'avalanche', customOrder = [], rollover = true, start = new Date() } = {}) {
  const active = debts.filter(d => num(d.balance) > 0)
  const order = orderDebts(active, strategy, customOrder).map(d => d.id)
  const state = Object.fromEntries(active.map(d => [d.id, { debt: d, balance: num(d.balance), min: minPaymentOf(d), interest: 0, paidOffMonth: null }]))
  const totalMins = active.reduce((s, d) => s + minPaymentOf(d), 0)
  const budget = totalMins + num(extra)

  const series = [{ month: 0, total: active.reduce((s, d) => s + num(d.balance), 0) }]
  let month = 0
  let totalInterest = 0

  const remaining = () => order.filter(id => state[id].balance > 0.005)

  while (remaining().length && month < MAX_MONTHS) {
    // 1) interest accrues
    for (const id of remaining()) {
      const s = state[id]
      const i = monthlyInterest(s.balance, aprForMonth(s.debt, month, start))
      s.balance += i
      s.interest += i
      totalInterest += i
    }
    // 2) minimums
    let pool = rollover ? budget : num(extra) + remaining().reduce((sum, id) => sum + state[id].min, 0)
    for (const id of remaining()) {
      const s = state[id]
      const p = Math.min(s.min, s.balance, pool)
      s.balance -= p
      pool -= p
    }
    // 3) everything left goes to the targets in priority order
    for (const id of order) {
      if (pool <= 0.005) break
      const s = state[id]
      if (s.balance <= 0.005) continue
      const p = Math.min(s.balance, pool)
      s.balance -= p
      pool -= p
    }
    month++
    for (const id of order) {
      const s = state[id]
      if (s.balance <= 0.005 && s.paidOffMonth == null) { s.balance = 0; s.paidOffMonth = month }
    }
    const total = order.reduce((sum, id) => sum + state[id].balance, 0)
    series.push({ month, total })
    // A balance that only ever grows (payments below interest) will never finish.
    if (month > 36 && total > series[month - 12].total + 0.01) {
      return { months: null, totalInterest: null, debtFree: null, perDebt: state, series, neverPaysOff: true, order }
    }
  }

  const neverPaysOff = remaining().length > 0
  const perDebt = Object.fromEntries(order.map(id => [id, {
    paidOffMonth: state[id].paidOffMonth,
    paidOffDate: state[id].paidOffMonth != null ? addMonthsTo(start, state[id].paidOffMonth) : null,
    interest: state[id].interest,
  }]))
  return {
    months: neverPaysOff ? null : month,
    totalInterest: neverPaysOff ? null : totalInterest,
    debtFree: neverPaysOff ? null : addMonthsTo(start, month),
    perDebt, series, neverPaysOff, order, monthlyBudget: budget,
  }
}

// Credit utilization (balance ÷ limit) — the second-biggest factor in a credit score.
// Under 30% is the usual guidance; under 10% is ideal.
export function utilization(balance, limit) {
  const l = num(limit)
  if (l <= 0) return null
  return (num(balance) / l) * 100
}

export function utilizationTone(pct) {
  if (pct == null) return 'muted'
  if (pct < 10) return 'positive'
  if (pct < 30) return 'info'
  if (pct < 50) return 'warning'
  return 'negative'
}
