// src/lib/safeToSpend.js
// "Safe to Spend": how much is left for everyday spending this month after the money
// that's already spoken for. Same idea as PocketGuard's "In My Pocket" / Simplifi's
// Spending Plan:
//
//   expected income this month
//   − already spent this month
//   − bills & subscriptions still due before month-end
//   − debt minimum payments still due before month-end
//   − this month's share of savings goals
//   = safe to spend   (÷ days left = per-day allowance)
import { detectBankIncomeFrequencies } from './incomeFrequency'

const num = v => Number(v) || 0
const PER_MONTH = { weekly: 52 / 12, biweekly: 26 / 12, monthly: 1 }
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Expected monthly income from recurring manual entries + regular bank deposits.
export function expectedMonthlyIncome(manualIncome = [], bankIncome = []) {
  const manual = manualIncome
    .filter(i => i.frequency && PER_MONTH[i.frequency])
    .reduce((s, i) => s + num(i.amount) * PER_MONTH[i.frequency], 0)
  const bank = detectBankIncomeFrequencies(bankIncome)
  const banked = bank.weekly * PER_MONTH.weekly + bank.biweekly * PER_MONTH.biweekly + bank.monthly
  return manual + banked
}

// Each upcoming charge date for a subscription between today and month-end.
function chargesBetween(sub, from, to) {
  if (!sub.next_billing_date) return []
  const dates = []
  let d = new Date(sub.next_billing_date + 'T12:00:00')
  // Roll an overdue date forward so a stale date doesn't hide this month's charge
  let guard = 0
  while (d < from && guard++ < 60) {
    if (sub.frequency === 'weekly') d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7, 12)
    else if (sub.frequency === 'yearly') d = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate(), 12)
    else d = new Date(d.getFullYear(), d.getMonth() + 1, d.getDate(), 12)
  }
  guard = 0
  while (d <= to && guard++ < 10) {
    dates.push(ymd(d))
    if (sub.frequency !== 'weekly') break
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7, 12)
  }
  return dates
}

export function computeSafeToSpend({
  today = new Date(),
  manualIncome = [], bankIncome = [], allIncome = [], allExpenses = [],
  trackedSubs = [], debts = [], debtPayments = [], goals = [],
  includeGoals = null, // true/false = the user's choice; null = decide automatically
}) {
  const monthKey = ymd(today).slice(0, 7)
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0)
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59)
  const daysInMonth = monthEnd.getDate()
  const daysLeft = daysInMonth - today.getDate() + 1

  const incomeSoFar = allIncome.filter(i => i.date?.slice(0, 7) === monthKey).reduce((s, i) => s + num(i.amount), 0)
  const expectedIncome = expectedMonthlyIncome(manualIncome, bankIncome)
  const income = Math.max(incomeSoFar, expectedIncome)
  const incomeStillComing = Math.max(0, income - incomeSoFar)

  const spent = allExpenses.filter(e => e.date?.slice(0, 7) === monthKey).reduce((s, e) => s + num(e.amount), 0)

  const bills = []
  trackedSubs.filter(s => s.status === 'active').forEach(s => {
    chargesBetween(s, start, monthEnd).forEach(date => bills.push({ name: s.name, amount: num(s.amount), date, type: 'bill' }))
  })

  const paidThisMonth = new Set(debtPayments.filter(p => p.paid_on?.slice(0, 7) === monthKey).map(p => p.debt_id))
  debts.filter(d => !d.paid_off && num(d.balance) > 0 && num(d.minimum_payment) > 0 && d.due_day && !paidThisMonth.has(d.id))
    .forEach(d => {
      const day = Math.min(num(d.due_day), daysInMonth)
      if (day >= today.getDate()) {
        bills.push({ name: `${d.name} minimum`, amount: Math.min(num(d.minimum_payment), num(d.balance)), date: `${monthKey}-${String(day).padStart(2, '0')}`, type: 'debt' })
      }
    })
  bills.sort((a, b) => a.date.localeCompare(b.date))
  const billsTotal = bills.filter(b => b.type === 'bill').reduce((s, b) => s + b.amount, 0)
  const debtTotal  = bills.filter(b => b.type === 'debt').reduce((s, b) => s + b.amount, 0)

  // A goal with a target date needs (remaining ÷ months left) set aside each month.
  const goalItems = goals.map(g => {
    const remaining = num(g.target_amount) - num(g.current_amount)
    if (remaining <= 0 || !g.target_date) return null
    const target = new Date(g.target_date + 'T12:00:00')
    const months = Math.max(1, (target.getFullYear() - today.getFullYear()) * 12 + (target.getMonth() - today.getMonth()) + 1)
    return { name: g.title, amount: remaining / months }
  }).filter(Boolean)
  const goalsTotal = goalItems.reduce((s, g) => s + g.amount, 0)

  // Goals are optional: one big goal (e.g. a house in 3 years) can need more per month
  // than the whole paycheck, which would make the headline number meaningless. Unless
  // the user chose, goals count only when they take at most half of what's left.
  const beforeGoals = income - spent - billsTotal - debtTotal
  const goalsAuto = goalsTotal > 0 && goalsTotal <= Math.max(0, beforeGoals) * 0.5
  const goalsIncluded = includeGoals == null ? goalsAuto : !!includeGoals
  const safe = beforeGoals - (goalsIncluded ? goalsTotal : 0)
  return {
    goalsIncluded, goalsTooBig: goalsTotal > Math.max(0, beforeGoals),
    hasIncome: income > 0,
    income, incomeSoFar, incomeStillComing, expectedIncome,
    spent, bills, billsTotal, debtTotal, goalItems, goalsTotal,
    safe,
    perDay: safe > 0 ? safe / daysLeft : 0,
    daysLeft, daysInMonth,
    // How far through the month vs. how far through the money — drives the gauge
    monthProgressPct: ((today.getDate() - 1) / daysInMonth) * 100,
    spentPct: income > 0 ? Math.min(100, (spent / income) * 100) : 0,
  }
}
