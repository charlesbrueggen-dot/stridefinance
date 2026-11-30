// src/components/debts/debtUi.jsx
// Small shared pieces for the Loans & Debts screens.
import { CreditCard, GraduationCap, Car, Home, Wallet, Stethoscope, Landmark } from 'lucide-react'

export const KIND_ICON = {
  credit_card: CreditCard,
  student_loan: GraduationCap,
  auto_loan: Car,
  mortgage: Home,
  personal_loan: Wallet,
  medical: Stethoscope,
  other: Landmark,
}

export const TONE_COLOR = {
  positive: 'var(--positive)',
  info: 'var(--info)',
  warning: 'var(--warning)',
  negative: 'var(--negative)',
  muted: 'var(--text-muted)',
}

/** Thin progress bar. `pct` 0–100; `color` any CSS color. */
export function Bar({ pct, color = 'var(--accent)', height = 8, marker }) {
  return (
    <div className="relative w-full rounded-full overflow-hidden" style={{ height, background: 'var(--progress-track)' }}>
      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, pct || 0))}%`, background: color, transition: 'width .5s ease' }} />
      {marker != null && (
        <div className="absolute top-0 bottom-0" style={{ left: `${marker}%`, width: 2, background: 'var(--text-muted)', opacity: 0.6 }} />
      )}
    </div>
  )
}

/** Label + value pair used in detail grids. */
export function Metric({ label, value, sub, tone }) {
  return (
    <div className="rounded-xl p-3" style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)' }}>
      <p className="text-xs text-muted font-semibold">{label}</p>
      <p className="font-black text-primary tnum text-base mt-0.5" style={tone ? { color: TONE_COLOR[tone] } : undefined}>{value}</p>
      {sub && <p className="text-xs text-muted mt-0.5">{sub}</p>}
    </div>
  )
}

export function Badge({ children, tone = 'info' }) {
  const bg = { positive: 'var(--positive-bg)', negative: 'var(--negative-bg)', warning: 'var(--warning-bg)', info: 'var(--info-bg)' }[tone]
  return (
    <span className="text-xs font-bold px-2 py-0.5 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
      style={{ background: bg, color: TONE_COLOR[tone] }}>
      {children}
    </span>
  )
}

export const chartTooltipProps = {
  contentStyle: { background: 'var(--modal-bg)', border: '1px solid var(--card-border)', borderRadius: 10, fontSize: 12, color: 'var(--text-primary)' },
  labelStyle: { color: 'var(--text-muted)' },
  itemStyle: { color: 'var(--text-primary)' },
}

/** Replaces a linked credit card's balance with its account's live balance. */
export function withLinkedBalances(debts, accounts) {
  const byId = Object.fromEntries(accounts.map(a => [a.id, a]))
  return debts.map(d => {
    const acc = d.account_id && byId[d.account_id]
    return acc ? { ...d, balance: Math.abs(Number(acc.balance) || 0), _linkedAccount: acc } : d
  })
}
