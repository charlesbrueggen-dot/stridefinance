// src/components/MilestoneCelebrator.jsx
// Phase 6: shows a small, tasteful toast (with a light confetti burst) when
// the user earns a milestone — 3 weeks under budget, a goal hitting
// 25/50/75/100%, first import / budget / goal. Works for free and Pro users.
//
// Each milestone is shown ONCE per user: it's saved to user_milestones the
// moment it appears (and to localStorage as a backup). At most 3 per visit,
// so someone with a lot of history isn't flooded on day one — the rest wait
// for next time.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useTransactions } from '../hooks/useTransactions'
import { computeEarnedMilestones, nextCelebration } from '../lib/milestones'
import { localToday } from '../lib/recurring'
import { DATA_CHANGED } from '../lib/dataEvents'

const MAX_PER_VISIT = 3
const AUTO_HIDE_MS = 7000
const CONFETTI_COLORS = ['var(--positive)', 'var(--warning)', 'var(--info)', 'var(--accent)', 'var(--negative)']

export default function MilestoneCelebrator({ userId }) {
  const { transactions, loading: txLoading } = useTransactions()
  const location = useLocation()
  const [current, setCurrent] = useState(null)
  const currentRef = useRef(null)   // mirrors `current` so closing a toast doesn't instantly trigger the next
  currentRef.current = current
  const shownRef = useRef(null)      // Set of keys already shown (null until loaded)
  const countRef = useRef(0)         // celebrations shown this visit
  const localKey = `stride-milestones-shown-${userId}`

  const markSeen = useCallback(async keys => {
    keys.forEach(k => shownRef.current.add(k))
    try { localStorage.setItem(localKey, JSON.stringify([...shownRef.current])) } catch { /* private mode */ }
    const { error } = await supabase.from('user_milestones').upsert(
      keys.map(k => ({ user_id: userId, milestone_key: k })),
      { onConflict: 'user_id,milestone_key', ignoreDuplicates: true }
    )
    if (error) console.warn('Could not save milestone:', error.message)
  }, [userId, localKey])

  const check = useCallback(async () => {
    if (!userId || txLoading || currentRef.current || countRef.current >= MAX_PER_VISIT) return
    if (!shownRef.current) {
      const { data } = await supabase.from('user_milestones').select('milestone_key').eq('user_id', userId)
      let local = []
      try { local = JSON.parse(localStorage.getItem(localKey) || '[]') } catch { /* ignore */ }
      shownRef.current = new Set([...(data || []).map(r => r.milestone_key), ...local])
    }
    const [{ data: goals }, { data: budgets }, { data: manual }] = await Promise.all([
      supabase.from('goals').select('id, title, target_amount, current_amount').eq('user_id', userId),
      supabase.from('budgets').select('category, subcategory, monthly_limit, created_at').eq('user_id', userId),
      supabase.from('expenses').select('amount, date, category, subcategory').eq('user_id', userId),
    ])
    const own = transactions.filter(t => t.user_id === userId)
    const earned = computeEarnedMilestones({
      goals: goals || [], budgets: budgets || [],
      spendRows: [...own, ...(manual || [])],
      hasImported: own.some(t => t.source_type === 'csv_import'),
      today: localToday(),
    })
    const { show, alsoMarkSeen } = nextCelebration(earned, shownRef.current)
    if (!show) return
    countRef.current += 1
    setCurrent(show)
    markSeen([show.key, ...alsoMarkSeen]) // saved as soon as it's on screen
  }, [userId, txLoading, transactions, localKey, markSeen])

  // Re-check on page changes and whenever a page reports a save.
  useEffect(() => { check() }, [check, location.pathname])
  useEffect(() => {
    window.addEventListener(DATA_CHANGED, check)
    return () => window.removeEventListener(DATA_CHANGED, check)
  }, [check])

  // Auto-hide after a few seconds.
  useEffect(() => {
    if (!current) return
    const t = setTimeout(() => setCurrent(null), AUTO_HIDE_MS)
    return () => clearTimeout(t)
  }, [current])

  if (!current) return null
  return (
    <div className="milestone-toast-wrap" role="status" aria-live="polite">
      <div className="milestone-toast" key={current.key}>
        <div className="milestone-confetti" aria-hidden="true">
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i} style={{ '--i': i, background: CONFETTI_COLORS[i % CONFETTI_COLORS.length] }} />
          ))}
        </div>
        <div className="milestone-emoji" aria-hidden="true">{current.emoji}</div>
        <div className="flex-1 min-w-0">
          <p className="font-black text-sm text-primary">{current.title}</p>
          <p className="text-xs text-muted mt-0.5">{current.message}</p>
        </div>
        <button onClick={() => setCurrent(null)} aria-label="Close" className="text-muted hover:text-primary flex-shrink-0 p-1">
          <X size={16} />
        </button>
      </div>
    </div>
  )
}
