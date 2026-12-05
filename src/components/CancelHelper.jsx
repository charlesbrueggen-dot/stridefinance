// src/components/CancelHelper.jsx
// Phase 8: the "Cancel?" popup for a detected subscription or bill.
// Stride can't cancel anything with the company itself, so this helps the
// user do it (link to the company's cancel page when we know it) and record
// what happened:
//   • "I cancelled it": counts toward "Stride helped you save" once its
//     billing dates pass with no new charge.
//   • "I want to cancel": a reminder only. It never counts as savings.
import { useEffect, useState } from 'react'
import { X, ExternalLink, CheckCircle2, Clock } from 'lucide-react'
import { useBillAlerts } from './BillAlerts'
import { tidyName } from '../lib/freeInsight'
import { fmtCurrency as fmt } from '../lib/format'

export default function CancelHelper({ charge, onClose }) {
  const { markCancelled, markWantToCancel, clearIntent, undoCancel, intentByKey } = useBillAlerts()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null) // 'cancelled' | 'planned'
  const name = tidyName(charge.name)
  const plannedSince = intentByKey?.[charge.merchantKey]
  // Unknown companies only have a web-search link, so say that honestly.
  const isSearch = (charge.cancelUrl || '').startsWith('https://www.google.com/search')

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const run = async (fn, nextState) => {
    setBusy(true); setError('')
    const err = await fn(charge)
    setBusy(false)
    if (err) { setError("Couldn't save that. Please try again."); console.warn(err); return }
    if (nextState) setDone(nextState); else onClose()
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" style={{ padding: 22, maxWidth: 420 }} onClick={e => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={`Cancel ${name}`}>
        <div className="flex items-center justify-between mb-2">
          <p className="font-black text-lg text-primary">
            {done === 'cancelled' ? 'Marked as cancelled' : done === 'planned' ? "We'll remind you" : `Cancel ${name}?`}
          </p>
          <button onClick={onClose} aria-label="Close" className="text-muted hover:text-primary"><X size={20} /></button>
        </div>

        {done === 'cancelled' ? (
          <>
            <p className="text-sm text-muted mb-4">
              Nice. Each time a {name} billing date passes with no new charge, we'll add {fmt(charge.amount)} to
              "Stride helped you save" on Home.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button disabled={busy} onClick={() => run(undoCancel, null)} className="btn-secondary justify-center">Undo</button>
              <button onClick={onClose} className="btn-primary justify-center">Done</button>
            </div>
          </>
        ) : done === 'planned' ? (
          <>
            <p className="text-sm text-muted mb-4">
              {name} now shows "Planning to cancel" in your upcoming bills. Tap "Did you cancel?" there once it's done.
              Plans don't count as savings until you actually cancel.
            </p>
            <button onClick={onClose} className="btn-primary w-full justify-center">Got it</button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted mb-4">
              {fmt(charge.amount)} {charge.frequency || 'monthly'}. Stride can't cancel this with the company for you,
              but you can do it on their site and keep track here.
            </p>
            {/^https:\/\//i.test(charge.cancelUrl || '') && (
              <a href={charge.cancelUrl} target="_blank" rel="noopener noreferrer"
                className="btn-secondary w-full justify-center mb-2 no-underline">
                <ExternalLink size={15} /> {isSearch ? `Search how to cancel ${name}` : `Open ${name}'s cancel page`}
              </a>
            )}
            <button disabled={busy} onClick={() => run(markCancelled, 'cancelled')} className="btn-primary w-full justify-center mb-2">
              <CheckCircle2 size={15} /> I cancelled it
            </button>
            {plannedSince ? (
              <button disabled={busy} onClick={() => run(clearIntent, null)} className="btn-secondary w-full justify-center">
                I'm keeping it after all
              </button>
            ) : (
              <button disabled={busy} onClick={() => run(markWantToCancel, 'planned')} className="btn-secondary w-full justify-center">
                <Clock size={15} /> I want to cancel (remind me)
              </button>
            )}
            {plannedSince && (
              <p className="text-xs text-muted mt-2 text-center">
                You planned to cancel this on {new Date(plannedSince).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.
              </p>
            )}
          </>
        )}
        {error && <p className="text-xs mt-3" style={{ color: 'var(--negative-strong)' }}>{error}</p>}
      </div>
    </div>
  )
}
