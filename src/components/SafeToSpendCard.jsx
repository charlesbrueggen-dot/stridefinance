// src/components/SafeToSpendCard.jsx
// The Dashboard's headline number: how much is left to spend this month after money
// that's already spoken for (math in src/lib/safeToSpend.js).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Wallet, ChevronDown, ChevronUp, CalendarDays, Info } from 'lucide-react'
import { fmtCurrency as fmt } from '../lib/format'

const shortDate = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export default function SafeToSpendCard({ data, onToggleGoals }) {
  const [open, setOpen] = useState(false)

  if (!data.hasIncome) {
    return (
      <div className="card p-5 mb-4 flex items-start gap-3">
        <div className="icon-chip" style={{ background: 'var(--positive-bg)', color: 'var(--positive)' }}><Wallet size={18} /></div>
        <div>
          <p className="font-black text-primary">Safe to Spend</p>
          <p className="text-sm text-muted mt-0.5">
            Add your paycheck on the <Link to="/income?add=1" className="text-primary font-semibold underline">Income</Link> page (set it to repeat weekly, every two weeks or monthly) and Stride will show how much you can safely spend each day.
          </p>
        </div>
      </div>
    )
  }

  const over = data.safe < 0
  const tone = over ? 'var(--negative)' : data.spentPct > data.monthProgressPct + 15 ? 'var(--warning)' : 'var(--positive)'
  const rows = [
    { label: data.incomeStillComing > 0 ? `Income this month (${fmt(data.incomeStillComing)} still coming)` : 'Income this month', amount: data.income, sign: '' },
    { label: 'Already spent', amount: -data.spent },
    { label: `Bills & subscriptions still due (${data.bills.filter(b => b.type === 'bill').length})`, amount: -data.billsTotal, hide: data.billsTotal === 0 },
    { label: 'Debt minimums still due', amount: -data.debtTotal, hide: data.debtTotal === 0 },
    { label: `Set aside for goals (${data.goalItems.length})`, amount: -data.goalsTotal, hide: data.goalsTotal === 0 || !data.goalsIncluded },
  ].filter(r => !r.hide)

  return (
    <div className="card p-5 mb-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <p className="text-sm font-semibold text-muted flex items-center gap-1.5"><Wallet size={14} /> Safe to spend this month</p>
          <p className="text-4xl sm:text-5xl font-black tnum leading-tight mt-1" style={{ color: over ? 'var(--negative-strong)' : 'var(--text-primary)' }}>
            {over ? '−' : ''}{fmt(Math.abs(data.safe))}
          </p>
          <p className="text-sm text-muted mt-1">
            {over
              ? `You're ${fmt(Math.abs(data.safe))} over what's left for the month.`
              : <>That's about <b className="text-primary">{fmt(data.perDay)} a day</b> for the next {data.daysLeft} day{data.daysLeft !== 1 ? 's' : ''}.</>}
          </p>
        </div>
        {data.bills.length > 0 && (
          <div className="min-w-[200px]">
            <p className="text-xs font-bold text-muted mb-1.5 flex items-center gap-1"><CalendarDays size={12} /> Coming up</p>
            {data.bills.slice(0, 3).map((b, i) => (
              <div key={i} className="flex justify-between gap-4 text-xs py-0.5">
                <span className="text-primary truncate">{b.name}</span>
                <span className="text-muted tnum whitespace-nowrap">{shortDate(b.date)} · {fmt(b.amount)}</span>
              </div>
            ))}
            {data.bills.length > 3 && <p className="text-xs text-muted mt-0.5">+{data.bills.length - 3} more</p>}
          </div>
        )}
      </div>

      {/* Spent vs. time gauge — the tick marks how far through the month we are */}
      <div className="mt-4">
        <div className="relative w-full rounded-full overflow-hidden" style={{ height: 10, background: 'var(--progress-track)' }}>
          <div className="h-full rounded-full" style={{ width: `${data.spentPct}%`, background: tone, transition: 'width .5s ease' }} />
          <div className="absolute top-0 bottom-0" style={{ left: `${data.monthProgressPct}%`, width: 2, background: 'var(--text-primary)', opacity: 0.45 }} />
        </div>
        <div className="flex justify-between text-xs text-muted mt-1.5">
          <span>{Math.round(data.spentPct)}% of income spent</span>
          <span>{Math.round(data.monthProgressPct)}% of the month gone</span>
        </div>
      </div>

      <button onClick={() => setOpen(o => !o)} className="text-xs font-semibold text-muted hover:text-primary mt-3 inline-flex items-center gap-1">
        {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />} How this is worked out
      </button>
      {open && (
        <div className="mt-2 rounded-xl p-3 text-sm" style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)' }}>
          {rows.map(r => (
            <div key={r.label} className="flex justify-between gap-3 py-1">
              <span className="text-muted">{r.label}</span>
              <span className="tnum font-semibold" style={{ color: r.amount < 0 ? 'var(--text-primary)' : 'var(--positive)' }}>{r.amount < 0 ? '−' : ''}{fmt(Math.abs(r.amount))}</span>
            </div>
          ))}
          {data.goalsTotal > 0 && (
            <label className="flex items-start gap-2 py-2 text-xs cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={data.goalsIncluded} onChange={e => onToggleGoals?.(e.target.checked)} />
              <span className="text-primary">
                Set aside money for my savings goals ({fmt(data.goalsTotal)} this month)
                {data.goalsTooBig && <span className="block text-muted mt-0.5">Your goals need more each month than is left after bills — consider a later target date on the Goals page.</span>}
              </span>
            </label>
          )}
          <div className="flex justify-between gap-3 pt-2 mt-1 font-bold" style={{ borderTop: '1px solid var(--card-border)' }}>
            <span className="text-primary">Safe to spend</span>
            <span className="tnum text-primary">{over ? '−' : ''}{fmt(Math.abs(data.safe))}</span>
          </div>
          <p className="text-xs text-muted mt-2 flex gap-1.5"><Info size={12} className="flex-shrink-0 mt-0.5" />
            Income uses your repeating paychecks (or what's arrived, if that's more). Bills come from Subscriptions, minimums from Loans &amp; Debts, and goal amounts from goals with a target date.
          </p>
        </div>
      )}
    </div>
  )
}
