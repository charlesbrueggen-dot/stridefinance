// src/hooks/useSubscriptions.js
// Detects recurring subscription charges from transaction history and lets
// the user track/cancel/manually-add them. "Cancel" only updates our own
// tracking — no provider exposes an API to cancel a subscription for us —
// so we deep-link straight to the provider's account/cancel page when we
// recognize the merchant, the way Rocket Money's cancel flow works.

//
// The detection logic itself now lives in src/lib/recurring.js (shared with
// other features); it's re-exported here so existing imports keep working.

import { useState, useEffect, useCallback } from 'react'
import {
  Clapperboard, Music, Cloud, Gamepad2, Leaf, Newspaper, ShoppingBag, Lock, Repeat, Receipt,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { notifyDataChanged } from '../lib/dataEvents'
import {
  CATEGORIES, getCancelUrl, computeNextBillingDate, rollForward, daysUntil,
  detectRecurring, monthlyEquivalent, findRecurringCharges,
} from '../lib/recurring'

export {
  CATEGORIES, getCancelUrl, computeNextBillingDate, rollForward, daysUntil,
  detectRecurring, monthlyEquivalent, findRecurringCharges,
}

export const CATEGORY_ICON = {
  'Streaming & Media':    Clapperboard,
  'Music':                Music,
  'Software & Cloud':     Cloud,
  'Gaming':               Gamepad2,
  'Wellness & Education': Leaf,
  'Reading & News':       Newspaper,
  'Shopping & Delivery':  ShoppingBag,
  'Security & VPN':       Lock,
  'Bills & Utilities':    Receipt,
  'Other':                Repeat,
}

export function useSubscriptions(userId) {
  const [tracked, setTracked] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!userId) return
    const { data } = await supabase
      .from('tracked_subscriptions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    setTracked(data || [])
    setLoading(false)
  }, [userId])

  useEffect(() => { load() }, [load])

  // Tracks (or silently re-syncs) a subscription found by detection.
  // Detects price changes against whatever we already had on file.
  const track = async (detected, status = 'active') => {
    const existing = tracked.find(s => s.merchant_key === detected.merchantKey)

    let previous_amount  = existing?.previous_amount ?? null
    let price_changed_at = existing?.price_changed_at ?? null
    if (existing && Math.abs(existing.amount - detected.amount) > 0.01) {
      previous_amount  = existing.amount
      price_changed_at = new Date().toISOString()
    }

    const nextBilling = rollForward(
      existing?.next_billing_date || computeNextBillingDate(detected.lastDate, detected.frequency),
      detected.frequency
    )

    const payload = {
      user_id:           userId,
      merchant_key:      detected.merchantKey,
      name:              detected.name,
      amount:            detected.amount,
      frequency:         detected.frequency,
      category:          detected.category || existing?.category || 'Other',
      last_charge_date:  detected.lastDate,
      next_billing_date: nextBilling,
      cancel_url:        detected.cancelUrl,
      previous_amount,
      price_changed_at,
      source:            existing?.source || 'detected',
      status,
      cancelled_at:      status === 'cancelled' ? new Date().toISOString() : null,
    }
    await supabase.from('tracked_subscriptions').upsert(payload, { onConflict: 'user_id,merchant_key' })
    await load(); notifyDataChanged()
  }

  // For a merchant we've never tracked before: track it and mark cancelled in one step.
  const cancelDetected = (detected) => track(detected, 'cancelled')

  const cancel = async (id) => {
    await supabase
      .from('tracked_subscriptions')
      .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
      .eq('id', id).eq('user_id', userId)
    await load(); notifyDataChanged()
  }

  const reactivate = async (id) => {
    await supabase
      .from('tracked_subscriptions')
      .update({ status: 'active', cancelled_at: null })
      .eq('id', id).eq('user_id', userId)
    await load(); notifyDataChanged()
  }

  // Manually add a subscription that hasn't shown up in transactions (yet).
  const addManual = async (form) => {
    const merchantKey = `manual-${form.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
    const payload = {
      user_id:           userId,
      merchant_key:      merchantKey,
      name:              form.name.trim(),
      amount:            parseFloat(form.amount),
      frequency:         form.frequency,
      category:          form.category,
      next_billing_date: form.next_billing_date || null,
      cancel_url:        form.cancel_url?.trim() || getCancelUrl(form.name),
      source:            'manual',
      status:            'active',
    }
    await supabase.from('tracked_subscriptions').upsert(payload, { onConflict: 'user_id,merchant_key' })
    await load(); notifyDataChanged()
  }

  const updateSub = async (id, form) => {
    await supabase.from('tracked_subscriptions').update({
      name:              form.name.trim(),
      amount:            parseFloat(form.amount),
      frequency:         form.frequency,
      category:          form.category,
      next_billing_date: form.next_billing_date || null,
      cancel_url:        form.cancel_url?.trim() || null,
    }).eq('id', id).eq('user_id', userId)
    await load(); notifyDataChanged()
  }

  return {
    tracked, loading,
    track, cancelDetected, cancel, reactivate, addManual, updateSub,
    reload: load,
  }
}
