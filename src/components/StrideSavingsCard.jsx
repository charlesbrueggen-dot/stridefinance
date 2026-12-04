// src/components/StrideSavingsCard.jsx
// Phase 8: "Stride helped you save $X" on Home, with a breakdown of exactly
// how the number was counted. Hidden while the total is $0.
// The math lives in src/lib/savings.js (shared with the weekly email).
import { useState } from 'react'
import { PiggyBank, ChevronDown, AlertTriangle } from 'lucide-react'
import { useBillAlerts } from './BillAlerts'
import { tidyName } from '../lib/freeInsight'
import { fmtCurrency as fmt } from '../lib/format'

const shortDate = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

export default function StrideSavingsCard({ className = 'mb-4' }) {
  const ctx = useBillAlerts()
  const [open, setOpen] = useState(false)
  if (!ctx || ctx.loading || !(ctx.savings?.total > 0)) return null

  const { total, items, planned } = ctx.savings
  const counted = items.filter(i => i.saved > 0)
  const flagged = items.filter(i => i.stillCharging)

  return (
    <div className={`card p-4 sm:p-5 ${className}`} style={{ borderLeft: '3px solid var(--positive)' }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 text-left">
        <div className="flex items-center gap-3 min-w-0">
          <div className="icon-chip flex-shrink-0" style={{ background: 'var(--positive-bg)', color: 'var(--positive)' }}>
            <PiggyBank size={18} />
          </div>
          <div className="min-w-0">
            <p className="font-black text-sm text-primary">
              Stride helped you save <span style={{ color: 'var(--positive)' }}>{fmt(total)}</span>
            </p>
            <p className="text-xs text-muted">
              By cancelling {counted.length} subscription{counted.length !== 1 ? 's' : ''} · see how we count it
            </p>
          </div>
        </div>
        <ChevronDown size={16} className="text-muted flex-shrink-0"
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </button>

      {open && (
        <div className="mt-3">
          {counted.map(i => (
            <div key={i.merchantKey} className="flex items-start justify-between gap-3 py-2.5" style={{ borderTop: '1px solid var(--card-border)' }}>
              <div className="min-w-0">
                <p className="font-semibold text-sm text-primary truncate">{tidyName(i.name)}</p>
                <p className="text-xs text-muted">
                  Cancelled {shortDate(i.cancelledOn)} · {i.skipped} charge{i.skipped !== 1 ? 's' : ''} skipped × {fmt(i.amount)}
                </p>
              </div>
              <p className="font-bold text-sm flex-shrink-0" style={{ color: 'var(--positive)' }}>{fmt(i.saved)}</p>
            </div>
          ))}

          {flagged.map(i => (
            <div key={i.merchantKey} className="flex items-start gap-2 py-2.5 text-xs" style={{ borderTop: '1px solid var(--card-border)' }}>
              <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--warning)' }} />
              <p className="text-muted">
                <span className="font-semibold text-primary">{tidyName(i.name)}</span> charged you again after you marked it
                cancelled, so it isn't counted. It may be worth checking that it's really cancelled.
              </p>
            </div>
          ))}

          {planned.length > 0 && (
            <p className="text-xs text-muted py-2.5" style={{ borderTop: '1px solid var(--card-border)' }}>
              Still planning to cancel: {planned.map(p => `${tidyName(p.name)} (${fmt(p.monthly)}/mo)`).join(', ')}.
              These aren't counted until you cancel.
            </p>
          )}

          <p className="text-xs text-muted pt-2.5" style={{ borderTop: '1px solid var(--card-border)' }}>
            How we count: only subscriptions you marked as cancelled, and only billing dates that have already passed
            with no new charge from that company. Nothing is estimated ahead of time.
          </p>
        </div>
      )}
    </div>
  )
}
