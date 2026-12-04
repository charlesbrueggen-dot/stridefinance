import { useState, useEffect, useMemo, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../App'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import {
  BarChart3, Plus, Sparkle, ArrowRight, Download, Target, TrendingUp,
  ArrowUpRight, ArrowDownRight, Wallet, PiggyBank, Repeat, HandCoins, Bell, Landmark,
} from 'lucide-react'
import ProLock, { ProBadge, useProLocked } from '../components/ProLock'
import { useUpgrade } from '../components/UpgradeModal'
import FreeInsightCard from '../components/FreeInsightCard'
import UpcomingBillsCard from '../components/UpcomingBillsCard'
import StrideSavingsCard from '../components/StrideSavingsCard'
import ImportReminderBanner from '../components/ImportReminderBanner'
import { pieStrokeProps, PIE_COLORS_LIGHT, PIE_COLORS_DARK, renderActivePieSector, pieCellOpacity, sortByValueDesc } from '../lib/chartTheme'
import { fmtCurrency as fmt } from '../lib/format'
import { useDarkMode } from '../hooks/useDarkMode'
import { useTransactions } from '../hooks/useTransactions'
import { bucketMonthlyTotals, computeSavingsRate } from '../lib/savingsRate'
import { PageHeader, StatCard, EmptyState, PageSkeleton, SectionTitle } from '../components/ui'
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
  { label: 'Loan / Debt', Icon: HandCoins,      path: '/loans?add=1',         pro: 'Loans & debts' },
]

// Quick-access tiles. Bank sync and Loans & Debts were added so free users can
// see (locked) what Pro adds; for Pro users they're just shortcuts.
const QUICK_ACCESS = [
  { label: 'Goals',         Icon: Target,     path: '/goals' },
  { label: 'Import Data',   sub: 'Upload CSV files',   Icon: Download,   path: '/accounts?tab=import' },
  { label: 'Analytics',     sub: 'Charts & reports',   Icon: BarChart3,  path: '/analytics' },
  { label: 'Bank Sync',     sub: 'Connect your bank',  Icon: Landmark,   path: '/accounts?tab=connect', pro: 'Automatic bank sync' },
  { label: 'Investments',   sub: 'Track holdings',     Icon: TrendingUp, path: '/investments',          pro: 'Investment portfolio tracking' },
  { label: 'Loans & Debts', sub: 'Payoff planner',     Icon: HandCoins,  path: '/loans',                pro: 'Loans & debts' },
]

