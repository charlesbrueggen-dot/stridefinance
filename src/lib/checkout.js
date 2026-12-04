// src/lib/checkout.js
// The app's ONE existing Stripe checkout flow (POST /api/checkout → redirect
// to the Stripe-hosted page), pulled into a helper so the upgrade popup and
// the full-page ProGate start checkout exactly the same way. No new Stripe
// logic — the server route and price are unchanged.
import { authHeader } from './supabase'

// Shown wherever we quote the price. Matches the Stripe price on /api/checkout.
export const PRO_PRICE_LABEL = '$6.99'

// Resolves true if the browser is being redirected to Stripe, false otherwise.
export async function startProCheckout(userId) {
  try {
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
      body: JSON.stringify({ userId }),
    })
    const data = await res.json()
    if (data.url) { window.location.href = data.url; return true }
  } catch { /* network error — caller re-enables its button */ }
  return false
}
