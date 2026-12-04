import { useState, useEffect, useMemo, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../App'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import {
  Plus, ArrowUpRight, ArrowDownRight, Target, TrendingUp, Repeat, HandCoins,
  ChevronDown, ChevronRight, CalendarDays,
} from 'lucide-react'
import { ProBadge, useProLocked } from '../components/ProLock'
import { useUpgrade } from '../components/UpgradeModal'
import FreeInsightCard from '../components/FreeInsightCard'
import StrideSavingsCard from '../components/StrideSavingsCard'
import ImportReminderBanner from '../components/ImportReminderBanner'
import { pieStrokeProps, PIE_COLORS_LIGHT, PIE_COLORS_DARK, renderActivePieSector, pieCellOpacity, sortByValueDesc } from '../lib/chartTheme'
import { fmtCurrency as fmt, fmtDate, plural } from '../lib/format'
import { useDarkMode } from '../hooks/useDarkMode'
import { useTransactions } from '../hooks/useTransactions'
import { bucketMonthlyTotals, computeSavingsRate } from '../lib/savingsRate'
import { StatCard, EmptyState, PageSkeleton, Money, SectionHeader, SeeAll, Sk } from '../components/ui'
import { useBillAlerts } from '../components/BillAlerts'
import { whenLabel } from '../lib/upcomingCharges'
import { tidyName } from '../lib/freeInsight'
import MerchantLogo from '../components/MerchantLogo'
import TransactionRow from '../components/TransactionRow'
import { buildTxnDetails } from '../lib/txnDetails'
import MonthFlipper, { monthKeyNow, monthLabel } from '../components/MonthFlipper'
import SetupChecklist from '../components/SetupChecklist'
import InsightsCard from '../components/InsightsCard'
import { buildInsights } from '../lib/insights'
import { useSubscriptions, daysUntil } from '../hooks/useSubscriptions'
import { useIsPro } from '../hooks/useIsPro'
import SafeToSpendCard from '../components/SafeToSpendCard'
import MonthlyRecap from '../components/MonthlyRecap'
import { computeSafeToSpend } from '../lib/safeToSpend'
import { buildMonthlyRecap, prevMonthKey } from '../lib/monthlyRecap'

const SAVINGS_RATE_MONTHS = 6

// Everything the "+ Add" menu can create. Each entry deep-links to its page with
// ?add=1, which the target page reads on arrival to open its add form immediately.
const ADD_MENU = [
  { label: 'Income',      Icon: ArrowUpRight,   path: '/income?add=1' },
  { label: 'Expense',     Icon: ArrowDownRight, path: '/expenses?add=1' },
  { label: 'Goal',        Icon: Target,         path: '/goals?add=1' },
  // `pro` = the feature name shown in the upgrade popup when a free user picks it
  { label: 'Subscription', Icon: Repeat,        path: '/subscriptions?add=1', pro: 'Subscription tracking' },
  { label: 'Investment',  Icon: TrendingUp,     path: '/investments?add=1',   pro: 'Investment portfolio tracking' },
  { label: 'Loan / Debt', Icon: HandCoins,      path: '/loans?add=1' },
]

