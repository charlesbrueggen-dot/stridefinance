// src/components/SafeToSpendCard.jsx
// The Dashboard hero: one big number, how much is left to spend this month after
// money that's already spoken for (math in src/lib/safeToSpend.js).
// `children` renders top right (the "+ Add" button).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { fmtCurrency as fmt } from '../lib/format'
import { Money } from './ui'

export default function SafeToSpendCard({ data, onToggleGoals, children }) {
  const [open, setOpen] = useState(false)

  if (!data.hasIncome) {
    return (
      <header className="dash-hero">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="hero-label">Left to spend this month</h1>
            <p className="money-hero text-muted" aria-hidden="true">$0<span className="money-cents">.00</span></p>
            <p className="hero-line">
              Add your paycheck on the <Link to="/income?add=1" className="text-primary font-semibold underline underline-offset-2">Income</Link> page
              and set how often it repeats. We'll work out what's left each month.
            </p>
          </div>
          {children}
        </div>
      </header>
    )
  }

  const over = data.safe < 0
  const rows = [
    { label: data.incomeStillComing > 0 ? `Income this month (${fmt(data.incomeStillComing)} still coming)` : 'Income this month', amount: data.income },
    { label: 'Already spent', amount: -data.spent },
    { label: `Bills and subscriptions still due (${data.bills.filter(b => b.type === 'bill').length})`, amount: -data.billsTotal, hide: data.billsTotal === 0 },
    { label: 'Debt minimums still due', amount: -data.debtTotal, hide: data.debtTotal === 0 },
    { label: `Set aside for goals (${data.goalItems.length})`, amount: -data.goalsTotal, hide: data.goalsTotal === 0 || !data.goalsIncluded },
  ].filter(r => !r.hide)

  return (
    <header className="dash-hero">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="hero-label">Left to spend this month</h1>
          <p className="money-hero" style={over ? { color: 'var(--negative-strong)' } : undefined}>
            <Money value={data.safe} />
          </p>
          <p className="hero-line">
            <span className="tnum text-primary font-medium">{fmt(data.spent)}</span> spent of{' '}
            <span className="tnum text-primary font-medium">{fmt(data.income)}</span> income.
            {!over && data.perDay > 0 && <> About <span className="tnum">{fmt(data.perDay)}</span> a day for the next {data.daysLeft} day{data.daysLeft !== 1 ? 's' : ''}.</>}
          </p>
        </div>
        {children}
      </div>

      <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="hero-toggle">
        How this is worked out
        <ChevronDown size={14} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.18s ease-out' }} />
      </button>
      {open && (
        <div className="hero-breakdown">
          {rows.map(r => (
            <div key={r.label} className="flex justify-between gap-3 py-1.5">
              <span className="text-muted">{r.label}</span>
              <span className="tnum font-medium text-primary">{r.amount < 0 ? '−' : ''}{fmt(Math.abs(r.amount))}</span>
            </div>
          ))}
          {data.goalsTotal > 0 && (
            <label className="flex items-start gap-2 py-2 text-sm cursor-pointer">
              <input type="checkbox" className="mt-1" checked={data.goalsIncluded} onChange={e => onToggleGoals?.(e.target.checked)} />
              <span className="text-primary">
                Set aside money for my savings goals ({fmt(data.goalsTotal)} this month)
                {data.goalsTooBig && <span className="block text-muted text-xs mt-0.5">Your goals need more each month than is left after bills. A later target date on the Goals page would help.</span>}
              </span>
            </label>
          )}
          <div className="flex justify-between gap-3 pt-2 mt-1 font-semibold" style={{ borderTop: '1px solid var(--card-border)' }}>
            <span className="text-primary">Left to spend</span>
            <span className="tnum text-primary">{over ? '−' : ''}{fmt(Math.abs(data.safe))}</span>
          </div>
          <p className="text-xs text-muted mt-3 leading-relaxed">
            Income comes from your repeating paychecks, or what has arrived if that's more. Bills come from Subscriptions, minimums from Loans &amp; Debts, and goal amounts from goals with a target date.
          </p>
        </div>
      )}
    </header>
  )
}
