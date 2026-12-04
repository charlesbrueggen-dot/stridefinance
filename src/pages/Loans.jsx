// src/pages/Loans.jsx
// Loans & Debts. Free for credit cards, personal, medical and other debt (plus the
// payoff planner and IOUs); student loans, mortgages, auto loans and importing
// loans from the bank (Plaid) are Pro — see PRO_DEBT_KINDS in lib/debtPayoff.js.
// Real debts — credit cards, student loans, auto loans, mortgages,
// personal and medical debt — each with a detail view (what-if calculator, payoff chart,
// payment log), plus a multi-debt payoff planner. The original person-to-person IOU
// tracker (money you lent to / borrowed from people) lives on the "People" tab.
import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowUpRight, ArrowDownRight, Check, Trash2, Users, HandCoins, Wallet, X,
  CreditCard, GraduationCap, Landmark, LayoutGrid, Target, Plus, ChevronRight, Percent, CalendarClock, Flame,
  Lock, Zap,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../App'
import { useTransactions } from '../hooks/useTransactions'
import { fmtCompact, fmtCurrency as fmt, fmtDate, plural } from '../lib/format'
import { calcWithInterest } from '../lib/loanMath'
import {
  DEBT_KINDS, minPaymentOf, monthlyInterest, simulatePlan, utilization, utilizationTone, forgivenessTarget,
  monthYearLabel, STUDENT_LOAN_TYPES, isProDebtKind, BIG_LOANS_FEATURE,
} from '../lib/debtPayoff'
import ProLock, { ProBadge } from '../components/ProLock'
import { useUpgrade } from '../components/UpgradeModal'
import { PageHeader, StatCard, EmptyState, PageSkeleton, SegTabs } from '../components/ui'
import { useIsPro } from '../hooks/useIsPro'
import ConnectProductModal from '../components/ConnectProductModal'
import DebtFormModal from '../components/debts/DebtFormModal'
import DebtDetailModal from '../components/debts/DebtDetailModal'
import PayoffPlanner from '../components/debts/PayoffPlanner'
import { Bar, Badge, TONE_COLOR, KIND_ICON, withLinkedBalances } from '../components/debts/debtUi'

// Local calendar date (toISOString would give tomorrow's date in the evening for US time zones)
const today = () => new Date().toLocaleDateString('en-CA')
const TABS = [
  { value: 'overview', label: 'Overview', Icon: LayoutGrid },
  { value: 'cards', label: 'Credit Cards', Icon: CreditCard },
  { value: 'student', label: 'Student Loans', Icon: GraduationCap },
  { value: 'other', label: 'Other Loans', Icon: Landmark },
  { value: 'plan', label: 'Payoff Plan', Icon: Target },
  { value: 'people', label: 'People', Icon: Users },
]

