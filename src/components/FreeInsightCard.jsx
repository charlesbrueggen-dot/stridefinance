// src/components/FreeInsightCard.jsx
// Phase 4: the one free AI insight free users get on Home, plus a few locked
// "more insights" teasers. The insight itself comes from /api/free-insight,
// which generates it at most once a month and saves it in Supabase; the
// browser also caches it for the session so Home doesn't re-ask on every
// visit. If the API can't be reached (e.g. plain `npm run dev` without
// `vercel dev`), the same real-number sentence is shown from local data.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparkle, Lock, Download } from 'lucide-react'
import { authHeader } from '../lib/supabase'
import { buildFreeInsightFacts } from '../lib/freeInsight'
import { useUpgrade } from './UpgradeModal'
import { ProBadge } from './ProLock'

const TEASERS = [
  'A personalized look at where your money went this month and what changed.',
  'Spending patterns the AI Coach spotted that could free up cash each month.',
  'A plan for your goals based on your real income and bills.',
]

export default function FreeInsightCard({ userId, rows }) {
  const { openUpgrade } = useUpgrade()
  const facts = useMemo(() => buildFreeInsightFacts({ rows }), [rows])
  const cacheKey = facts ? `stride-free-insight-${userId}-${facts.month}` : null
  const [insight, setInsight] = useState(() => {
    try { return cacheKey ? sessionStorage.getItem(cacheKey) : null } catch { return null }
  })
  const [loading, setLoading] = useState(!insight && !!facts)
  // Latest facts via a ref so a re-render with a new rows array doesn't restart the request.
  const factsRef = useRef(facts)
  factsRef.current = facts

  useEffect(() => {
    const facts = factsRef.current
    if (!facts || insight) return
    let cancelled = false
    const localText = `${facts.fallbackText} ${facts.proAngle}`
    ;(async () => {
      try {
        const res = await fetch('/api/free-insight', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
          body: JSON.stringify({ userId }),
        })
        const data = res.ok ? await res.json() : null
        if (cancelled) return
        const text = data?.insight || localText
        setInsight(text)
        // Only cache the finished, saved version (not a "still generating" placeholder).
        if (data?.insight && !data.pending) { try { sessionStorage.setItem(cacheKey, text) } catch { /* private mode */ } }
      } catch {
        if (!cancelled) setInsight(localText)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [insight, userId, cacheKey])

  // No (or too little) data yet: friendly nudge to import instead.
  if (!facts) {
    return (
      <div className="card p-5 mb-6 flex items-center gap-4 flex-wrap">
        <div className="icon-chip flex-shrink-0"><Sparkle size={18} /></div>
        <div className="flex-1 min-w-[200px]">
          <p className="font-black text-primary text-sm">Get a free AI insight</p>
          <p className="text-xs text-muted mt-0.5">Import your transactions and Stride will find one thing worth knowing about your spending.</p>
        </div>
        <Link to="/accounts?tab=import" className="btn-primary text-sm no-underline"><Download size={15} /> Import transactions</Link>
      </div>
    )
  }

  return (
    <div className="card p-5 mb-6">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <div className="icon-chip" style={{ width: 32, height: 32 }}><Sparkle size={16} /></div>
          <p className="font-black text-primary">Your free insight</p>
        </div>
        <span className="text-xs text-muted">Refreshes monthly</span>
      </div>

      {loading || !insight ? (
        <div className="space-y-2" aria-label="Loading your insight">
          <div className="skeleton" style={{ height: 14, width: '92%', borderRadius: 6 }} />
          <div className="skeleton" style={{ height: 14, width: '70%', borderRadius: 6 }} />
        </div>
      ) : (
        <p className="text-sm text-primary leading-relaxed">{insight}</p>
      )}

      <div className="mt-4 pt-4" style={{ borderTop: '1px dashed var(--card-border)' }}>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-extrabold text-muted uppercase tracking-widest">More insights</p>
          <ProBadge />
        </div>
        <div className="space-y-2" aria-hidden="true">
          {TEASERS.map(t => (
            <div key={t} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5"
              style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)' }}>
              <Lock size={13} className="text-muted flex-shrink-0" />
              <p className="text-sm text-primary free-insight-blur">{t}</p>
            </div>
          ))}
        </div>
        <button onClick={() => openUpgrade('More AI insights')} className="btn-primary w-full justify-center mt-3 text-sm">
          <Lock size={14} /> Unlock with Pro
        </button>
      </div>
    </div>
  )
}
