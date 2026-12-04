// src/components/BillAlerts.jsx
// Phase 7: bill & subscription alerts.
//
// BillAlertsProvider works out upcoming charges once for the whole app
// (detected from the user's transactions + their tracked subscriptions) and
// shares them with:
//   • BillBell — the bell in the top bar / sidebar, with a badge counting
//     charges due in 1–3 days that the user hasn't looked at yet.
//   • UpcomingBillsCard (Home) — everything due in the next 30 days.
// Both honor the "Bill & subscription alerts" on/off setting.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Bell, X, Repeat, Receipt, ArrowRight, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useTransactions } from '../hooks/useTransactions'
import { usePreferences } from '../hooks/usePreferences'
import { useUpgrade } from './UpgradeModal'
import MerchantLogo from './MerchantLogo'
import { buildUpcomingCharges, chargeAlerts, unseenCount, whenLabel } from '../lib/upcomingCharges'
import { localToday } from '../lib/recurring'
import { tidyName } from '../lib/freeInsight'
import { DATA_CHANGED } from '../lib/dataEvents'
import { fmtCurrency as fmt } from '../lib/format'

export const BillAlertsContext = createContext(null)
export const useBillAlerts = () => useContext(BillAlertsContext)

export function BillAlertsProvider({ userId, children }) {
  const { expenseTxns, loading: txLoading } = useTransactions()
  const { prefs, setPreference } = usePreferences(userId)
  const location = useLocation()
  const [manual, setManual] = useState([])
  const [tracked, setTracked] = useState([])
  const [extraLoading, setExtraLoading] = useState(true)
  const seenKey = `stride-bill-alerts-seen-${userId}`
  const [seenKeys, setSeenKeys] = useState(() => {
    try { return JSON.parse(localStorage.getItem(seenKey) || '[]') } catch { return [] }
  })

  // Manual expenses + tracked subscriptions aren't in the shared transactions
  // context, so fetch them here. Re-fetch on page changes and after saves.
  const loadExtra = useCallback(async () => {
    if (!userId) return
    const [{ data: exp }, { data: subs }] = await Promise.all([
      supabase.from('expenses').select('description, amount, date, category, subcategory').eq('user_id', userId),
      supabase.from('tracked_subscriptions').select('merchant_key, name, amount, frequency, status, next_billing_date, category, cancel_url').eq('user_id', userId),
    ])
    setManual(exp || [])
    setTracked(subs || [])
    setExtraLoading(false)
  }, [userId])
  useEffect(() => { loadExtra() }, [loadExtra, location.pathname])
  useEffect(() => {
    window.addEventListener(DATA_CHANGED, loadExtra)
    return () => window.removeEventListener(DATA_CHANGED, loadExtra)
  }, [loadExtra])

  const today = localToday()
  const upcoming = useMemo(
    () => buildUpcomingCharges({ rows: [...expenseTxns, ...manual], tracked, today }),
    [expenseTxns, manual, tracked, today]
  )
  const alerts = useMemo(() => chargeAlerts(upcoming), [upcoming])
  const enabled = prefs.bill_alerts_enabled !== false

  const markAlertsSeen = useCallback(() => {
    // Keep only keys for charges that haven't happened yet, so the list stays small.
    const next = [...new Set([...seenKeys, ...alerts.map(a => a.key)])].filter(k => (k.split('|')[1] || '') >= today)
    setSeenKeys(next)
    try { localStorage.setItem(seenKey, JSON.stringify(next)) } catch { /* private mode */ }
  }, [seenKeys, alerts, today, seenKey])

  const value = {
    upcoming, alerts,
    badgeCount: enabled ? unseenCount(alerts, seenKeys) : 0,
    loading: txLoading || extraLoading,
    enabled,
    setEnabled: on => setPreference('bill_alerts_enabled', on),
    markAlertsSeen,
  }
  return <BillAlertsContext.Provider value={value}>{children}</BillAlertsContext.Provider>
}

