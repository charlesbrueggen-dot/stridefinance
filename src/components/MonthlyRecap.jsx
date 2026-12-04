// src/components/MonthlyRecap.jsx
// "Your October in review" — last month at a glance (math in src/lib/monthlyRecap.js).
// Dismissible per month; a small pill brings it back.
import { useState } from 'react'
import { CalendarCheck, X, TrendingDown, TrendingUp, Sparkles, AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { fmtCurrency as fmt, plural } from '../lib/format'
import { monthName } from '../lib/monthlyRecap'

const TONE_ICON = { positive: CheckCircle2, warning: AlertTriangle, negative: AlertTriangle, info: Info }
const TONE_COLOR = { positive: 'var(--positive)', warning: 'var(--warning)', negative: 'var(--negative)', info: 'var(--info)' }

function Change({ pct, goodWhenDown, prev }) {
  if (pct == null || !isFinite(pct)) return <span className="text-xs text-muted">no prior month</span>
  const down = pct < 0
  const good = goodWhenDown ? down : !down
  const Icon = down ? TrendingDown : TrendingUp
  return (
    <span className="text-xs font-semibold inline-flex items-center gap-0.5" style={{ color: Math.abs(pct) < 1 ? 'var(--text-muted)' : good ? 'var(--positive)' : 'var(--negative)' }}>
      <Icon size={12} /> {Math.abs(Math.round(pct))}% vs. {prev}
    </span>
  )
}

export default function MonthlyRecap({ recap, storageKey }) {
  const key = `${storageKey}-${recap.month}`
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(key) === '1' } catch { return false } })
  const name = monthName(recap.month)
  const prevName = monthName(recap.prev, { month: 'short' })

  if (!recap.hasData) return null

  const toggle = v => {
    setHidden(v)
    try { v ? localStorage.setItem(key, '1') : localStorage.removeItem(key) } catch { /* private mode */ }
  }

  if (hidden) {
    return (
      <button onClick={() => toggle(false)} className="mb-4 text-xs font-semibold px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 text-muted hover:text-primary"
        style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)' }}>
        <CalendarCheck size={13} /> See your {name} recap
      </button>
    )
  }

  const stats = [
    { label: 'Spent', value: fmt(recap.spent), change: <Change pct={recap.spentChangePct} goodWhenDown prev={prevName} />, },
    { label: 'Earned', value: fmt(recap.income), change: <Change pct={recap.incomeChangePct} prev={prevName} /> },
    { label: 'Left over', value: `${recap.net >= 0 ? '+' : '−'}${fmt(Math.abs(recap.net))}`, tone: recap.net < 0 ? 'var(--negative-strong)' : undefined, sub: recap.savingsRate != null ? `${recap.savingsRate}% saved` : '' },
    { label: 'Daily average', value: fmt(recap.dailyAverage), sub: plural(recap.txnCount, 'purchase') },
  ]

  return (
    <div className="card p-5 mb-6">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="icon-chip" style={{ background: 'var(--info-bg)', color: 'var(--info)' }}><CalendarCheck size={18} /></div>
          <div>
            <p className="font-black text-primary">Your {name} in review</p>
            <p className="text-xs text-muted">Compared with {prevName}</p>
          </div>
        </div>
        <button onClick={() => toggle(true)} className="text-muted hover:text-primary" title="Hide until next month"><X size={18} /></button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        {stats.map(s => (
          <div key={s.label}>
            <p className="text-xs text-muted font-semibold">{s.label}</p>
            <p className="text-xl font-black text-primary tnum" style={s.tone ? { color: s.tone } : undefined}>{s.value}</p>
            {s.change ? <div>{s.change}</div> : <p className="text-xs text-muted">{s.sub}</p>}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div>
          <p className="text-xs font-bold text-muted mb-2">Where it went</p>
          {recap.topCategories.map(c => (
            <div key={c.name} className="mb-2">
              <div className="flex justify-between text-sm mb-1">
                <span className="text-primary">{c.name}</span>
                <span className="text-muted tnum">{fmt(c.amount)} · {Math.round(c.pct)}%</span>
              </div>
              <div className="w-full rounded-full overflow-hidden" style={{ height: 6, background: 'var(--progress-track)' }}>
                <div className="h-full rounded-full" style={{ width: `${c.pct}%`, background: 'var(--accent)' }} />
              </div>
            </div>
          ))}
          {recap.largestPurchase && (
            <p className="text-xs text-muted mt-2">Biggest purchase: <span className="text-primary font-semibold">{recap.largestPurchase.description}</span> · {fmt(recap.largestPurchase.amount)}</p>
          )}
        </div>
        <div>
          <p className="text-xs font-bold text-muted mb-2 flex items-center gap-1"><Sparkles size={12} /> Highlights</p>
          {recap.highlights.length === 0 ? (
            <p className="text-sm text-muted">A steady month — nothing unusual stood out.</p>
          ) : recap.highlights.slice(0, 5).map((h, i) => {
            const Icon = TONE_ICON[h.tone]
            return (
              <div key={i} className="flex gap-2 text-sm py-1">
                <Icon size={15} className="flex-shrink-0 mt-0.5" style={{ color: TONE_COLOR[h.tone] }} />
                <span className="text-primary">{h.text}</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
