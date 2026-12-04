// src/hooks/useLastImport.js
// The date of the user's last successful CSV/XLS import (Phase 5).
// Reads user_import_status; if that row doesn't exist yet (e.g. imports made
// before this feature, or the table isn't migrated), falls back to the newest
// imported transaction already loaded in the app.
import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { useTransactions } from './useTransactions'

export async function recordImport(userId, rowCount) {
  // first_import_at is left out so it keeps its original value on update.
  const now = new Date().toISOString()
  const { error } = await supabase.from('user_import_status').upsert(
    { user_id: userId, last_import_at: now, last_import_rows: rowCount, updated_at: now },
    { onConflict: 'user_id' }
  )
  if (error) console.warn('Could not save last import date:', error.message)
  return { error }
}

export function useLastImport(userId) {
  const { transactions } = useTransactions()
  const [saved, setSaved] = useState(undefined) // undefined = loading, null = no row

  const load = useCallback(async () => {
    if (!userId) return
    const { data, error } = await supabase.from('user_import_status')
      .select('last_import_at').eq('user_id', userId).maybeSingle()
    setSaved(error ? null : data?.last_import_at ?? null)
  }, [userId])

  useEffect(() => { load() }, [load])

  const fromTransactions = useMemo(() => {
    let latest = null
    for (const t of transactions) {
      if (t.source_type === 'csv_import' && t.user_id === userId && t.created_at && (!latest || t.created_at > latest)) latest = t.created_at
    }
    return latest
  }, [transactions, userId])

  // Use whichever is newer.
  const lastImportAt = [saved, fromTransactions].filter(Boolean).sort().pop() || null
  return { lastImportAt, loading: saved === undefined, reload: load }
}
