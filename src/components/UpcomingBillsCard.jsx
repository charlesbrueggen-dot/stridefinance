// src/components/UpcomingBillsCard.jsx
// Phase 7: Home card listing bills & subscriptions predicted for the next
// 30 days. Free and Pro. Hidden when alerts are turned off in Settings or
// when nothing recurring has been found yet.
// Phase 8: each row has a "Cancel?" button (see CancelHelper.jsx).
import { useState } from 'react'
import { CalendarClock, ChevronDown } from 'lucide-react'
import { useBillAlerts, ChargeRow, FreshnessNote } from './BillAlerts'
import CancelHelper from './CancelHelper'
import { UPCOMING_WINDOW_DAYS } from '../lib/upcomingCharges'
import { fmtCurrency as fmt } from '../lib/format'

const PREVIEW_COUNT = 5

export default function UpcomingBillsCard({ className = 'mb-4' }) {
  const ctx = useBillAlerts()
  const [showAll, setShowAll] = useState(false)
  const [cancelFor, setCancelFor] = useState(null)

  // Kept outside the card so it stays open after the charge leaves the list.
  const helper = cancelFor && <CancelHelper charge={cancelFor} onClose={() => setCancelFor(null)} />
  if (!ctx || !ctx.enabled || ctx.loading || ctx.upcoming.length === 0) return helper || null

  const { upcoming, intentByKey = {} } = ctx
  const total = upcoming.reduce((s, c) => s + c.amount, 0)
  const list = showAll ? upcoming : upcoming.slice(0, PREVIEW_COUNT)
  const hidden = upcoming.length - PREVIEW_COUNT

  return (
    <>
    <div id="upcoming-bills" className={`card p-4 sm:p-5 ${className}`} style={{ scrollMarginTop: 72 }}>
      <div className="flex items-start justify-between gap-3 mb-1">
        <div className="flex items-center gap-3 min-w-0">
          <div className="icon-chip flex-shrink-0" style={{ background: 'var(--info-bg)', color: 'var(--info)' }}>
            <CalendarClock size={18} />
          </div>
          <div className="min-w-0">
            <p className="font-black text-sm text-primary">Upcoming bills &amp; subscriptions</p>
            <p className="text-xs text-muted">
              {upcoming.length} charge{upcoming.length !== 1 ? 's' : ''} in the next {UPCOMING_WINDOW_DAYS} days
            </p>
          </div>
        </div>
        <div className="text-right flex-shrink-0">
          <p className="font-black text-primary">{fmt(total)}</p>
          <p className="text-xs text-muted">expected</p>
        </div>
      </div>

      <div>
        {list.map(c => (
          <ChargeRow key={c.key} charge={c} onCancelClick={setCancelFor} planned={!!intentByKey[c.merchantKey]} />
        ))}
      </div>

      {hidden > 0 && (
        <button onClick={() => setShowAll(s => !s)}
          className="w-full text-sm font-bold mt-2 inline-flex items-center justify-center gap-1"
          style={{ color: 'var(--accent)' }} aria-expanded={showAll}>
          {showAll ? 'Show less' : `Show ${hidden} more`}
          <ChevronDown size={15} style={{ transform: showAll ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
        </button>
      )}

      <FreshnessNote className="mt-3" />
    </div>
    {helper}
    </>
  )
}
