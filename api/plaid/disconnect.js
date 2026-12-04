// api/plaid/disconnect.js
// Disconnects a Plaid item: revokes API access on Plaid's side, unlinks the
// local accounts, and removes the stored access token. Transaction history
// is kept. (Shared logic lives in _remove-items.js.)
//
// POST body: { userId, itemId }  (itemId = plaid_items.id)
import { getServiceClient, verifyCaller } from './_supabase.js'
import { removePlaidItem } from './_remove-items.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const { userId, itemId } = req.body || {}
  if (!userId || !itemId) return res.status(400).json({ error: 'userId and itemId required' })
  if (!(await verifyCaller(req, userId))) {
    return res.status(401).json({ error: 'Not authenticated as this user' })
  }

  try {
    const supabase = getServiceClient()

    const { data: item, error: findErr } = await supabase
      .from('plaid_items')
      .select('*')
      .eq('id', itemId)
      .eq('user_id', userId)
      .single()
    if (findErr || !item) return res.status(404).json({ error: 'Item not found' })

    try {
      await removePlaidItem(supabase, item)
    } catch (err) {
      console.error(`plaid/disconnect: failed to remove item ${item.item_id}:`, err.message)
      return res.status(502).json({ error: `Could not disconnect on Plaid's side: ${err.message}. Try again.` })
    }

    res.status(200).json({ success: true })
  } catch (err) {
    console.error('plaid/disconnect error:', err.message)
    res.status(500).json({ error: err.message })
  }
}