export default function Loans() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { isPro, proLoading } = useIsPro(user.id)
  const { openUpgrade } = useUpgrade()
  const locked = !proLoading && !isPro
  const { accounts } = useTransactions()
  const [rawDebts, setRawDebts] = useState([])
  const [loans, setLoans] = useState([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') || 'overview')
  const [formFor, setFormFor] = useState(null)   // { debt?, kind }
  const [detailId, setDetailId] = useState(null)
  const [showIouModal, setShowIouModal] = useState(false)
  const [showConnect, setShowConnect] = useState(false) // "Connect loans" (Plaid Liabilities)

  const load = async () => {
    const [{ data: d }, { data: l }] = await Promise.all([
      supabase.from('debts').select('*').eq('user_id', user.id).order('created_at'),
      supabase.from('loans').select('*').eq('user_id', user.id).order('loan_date', { ascending: false }),
    ])
    setRawDebts(d || [])
    setLoans(l || [])
    setLoading(false)
  }
  useEffect(() => { load() }, [user.id])

  const changeTab = t => { setTab(t); navigate(`/loans?tab=${t}`, { replace: true }) }

  // Deep link from the Dashboard's "+ Add" menu: /loans?add=1
  useEffect(() => {
    if (!proLoading && !loading && new URLSearchParams(window.location.search).get('add') === '1') setFormFor({ kind: 'credit_card' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proLoading, loading, isPro])

  const cardAccounts = accounts.filter(a => a.type === 'Credit Card')
  const allDebts = useMemo(() => withLinkedBalances(rawDebts, accounts), [rawDebts, accounts])
  // Free users: Pro-kind debts (e.g. saved while subscribed) stay in the
  // database but are left out of every list, total and plan until they upgrade.
  const debts = useMemo(() => (locked ? allDebts.filter(d => !isProDebtKind(d.kind)) : allDebts), [allDebts, locked])
  const lockedCount = locked ? allDebts.filter(d => isProDebtKind(d.kind) && !d.paid_off).length : 0
  const upgradeBigLoans = () => openUpgrade(BIG_LOANS_FEATURE)
  // Any "add" for a Pro kind opens the upgrade popup for free users
  const startAdd = kind => (locked && isProDebtKind(kind) ? upgradeBigLoans() : setFormFor({ kind }))
  const otherKind = locked ? 'personal_loan' : 'auto_loan'
  const open = debts.filter(d => !d.paid_off)
  const cards = open.filter(d => d.kind === 'credit_card')
  const students = open.filter(d => d.kind === 'student_loan')
  const others = open.filter(d => d.kind !== 'credit_card' && d.kind !== 'student_loan')
  const paidOff = debts.filter(d => d.paid_off)

  const totalDebt = open.reduce((s, d) => s + Number(d.balance), 0)
  const totalMin = open.reduce((s, d) => s + (Number(d.balance) > 0 ? minPaymentOf(d) : 0), 0)
  const weightedApr = totalDebt > 0 ? open.reduce((s, d) => s + Number(d.apr) * Number(d.balance), 0) / totalDebt : 0
  const interestMonth = open.reduce((s, d) => s + monthlyInterest(d.balance, d.apr), 0)
  const atMinimums = useMemo(() => simulatePlan(open, { extra: 0, rollover: false }), [open]) // same baseline as the Payoff Plan tab

  const detail = debts.find(d => d.id === detailId)

  if (proLoading || loading) return <PageSkeleton stats={4} hero={false} />

  const addButton = (
    <button onClick={() => (tab === 'people' ? setShowIouModal(true) : startAdd(tab === 'student' ? 'student_loan' : tab === 'other' ? otherKind : 'credit_card'))} className="btn-primary text-sm">
      <Plus size={15} /> {tab === 'people' ? 'Add IOU' : tab === 'student' ? 'Add student loan' : tab === 'cards' ? 'Add card' : 'Add debt'}
      {tab === 'student' && locked && <ProBadge />}
    </button>
  )
  const openConnect = () => (locked ? openUpgrade('Importing loans from your bank') : setShowConnect(true))

  return (
    <div>
      <PageHeader title="Loans & Debts" subtitle="What you owe and the fastest way to pay it off">
        {tab !== 'people' && (
          <ProLock feature="Importing loans from your bank">
            <button onClick={() => setShowConnect(true)} className="btn-secondary text-sm">
              <Landmark size={15} /> Connect loans
            </button>
          </ProLock>
        )}
        {addButton}
      </PageHeader>
      {showConnect && !locked && (
        <ConnectProductModal userId={user.id} product="liabilities"
          onClose={() => setShowConnect(false)} onImported={load} />
      )}

      <div className="mb-5"><SegTabs tabs={TABS} active={tab} onChange={changeTab} small /></div>

      {tab === 'overview' && (
        <Overview
          open={open} cards={cards} students={students} others={others} paidOff={paidOff}
          totalDebt={totalDebt} totalMin={totalMin} weightedApr={weightedApr} interestMonth={interestMonth}
          atMinimums={atMinimums} onOpen={setDetailId} onAdd={startAdd} goPlan={() => changeTab('plan')}
          onConnect={openConnect} locked={locked} lockedCount={lockedCount} onUpgrade={upgradeBigLoans} otherKind={otherKind}
        />
      )}
      {tab === 'cards' && <CardsTab cards={cards} onOpen={setDetailId} onAdd={() => setFormFor({ kind: 'credit_card' })} />}
      {tab === 'student' && (locked
        ? <BigLoansLocked count={lockedCount} onUpgrade={upgradeBigLoans} />
        : <StudentTab loans={students} onOpen={setDetailId} onAdd={() => setFormFor({ kind: 'student_loan' })} />)}
      {tab === 'other' && (
        <ListTab title="Other loans" items={others} onOpen={setDetailId} onAdd={() => startAdd(otherKind)}
          empty={locked ? 'Personal loans, medical bills and other debts go here.' : 'Car loans, mortgages, personal loans and medical bills go here.'}>
          {locked && <BigLoansLocked count={lockedCount} onUpgrade={upgradeBigLoans} compact />}
        </ListTab>
      )}
      {tab === 'plan' && <PayoffPlanner debts={open} />}
      {tab === 'people' && <PeopleLoans userId={user.id} loans={loans} reload={load} showModal={showIouModal} setShowModal={setShowIouModal} />}

      {paidOff.length > 0 && tab !== 'people' && tab !== 'plan' && (
        <div className="mt-6">
          <p className="text-xs font-extrabold text-muted uppercase tracking-widest mb-2">Paid off</p>
          <div className="card p-3">
            {paidOff.map(d => <DebtRow key={d.id} d={d} onOpen={setDetailId} />)}
          </div>
        </div>
      )}

      {formFor && (
        <DebtFormModal
          userId={user.id} debt={formFor.debt} defaultKind={formFor.kind} cardAccounts={cardAccounts}
          onClose={() => setFormFor(null)}
          onSaved={() => { setFormFor(null); load() }}
        />
      )}
      {detail && !formFor && (
        <DebtDetailModal
          debt={detail} userId={user.id}
          onClose={() => setDetailId(null)}
          onEdit={() => setFormFor({ debt: rawDebts.find(d => d.id === detail.id), kind: detail.kind })}
          onChanged={load}
        />
      )}
    </div>
  )
}

// ── Overview ──────────────────────────────────────────────────────────────────
// ── Upsell for the Pro debt kinds (free users) ───────────────────────────────
function BigLoansLocked({ count, onUpgrade, compact }) {
  return (
    <div className={`card ${compact ? 'p-4' : 'p-6'} flex flex-col sm:flex-row sm:items-center gap-4`}>
      <div className="icon-chip flex-shrink-0"><Lock size={17} /></div>
      <div className="flex-1 min-w-0">
        <p className="font-black text-primary flex items-center gap-2">Student loans, mortgages &amp; auto loans <ProBadge /></p>
        <p className="text-sm text-muted mt-1">
          {count > 0
            ? `You have ${count} saved. Upgrade to see them again and include them in your payoff plan.`
            : 'Track bigger loans with forgiveness progress (PSLF), payoff timelines and amortization, and import balances straight from your loan servicer or bank.'}
        </p>
      </div>
      <button onClick={onUpgrade} className="btn-primary text-sm self-start sm:self-center"><Zap size={14} /> Upgrade</button>
    </div>
  )
}

function Overview({ open, cards, students, others, paidOff, totalDebt, totalMin, weightedApr, interestMonth, atMinimums, onOpen, onAdd, goPlan, onConnect, locked, lockedCount, onUpgrade, otherKind }) {
  const lockedCard = locked && lockedCount > 0 && <BigLoansLocked count={lockedCount} onUpgrade={onUpgrade} compact />
  if (open.length === 0) {
    return (
      <div className="space-y-4">
      {lockedCard}
      <div className="card p-6">
        <EmptyState Icon={HandCoins} title={paidOff.length ? 'You have no open debts' : 'Add your debts to get a plan'}
          sub={`${locked ? 'Credit cards, personal loans, medical bills' : 'Credit cards, student loans, car loans'}. Add them once and we'll show what each one costs you and the fastest way to pay them off.`}>
          {/* Equal-width buttons: stacked on phones, one row of three on wider screens; import link underneath */}
          <div className="flex flex-col items-center w-full">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full max-w-[260px] sm:max-w-lg mx-auto">
            <button onClick={() => onAdd('credit_card')} className="btn-primary text-sm justify-center w-full whitespace-nowrap"><CreditCard size={14} /> Credit card</button>
            <button onClick={() => onAdd('student_loan')} className="btn-secondary text-sm justify-center w-full whitespace-nowrap"><GraduationCap size={14} /> Student loan{locked && <ProBadge />}</button>
            <button onClick={() => onAdd(otherKind)} className="btn-secondary text-sm justify-center w-full whitespace-nowrap"><Landmark size={14} /> Other loan</button>
          </div>
          <button onClick={onConnect} className="text-sm font-bold mt-3 inline-flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
            Or import them from your bank or loan servicer {locked && <ProBadge />}
          </button>
          </div>
        </EmptyState>
      </div>
      </div>
    )
  }

  const groups = [
    { key: 'credit_card', label: 'Credit cards', amount: cards.reduce((s, d) => s + Number(d.balance), 0), color: 'var(--negative)' },
    { key: 'student_loan', label: 'Student loans', amount: students.reduce((s, d) => s + Number(d.balance), 0), color: 'var(--info)' },
    { key: 'other', label: 'Other loans', amount: others.reduce((s, d) => s + Number(d.balance), 0), color: 'var(--warning)' },
  ].filter(g => g.amount > 0)
  const costliest = [...open].filter(d => Number(d.balance) > 0).sort((a, b) => monthlyInterest(b.balance, b.apr) - monthlyInterest(a.balance, a.apr))[0]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total debt" value={fmt(totalDebt)} Icon={HandCoins} sub={`${open.length} open`} />
        <StatCard label="Minimums / month" value={fmt(totalMin)} Icon={CalendarClock} />
        <StatCard label="Average APR" value={`${weightedApr.toFixed(1)}%`} Icon={Percent} sub="weighted by balance" />
        <StatCard label="Interest / month" value={fmt(interestMonth)} Icon={Flame} valueStyle={{ color: 'var(--negative-strong)' }} sub={`${fmt(interestMonth * 12)} a year`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5">
          <p className="font-black text-primary mb-3">Where your debt is</p>
          <div className="flex w-full rounded-full overflow-hidden mb-3" style={{ height: 12, background: 'var(--progress-track)' }}>
            {groups.map(g => <div key={g.key} style={{ width: `${(g.amount / totalDebt) * 100}%`, background: g.color }} title={`${g.label}: ${fmt(g.amount)}`} />)}
          </div>
          {groups.map(g => (
            <div key={g.key} className="flex items-center justify-between text-sm py-1">
              <span className="flex items-center gap-2 text-muted"><span className="w-2.5 h-2.5 rounded-full" style={{ background: g.color }} />{g.label}</span>
              <span className="text-primary font-semibold tnum">{fmt(g.amount)} <span className="text-xs text-muted">· {((g.amount / totalDebt) * 100).toFixed(0)}%</span></span>
            </div>
          ))}
        </div>

        <div className="card p-5 flex flex-col justify-between gap-3">
          <div>
            <p className="font-black text-primary mb-1">At your minimum payments</p>
            {atMinimums.neverPaysOff ? (
              <p className="text-sm" style={{ color: 'var(--negative)' }}>Some balances grow faster than their minimum payments, so they'd never be paid off.</p>
            ) : (
              <p className="text-sm text-primary">You'd be debt-free in <b>{monthYearLabel(atMinimums.debtFree)}</b> and pay <b style={{ color: 'var(--negative)' }}>{fmt(atMinimums.totalInterest)}</b> in interest.</p>
            )}
            {costliest && (
              <p className="text-xs text-muted mt-3">Costing you the most: <b className="text-primary">{costliest.name}</b>, about {fmt(monthlyInterest(costliest.balance, costliest.apr))} in interest every month.</p>
            )}
          </div>
          <button onClick={goPlan} className="btn-primary text-sm self-start"><Target size={14} /> Build a faster payoff plan</button>
        </div>
      </div>

      <div className="card p-3">
        {open.map(d => <DebtRow key={d.id} d={d} onOpen={onOpen} />)}
      </div>
      {lockedCard}
    </div>
  )
}

// ── One debt as a list row ───────────────────────────────────────────────────
function DebtRow({ d, onOpen }) {
  const Icon = KIND_ICON[d.kind]
  const util = d.kind === 'credit_card' ? utilization(d.balance, d.credit_limit) : null
  const original = Number(d.original_balance) || 0
  const paidPct = d.kind !== 'credit_card' && original > 0 ? Math.max(0, Math.min(100, ((original - d.balance) / original) * 100)) : null
  const promo = d.kind === 'credit_card' && d.promo_end_date && new Date(d.promo_end_date + 'T12:00:00') > new Date()
  return (
    <button onClick={() => onOpen(d.id)} className="w-full text-left flex items-center justify-between gap-3 px-2 py-3 rounded-xl transition-colors"
      style={{ borderBottom: '1px solid var(--card-border)' }}
      onMouseEnter={e => { e.currentTarget.style.background = 'var(--input-bg)' }}
      onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="icon-chip"><Icon size={17} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-primary truncate">{d.name}</p>
            {d.paid_off && <Badge tone="positive"><Check size={11} /> Paid off</Badge>}
            {promo && <Badge tone="info">{d.promo_apr}% promo</Badge>}
            {d.kind === 'student_loan' && ['deferment', 'forbearance'].includes(d.loan_status) && <Badge tone="warning">{d.loan_status}</Badge>}
          </div>
          <p className="text-xs text-muted truncate">{DEBT_KINDS[d.kind].label}{d.lender ? ` · ${d.lender}` : ''} · {d.apr}% APR · min {fmt(minPaymentOf(d))}</p>
          {util != null && (
            <div className="flex items-center gap-2 mt-1.5 max-w-xs">
              <Bar pct={util} color={TONE_COLOR[utilizationTone(util)]} height={5} />
              <span className="text-xs font-semibold tnum" style={{ color: TONE_COLOR[utilizationTone(util)] }}>{util.toFixed(0)}%</span>
            </div>
          )}
          {paidPct != null && (
            <div className="flex items-center gap-2 mt-1.5 max-w-xs">
              <Bar pct={paidPct} color="var(--positive)" height={5} />
              <span className="text-xs text-muted tnum">{paidPct.toFixed(0)}% paid</span>
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <p className="font-black text-primary tnum">{fmt(d.balance)}</p>
        <ChevronRight size={16} className="text-muted" />
      </div>
    </button>
  )
}

function ListTab({ title, items, onOpen, onAdd, empty, children }) {
  return (
    <div className="space-y-4">
      {children}
      <div className="card p-3">
        {items.length === 0 ? (
          <EmptyState Icon={HandCoins} title={`No ${title.toLowerCase()} yet`} sub={empty}>
            <button onClick={onAdd} className="btn-primary text-sm"><Plus size={14} /> Add one</button>
          </EmptyState>
        ) : items.map(d => <DebtRow key={d.id} d={d} onOpen={onOpen} />)}
      </div>
    </div>
  )
}

// ── Credit cards ─────────────────────────────────────────────────────────────
function CardsTab({ cards, onOpen, onAdd }) {
  const balance = cards.reduce((s, d) => s + Number(d.balance), 0)
  const withLimit = cards.filter(d => Number(d.credit_limit) > 0)
  const limit = withLimit.reduce((s, d) => s + Number(d.credit_limit), 0)
  const overall = limit > 0 ? (withLimit.reduce((s, d) => s + Number(d.balance), 0) / limit) * 100 : null
  const interest = cards.reduce((s, d) => s + monthlyInterest(d.balance, d.apr), 0)
  const promos = cards.filter(d => d.promo_end_date && new Date(d.promo_end_date + 'T12:00:00') > new Date())
  return (
    <ListTab title="Credit cards" items={cards} onOpen={onOpen} onAdd={onAdd} empty="Add your cards to track utilization, promo deadlines and what minimum payments really cost.">
      {cards.length > 0 && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Card balances" value={fmt(balance)} Icon={CreditCard} sub={`${cards.length} card${cards.length !== 1 ? 's' : ''}`} />
            <StatCard label="Total limit" value={limit ? fmtCompact(limit) : '—'} sub={limit ? `${fmtCompact(Math.max(0, limit - balance))} available` : 'add limits for utilization'} />
            <StatCard label="Interest / month" value={fmt(interest)} valueStyle={{ color: 'var(--negative-strong)' }} />
            <StatCard label="Promo deadlines" value={promos.length} sub={promos[0] ? `next: ${new Date(promos[0].promo_end_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}` : 'none active'} />
          </div>
          {overall != null && (
            <div className="card p-5">
              <div className="flex items-baseline justify-between mb-2">
                <p className="font-black text-primary">Overall utilization</p>
                <p className="text-2xl font-black tnum" style={{ color: TONE_COLOR[utilizationTone(overall)] }}>{overall.toFixed(0)}%</p>
              </div>
              <Bar pct={overall} color={TONE_COLOR[utilizationTone(overall)]} height={10} marker={30} />
              <p className="text-xs text-muted mt-2">Lenders like to see under 30% (the line), and under 10% is best for your credit score. It's about 30% of a FICO score.</p>
            </div>
          )}
        </>
      )}
    </ListTab>
  )
}

// ── Student loans ────────────────────────────────────────────────────────────
function StudentTab({ loans, onOpen, onAdd }) {
  const balance = loans.reduce((s, d) => s + Number(d.balance), 0)
  const federal = loans.filter(d => d.loan_type !== 'private').reduce((s, d) => s + Number(d.balance), 0)
  const priv = balance - federal
  const monthly = loans.reduce((s, d) => s + minPaymentOf(d), 0)
  const enrolled = loans.filter(d => forgivenessTarget(d.forgiveness_program) > 0)
  const typeLabel = v => STUDENT_LOAN_TYPES.find(t => t.value === v)?.label || 'Loan'
  return (
    <ListTab title="Student loans" items={loans} onOpen={onOpen} onAdd={onAdd} empty="Add each loan from studentaid.gov or your servicer to track interest, your repayment plan and forgiveness progress.">
      {loans.length > 0 && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Student debt" value={fmt(balance)} Icon={GraduationCap} sub={`${loans.length} loan${loans.length !== 1 ? 's' : ''}`} />
            <StatCard label="Federal" value={fmtCompact(federal)} sub="protections & forgiveness options" />
            <StatCard label="Private" value={fmtCompact(priv)} sub={priv > 0 ? 'often worth refinancing' : 'none'} />
            <StatCard label="Payments / month" value={fmt(monthly)} />
          </div>
          {enrolled.length > 0 && (
            <div className="card p-5">
              <p className="font-black text-primary mb-3">Forgiveness progress</p>
              {enrolled.map(d => {
                const target = forgivenessTarget(d.forgiveness_program)
                const q = Number(d.qualifying_payments) || 0
                return (
                  <div key={d.id} className="mb-3 last:mb-0">
                    <div className="flex justify-between text-xs mb-1"><span className="text-primary font-semibold">{d.name} <span className="text-muted font-normal">· {typeLabel(d.loan_type)}</span></span><span className="text-muted tnum">{q} / {target}</span></div>
                    <Bar pct={(q / target) * 100} color="var(--positive)" />
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </ListTab>
  )
}

// ── People (original IOU tracker) ───────────────────────────────────────────
function PeopleLoans({ userId, loans, reload, showModal, setShowModal }) {
  const [tab, setTab] = useState('active')
  const [form, setForm] = useState({ person_name: '', type: 'lent', amount: '', interest_rate: '', loan_date: today(), notes: '' })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (showModal) setForm({ person_name: '', type: 'lent', amount: '', interest_rate: '', loan_date: today(), notes: '' })
  }, [showModal])

  const handleSave = async e => {
    e.preventDefault()
    setSaving(true)
    const payload = { person_name: form.person_name.trim(), type: form.type, amount: parseFloat(form.amount), interest_rate: parseFloat(form.interest_rate) || 0, loan_date: form.loan_date, notes: form.notes, settled: false, user_id: userId }
    await supabase.from('loans').insert(payload)
    setSaving(false); setShowModal(false); reload()
  }
  const handleSettle = async id => { await supabase.from('loans').update({ settled: true }).eq('id', id).eq('user_id', userId); reload() }
  const handleDelete = async id => { await supabase.from('loans').delete().eq('id', id).eq('user_id', userId); reload() }

  const active = loans.filter(l => !l.settled)
  const settled = loans.filter(l => l.settled)
  const displayed = tab === 'active' ? active : settled
  const moneyLent = active.filter(l => l.type === 'lent').reduce((s, l) => s + calcWithInterest(l.amount, l.interest_rate, l.loan_date), 0)
  const moneyOwed = active.filter(l => l.type === 'borrowed').reduce((s, l) => s + calcWithInterest(l.amount, l.interest_rate, l.loan_date), 0)
  const netPosition = moneyLent - moneyOwed

  return (
    <div>
      <p className="text-sm text-muted mb-4">Money you've lent to, or borrowed from, friends and family.</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <StatCard label="Money lent out" value={fmtCompact(moneyLent)} tone="var(--positive)" sub={`${active.filter(l => l.type === 'lent').length} active`} />
        <StatCard label="Money you owe" value={fmtCompact(moneyOwed)} tone="var(--negative)" sub={`${active.filter(l => l.type === 'borrowed').length} active`} />
        <StatCard label="Net position" value={fmtCompact(netPosition)} valueStyle={netPosition < 0 ? { color: 'var(--negative-strong)' } : undefined} sub={`${settled.length} settled`} />
      </div>

      <div className="mb-4">
        <SegTabs small tabs={[{ value: 'active', label: `Active (${active.length})` }, { value: 'settled', label: `Settled (${settled.length})` }]} active={tab} onChange={setTab} />
      </div>

      <div className="card p-5">
        {displayed.length === 0 ? (
          <EmptyState Icon={Users} title={`No ${tab === 'active' ? 'active' : 'settled'} IOUs`}>
            {tab === 'active' && <button onClick={() => setShowModal(true)} className="btn-primary">+ Add an IOU</button>}
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {displayed.map(loan => {
              const currentAmt = calcWithInterest(loan.amount, loan.interest_rate, loan.loan_date)
              const interest = currentAmt - loan.amount
              const isLent = loan.type === 'lent'
              return (
                <div key={loan.id} className="flex items-center justify-between flex-wrap gap-3 p-4 rounded-xl" style={{ border: '1px solid var(--card-border)' }}>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
                      style={{ background: isLent ? 'var(--positive-bg)' : 'var(--negative-bg)', color: isLent ? 'var(--positive)' : 'var(--negative)' }}>
                      {isLent ? <ArrowUpRight size={18} /> : <ArrowDownRight size={18} />}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-primary truncate">{loan.person_name}</p>
                      <p className="text-xs text-muted">{isLent ? 'You lent' : 'You borrowed'} · {fmtDate(loan.loan_date)}</p>
                      {loan.interest_rate > 0 && <p className="text-xs text-muted">{loan.interest_rate}% APR · Interest: {fmtCompact(interest)}</p>}
                      {loan.notes && <p className="text-xs text-muted truncate">{loan.notes}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <div className="text-right">
                      <p className="font-bold" style={{ color: isLent ? 'var(--text-primary)' : 'var(--negative-strong)' }} title={fmt(currentAmt)}>{fmtCompact(currentAmt)}</p>
                      {loan.interest_rate > 0 && <p className="text-xs text-muted">Original: {fmtCompact(loan.amount)}</p>}
                    </div>
                    <div className="flex gap-1">
                      {!loan.settled && (
                        <button onClick={() => handleSettle(loan.id)} className="text-xs px-2 py-1 rounded-lg font-medium hover:opacity-80"
                          style={{ background: 'var(--positive-bg)', color: 'var(--positive)' }}>
                          <Check size={12} className="inline" /> Settle
                        </button>
                      )}
                      <button onClick={() => handleDelete(loan.id)} className="px-1 hover:opacity-60" style={{ color: 'var(--negative-strong)' }}><Trash2 size={15} /></button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <p className="font-semibold text-lg text-primary">Add an IOU</p>
              <button onClick={() => setShowModal(false)} className="text-muted hover:text-primary"><X size={20} /></button>
            </div>
            <form onSubmit={handleSave}>
              <div className="mb-4"><label className="label">Person's name</label><input className="input-field" placeholder="e.g., John Smith" value={form.person_name} onChange={e => setForm(f => ({ ...f, person_name: e.target.value }))} required /></div>
              <div className="mb-4">
                <label className="label">Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setForm(f => ({ ...f, type: 'lent' }))} className="py-3 rounded-xl text-sm font-semibold transition-colors"
                    style={{ border: form.type === 'lent' ? '1px solid var(--positive)' : '1px solid var(--card-border)', background: form.type === 'lent' ? 'var(--positive-bg)' : 'transparent', color: form.type === 'lent' ? 'var(--positive)' : 'var(--text-primary)' }}>
                    <HandCoins size={15} className="inline mr-1" /> I lent money
                  </button>
                  <button type="button" onClick={() => setForm(f => ({ ...f, type: 'borrowed' }))} className="py-3 rounded-xl text-sm font-semibold transition-colors"
                    style={{ border: form.type === 'borrowed' ? '1px solid var(--negative)' : '1px solid var(--card-border)', background: form.type === 'borrowed' ? 'var(--negative-bg)' : 'transparent', color: form.type === 'borrowed' ? 'var(--negative)' : 'var(--text-primary)' }}>
                    <Wallet size={15} className="inline mr-1" /> I borrowed
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 mb-4 items-end">
                <div><label className="label">Amount ($)</label><input className="input-field" type="number" step="0.01" min="0" placeholder="500.00" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} required /></div>
                <div><label className="label">Interest (%/yr)</label><input className="input-field" type="number" step="0.01" min="0" placeholder="0 = interest-free" value={form.interest_rate} onChange={e => setForm(f => ({ ...f, interest_rate: e.target.value }))} /></div>
              </div>
              <div className="mb-4"><label className="label">Date</label><input className="input-field" type="date" value={form.loan_date} onChange={e => setForm(f => ({ ...f, loan_date: e.target.value }))} required /></div>
              <div className="mb-6"><label className="label">Notes (optional)</label><input className="input-field" placeholder="e.g., For rent payment" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></div>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setShowModal(false)} className="btn-secondary justify-center">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary justify-center">{saving ? 'Saving...' : 'Add IOU'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
