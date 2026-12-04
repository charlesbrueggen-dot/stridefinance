// src/components/ImportReminderBanner.jsx
// Phase 5: free users whose last import is over a week old see
// "Your last import was N days ago. Pro syncs your bank automatically."
// Dismissing hides it for 3 days (remembered per browser). Pro users never
// see it.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock, X, Download } from 'lucide-react'
import { useLastImport } from '../hooks/useLastImport'
import { useProLocked } from './ProLock'
import { useUpgrade } from './UpgradeModal'
import { shouldShowImportReminder, daysSince, daysAgoLabel } from '../lib/importReminder'

export default function ImportReminderBanner({ userId, onImportNow, className = 'mb-4' }) {
  const navigate = useNavigate()
  const proLocked = useProLocked()
  const { openUpgrade } = useUpgrade()
  const { lastImportAt, loading } = useLastImport(userId)
  const storageKey = `stride-import-reminder-dismissed-${userId}`
  const [dismissedAt, setDismissedAt] = useState(() => {
    try { return localStorage.getItem(storageKey) } catch { return null }
  })

  if (!proLocked || loading || !shouldShowImportReminder({ lastImportAt, dismissedAt })) return null

  const dismiss = () => {
    const now = new Date().toISOString()
    try { localStorage.setItem(storageKey, now) } catch { /* private mode */ }
    setDismissedAt(now)
  }
  const importNow = () => (onImportNow ? onImportNow() : navigate('/accounts?tab=import'))

  return (
    <div role="status" className={`card p-4 flex items-start gap-3 ${className}`} style={{ borderLeft: '3px solid var(--warning)' }}>
      <div className="icon-chip flex-shrink-0" style={{ background: 'var(--warning-bg)', color: 'var(--warning)' }}>
        <Clock size={18} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-black text-sm text-primary">Your last import was {daysAgoLabel(daysSince(lastImportAt))}.</p>
        <p className="text-xs text-muted mt-0.5">Your numbers may be out of date. Pro syncs your bank automatically.</p>
        <div className="flex flex-wrap gap-2 mt-3">
          <button onClick={importNow} className="btn-primary text-sm" style={{ padding: '7px 14px' }}>
            <Download size={14} /> Import now
          </button>
          <button onClick={() => openUpgrade('Automatic bank sync')} className="btn-secondary text-sm" style={{ padding: '7px 14px' }}>
            Learn about Pro
          </button>
        </div>
      </div>
      <button onClick={dismiss} aria-label="Dismiss for 3 days" title="Hide for 3 days" className="text-muted hover:text-primary flex-shrink-0 p-1">
        <X size={16} />
      </button>
    </div>
  )
}
