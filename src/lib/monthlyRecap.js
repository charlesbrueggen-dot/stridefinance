// src/lib/monthlyRecap.js
// Builds the "Your October in review" card: totals vs. the month before, top
// categories, the biggest mover, largest purchase, no-spend days, budgets kept,
// and a short list of wins / watch-outs. Pure — no data fetching here.
import { fmtCurrency as fmt } from './format'

const num = v => Number(v) || 0

export const prevMonthKey = key => {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(y, m - 2, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export const monthName = (key, opts = { month: 'long' }) => {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', opts)
}

const pctChange = (now, before) => (before > 0 ? ((now - before) / before) * 100 : null)

function byCategory(expenses) {
  const map = {}
  expenses.forEach(e => {
    const name = e.subcategory || e.category || 'Other'
    map[name] = (map[name] || 0) + num(e.amount)
  })
  return map
}

export function buildMonthlyRecap({ month, allIncome = [], allExpenses = [], budgets = [] }) {
  const prev = prevMonthKey(month)
  const inMonth = (rows, key) => rows.filter(r => r.date?.slice(0, 7) === key)

  const exp = inMonth(allExpenses, month)
  const inc = inMonth(allIncome, month)
  const prevExp = inMonth(allExpenses, prev)
  const prevInc = inMonth(allIncome, prev)

  const spent = exp.reduce((s, e) => s + num(e.amount), 0)
  const income = inc.reduce((s, i) => s + num(i.amount), 0)
  const prevSpent = prevExp.reduce((s, e) => s + num(e.amount), 0)
  const prevIncome = prevInc.reduce((s, i) => s + num(i.amount), 0)
  const net = income - spent
  const savingsRate = income > 0 ? Math.round((net / income) * 100) : null

  const cats = byCategory(exp)
  const prevCats = byCategory(prevExp)
  const topCategories = Object.entries(cats)
    .sort((a, b) => b[1] - a[1]).slice(0, 4)
    .map(([name, amount]) => ({ name, amount, pct: spent > 0 ? (amount / spent) * 100 : 0 }))

  // Biggest move up and down among categories with meaningful spend
  const movers = Array.from(new Set([...Object.keys(cats), ...Object.keys(prevCats)]))
    .map(name => ({ name, now: cats[name] || 0, before: prevCats[name] || 0 }))
    .filter(m => Math.max(m.now, m.before) >= 25)
    .map(m => ({ ...m, change: m.now - m.before }))
  const biggestIncrease = movers.filter(m => m.change > 0).sort((a, b) => b.change - a.change)[0] || null
  const biggestDecrease = movers.filter(m => m.change < 0).sort((a, b) => a.change - b.change)[0] || null

  const largest = [...exp].sort((a, b) => num(b.amount) - num(a.amount))[0] || null

  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(y, m, 0).getDate()
  const spendDays = new Set(exp.map(e => e.date.slice(0, 10)))
  const noSpendDays = exp.length ? daysInMonth - spendDays.size : 0

  // Budgets kept: compares each budget's limit to the month's spend in that category
  const spentByKey = {}
  exp.forEach(e => {
    const k = `${e.category}|${e.subcategory || 'Other'}`
    spentByKey[k] = (spentByKey[k] || 0) + num(e.amount)
  })
  const budgetResults = budgets.map(b => ({
    name: b.subcategory, limit: num(b.monthly_limit),
    spent: spentByKey[`${b.category}|${b.subcategory}`] || 0,
  }))
  const budgetsKept = budgetResults.filter(b => b.spent <= b.limit).length

  const highlights = []
  const spentChange = pctChange(spent, prevSpent)
  if (spentChange != null && spentChange <= -5) highlights.push({ tone: 'positive', text: `You spent ${Math.abs(Math.round(spentChange))}% less than ${monthName(prev)}.` })
  if (spentChange != null && spentChange >= 10) highlights.push({ tone: 'warning', text: `Spending was up ${Math.round(spentChange)}% from ${monthName(prev)}.` })
  if (savingsRate != null && savingsRate >= 20) highlights.push({ tone: 'positive', text: `You saved ${savingsRate}% of your income — above the 20% rule of thumb.` })
  if (savingsRate != null && savingsRate < 0) highlights.push({ tone: 'negative', text: `You spent ${fmt(Math.abs(net))} more than you earned.` })
  if (biggestDecrease && Math.abs(biggestDecrease.change) >= 25) highlights.push({ tone: 'positive', text: `${biggestDecrease.name} dropped by ${fmt(Math.abs(biggestDecrease.change))}.` })
  if (biggestIncrease && biggestIncrease.change >= 25) highlights.push({ tone: 'warning', text: `${biggestIncrease.name} rose by ${fmt(biggestIncrease.change)}.` })
  if (budgets.length) {
    highlights.push({
      tone: budgetsKept === budgets.length ? 'positive' : 'info',
      text: budgetsKept === budgets.length
        ? `You stayed within all ${budgets.length} budget${budgets.length !== 1 ? 's' : ''}.`
        : `You stayed within ${budgetsKept} of ${budgets.length} budgets.`,
    })
  }
  if (noSpendDays >= 5) highlights.push({ tone: 'positive', text: `${noSpendDays} no-spend days.` })

  return {
    month, prev,
    hasData: exp.length > 0 || inc.length > 0,
    spent, income, net, savingsRate,
    prevSpent, prevIncome,
    spentChangePct: spentChange,
    incomeChangePct: pctChange(income, prevIncome),
    topCategories, biggestIncrease, biggestDecrease,
    largestPurchase: largest ? { description: largest.description || largest.subcategory || largest.category || 'Purchase', amount: num(largest.amount), date: largest.date } : null,
    txnCount: exp.length,
    dailyAverage: spent / daysInMonth,
    noSpendDays,
    budgetsKept, budgetsTotal: budgets.length,
    highlights,
  }
}
