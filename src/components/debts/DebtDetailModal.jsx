// src/components/debts/DebtDetailModal.jsx
// Everything about one debt: key numbers, type-specific insights (card utilization &
// minimum-payment trap & promo countdown; student-loan forgiveness progress; installment
// progress), a "what if I pay more?" calculator with a payoff chart, a "pay off by" target,
// and a payment log.
import { useEffect, useMemo, useState } from 'react'
import { X, Pencil, Trash2, CheckCircle2, AlertTriangle, Plus, Clock, Link2 } from 'lucide-react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { supabase } from '../../lib/supabase'
import { fmtCurrency as fmt, fmtCompact } from '../../lib/format'
import {
  DEBT_KINDS, STUDENT_LOAN_TYPES, REPAYMENT_PLANS, LOAN_STATUSES, FORGIVENESS_PROGRAMS, forgivenessTarget,
  payoffSingle, paymentForMonths, minPaymentOf, monthlyInterest, dailyInterest, utilization, utilizationTone,
  addMonthsTo, monthsBetween, monthYearLabel,
} from '../../lib/debtPayoff'
import { Bar, Metric, Badge, TONE_COLOR, KIND_ICON, chartTooltipProps } from './debtUi'

const label = (list, v) => list.find(o => o.value === v)?.label || '—'
// Local calendar date (toISOString would give tomorrow's date in the evening for US time zones)
const today = () => new Date().toLocaleDateString('en-CA')
const durationText = months => {
  if (months == null) return 'Never'
  const y = Math.floor(months / 12), m = months % 12
  return [y ? `${y} yr` : '', m ? `${m} mo` : ''].filter(Boolean).join(' ') || '0 mo'
}