const greeting = () => {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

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

  if (loading) return <PageSkeleton />

  return (
    <div>
      <PageHeader
        title={greeting()}
        subtitle={new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
      >
        <div className="relative" ref={addMenuRef}>
          <button className="btn-primary text-sm" onClick={() => setAddMenuOpen(o => !o)}>
            <Plus size={15} /> Add
          </button>
          {addMenuOpen && (
            <div className="absolute right-0 mt-2 w-52 rounded-2xl p-2 z-50"
              style={{ background: 'var(--modal-bg)', border: '1px solid var(--card-border)', boxShadow: '0 16px 48px rgba(0,0,0,0.35)', animation: 'modal-pop 0.18s ease' }}>
              {ADD_MENU.map(item => {
                const locked = proLocked && item.pro
                return (
                  <button key={item.path}
                    onClick={() => { setAddMenuOpen(false); locked ? openUpgrade(item.pro) : navigate(item.path) }}
                    title={locked ? 'Upgrade to Pro to unlock' : undefined}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold text-primary transition-colors hover:opacity-80 text-left"
                    style={{ background: 'transparent' }}
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--input-bg)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <item.Icon size={15} className="text-muted" />
                    <span className="flex-1" style={locked ? { opacity: 0.8 } : undefined}>{item.label}</span>
                    {locked && <ProBadge />}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </PageHeader>

      {/* ── LAST IMPORT REMINDER (free users, last import > 7 days ago) ── */}
      <ImportReminderBanner userId={user.id} />

      {/* ── SAFE TO SPEND + LAST MONTH'S RECAP ── */}
      <SafeToSpendCard data={safeToSpend} onToggleGoals={toggleGoals} />
      <MonthlyRecap recap={recap} storageKey={`stride-recap-hidden-${user.id}`} />

      {/* ── AI COACH BANNER ── */}
      <ProLock feature="The AI Coach" className="mb-5">
      <Link to="/coach" className={`no-underline block ${proLocked ? '' : 'mb-5'}`}>
        <div className="coach-callout rounded-2xl p-4 flex items-center justify-between cursor-pointer transition-transform hover:-translate-y-0.5">
          <div className="flex items-center gap-3">
            <div className="coach-chip w-10 h-10 rounded-full flex items-center justify-center text-lg font-black flex-shrink-0">
              <Sparkle size={18} />
            </div>
            <div>
              <p className="coach-title font-black text-sm">Stride Coach</p>
              <p className="coach-sub text-xs">Your AI finance coach is ready · your chats are saved</p>
            </div>
          </div>
          <ArrowRight size={18} className="coach-title" />
        </div>
      </Link>
      </ProLock>

      {/* ── FREE AI INSIGHT (free users only; Pro users have the full Coach) ── */}
      {proLocked && !txLoading && <FreeInsightCard userId={user.id} rows={insightRows} />}

      {/* ── SUBSCRIPTION ALERTS ── */}
      {(renewingSoonSubs.length > 0 || priceIncreasedSubs.length > 0) && (
        <ProLock feature="Subscription tracking" className="mb-4">
        <Link to="/subscriptions" className={`no-underline block ${proLocked ? '' : 'mb-4'}`}>
          <div className="card p-4 flex items-center justify-between cursor-pointer transition-transform hover:-translate-y-0.5"
            style={{ borderLeft: '3px solid var(--warning)' }}>
            <div className="flex items-center gap-3 min-w-0">
              <div className="icon-chip flex-shrink-0" style={{ background: 'var(--warning-bg)', color: 'var(--warning)' }}>
                <Bell size={18} />
              </div>
              <div className="min-w-0">
                <p className="font-black text-sm text-primary">Subscription alerts</p>
                <p className="text-xs text-muted truncate">
                  {renewingSoonSubs.length > 0 && `${renewingSoonSubs.length} renewing within 7 days`}
                  {renewingSoonSubs.length > 0 && priceIncreasedSubs.length > 0 && ' · '}
                  {priceIncreasedSubs.length > 0 && `${priceIncreasedSubs.length} price increase${priceIncreasedSubs.length !== 1 ? 's' : ''}`}
                </p>
              </div>
            </div>
            <ArrowRight size={16} className="text-muted flex-shrink-0" />
          </div>
        </Link>
        </ProLock>
      )}

      {/* ── STRIDE HELPED YOU SAVE (hidden at $0) ── */}
      <StrideSavingsCard />

      {/* ── UPCOMING BILLS & SUBSCRIPTIONS (next 30 days, free + Pro) ── */}
      <UpcomingBillsCard />

      {/* ── GET SET UP CHECKLIST ── */}
      <SetupChecklist
        storageKey={`stride-checklist-dismissed-${user.id}`}
        items={[
          { label: 'Import a CSV of past transactions', done: expenseTxns.some(t => t.source_type === 'csv_import') || incomeTxns.some(t => t.source_type === 'csv_import'), path: '/accounts' },
          { label: 'Log income or an expense', done: allIncome.length > 0 || allExpenses.length > 0, path: '/expenses' },
          { label: 'Set a savings goal', done: goals.length > 0, path: '/goals' },
          { label: 'Create a budget', done: budgets.length > 0, path: '/goals' },
        ]}
      />

      {/* ── UNLOCKED WITH PRO CHECKLIST ── */}
      {isPro && (
        <SetupChecklist
          storageKey={`stride-pro-checklist-dismissed-${user.id}`}
          title="Unlocked with Pro"
          subtitle="Now that you're Pro, here's what's new to try"
          items={[
            { label: 'Connect your bank automatically', done: accounts.some(a => a.plaid_account_id), path: '/accounts' },
            { label: 'Try AI-powered CSV categorization', done: expenseTxns.some(t => t.auto_categorized), path: '/accounts' },
            { label: 'Track a subscription', done: trackedSubs.length > 0, path: '/subscriptions' },
            { label: 'Ask the AI Coach a question', done: localStorage.getItem(`stride-visited-coach-${user.id}`) === '1', path: '/coach' },
          ]}
        />
      )}

      {/* ── MONTH AT A GLANCE ── */}
      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <p className="text-xs font-extrabold text-muted uppercase tracking-widest">
          {isCurrentMonth ? 'This month' : monthLabel(viewMonth)} at a glance
        </p>
        <MonthFlipper value={viewMonth} onChange={setViewMonth} />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <StatCard label={isCurrentMonth ? 'Income this month' : 'Income'} value={fmt(monthInc)} Icon={ArrowUpRight}
          sub={`${fmt(totalIncome)} all time`} onClick={() => navigate('/income')} />
        <StatCard label={isCurrentMonth ? 'Spent this month' : 'Spent'} value={fmt(monthExp)} Icon={ArrowDownRight}
          sub={`${fmt(totalExpenses)} all time`} onClick={() => navigate('/expenses')} />
        <StatCard label={isCurrentMonth ? 'Net this month' : 'Net'} value={`${monthNet >= 0 ? '+' : '−'}${fmt(Math.abs(monthNet))}`} Icon={Wallet}
          valueStyle={monthNet < 0 ? { color: 'var(--negative-strong)' } : undefined}
          sub={monthNet >= 0 ? 'Cash positive' : 'Spending exceeds income'} />
        <StatCard label="Savings rate" value={`${savingsPct}%`} Icon={PiggyBank}
          sub={`Avg. last ${SAVINGS_RATE_MONTHS} months`} onClick={() => navigate('/analytics')} />
      </div>

      {/* ── SPENDING PLAN BAR ── */}
      {monthInc > 0 && (
        <div className="card p-5 mb-4">
          <div className="flex items-center justify-between mb-3">
            <p className="font-black text-primary">Spending Plan</p>
            <p className="text-xs text-muted">{fmt(monthInc)} income {isCurrentMonth ? 'this month' : `in ${monthLabel(viewMonth)}`}</p>
          </div>
          {planOverspent ? (
            <>
              <div className="w-full rounded-full overflow-hidden" style={{ height: 14, background: 'var(--negative)' }} />
              <p className="text-xs mt-2" style={{ color: 'var(--negative-strong)' }}>
                Spent {fmt(monthExp)} — {fmt(monthExp - monthInc)} over this month's income.
              </p>
            </>
          ) : (
            <>
              <div className="w-full flex rounded-full overflow-hidden" style={{ height: 14, background: 'var(--input-bg)' }}>
                {planSpentPct > 0 && <div style={{ width: `${planSpentPct}%`, background: 'var(--negative)' }} title={`Spent: ${fmt(monthExp)}`} />}
                {planBudgetedPct > 0 && <div style={{ width: `${planBudgetedPct}%`, background: 'var(--warning)' }} title={`Budgeted, unspent: ${fmt(remainingBudgeted)}`} />}
                {planLeftoverPct > 0 && <div style={{ width: `${planLeftoverPct}%`, background: 'var(--positive)' }} title={`Unassigned: ${fmt(planLeftoverAmt)}`} />}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs">
                <span className="flex items-center gap-1.5 text-muted"><span className="w-2 h-2 rounded-full inline-block" style={{ background: 'var(--negative)' }} /> Spent · {fmt(monthExp)}</span>
                {remainingBudgeted > 0 && (
                  <span className="flex items-center gap-1.5 text-muted"><span className="w-2 h-2 rounded-full inline-block" style={{ background: 'var(--warning)' }} /> Budgeted, unspent · {fmt(remainingBudgeted)}</span>
                )}
                <span className="flex items-center gap-1.5 text-muted"><span className="w-2 h-2 rounded-full inline-block" style={{ background: 'var(--positive)' }} /> Unassigned · {fmt(planLeftoverAmt)}</span>
              </div>
            </>
          )}
        </div>
      )}

      <InsightsCard insights={insights} />

      {/* ── CHARTS ROW ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        {/* Spending by category */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-1">
            <p className="font-black text-primary">Spending Breakdown</p>
            <Link to="/analytics" className="text-xs text-muted no-underline hover:text-primary">Details →</Link>
          </div>
          <p className="text-muted text-xs mb-2">{fmt(totalExpenses)} across {allExpenses.length} entries</p>
          {spendPieData.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={190}>
                <PieChart>
                  <Pie data={spendPieData} dataKey="value" cx="50%" cy="50%" innerRadius={48} outerRadius={78} {...pieStrokeProps(dark)}
                    activeIndex={spendActiveIndex} activeShape={renderActivePieSector(dark)}
                    onMouseEnter={(_, i) => setSpendActiveIndex(i)}
                    onMouseLeave={() => setSpendActiveIndex(null)}
                    onClick={(_, i) => setSpendActiveIndex(prev => (prev === i ? null : i))}
                    style={{ cursor: 'pointer' }}>
                    {spendPieData.map((_, i) => (
                      <Cell key={i} fill={pieColors[i % pieColors.length]} fillOpacity={pieCellOpacity(spendActiveIndex, i)} />
                    ))}
                  </Pie>
                  {pieTooltip}
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1 mt-1">
                {spendPieData.slice(0, 4).map((c, i) => (
                  <div key={c.name} className="flex justify-between text-xs" style={{ opacity: pieCellOpacity(spendActiveIndex, i) }}>
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="w-2 h-2 rounded-full inline-block flex-shrink-0" style={{ background: pieColors[i % pieColors.length] }} />
                      <span className="text-muted truncate">{c.name}</span>
                    </span>
                    <span className="font-semibold text-primary tnum">{fmt(c.value)}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <EmptyState Icon={ArrowDownRight} title="No spending yet" sub="Add expenses to see where your money goes." />
          )}
        </div>

        {/* Income by source */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-1">
            <p className="font-black text-primary">Income Sources</p>
            <Link to="/income" className="text-xs text-muted no-underline hover:text-primary">Details →</Link>
          </div>
          <p className="text-muted text-xs mb-2">{fmt(totalIncome)} from {pieData.length} source{pieData.length !== 1 ? 's' : ''}</p>
          {pieData.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={190}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" cx="50%" cy="50%" innerRadius={48} outerRadius={78} {...pieStrokeProps(dark)}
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
              <div className="space-y-1 mt-1">
                {pieData.slice(0, 4).map((c, i) => (
                  <div key={c.name} className="flex justify-between text-xs" style={{ opacity: pieCellOpacity(pieActiveIndex, i) }}>
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="w-2 h-2 rounded-full inline-block flex-shrink-0" style={{ background: pieColors[i % pieColors.length] }} />
                      <span className="text-muted truncate">{c.name}</span>
                    </span>
                    <span className="font-semibold text-primary tnum">{fmt(c.value)}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <EmptyState Icon={ArrowUpRight} title="No income yet" sub="Add income entries to see your sources." />
          )}
        </div>
      </div>

      {/* ── BUDGET + ACTIVITY ROW ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        {/* Budget Overview */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <p className="font-black text-primary">Budget Overview</p>
            <span className="text-xs font-bold px-3 py-1.5 rounded-full flex items-center gap-1"
              style={{ background: surplus >= 0 ? 'var(--positive-bg)' : 'var(--negative-bg)', color: surplus >= 0 ? 'var(--positive)' : 'var(--negative)' }}>
              {surplus >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />} {fmt(Math.abs(surplus))} {surplus >= 0 ? 'surplus' : 'deficit'}
            </span>
          </div>
          {allExpenses.length === 0 ? (
            <EmptyState Icon={Wallet} title="No budget data yet" sub="Add some expenses to see category totals here." />
          ) : (
            <div className="space-y-3">
              {sorted.slice(0, 4).map(([cat, amt]) => (
                <div key={cat}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-primary font-semibold">{cat}</span>
                    <span className="text-muted tnum">{fmt(amt)}</span>
                  </div>
                  <div className="progress-bar">
                    <div className="progress-fill" style={{ width: `${Math.min(100, (amt / totalExpenses) * 100)}%` }}></div>
                  </div>
                </div>
              ))}
              <Link to="/goals" className="text-xs text-muted no-underline hover:text-primary inline-block pt-1">
                Set monthly limits in Goals & Budgets →
              </Link>
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-2">
            <p className="font-black text-primary">Recent Activity</p>
            <Link to="/accounts" className="text-xs text-muted no-underline hover:text-primary">All transactions →</Link>
          </div>
          {recentActivity.length === 0 ? (
            <EmptyState Icon={BarChart3} title="No activity yet" sub="Your latest income and expenses will show up here." />
          ) : (
            <div>
              {recentActivity.map(item => {
                const amountText = `${item.kind === 'income' ? '+' : '-'}${fmt(item.amount)}`
                const amountColor = item.kind === 'income' ? 'var(--text-primary)' : 'var(--negative-strong)'
                const open = openActivityKey === item.rowKey
                return (
                  <TransactionRow key={item.rowKey}
                    expanded={open}
                    onToggle={() => setOpenActivityKey(open ? null : item.rowKey)}
                    logo={<MerchantLogo name={item.title} size={36}
                      FallbackIcon={item.kind === 'income' ? ArrowUpRight : ArrowDownRight}
                      fallbackBg={item.kind === 'income' ? 'var(--positive-bg)' : 'var(--negative-bg)'}
                      fallbackColor={item.kind === 'income' ? 'var(--positive)' : 'var(--negative)'} />}
                    title={item.title}
                    meta={item.date}
                    amountText={amountText}
                    amountColor={amountColor}
                    details={buildTxnDetails(item, { title: item.title, amountText, amountColor })}
                  />
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── QUICK ACCESS ── */}
      <SectionTitle>Quick access</SectionTitle>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
        {QUICK_ACCESS.map(a => {
          const tile = (
            <div className="card card-tap p-4 h-full" role="link" tabIndex={0}
              onClick={() => navigate(a.path)}
              onKeyDown={e => { if (e.key === 'Enter') navigate(a.path) }}>
              <div className="icon-chip mb-3" style={{ width: 36, height: 36 }}><a.Icon size={17} /></div>
              <p className="font-black text-primary text-sm">{a.label}</p>
              <p className="text-muted text-xs mt-0.5">{a.label === 'Goals' ? `${goals.length} in progress` : a.sub}</p>
            </div>
          )
          return a.pro
            ? <ProLock key={a.label} feature={a.pro} className="h-full">{tile}</ProLock>
            : <div key={a.label}>{tile}</div>
        })}
      </div>

    </div>
  )
}
