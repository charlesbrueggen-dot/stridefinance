// src/lib/aiCoach.js
// Shared by the AI Coach page (src/pages/AICoach.jsx) and its server
// endpoint (api/chat.js).
//
// To keep each AI message cheap, the coach never sees raw transaction lists —
// only a compact summary: this month's totals by category, account balances,
// goals and debts. buildCoachSummary() makes that summary in the browser;
// buildCoachSystemPrompt() turns it into the prompt on the server, re-capping
// every list so the size can't grow no matter what the browser sends.

export const AI_MONTHLY_MESSAGE_LIMIT = 50
export const COACH_MODEL = 'claude-haiku-5-5'

const MAX_ROWS = { categories: 15, incomeSources: 8, accounts: 15, goals: 10, debts: 10 }

const money = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n) || 0)
const text = (s, max = 60) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const num = n => Math.round((Number(n) || 0) * 100) / 100

// rows: [{ amount, key }] → [[key, total]] sorted largest first
function totalsBy(rows, keyOf) {
  const map = {}
  for (const r of rows) {
    const k = keyOf(r) || 'Other'
    map[k] = (map[k] || 0) + (parseFloat(r.amount) || 0)
  }
  return Object.entries(map).map(([k, v]) => [k, num(v)]).sort((a, b) => b[1] - a[1])
}

// Browser side. income/expenses: merged manual + bank rows ({ amount, date,
// category, subcategory, source }); accounts/goals/debts: table rows.
export function buildCoachSummary({ income, expenses, accounts, goals, debts, iouCount, savingsRate, debtLabel, minPaymentOf, now = new Date() }) {
  const month = now.toISOString().slice(0, 7)
  const inMonth = r => r.date?.slice(0, 7) === month
  const monthIncome = income.filter(inMonth)
  const monthExpenses = expenses.filter(inMonth)
  return {
    month: now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    monthIncomeTotal: num(monthIncome.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0)),
    monthIncomeBySource: totalsBy(monthIncome, r => r.source).slice(0, MAX_ROWS.incomeSources),
    monthSpendingTotal: num(monthExpenses.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0)),
    monthSpendingByCategory: totalsBy(monthExpenses, r => (r.subcategory ? `${r.category} / ${r.subcategory}` : r.category))
      .slice(0, MAX_ROWS.categories),
    savingsRate: num(savingsRate),
    accounts: (accounts || []).slice(0, MAX_ROWS.accounts).map(a => ({ name: a.name, type: a.type, balance: num(a.balance) })),
    goals: (goals || []).slice(0, MAX_ROWS.goals).map(g => ({
      name: g.title || g.name, target: num(g.target_amount), saved: num(g.current_amount), by: g.target_date || null,
    })),
    debts: (debts || []).slice(0, MAX_ROWS.debts).map(d => ({
      name: d.name, kind: debtLabel(d.kind), balance: num(d.balance), apr: num(d.apr), minPayment: num(minPaymentOf(d)),
    })),
    iouCount: Number(iouCount) || 0,
  }
}

// Server side. Never trusts the shape or size of `s`.
export function buildCoachSystemPrompt(s = {}, today = new Date()) {
  const pairs = (list, max) => (Array.isArray(list) ? list : []).slice(0, max)
    .map(p => `${text(p?.[0])}: ${money(p?.[1])}`).join(', ') || 'None yet'
  const rows = (list, max, fmt) => (Array.isArray(list) ? list : []).slice(0, max).map(fmt).join('; ')

  const accounts = rows(s.accounts, MAX_ROWS.accounts, a => `${text(a?.name)} (${text(a?.type, 20)}): ${money(a?.balance)}`)
  const goals = rows(s.goals, MAX_ROWS.goals, g =>
    `${text(g?.name)} (target ${money(g?.target)}, saved ${money(g?.saved)}${g?.by ? `, by ${text(g.by, 10)}` : ''})`)
  const debts = rows(s.debts, MAX_ROWS.debts, d =>
    `${text(d?.name)} — ${text(d?.kind, 20)}, balance ${money(d?.balance)}, ${num(d?.apr)}% APR, minimum ${money(d?.minPayment)}/mo`)

  return `You are Stride Coach, a sharp and supportive personal finance coach built into the Stride Finance app. You have a warm but direct style — you don't sugarcoat, but you're always encouraging.

Today is ${today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}.

Here is a summary of the user's finances from their Stride dashboard (${text(s.month, 20) || 'this month'}):

THIS MONTH:
- Income: ${money(s.monthIncomeTotal)} — by source: ${pairs(s.monthIncomeBySource, MAX_ROWS.incomeSources)}
- Spending: ${money(s.monthSpendingTotal)} — by category: ${pairs(s.monthSpendingByCategory, MAX_ROWS.categories)}

SAVINGS RATE (avg. over the last 6 months): ${num(s.savingsRate)}%

ACCOUNT BALANCES: ${accounts || 'No accounts added yet'}

GOALS: ${goals || 'No goals set yet'}

DEBTS: ${debts || 'None recorded'}

PERSONAL IOUs: ${Number(s.iouCount) || 0} active (money lent to or borrowed from people)

Guidelines:
- Reference their ACTUAL numbers when giving advice — be specific, not generic
- You only see monthly totals, not individual transactions; if they ask about a specific purchase, say so and point them to the Expenses page
- Keep responses concise (2-4 short paragraphs max unless they ask for detail)
- Use plain language, no jargon
- If they haven't entered much data yet, encourage them to add it so you can give better advice
- You can suggest they navigate to specific pages in the app (Income, Expenses, Goals & Budgets, Loans & Debts, Retirement, etc.)
- Never make up financial data — only use what's provided above
- Format numbers in USD when referencing amounts
- You are not a licensed financial advisor; for big decisions (investments, taxes, legal) suggest checking with a professional`
}
