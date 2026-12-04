// src/hooks/usePlaid.js
// Handles all Plaid frontend logic:
//   - Opening Plaid Link (bank connection flow, Transactions only)
//   - Adding Investments / Liabilities to a connection on demand (connectProduct)
//   - Loading connected banks (plaid_items)
//   - Disconnecting banks
//
// There is no "Sync now": after the one-time import when a bank is connected,
// Plaid's SYNC_UPDATES_AVAILABLE webhook (api/plaid/webhook.js) keeps data
// up to date on its own.
//
// MOCK MODE is decided by the backend — the first thing this hook does is ask
// /api/plaid/enroll for a link token, and the response's `mock` flag says
// whether PLAID_CLIENT_ID/PLAID_SECRET are configured server-side.

import { useState, useEffect, useCallback } from 'react'
import { supabase, authHeader } from '../lib/supabase'

const PLAID_LINK_SCRIPT_SRC = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js'

function loadPlaidScript() {
  if (window.Plaid) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = PLAID_LINK_SCRIPT_SRC
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Could not load Plaid Link'))
    document.head.appendChild(script)
  })
}

// Opens Plaid Link with a token; resolves with { publicToken, metadata } on
// success, null if the user closes it.
function openLink(token) {
  return new Promise((resolve, reject) => {
    const handle = window.Plaid.create({
      token,
      onSuccess: (publicToken, metadata) => resolve({ publicToken, metadata }),
      onExit: (err) => (err ? reject(new Error(err.error_message || 'Plaid Link failed')) : resolve(null)),
    })
    handle.open()
  })
}

export function usePlaid(userId) {
  const [connectedItems, setConnectedItems] = useState([])
  const [connecting,     setConnecting]     = useState(false)
  const [error,          setError]          = useState('')
  const [mockMode,       setMockMode]       = useState(true)  // corrected once the server responds
  const [linkToken,      setLinkToken]      = useState(null)
  const [plaidLoaded,    setPlaidLoaded]    = useState(false) // Plaid Link script (real mode only)
  const [ready,          setReady]          = useState(false) // server answered, so mockMode is known

  const enroll = useCallback(async (body) => {
    const res = await fetch('/api/plaid/enroll', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
      body:    JSON.stringify({ userId, ...body }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Request to Plaid failed')
    return data
  }, [userId])

  // Ask the backend for a (Transactions-only) link token as soon as we have a
  // user — free, and it also tells us whether we're in mock mode.
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    ;(async () => {
      try {
        const data = await enroll({ mode: 'create_link_token' })
        if (cancelled) return
        setMockMode(!!data.mock)
        setLinkToken(data.linkToken || null)
        setReady(true)
        if (!data.mock) {
          await loadPlaidScript()
          if (!cancelled) setPlaidLoaded(true)
        }
      } catch (err) {
        if (!cancelled) { setError(err.message || 'Failed to reach Plaid'); setReady(true) }
      }
    })()
    return () => { cancelled = true }
  }, [userId, enroll])

  // Load connected banks (plaid_items) for display
  const loadItems = useCallback(async () => {
    if (!userId) return
    const { data } = await supabase
      .from('plaid_items')
      .select('id, institution_name, institution_id, status, products, last_synced_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    setConnectedItems(data || [])
  }, [userId])

  useEffect(() => { loadItems() }, [loadItems])

  // ── Connect a new bank (Transactions only) ────────────────────────────────
  const connectBank = async () => {
    if (!userId) return
    setConnecting(true)
    setError('')
    try {
      if (mockMode) {
        // No Plaid credentials yet → backend substitutes sample item data
        await enroll({ mode: 'exchange' })
      } else {
        if (!plaidLoaded || !linkToken) throw new Error("The bank connection isn't ready yet. Try again in a moment.")
        const result = await openLink(linkToken)
        if (result) {
          await enroll({
            mode: 'exchange',
            publicToken:     result.publicToken,
            institutionId:   result.metadata?.institution?.institution_id,
            institutionName: result.metadata?.institution?.name,
          })
        }
      }
      await loadItems()
    } catch (err) {
      setError(err.message || 'Failed to connect bank')
    } finally {
      setConnecting(false)
    }
  }

  // ── Add Investments or Liabilities, only when the user asks ───────────────
  // Plaid bills each product separately, so these are never requested up
  // front. For the Investments / Loans pages:
  //   connectProduct('investments', itemId) → add to an existing bank
  //                                           (Plaid update mode)
  //   connectProduct('investments')         → connect a new institution
  //                                           (e.g. a brokerage) for just that
  // The server imports the holdings / loans right away (api/plaid/_product-import.js).
  // Returns the server's answer ({ imported: {...} }) when connected, false if
  // the user closed Plaid Link or it failed (see `error`).
  const connectProduct = async (product, itemId) => {
    if (!userId) return false
    setConnecting(true)
    setError('')
    let result
    try {
      if (itemId) {
        if (!mockMode) {
          const { linkToken: token } = await enroll({ mode: 'create_link_token', product, itemId })
          await loadPlaidScript()
          if (!(await openLink(token))) return false
        }
        result = await enroll({ mode: 'add_product', product, itemId })
      } else if (mockMode) {
        result = await enroll({ mode: 'exchange', product })
      } else {
        const { linkToken: token } = await enroll({ mode: 'create_link_token', product })
        await loadPlaidScript()
        const linked = await openLink(token)
        if (!linked) return false
        result = await enroll({
          mode: 'exchange',
          product,
          publicToken:     linked.publicToken,
          institutionId:   linked.metadata?.institution?.institution_id,
          institutionName: linked.metadata?.institution?.name,
        })
      }
      await loadItems()
      return result
    } catch (err) {
      setError(err.message || `Failed to connect ${product}`)
      return false
    } finally {
      setConnecting(false)
    }
  }

  // ── Disconnect a bank ─────────────────────────────────────────────────────
  const disconnectBank = async (itemId) => {
    if (!confirm('Disconnect this bank? Your transaction history will be kept.')) return
    setError('')
    try {
      const res = await fetch('/api/plaid/disconnect', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
        body:    JSON.stringify({ userId, itemId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "We couldn't disconnect this bank. Try again in a moment.")
      await loadItems()
    } catch (err) {
      setError(err.message || 'Failed to disconnect bank')
    }
  }

  return {
    connectedItems,
    connecting,
    error,
    plaidLoaded,
    mockMode,
    ready,
    connectBank,
    connectProduct,
    disconnectBank,
    loadItems,
  }
}