export default function DebtDetailModal({ debt, userId, onClose, onEdit, onChanged }) {
  const Icon = KIND_ICON[debt.kind]
  const isCard = debt.kind === 'credit_card'
  const isStudent = debt.kind === 'student_loan'
  const balance = Number(debt.balance) || 0
  const apr = Number(debt.apr) || 0
  const minPay = minPaymentOf(debt)
  const start = useMemo(() => new Date(), [])

  const [extra, setExtra] = useState(0)
  const [lump, setLump] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [payments, setPayments] = useState([])
  const [showPay, setShowPay] = useState(false)
  const [payForm, setPayForm] = useState({ amount: minPay ? minPay.toFixed(2) : '', paid_on: today(), reduce: true, forgiveness: isStudent && debt.forgiveness_program && debt.forgiveness_program !== 'none', note: '' })
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const loadPayments = async () => {
    const { data } = await supabase.from('debt_payments').select('*').eq('debt_id', debt.id).order('paid_on', { ascending: false })
    setPayments(data || [])
  }
  useEffect(() => { loadPayments() }, [debt.id])

  const base = useMemo(() => payoffSingle(debt, minPay, { start }), [debt, minPay, start])
  const plan = useMemo(() => payoffSingle(debt, minPay + Number(extra), { start, oneTime: Number(lump) || 0 }), [debt, minPay, extra, lump, start])
  const changed = Number(extra) > 0 || Number(lump) > 0
  const monthsSaved = base.months != null && plan.months != null ? base.months - plan.months : null
  const interestSaved = base.totalInterest != null && plan.totalInterest != null ? base.totalInterest - plan.totalInterest : null

  const chartData = useMemo(() => {
    const len = Math.max(base.schedule.length, plan.schedule.length)
    const step = Math.max(1, Math.ceil(len / 60))
    const rows = []
    for (let i = 0; i < len; i += step) {
      rows.push({
        label: monthYearLabel(addMonthsTo(start, i)),
        current: Math.round(base.schedule[i]?.balance ?? 0),
        ...(changed ? { plan: Math.round(plan.schedule[i]?.balance ?? 0) } : {}),
      })
    }
    return rows
  }, [base, plan, changed, start])

  // Card specifics
  const util = isCard ? utilization(balance, debt.credit_limit) : null
  const promoActive = isCard && debt.promo_end_date && debt.promo_apr != null && new Date(debt.promo_end_date + 'T12:00:00') > new Date()
  const promoMonthsLeft = promoActive ? Math.max(1, monthsBetween(new Date(), new Date(debt.promo_end_date + 'T12:00:00'))) : null
  const promoPayment = promoActive ? paymentForMonths(balance, debt.promo_apr, promoMonthsLeft) : null

  // Student-loan specifics
  const fTarget = isStudent ? forgivenessTarget(debt.forgiveness_program) : 0
  const qualifying = Number(debt.qualifying_payments) || 0
  const fRemaining = Math.max(0, fTarget - qualifying)
  const accruingDuringPause = isStudent && ['deferment', 'forbearance', 'in_school', 'grace'].includes(debt.loan_status) && debt.loan_type !== 'federal_subsidized'

  // Installment progress
  const original = Number(debt.original_balance) || 0
  const paidPct = original > 0 ? Math.max(0, Math.min(100, ((original - balance) / original) * 100)) : null
  const scheduledEnd = debt.start_date && debt.term_months ? addMonthsTo(new Date(debt.start_date + 'T12:00:00'), Number(debt.term_months)) : null

  const targetMonths = targetDate ? monthsBetween(new Date(), new Date(targetDate + 'T12:00:00')) : null
  const targetPayment = targetMonths && targetMonths > 0 ? paymentForMonths(balance, apr, targetMonths) : null

  const interestPortion = monthlyInterest(balance, apr)
  const payAmount = Number(payForm.amount) || 0
  const principalPortion = Math.max(0, payAmount - interestPortion)

  const recordPayment = async e => {
    e.preventDefault()
    if (payAmount <= 0) return
    setBusy(true)
    await supabase.from('debt_payments').insert({
      user_id: userId, debt_id: debt.id, amount: payAmount, paid_on: payForm.paid_on,
      counts_toward_forgiveness: !!payForm.forgiveness, note: payForm.note || null,
    })
    const updates = { updated_at: new Date().toISOString() }
    if (payForm.reduce && !debt._linkedAccount) updates.balance = Math.max(0, +(balance - principalPortion).toFixed(2))
    if (payForm.forgiveness) updates.qualifying_payments = qualifying + 1
    if (updates.balance === 0) updates.paid_off = true
    await supabase.from('debts').update(updates).eq('id', debt.id).eq('user_id', userId)
    setBusy(false); setShowPay(false)
    loadPayments(); onChanged()
  }

  const deletePayment = async id => {
    await supabase.from('debt_payments').delete().eq('id', id).eq('user_id', userId)
    loadPayments()
  }

  const markPaidOff = async () => {
    await supabase.from('debts').update({ paid_off: !debt.paid_off, balance: debt.paid_off ? balance : 0, updated_at: new Date().toISOString() }).eq('id', debt.id).eq('user_id', userId)
    onChanged(); onClose()
  }

  const deleteDebt = async () => {
    await supabase.from('debts').delete().eq('id', debt.id).eq('user_id', userId)
    onChanged(); onClose()
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 760, padding: 24 }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="icon-chip"><Icon size={18} /></div>
            <div className="min-w-0">
              <p className="font-black text-lg text-primary truncate">{debt.name}</p>
              <p className="text-xs text-muted truncate">
                {DEBT_KINDS[debt.kind].label}{debt.lender ? ` · ${debt.lender}` : ''}{debt.due_day ? ` · due on the ${ordinal(debt.due_day)}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button onClick={onEdit} className="btn-secondary text-xs" style={{ padding: '6px 10px' }}><Pencil size={13} /> Edit</button>
            <button onClick={onClose} className="text-muted hover:text-primary p-1"><X size={20} /></button>
          </div>
        </div>

        {debt._linkedAccount && (
          <p className="text-xs text-muted mb-3 flex items-center gap-1.5"><Link2 size={12} /> Balance comes from your linked account “{debt._linkedAccount.name}”.</p>
        )}

        {/* Key numbers */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-5">
          <Metric label="Balance" value={fmt(balance)} />
          <Metric label="APR" value={`${apr}%`} sub={promoActive ? `${debt.promo_apr}% promo now` : undefined} />
          <Metric label="Minimum / mo" value={fmt(minPay)} sub={Number(debt.minimum_payment) > 0 ? undefined : 'estimated'} />
          <Metric label="Interest / mo" value={fmt(interestPortion)} sub={`${fmt(dailyInterest(balance, apr))} a day`} tone={interestPortion > 0 ? 'negative' : undefined} />
        </div>

        {/* Type-specific insight panels */}
        {isCard && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
            <div className="card p-4">
              <p className="text-sm font-bold text-primary mb-1">Credit utilization</p>
              {util == null ? (
                <p className="text-xs text-muted">Add your credit limit to see how this card affects your credit score.</p>
              ) : (
                <>
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-2xl font-black tnum" style={{ color: TONE_COLOR[utilizationTone(util)] }}>{util.toFixed(0)}%</span>
                    <span className="text-xs text-muted">{fmt(Math.max(0, debt.credit_limit - balance))} available of {fmtCompact(debt.credit_limit)}</span>
                  </div>
                  <Bar pct={util} color={TONE_COLOR[utilizationTone(util)]} marker={30} />
                  <p className="text-xs text-muted mt-2">
                    {util < 10 ? 'Excellent — under 10% is ideal for your score.' : util < 30 ? 'Good — under the 30% guideline.' : `Above 30% can lower your score. Paying ${fmt(balance - debt.credit_limit * 0.3)} gets you under 30%.`}
                  </p>
                </>
              )}
            </div>
            <div className="card p-4">
              <p className="text-sm font-bold text-primary mb-1">Minimum-payment trap</p>
              {base.neverPaysOff ? (
                <p className="text-sm" style={{ color: 'var(--negative)' }}><AlertTriangle size={14} className="inline mr-1" />The minimum doesn't cover the interest — this balance will never go down.</p>
              ) : (
                <p className="text-sm text-primary">
                  Paying only the minimum takes <b>{durationText(base.months)}</b> and costs <b style={{ color: 'var(--negative)' }}>{fmt(base.totalInterest)}</b> in interest.
                </p>
              )}
              {promoActive && (
                <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--card-border)' }}>
                  <p className="text-xs font-bold text-primary flex items-center gap-1"><Clock size={12} /> {debt.promo_apr}% promo ends {new Date(debt.promo_end_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</p>
                  <p className="text-xs text-muted mt-1">Pay <b className="text-primary">{fmt(promoPayment)}/mo</b> for {promoMonthsLeft} month{promoMonthsLeft !== 1 ? 's' : ''} to clear it before the rate jumps to {apr}%.</p>
                </div>
              )}
              {Number(debt.annual_fee) > 0 && <p className="text-xs text-muted mt-2">Annual fee: {fmt(debt.annual_fee)}</p>}
            </div>
          </div>
        )}

        {isStudent && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
            <div className="card p-4 space-y-1.5 text-sm">
              <p className="font-bold text-primary mb-1">Loan details</p>
              <Row k="Type" v={label(STUDENT_LOAN_TYPES, debt.loan_type)} />
              <Row k="Repayment plan" v={label(REPAYMENT_PLANS, debt.repayment_plan)} />
              <Row k="Status" v={label(LOAN_STATUSES, debt.loan_status)} />
              {original > 0 && <Row k="Original amount" v={fmt(original)} />}
              {paidPct != null && <div className="pt-1"><Bar pct={paidPct} color="var(--positive)" /><p className="text-xs text-muted mt-1">{paidPct.toFixed(0)}% paid off</p></div>}
              {accruingDuringPause && (
                <p className="text-xs pt-1" style={{ color: 'var(--warning)' }}><AlertTriangle size={12} className="inline mr-1" />Interest keeps building while payments are paused — about {fmt(monthlyInterest(balance, apr))} a month.</p>
              )}
              {debt.repayment_plan === 'save' && (
                <p className="text-xs pt-1" style={{ color: 'var(--warning)' }}>The SAVE plan has ended. Check studentaid.gov for the plan you've been moved to.</p>
              )}
            </div>
            <div className="card p-4">
              <p className="font-bold text-primary text-sm mb-1">Forgiveness progress</p>
              {fTarget > 0 ? (
                <>
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-2xl font-black text-primary tnum">{qualifying}<span className="text-sm text-muted font-semibold"> / {fTarget}</span></span>
                    <span className="text-xs text-muted">{label(FORGIVENESS_PROGRAMS, debt.forgiveness_program).replace(/ \(.*\)/, '')}</span>
                  </div>
                  <Bar pct={(qualifying / fTarget) * 100} color="var(--positive)" />
                  <p className="text-xs text-muted mt-2">
                    {fRemaining === 0 ? 'You may be eligible to apply now.' : `${fRemaining} qualifying payments to go — about ${monthYearLabel(addMonthsTo(new Date(), fRemaining))} if you pay every month.`}
                  </p>
                  {plan.months != null && fRemaining > 0 && plan.months < fRemaining && (
                    <p className="text-xs mt-1" style={{ color: 'var(--warning)' }}>At this payment you'd pay it off before forgiveness kicks in — extra payments may not help you here.</p>
                  )}
                </>
              ) : (
                <p className="text-xs text-muted">Not enrolled in a forgiveness program. Public-service and nonprofit workers may qualify for PSLF — check studentaid.gov.</p>
              )}
            </div>
          </div>
        )}

        {!isCard && !isStudent && (original > 0 || scheduledEnd) && (
          <div className="card p-4 mb-5">
            <div className="flex items-center justify-between mb-2 text-sm">
              <p className="font-bold text-primary">Loan progress</p>
              {scheduledEnd && <p className="text-xs text-muted">Scheduled payoff: {monthYearLabel(scheduledEnd)}</p>}
            </div>
            {paidPct != null && <><Bar pct={paidPct} color="var(--positive)" /><p className="text-xs text-muted mt-1.5">{fmt(original - balance)} of {fmt(original)} paid · {paidPct.toFixed(0)}%</p></>}
          </div>
        )}

        {/* What-if calculator */}
        <div className="card p-4 mb-5">
          <p className="font-bold text-primary mb-3">What if I pay more?</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="label mb-0">Extra each month</label>
                <span className="text-sm font-black text-primary tnum">+{fmt(extra)}</span>
              </div>
              <input type="range" min="0" max={Math.max(500, Math.ceil(balance / 10 / 50) * 50)} step="10" value={extra} onChange={e => setExtra(Number(e.target.value))} />
            </div>
            <div>
              <label className="label">One-time payment now ($)</label>
              <input className="input-field" type="number" min="0" step="1" value={lump} onChange={e => setLump(e.target.value)} placeholder="e.g., tax refund" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
            <Metric label="Debt-free" value={plan.months != null ? monthYearLabel(addMonthsTo(start, plan.months)) : 'Never'} sub={durationText(plan.months)} />
            <Metric label="Total interest" value={plan.totalInterest != null ? fmt(plan.totalInterest) : '—'} />
            <Metric label="Time saved" value={changed && monthsSaved != null ? durationText(monthsSaved) : '—'} tone={changed && monthsSaved > 0 ? 'positive' : undefined} />
            <Metric label="Interest saved" value={changed && interestSaved != null ? fmt(interestSaved) : '—'} tone={changed && interestSaved > 0 ? 'positive' : undefined} />
          </div>
          {chartData.length > 1 && (
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={chartData} margin={{ top: 5, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} minTickGap={30} />
                <YAxis tickFormatter={v => fmtCompact(v)} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} width={56} />
                <Tooltip formatter={(v, n) => [fmt(v), n === 'plan' ? 'With extra' : 'Minimum only']} {...chartTooltipProps} />
                <Area type="monotone" dataKey="current" stroke="var(--negative)" fill="var(--negative)" fillOpacity={0.08} strokeWidth={2} />
                {changed && <Area type="monotone" dataKey="plan" stroke="var(--positive)" fill="var(--positive)" fillOpacity={0.15} strokeWidth={2} />}
              </AreaChart>
            </ResponsiveContainer>
          )}
          <div className="mt-4 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 items-end" style={{ borderTop: '1px solid var(--card-border)' }}>
            <div>
              <label className="label">I want this paid off by</label>
              <input className="input-field" type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)} />
            </div>
            <p className="text-sm text-primary">
              {targetPayment ? <>Pay <b>{fmt(targetPayment)}/mo</b> ({targetPayment > minPay ? `${fmt(targetPayment - minPay)} above` : 'within'} your minimum).</> : <span className="text-muted text-xs">Pick a date to see the monthly payment you'd need.</span>}
            </p>
          </div>
        </div>

        {/* Payments */}
        <div className="card p-4 mb-5">
          <div className="flex items-center justify-between mb-3">
            <p className="font-bold text-primary">Payments</p>
            {!showPay && <button onClick={() => setShowPay(true)} className="btn-primary text-xs" style={{ padding: '6px 12px' }}><Plus size={13} /> Log a payment</button>}
          </div>
          {showPay && (
            <form onSubmit={recordPayment} className="rounded-xl p-3 mb-3 space-y-3" style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)' }}>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="label">Amount ($)</label><input className="input-field" type="number" step="0.01" min="0.01" required value={payForm.amount} onChange={e => setPayForm(f => ({ ...f, amount: e.target.value }))} /></div>
                <div><label className="label">Date</label><input className="input-field" type="date" required value={payForm.paid_on} onChange={e => setPayForm(f => ({ ...f, paid_on: e.target.value }))} /></div>
              </div>
              {!debt._linkedAccount && (
                <label className="flex items-start gap-2 text-xs text-primary cursor-pointer">
                  <input type="checkbox" checked={payForm.reduce} onChange={e => setPayForm(f => ({ ...f, reduce: e.target.checked }))} className="mt-0.5" />
                  <span>Lower the balance by the principal part — about {fmt(principalPortion)} (the other {fmt(Math.min(payAmount, interestPortion))} is this month's interest).</span>
                </label>
              )}
              {isStudent && fTarget > 0 && (
                <label className="flex items-center gap-2 text-xs text-primary cursor-pointer">
                  <input type="checkbox" checked={payForm.forgiveness} onChange={e => setPayForm(f => ({ ...f, forgiveness: e.target.checked }))} />
                  Counts as a qualifying forgiveness payment
                </label>
              )}
              <input className="input-field" placeholder="Note (optional)" value={payForm.note} onChange={e => setPayForm(f => ({ ...f, note: e.target.value }))} />
              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => setShowPay(false)} className="btn-secondary text-xs" style={{ padding: '6px 12px' }}>Cancel</button>
                <button type="submit" disabled={busy} className="btn-primary text-xs" style={{ padding: '6px 12px' }}>{busy ? 'Saving…' : 'Save payment'}</button>
              </div>
            </form>
          )}
          {payments.length === 0 ? (
            <p className="text-xs text-muted">No payments logged yet. Logging them builds a history and keeps the balance current.</p>
          ) : (
            <div>
              {payments.map(p => (
                <div key={p.id} className="list-row">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-primary tnum">{fmt(p.amount)}</p>
                    <p className="text-xs text-muted truncate">
                      {new Date(p.paid_on + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      {p.counts_toward_forgiveness ? ' · qualifying' : ''}{p.note ? ` · ${p.note}` : ''}
                    </p>
                  </div>
                  <button onClick={() => deletePayment(p.id)} className="text-muted hover:opacity-70" title="Remove from history"><Trash2 size={14} /></button>
                </div>
              ))}
              <p className="text-xs text-muted mt-2">Total logged: {fmt(payments.reduce((s, p) => s + Number(p.amount), 0))}</p>
            </div>
          )}
        </div>

        {debt.notes && <p className="text-xs text-muted mb-4">Notes: {debt.notes}</p>}

        {/* Danger / status actions */}
        <div className="flex flex-wrap gap-2 justify-between">
          <button onClick={markPaidOff} className="btn-secondary text-sm"><CheckCircle2 size={14} /> {debt.paid_off ? 'Mark as not paid off' : 'Mark as paid off'}</button>
          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted">Delete this debt and its payments?</span>
              <button onClick={() => setConfirmDelete(false)} className="btn-secondary text-xs" style={{ padding: '6px 10px' }}>Keep</button>
              <button onClick={deleteDebt} className="text-xs font-bold px-3 py-1.5 rounded-lg" style={{ background: 'var(--negative)', color: '#fff' }}>Delete</button>
            </div>
          ) : (
            <button onClick={() => setConfirmDelete(true)} className="text-sm font-semibold inline-flex items-center gap-1.5 px-3" style={{ color: 'var(--negative)' }}><Trash2 size={14} /> Delete</button>
          )}
        </div>
      </div>
    </div>
  )
}

function Row({ k, v }) {
  return <div className="flex justify-between gap-3"><span className="text-muted text-xs">{k}</span><span className="text-primary text-xs font-semibold text-right">{v}</span></div>
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

export { durationText }
