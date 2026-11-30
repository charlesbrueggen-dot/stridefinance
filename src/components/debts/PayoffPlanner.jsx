// src/components/debts/PayoffPlanner.jsx
// Multi-debt payoff plan: pick Avalanche (highest interest first — least interest paid),
// Snowball (smallest balance first — quickest wins) or your own order, add an extra
// monthly amount, and see your debt-free date, the interest you save versus paying only
// minimums, and when each debt gets paid off.
import { useMemo, useState, useEffect } from 'react'
import { Mountain, Snowflake, ListOrdered, ArrowUp, ArrowDown, Trophy, AlertTriangle } from 'lucide-react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts'
import { fmtCurrency as fmt, fmtCompact } from '../../lib/format'
import { simulatePlan, minPaymentOf, addMonthsTo, monthYearLabel, DEBT_KINDS } from '../../lib/debtPayoff'
import { Metric, KIND_ICON, chartTooltipProps } from './debtUi'
import { durationText } from './DebtDetailModal'
import { renderLegend } from '../../lib/chartTheme'

const STRATEGIES = [
  { value: 'avalanche', label: 'Avalanche', Icon: Mountain, blurb: 'Highest interest rate first. Saves the most money.' },
  { value: 'snowball', label: 'Snowball', Icon: Snowflake, blurb: 'Smallest balance first. Quick wins keep you motivated.' },
  { value: 'custom', label: 'My order', Icon: ListOrdered, blurb: 'Pick the order yourself.' },
]

const STORE_KEY = 'stride-payoff-plan'

