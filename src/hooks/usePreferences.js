// src/hooks/usePreferences.js
// Simple per-user on/off settings stored in the user_preferences table, so
// they follow the user across devices. A copy is kept in localStorage so the
// right value shows instantly, and so the app still works if the table isn't
// there yet (the setting then just stays on this device).
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

export const PREFERENCE_DEFAULTS = {
  bill_alerts_enabled: true,
  weekly_email_enabled: true,
}

const localKey = userId => `stride-preferences-${userId}`

function readLocal(userId) {
  try { return { ...PREFERENCE_DEFAULTS, ...JSON.parse(localStorage.getItem(localKey(userId)) || '{}') } }
  catch { return { ...PREFERENCE_DEFAULTS } }
}

export function usePreferences(userId) {
  const [prefs, setPrefs] = useState(() => readLocal(userId))

  useEffect(() => {
    if (!userId) return
    let alive = true
    setPrefs(readLocal(userId))
    supabase.from('user_preferences').select('*').eq('user_id', userId).maybeSingle()
      .then(({ data, error }) => {
        if (!alive || error || !data) return
        const next = { ...PREFERENCE_DEFAULTS }
        for (const k of Object.keys(PREFERENCE_DEFAULTS)) if (data[k] !== undefined && data[k] !== null) next[k] = data[k]
        setPrefs(next)
        try { localStorage.setItem(localKey(userId), JSON.stringify(next)) } catch { /* private mode */ }
      })
    return () => { alive = false }
  }, [userId])

  const setPreference = useCallback(async (key, value) => {
    setPrefs(prev => {
      const next = { ...prev, [key]: value }
      try { localStorage.setItem(localKey(userId), JSON.stringify(next)) } catch { /* private mode */ }
      return next
    })
    const { error } = await supabase.from('user_preferences')
      .upsert({ user_id: userId, [key]: value, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) console.warn('Could not save setting (kept on this device):', error.message)
  }, [userId])

  return { prefs, setPreference }
}