export default function Dashboard() {
  const { user } = useAuth()
  const navigate  = useNavigate()
  const [income,   setIncome]   = useState([])
  const [expenses, setExpenses] = useState([])
  const [goals,    setGoals]    = useState([])
  const [budgets,  setBudgets]  = useState([])
  const [debts,    setDebts]    = useState([])
  const [debtPays, setDebtPays] = useState([])
  const [loading,  setLoading]  = useState(true)
  const dark = useDarkMode()
  const [pieActiveIndex, setPieActiveIndex] = useState(null)
  const [spendActiveIndex, setSpendActiveIndex] = useState(null)
  const { expenseTxns, incomeTxns, accounts, loading: txLoading } = useTransactions()
  const { tracked: trackedSubs } = useSubscriptions(user?.id)
  const { isPro } = useIsPro(user.id)
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [openActivityKey, setOpenActivityKey] = useState(null) // which Recent Activity row is expanded
  const proLocked = useProLocked()
  const { openUpgrade } = useUpgrade()
  // Spending rows for the free insight (imported/synced + manual entries).
  const insightRows = useMemo(() => [...expenseTxns, ...expenses], [expenseTxns, expenses])
  const addMenuRef = useRef(null)
  const [viewMonth, setViewMonth] = useState(monthKeyNow())
  const isCurrentMonth = viewMonth === monthKeyNow()
  const moreKey = `stride-dash-more-${user.id}`
  const [showMore, setShowMore] = useState(() => { try { return localStorage.getItem(moreKey) === '1' } catch { return false } })
  const toggleMore = on => { setShowMore(on); try { localStorage.setItem(moreKey, on ? '1' : '0') } catch { /* private mode */ } }

  // Close the Add menu on any outside click
  useEffect(() => {
    if (!addMenuOpen) return
    const close = e => { if (!addMenuRef.current?.contains(e.target)) setAddMenuOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [addMenuOpen])

  useEffect(() => {
    const load = async () => {
      const monthStart = new Date().toLocaleDateString('en-CA').slice(0, 7) + '-01'
      const [{ data: inc }, { data: exp }, { data: gls }, { data: bud }, { data: dbt }, { data: pays }] = await Promise.all([
        supabase.from('income').select('*').eq('user_id', user.id),
        supabase.from('expenses').select('*').eq('user_id', user.id),
        supabase.from('goals').select('*').eq('user_id', user.id),
        supabase.from('budgets').select('*').eq('user_id', user.id),
        supabase.from('debts').select('id, name, balance, minimum_payment, due_day, paid_off').eq('user_id', user.id).eq('paid_off', false),
        supabase.from('debt_payments').select('debt_id, paid_on, amount').eq('user_id', user.id).gte('paid_on', monthStart),
      ])
      setIncome(inc || [])
      setExpenses(exp || [])
      setGoals(gls || [])
      setBudgets(bud || [])
      setDebts(dbt || [])
      setDebtPays(pays || [])
      setLoading(false)
    }
    load()
  }, [user.id])

  // Merge manual entries with synced/imported account transactions — matches how
  // Analytics/Income/Expenses compute totals, so the numbers agree across pages instead of
  // Dashboard only reflecting whatever was entered manually.
  const allIncome = useMemo(() => [
    ...income,
    ...incomeTxns.map(t => ({ id: t.id, amount: t.amount, date: t.date, source: t.source || t.description || 'Account', created_at: t.created_at })),
  ], [income, incomeTxns])

  const allExpenses = useMemo(() => [
    ...expenses,
    ...expenseTxns.map(t => ({ id: t.id, amount: t.amount, date: t.date, description: t.description, category: t.category || 'Wants', created_at: t.created_at })),
  ], [expenses, expenseTxns])

  const totalIncome   = allIncome.reduce((s, i) => s + parseFloat(i.amount), 0)
  const totalExpenses = allExpenses.reduce((s, e) => s + parseFloat(e.amount), 0)
  const monthExp      = allExpenses.filter(e => e.date?.slice(0, 7) === viewMonth).reduce((s, e) => s + parseFloat(e.amount), 0)
  const monthInc      = allIncome.filter(i => i.date?.slice(0, 7) === viewMonth).reduce((s, i) => s + parseFloat(i.amount), 0)
  const monthNet      = monthInc - monthExp

  // ── Spending Plan bar (Simplifi-style) ─────────────────────────────────────
  // One bar, three segments of the month's income: spent so far, budgeted-but-
  // not-yet-spent (from Goals & Budgets), and whatever's left unassigned.
  const totalBudgeted     = budgets.reduce((s, b) => s + Number(b.monthly_limit || 0), 0)
  const planBase          = monthInc > 0 ? monthInc : Math.max(monthExp, totalBudgeted, 1)
  const planOverspent      = monthInc > 0 && monthExp > monthInc
  const remainingBudgeted = Math.max(0, totalBudgeted - monthExp)
  const planSpentPct      = Math.min(100, (monthExp / planBase) * 100)
  const planBudgetedPct   = Math.min(100 - planSpentPct, (remainingBudgeted / planBase) * 100)
  const planLeftoverPct   = Math.max(0, 100 - planSpentPct - planBudgetedPct)
  const planLeftoverAmt   = Math.max(0, monthInc - monthExp - remainingBudgeted)

  // Trailing-6-month average savings rate — the same shared calculation Analytics uses by
  // default, so both pages agree instead of Dashboard's old all-time/manual-only figure
  // (which could go wildly negative once real spending outpaced a handful of manually-
  // entered income rows).
  const monthlyTotals = useMemo(
    () => bucketMonthlyTotals(allIncome, allExpenses, SAVINGS_RATE_MONTHS),
    [allIncome, allExpenses]
  )
  const { rate: savingsPct } = computeSavingsRate(monthlyTotals)

  const activeSubs = useMemo(() => trackedSubs.filter(s => s.status === 'active'), [trackedSubs])
  const renewingSoonSubs   = useMemo(() => activeSubs.filter(s => { const d = daysUntil(s.next_billing_date); return d !== null && d <= 7 }), [activeSubs])
  const priceIncreasedSubs = useMemo(() => activeSubs.filter(s => s.previous_amount != null), [activeSubs])
  // ── Safe to Spend (current month) + last month's recap ──────────────────
  const goalsPrefKey = `stride-sts-goals-${user.id}`
  const [includeGoals, setIncludeGoals] = useState(() => {
    try { const v = localStorage.getItem(goalsPrefKey); return v == null ? null : v === '1' } catch { return null }
  })
  const toggleGoals = on => {
    setIncludeGoals(on)
    try { localStorage.setItem(goalsPrefKey, on ? '1' : '0') } catch { /* private mode */ }
  }
  const safeToSpend = useMemo(() => computeSafeToSpend({
    manualIncome: income, bankIncome: incomeTxns, allIncome, allExpenses,
    trackedSubs, debts, debtPayments: debtPays, goals, includeGoals,
  }), [income, incomeTxns, allIncome, allExpenses, trackedSubs, debts, debtPays, goals, includeGoals])

  const recap = useMemo(() => buildMonthlyRecap({
    month: prevMonthKey(monthKeyNow()),
    allIncome,
    allExpenses: [
      ...expenses,
      ...expenseTxns.map(t => ({ amount: t.amount, date: t.date, description: t.merchant || t.description, category: t.category || 'Wants', subcategory: t.subcategory })),
    ],
    budgets,
  }), [allIncome, expenses, expenseTxns, budgets])

  const insights = useMemo(
    () => buildInsights({ allExpenses, viewMonth, goals, activeSubs, savingsPct }),
    [allExpenses, viewMonth, goals, activeSubs, savingsPct]
  )

  const srcMap = {}
  allIncome.forEach(i => { srcMap[i.source] = (srcMap[i.source] || 0) + parseFloat(i.amount) })
  const pieData   = sortByValueDesc(Object.entries(srcMap).map(([name, value]) => ({ name, value })))
  const pieColors = dark ? PIE_COLORS_DARK : PIE_COLORS_LIGHT

  const catMap   = {}
  allExpenses.forEach(e => { catMap[e.category] = (catMap[e.category] || 0) + parseFloat(e.amount) })
  const sorted   = Object.entries(catMap).sort((a, b) => b[1] - a[1])
  const spendPieData = sortByValueDesc(Object.entries(catMap).map(([name, value]) => ({ name, value })))

  // Same six rows as before (manual + imported/synced, newest first), but built
  // from the original rows so the expanded view can show account, merchant,
  // notes etc. `title` matches exactly what the row showed before.
  const recentActivity = [
    ...income.map(i => ({ ...i, kind: 'income', title: i.source, rowKey: `inc-${i.id}` })),
    ...expenses.map(e => ({ ...e, kind: 'expense', title: e.description, rowKey: `exp-${e.id}` })),
    ...incomeTxns.map(t => ({ ...t, title: t.source || t.description || 'Account', rowKey: `txn-${t.id}` })),
    ...expenseTxns.map(t => ({ ...t, title: t.description, rowKey: `txn-${t.id}` })),
  ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 6)

  const surplus = totalIncome - totalExpenses

  const pieTooltip = (
    <Tooltip formatter={v => fmt(v)} contentStyle={{ background: 'var(--modal-bg)', border: '1px solid var(--card-border)', borderRadius: 10, color: 'var(--text-primary)', fontSize: 13 }} itemStyle={{ color: 'var(--text-primary)' }} labelStyle={{ color: 'var(--text-muted)' }} />
  )


  // Spending this month (current calendar month), largest category first.
  const thisMonthKey = monthKeyNow()
  const monthCatMap = {}
  allExpenses.filter(e => e.date?.slice(0, 7) === thisMonthKey)
    .forEach(e => { monthCatMap[e.category] = (monthCatMap[e.category] || 0) + parseFloat(e.amount) })
  const monthSpendPie  = sortByValueDesc(Object.entries(monthCatMap).map(([name, value]) => ({ name, value })))
  const monthSpendTotal = monthSpendPie.reduce((s, c) => s + c.value, 0)

  // Accounts summary: what you have minus what you owe on cards.
  const acctCash = accounts.filter(a => a.type !== 'Credit Card').reduce((s, a) => s + (parseFloat(a.balance) || 0), 0)
  const acctOwed = accounts.filter(a => a.type === 'Credit Card').reduce((s, a) => s + (parseFloat(a.balance) || 0), 0)

  // Upcoming bills (shared with the bell; honors the alerts on/off setting).
  const billCtx = useBillAlerts()
  const upcomingBills = billCtx?.enabled ? (billCtx.upcoming || []) : null

  if (loading) return <PageSkeleton />

  return (
    <div className="dash">
      {/* 1 ── HERO: one number ── */}
      <SafeToSpendCard data={safeToSpend} onToggleGoals={toggleGoals}>
        <div className="relative flex-shrink-0" ref={addMenuRef}>
          <button className="btn-primary text-sm" onClick={() => setAddMenuOpen(o => !o)} aria-haspopup="menu" aria-expanded={addMenuOpen}>
            <Plus size={16} /> Add
          </button>
          {addMenuOpen && (
            <div role="menu" className="menu-pop absolute right-0 mt-2 w-52 p-1.5 z-50">
              {ADD_MENU.map(item => {
                const locked = proLocked && item.pro
                return (
                  <button key={item.path} role="menuitem"
                    onClick={() => { setAddMenuOpen(false); locked ? openUpgrade(item.pro) : navigate(item.path) }}
                    className="menu-item">
                    <item.Icon size={16} className="text-muted" />
                    <span className="flex-1">{item.label}</span>
                    {locked && <ProBadge />}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </SafeToSpendCard>

      {/* Only when relevant; both have their own dismiss logic. The import
          reminder is the one Pro mention allowed on this screen. */}
      <ImportReminderBanner userId={user.id} className="mb-8" />
      <SetupChecklist
        storageKey={`stride-checklist-dismissed-${user.id}`}
        items={[
          { label: 'Import a CSV of past transactions', done: expenseTxns.some(t => t.source_type === 'csv_import') || incomeTxns.some(t => t.source_type === 'csv_import'), path: '/accounts' },
          { label: 'Log income or an expense', done: allIncome.length > 0 || allExpenses.length > 0, path: '/expenses' },
          { label: 'Set a savings goal', done: goals.length > 0, path: '/goals' },
          { label: 'Create a budget', done: budgets.length > 0, path: '/goals' },
        ]}
      />
      {isPro && (
        <SetupChecklist
          storageKey={`stride-pro-checklist-dismissed-${user.id}`}
          title="New with Pro"
          subtitle="A few things to try first"
          items={[
            { label: 'Connect your bank', done: accounts.some(a => a.plaid_account_id), path: '/accounts' },
            { label: 'Auto-categorize an imported CSV', done: expenseTxns.some(t => t.auto_categorized), path: '/accounts' },
            { label: 'Track a subscription', done: trackedSubs.length > 0, path: '/subscriptions' },
            { label: 'Ask Coach a question', done: localStorage.getItem(`stride-visited-coach-${user.id}`) === '1', path: '/coach' },
          ]}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-10 mb-10">
        {/* 2 ── ACCOUNTS ── */}
        <section>
          <SectionHeader title="Accounts" action={<SeeAll to="/accounts" />} />
          <div className="card px-5 py-1">
            {accounts.length === 0 ? (
              <EmptyState title="No accounts yet" sub="Add a checking account or card to see balances here.">
                <Link to="/accounts" className="btn-secondary text-sm no-underline">Add an account</Link>
              </EmptyState>
            ) : (
              <>
                {accounts.slice(0, 4).map(acc => {
                  const isCard = acc.type === 'Credit Card'
                  return (
                    <div key={acc.id} className="list-row">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-primary truncate">{acc.name}</p>
                        <p className="text-xs text-muted truncate">{acc.type}{acc.institution ? ` · ${acc.institution}` : ''}{acc.card_last4 ? ` · ${acc.card_last4}` : ''}</p>
                      </div>
                      <Money value={isCard ? -(parseFloat(acc.balance) || 0) : acc.balance} className="text-sm font-semibold text-primary whitespace-nowrap" />
                    </div>
                  )
                })}
                <div className="list-row">
                  <p className="text-sm text-muted">Total{acctOwed > 0 ? ' after cards' : ''}</p>
                  <Money value={acctCash - acctOwed} className="text-sm font-semibold text-primary" />
                </div>
              </>
            )}
          </div>
        </section>

        {/* 3 ── UPCOMING BILLS ── */}
        {upcomingBills && (
          <section>
            <SectionHeader title="Upcoming bills" action={<SeeAll to="/subscriptions" />} />
            <div className="card px-5 py-1">
              {billCtx.loading ? (
                <div className="py-4 space-y-3"><Sk h={14} w="70%" /><Sk h={14} w="55%" /><Sk h={14} w="62%" /></div>
              ) : upcomingBills.length === 0 ? (
                <EmptyState title="Nothing due soon" sub="Bills we spot in your transactions over the next 30 days will show here." />
              ) : (
                upcomingBills.slice(0, 4).map(c => (
                  <div key={c.key} className="list-row">
                    <div className="flex items-center gap-3 min-w-0">
                      <MerchantLogo name={c.name} size={32} FallbackIcon={CalendarDays} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-primary truncate">{tidyName(c.name)}</p>
                        <p className="text-xs text-muted">{whenLabel(c.daysAway)} · {new Date(c.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</p>
                      </div>
                    </div>
                    <Money value={c.amount} className="text-sm font-semibold text-primary whitespace-nowrap" />
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* 4 ── SPENDING THIS MONTH (the one chart) ── */}
        <section>
          <SectionHeader title="Spending this month" action={<SeeAll to="/analytics">See details</SeeAll>} />
          <div className="card p-5">
            {monthSpendPie.length > 0 ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                <div className="relative mx-auto sm:mx-0 flex-shrink-0" style={{ width: 168, height: 168 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={monthSpendPie} dataKey="value" cx="50%" cy="50%" innerRadius={58} outerRadius={80} {...pieStrokeProps(dark)}
                        activeIndex={spendActiveIndex} activeShape={renderActivePieSector(dark)}
                        onMouseEnter={(_, i) => setSpendActiveIndex(i)}
                        onMouseLeave={() => setSpendActiveIndex(null)}
                        onClick={(_, i) => setSpendActiveIndex(prev => (prev === i ? null : i))}
                        style={{ cursor: 'pointer' }}>
                        {monthSpendPie.map((_, i) => (
                          <Cell key={i} fill={pieColors[i % pieColors.length]} fillOpacity={pieCellOpacity(spendActiveIndex, i)} />
                        ))}
                      </Pie>
                      {pieTooltip}
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-xs text-muted">Spent</span>
                    <span className="text-base font-semibold text-primary tnum">{fmt(monthSpendTotal)}</span>
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  {monthSpendPie.slice(0, 5).map((c, i) => (
                    <div key={c.name} className="flex justify-between gap-3 text-sm py-1.5" style={{ opacity: pieCellOpacity(spendActiveIndex, i) }}>
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full inline-block flex-shrink-0" style={{ background: pieColors[i % pieColors.length] }} />
                        <span className="text-muted truncate">{c.name}</span>
                      </span>
                      <span className="font-medium text-primary tnum">{fmt(c.value)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyState title="No spending yet this month" sub="Add an expense or import transactions to see where your money goes." />
            )}
          </div>
        </section>

        {/* 5 ── RECENT TRANSACTIONS ── */}
        <section>
          <SectionHeader title="Recent transactions" action={<SeeAll to="/accounts" />} />
          <div className="card px-5 py-1">
            {recentActivity.length === 0 ? (
              <EmptyState title="No transactions yet" sub="Your latest income and expenses will show up here." />
            ) : (
              recentActivity.map(item => {
                const amountText = `${item.kind === 'income' ? '+' : '\u2212'}${fmt(item.amount)}`
                const amountColor = item.kind === 'income' ? 'var(--positive)' : 'var(--text-primary)'
                const open = openActivityKey === item.rowKey
                return (
                  <TransactionRow key={item.rowKey}
                    expanded={open}
                    onToggle={() => setOpenActivityKey(open ? null : item.rowKey)}
                    logo={<MerchantLogo name={item.title} size={32}
                      FallbackIcon={item.kind === 'income' ? ArrowUpRight : ArrowDownRight} />}
                    title={item.title}
                    meta={fmtDate(item.date)}
                    amountText={amountText}
                    amountColor={amountColor}
                    details={buildTxnDetails(item, { title: item.title, amountText, amountColor })}
                  />
                )
              })
            )}
          </div>
        </section>
      </div>

      {/* ── MORE INSIGHTS (collapsed by default) ── */}
      <div className="flex justify-center mb-10">
        <button className="btn-secondary text-sm" onClick={() => toggleMore(!showMore)} aria-expanded={showMore}>
          {showMore ? 'Hide insights' : 'See more insights'}
          <ChevronDown size={16} style={{ transform: showMore ? 'rotate(180deg)' : 'none', transition: 'transform 0.18s ease-out' }} />
        </button>
      </div>

      {showMore && (
        <div className="page-enter">
          <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
            <h2 className="section-heading">{isCurrentMonth ? 'This month' : monthLabel(viewMonth)}</h2>
            <MonthFlipper value={viewMonth} onChange={setViewMonth} />
          </div>
          <div className="card grid grid-cols-2 lg:grid-cols-4 mb-10 stat-strip">
            <StatCard plain label="Income" value={<Money value={monthInc} />} sub={`${fmt(totalIncome)} all time`} onClick={() => navigate('/income')} />
            <StatCard plain label="Spent" value={<Money value={monthExp} />} sub={`${fmt(totalExpenses)} all time`} onClick={() => navigate('/expenses')} />
            <StatCard plain label="Net" value={<Money value={monthNet} signed />}
              valueStyle={{ color: monthNet < 0 ? 'var(--negative-strong)' : 'var(--positive)' }}
              sub={monthNet >= 0 ? 'More in than out' : 'More out than in'} />
            <StatCard plain label="Savings rate" value={`${savingsPct}%`} sub={`Average, last ${SAVINGS_RATE_MONTHS} months`} onClick={() => navigate('/analytics')} />
          </div>

          {monthInc > 0 && (
            <section className="mb-10">
              <SectionHeader title="Spending plan" />
              <div className="card p-5">
                <p className="text-sm text-muted mb-3">{fmt(monthInc)} income {isCurrentMonth ? 'this month' : `in ${monthLabel(viewMonth)}`}</p>
                {planOverspent ? (
                  <>
                    <div className="w-full rounded-full overflow-hidden" style={{ height: 8, background: 'var(--negative)' }} />
                    <p className="text-sm mt-3" style={{ color: 'var(--negative-strong)' }}>
                      You spent {fmt(monthExp)}, which is {fmt(monthExp - monthInc)} more than this month's income.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="w-full flex rounded-full overflow-hidden" style={{ height: 8, background: 'var(--progress-track)' }}>
                      {planSpentPct > 0 && <div style={{ width: `${planSpentPct}%`, background: 'var(--accent)' }} title={`Spent: ${fmt(monthExp)}`} />}
                      {planBudgetedPct > 0 && <div style={{ width: `${planBudgetedPct}%`, background: 'var(--accent)', opacity: 0.4 }} title={`Budgeted, unspent: ${fmt(remainingBudgeted)}`} />}
                    </div>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 mt-3 text-sm">
                      <span className="flex items-center gap-2 text-muted"><span className="w-2 h-2 rounded-full inline-block" style={{ background: 'var(--accent)' }} /> Spent <span className="text-primary tnum">{fmt(monthExp)}</span></span>
                      {remainingBudgeted > 0 && (
                        <span className="flex items-center gap-2 text-muted"><span className="w-2 h-2 rounded-full inline-block" style={{ background: 'var(--accent)', opacity: 0.4 }} /> Budgeted <span className="text-primary tnum">{fmt(remainingBudgeted)}</span></span>
                      )}
                      <span className="flex items-center gap-2 text-muted"><span className="w-2 h-2 rounded-full inline-block" style={{ background: 'var(--progress-track)' }} /> Unassigned <span className="text-primary tnum">{fmt(planLeftoverAmt)}</span></span>
                    </div>
                  </>
                )}
              </div>
            </section>
          )}

          <InsightsCard insights={insights} />
          {proLocked && !txLoading && <FreeInsightCard userId={user.id} rows={insightRows} />}
          <MonthlyRecap recap={recap} storageKey={`stride-recap-hidden-${user.id}`} />
          <StrideSavingsCard />

          {!proLocked && priceIncreasedSubs.length > 0 && (
            <Link to="/subscriptions" className="card card-tap no-underline flex items-center justify-between gap-3 p-5 mb-10">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-primary">Price changes</p>
                <p className="text-sm text-muted">{plural(priceIncreasedSubs.length, 'subscription')} went up recently{renewingSoonSubs.length > 0 ? ` · ${renewingSoonSubs.length} renewing this week` : ''}</p>
              </div>
              <ChevronRight size={16} className="text-muted flex-shrink-0" />
            </Link>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-10 mb-10">
            <section>
              <SectionHeader title="Income sources" action={<SeeAll to="/income" />} />
              <div className="card p-5">
                {pieData.length > 0 ? (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                    <div className="mx-auto sm:mx-0 flex-shrink-0" style={{ width: 168, height: 168 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={pieData} dataKey="value" cx="50%" cy="50%" innerRadius={58} outerRadius={80} {...pieStrokeProps(dark)}
                            activeIndex={pieActiveIndex} activeShape={renderActivePieSector(dark)}
                            onMouseEnter={(_, i) => setPieActiveIndex(i)}
                            onMouseLeave={() => setPieActiveIndex(null)}
                            onClick={(_, i) => setPieActiveIndex(prev => (prev === i ? null : i))}
                            style={{ cursor: 'pointer' }}>
                            {pieData.map((_, i) => (
                              <Cell key={i} fill={pieColors[i % pieColors.length]} fillOpacity={pieCellOpacity(pieActiveIndex, i)} />
                            ))}
                          </Pie>
                          {pieTooltip}
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="flex-1 min-w-0">
                      {pieData.slice(0, 5).map((c, i) => (
                        <div key={c.name} className="flex justify-between gap-3 text-sm py-1.5" style={{ opacity: pieCellOpacity(pieActiveIndex, i) }}>
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="w-2 h-2 rounded-full inline-block flex-shrink-0" style={{ background: pieColors[i % pieColors.length] }} />
                            <span className="text-muted truncate">{c.name}</span>
                          </span>
                          <span className="font-medium text-primary tnum">{fmt(c.value)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <EmptyState title="No income yet" sub="Add income to see where it comes from." />
                )}
              </div>
            </section>

            <section>
              <SectionHeader title="Where it goes" action={<SeeAll to="/goals">Set budgets</SeeAll>} />
              <div className="card p-5">
                {allExpenses.length === 0 ? (
                  <EmptyState title="Nothing to show yet" sub="Add some expenses to see totals by category." />
                ) : (
                  <div className="space-y-4">
                    <p className="text-sm text-muted">
                      All time, you've {surplus >= 0 ? 'kept' : 'overspent by'} <span className="tnum font-medium" style={{ color: surplus >= 0 ? 'var(--positive)' : 'var(--negative-strong)' }}>{fmt(Math.abs(surplus))}</span>.
                    </p>
                    {sorted.slice(0, 4).map(([cat, amt]) => (
                      <div key={cat}>
                        <div className="flex justify-between text-sm mb-1.5">
                          <span className="text-primary">{cat}</span>
                          <span className="text-muted tnum">{fmt(amt)}</span>
                        </div>
                        <div className="progress-bar">
                          <div className="progress-fill" style={{ width: `${Math.min(100, (amt / totalExpenses) * 100)}%` }}></div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