export default function PayoffPlanner({ debts }) {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {} } catch { return {} } })()
  const [strategy, setStrategy] = useState(saved.strategy || 'avalanche')
  const [extra, setExtra] = useState(saved.extra ?? 100)
  const [customOrder, setCustomOrder] = useState(saved.customOrder || [])
  const start = useMemo(() => new Date(), [])

  useEffect(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ strategy, extra, customOrder })) } catch { /* private mode */ }
  }, [strategy, extra, customOrder])

  const active = useMemo(() => debts.filter(d => !d.paid_off && Number(d.balance) > 0), [debts])
  // Keep the custom order in sync with whatever debts exist now
  const order = useMemo(() => {
    const ids = active.map(d => d.id)
    const kept = customOrder.filter(id => ids.includes(id))
    return [...kept, ...ids.filter(id => !kept.includes(id))]
  }, [active, customOrder])

  const totalMins = active.reduce((s, d) => s + minPaymentOf(d), 0)
  const baseline = useMemo(() => simulatePlan(active, { extra: 0, rollover: false, start }), [active, start])
  const result = useMemo(() => simulatePlan(active, { extra: Number(extra), strategy, customOrder: order, start }), [active, extra, strategy, order, start])
  const avalanche = useMemo(() => simulatePlan(active, { extra: Number(extra), strategy: 'avalanche', start }), [active, extra, start])
  const snowball = useMemo(() => simulatePlan(active, { extra: Number(extra), strategy: 'snowball', start }), [active, extra, start])

  const chartData = useMemo(() => {
    const len = Math.max(baseline.series.length, result.series.length)
    const step = Math.max(1, Math.ceil(len / 72))
    const rows = []
    for (let i = 0; i < len; i += step) {
      rows.push({
        label: monthYearLabel(addMonthsTo(start, i)),
        plan: Math.round(result.series[i]?.total ?? 0),
        minimums: Math.round(baseline.series[i]?.total ?? baseline.series[baseline.series.length - 1]?.total ?? 0),
      })
    }
    return rows
  }, [baseline, result, start])

  const move = (id, dir) => {
    const list = [...order]
    const i = list.indexOf(id), j = i + dir
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    setCustomOrder(list)
    setStrategy('custom')
  }

  if (active.length === 0) {
    return <div className="card p-6 text-center text-sm text-muted">Add a credit card or loan with a balance to build your payoff plan.</div>
  }

  const byId = Object.fromEntries(active.map(d => [d.id, d]))
  const interestSaved = baseline.totalInterest != null && result.totalInterest != null ? baseline.totalInterest - result.totalInterest : null
  const monthsSaved = baseline.months != null && result.months != null ? baseline.months - result.months : null
  const firstTarget = byId[result.order[0]]

  return (
    <div className="space-y-4">
      {/* Strategy + extra */}
      <div className="card p-5">
        <p className="font-black text-primary mb-3">1. Choose a strategy</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-5">
          {STRATEGIES.map(s => {
            const on = strategy === s.value
            return (
              <button key={s.value} onClick={() => setStrategy(s.value)}
                className="text-left rounded-xl p-3 transition-colors"
                style={{ border: `1px solid ${on ? 'var(--accent)' : 'var(--card-border)'}`, background: on ? 'var(--nav-item-active)' : 'transparent' }}>
                <p className="font-bold text-sm text-primary flex items-center gap-1.5"><s.Icon size={15} /> {s.label}</p>
                <p className="text-xs text-muted mt-1">{s.blurb}</p>
              </button>
            )
          })}
        </div>
        <p className="font-black text-primary mb-1">2. How much extra can you add each month?</p>
        <p className="text-xs text-muted mb-3">On top of your {fmt(totalMins)} in minimum payments. When a debt is paid off, its minimum rolls into the next one.</p>
        <div className="flex items-center gap-3">
          <input type="range" min="0" max="2000" step="25" value={extra} onChange={e => setExtra(Number(e.target.value))} className="flex-1" />
          <input className="input-field" style={{ width: 110 }} type="number" min="0" step="25" value={extra} onChange={e => setExtra(Math.max(0, Number(e.target.value) || 0))} />
        </div>
        <p className="text-xs text-muted mt-2">Total going to debt: <b className="text-primary">{fmt(totalMins + Number(extra))}/mo</b></p>
      </div>

      {/* Results */}
      {result.neverPaysOff ? (
        <div className="card p-5 flex gap-3 items-start" style={{ borderColor: 'var(--negative)' }}>
          <AlertTriangle size={18} style={{ color: 'var(--negative)' }} className="flex-shrink-0 mt-0.5" />
          <p className="text-sm text-primary">At this amount the interest grows faster than your payments, so the total never reaches $0. Add more each month to see a payoff date.</p>
        </div>
      ) : (
        <div className="card p-5">
          <div className="flex items-start gap-3 mb-4">
            <div className="icon-chip" style={{ background: 'var(--positive-bg)', color: 'var(--positive)' }}><Trophy size={18} /></div>
            <div>
              <p className="text-xs text-muted font-semibold">You'll be debt-free in</p>
              <p className="text-3xl font-black text-primary tnum leading-tight">{monthYearLabel(result.debtFree)}</p>
              <p className="text-xs text-muted">{durationText(result.months)} from now</p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
            <Metric label="Total interest" value={fmt(result.totalInterest)} />
            <Metric label="Interest saved" value={interestSaved != null ? fmt(interestSaved) : '—'} sub="vs. minimums only" tone={interestSaved > 0 ? 'positive' : undefined} />
            <Metric label="Time saved" value={monthsSaved != null ? durationText(monthsSaved) : 'Years'} sub={baseline.neverPaysOff ? 'minimums never finish' : 'vs. minimums only'} tone="positive" />
            <Metric label="First target" value={firstTarget?.name || '—'} sub={firstTarget ? `${firstTarget.apr}% · ${fmtCompact(firstTarget.balance)}` : undefined} />
          </div>
          <ResponsiveContainer width="100%" height={230}>
            <LineChart data={chartData} margin={{ top: 5, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} minTickGap={30} />
              <YAxis tickFormatter={v => fmtCompact(v)} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} width={56} />
              <Tooltip formatter={(v, n) => [fmt(v), n === 'plan' ? 'Your plan' : 'Minimums only']} {...chartTooltipProps} />
              <Legend content={renderLegend} />
              <Line type="monotone" dataKey="minimums" name="Minimums only" stroke="var(--negative)" strokeDasharray="5 4" dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="plan" name="Your plan" stroke="var(--positive)" dot={false} strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Order + per-debt payoff */}
      <div className="card p-5">
        <p className="font-black text-primary mb-1">Payoff order</p>
        <p className="text-xs text-muted mb-3">Every extra dollar goes to the top debt until it's gone, then the next.{strategy !== 'custom' && ' Use the arrows to set your own order.'}</p>
        {result.order.map((id, idx) => {
          const d = byId[id]
          const info = result.perDebt[id] || {}
          const Icon = KIND_ICON[d.kind]
          return (
            <div key={id} className="list-row">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xs font-black text-muted w-5 text-center">{idx + 1}</span>
                <div className="icon-chip" style={{ width: 34, height: 34, borderRadius: 10 }}><Icon size={15} /></div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-primary truncate">{d.name}</p>
                  <p className="text-xs text-muted">{DEBT_KINDS[d.kind].label} · {fmt(d.balance)} · {d.apr}% · min {fmt(minPaymentOf(d))}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <div className="text-right">
                  <p className="text-sm font-bold text-primary">{info.paidOffDate ? monthYearLabel(info.paidOffDate) : '—'}</p>
                  <p className="text-xs text-muted">{info.interest != null ? `${fmt(info.interest)} interest` : ''}</p>
                </div>
                <div className="flex flex-col">
                  <button onClick={() => move(id, -1)} disabled={idx === 0} className="text-muted hover:text-primary disabled:opacity-25"><ArrowUp size={14} /></button>
                  <button onClick={() => move(id, 1)} disabled={idx === result.order.length - 1} className="text-muted hover:text-primary disabled:opacity-25"><ArrowDown size={14} /></button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Avalanche vs Snowball */}
      {!avalanche.neverPaysOff && !snowball.neverPaysOff && active.length > 1 && (
        <div className="card p-5">
          <p className="font-black text-primary mb-3">Avalanche vs. Snowball</p>
          <div className="grid grid-cols-2 gap-3">
            {[['Avalanche', avalanche, Mountain], ['Snowball', snowball, Snowflake]].map(([name, r, I]) => (
              <div key={name} className="rounded-xl p-3" style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)' }}>
                <p className="text-sm font-bold text-primary flex items-center gap-1.5 mb-1"><I size={14} /> {name}</p>
                <p className="text-xs text-muted">Debt-free {monthYearLabel(r.debtFree)}</p>
                <p className="text-xs text-muted">Interest {fmt(r.totalInterest)}</p>
                <p className="text-xs text-muted">First debt gone {monthYearLabel(addMonthsTo(start, Math.min(...Object.values(r.perDebt).map(p => p.paidOffMonth ?? 1e9))))}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted mt-3">
            {Math.abs(snowball.totalInterest - avalanche.totalInterest) < 1
              ? 'Both cost about the same here, so pick whichever keeps you motivated.'
              : `Avalanche saves ${fmt(snowball.totalInterest - avalanche.totalInterest)} more in interest. Snowball pays off your first debt sooner.`}
          </p>
        </div>
      )}
    </div>
  )
}