// One charge in a list: logo, name, when, amount.
export function ChargeRow({ charge, compact = false }) {
  const Fallback = charge.kind === 'subscription' ? Repeat : Receipt
  return (
    <div className="flex items-center gap-3 py-2.5" style={{ borderBottom: '1px solid var(--card-border)' }}>
      <MerchantLogo name={charge.name} FallbackIcon={Fallback} size={compact ? 32 : 36} />
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm text-primary truncate">{tidyName(charge.name)}</p>
        <p className="text-xs text-muted">
          {whenLabel(charge.daysAway)} · {new Date(charge.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
          {charge.frequency && ` · ${charge.frequency}`}
        </p>
      </div>
      <p className="font-bold text-sm text-primary flex-shrink-0">{fmt(charge.amount)}</p>
    </div>
  )
}

// The "Pro keeps this up to date" note. Free users rely on manual imports, so
// the predictions are only as fresh as their last CSV.
export function FreshnessNote({ className = '' }) {
  const { isPro, proLoading, openUpgrade } = useUpgrade()
  if (proLoading) return null
  if (isPro) {
    return <p className={`text-xs text-muted ${className}`}>Predicted from your past charges. Your bank sync keeps this up to date.</p>
  }
  return (
    <p className={`text-xs text-muted ${className}`}>
      Predicted from what you've imported, so it's only as current as your last import.{' '}
      <button type="button" onClick={() => openUpgrade('Automatic bank sync')}
        className="font-bold inline-flex items-center gap-1" style={{ color: 'var(--accent)' }}>
        <RefreshCw size={11} /> Pro keeps it up to date
      </button>
    </p>
  )
}

export function BillBell({ placement = 'mobile' }) {
  const ctx = useBillAlerts()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => { setOpen(false) }, [location.pathname])
  useEffect(() => {
    if (!open) return
    const onDown = e => { if (!wrapRef.current?.contains(e.target)) setOpen(false) }
    const onKey = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  if (!ctx || !ctx.enabled) return null
  const { alerts, upcoming, badgeCount, markAlertsSeen } = ctx

  const toggle = () => {
    if (!open) markAlertsSeen()
    setOpen(o => !o)
  }
  const seeAll = () => {
    setOpen(false)
    navigate('/')
    setTimeout(() => document.getElementById('upcoming-bills')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
  }
  const size = placement === 'mobile' ? 'w-9 h-9' : 'w-8 h-8'

  return (
    <div ref={wrapRef} className="relative">
      <button onClick={toggle}
        aria-label={badgeCount ? `Bill alerts, ${badgeCount} new` : 'Bill alerts'}
        aria-expanded={open}
        className={`${size} rounded-full flex items-center justify-center text-primary relative`}
        style={{ background: 'var(--nav-soft)' }}>
        <Bell size={placement === 'mobile' ? 17 : 15} />
        {badgeCount > 0 && <span className="bell-badge">{badgeCount > 9 ? '9+' : badgeCount}</span>}
      </button>

      {open && (
        <div className={`bell-panel ${placement === 'desktop' ? 'bell-panel-desktop' : ''}`} role="dialog" aria-label="Bill alerts">
          <div className="flex items-center justify-between mb-1">
            <p className="font-black text-primary">Bill alerts</p>
            <button onClick={() => setOpen(false)} aria-label="Close" className="text-muted hover:text-primary p-1"><X size={16} /></button>
          </div>
          <p className="text-xs text-muted mb-2">Charges coming up in the next 3 days</p>

          {alerts.length === 0 ? (
            <p className="text-sm text-muted py-4 text-center">Nothing due in the next 3 days.</p>
          ) : (
            <div>{alerts.map(a => <ChargeRow key={a.key} charge={a} compact />)}</div>
          )}

          {upcoming.length > 0 && (
            <button onClick={seeAll} className="w-full text-sm font-bold mt-3 inline-flex items-center justify-center gap-1.5"
              style={{ color: 'var(--accent)' }}>
              See all {upcoming.length} upcoming in the next 30 days <ArrowRight size={14} />
            </button>
          )}
          <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--card-border)' }}><FreshnessNote /></div>
          <Link to="/settings" className="block text-xs text-muted mt-2 underline">Alert settings</Link>
        </div>
      )}
    </div>
  )
}
