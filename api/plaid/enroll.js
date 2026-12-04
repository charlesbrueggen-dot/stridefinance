// api/plaid/enroll.js
// Handles the Plaid Link flow:
//   1. { mode: 'create_link_token', userId, product?, itemId? } — called right
//      before opening Plaid Link. Returns a link_token.
//        - no product:          new bank connection, Transactions only
//        - product:             new connection for just 'investments' or 'liabilities'
//        - product + itemId:    update mode on an existing connection, asking
//                               the user to add that one product
//   2. { mode: 'exchange', userId, publicToken, product?, institutionId?, institutionName? }
//      — called after Plaid Link's onSuccess for a NEW connection. Exchanges
//      the public_token for an access_token, stores the item, and runs the
//      one-time initial sync (or, with `product`, the one-time holdings /
//      liabilities import — see _product-import.js). Every later sync is triggered by Plaid's
//      SYNC_UPDATES_AVAILABLE webhook (webhook.js) — there is no manual sync.
//   3. { mode: 'add_product', userId, itemId, product } — called after an
//      update-mode Link session succeeds, to record the extra product and run
//      its first import. Later imports come from Plaid's HOLDINGS /
//      LIABILITIES DEFAULT_UPDATE webhooks (webhook.js).
//
// Investments and Liabilities cost extra per connection, so any request with
// `product` must come from a Pro subscriber (checked here, not just in the UI)
// whenever real Plaid calls would be made.
//
// Plaid never gives the frontend anything long-lived — the server-side
// exchange is mandatory.
//
// In mock mode the Plaid fields are optional — sample values are substituted
// so the flow can be exercised with no credentials at all.
import { getServiceClient, verifyCaller } from './_supabase.js'
import { syncItem } from './_sync-core.js'
import { createLinkToken, exchangePublicToken, isMockMode, OPTIONAL_PRODUCTS } from './_plaid-client.js'
import { mockItem, mockProductItem } from './_mock-data.js'
import { importProduct } from './_product-import.js'
import { isUserPro } from '../_requirePro.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { mode, userId, product, itemId } = req.body || {}
  if (!userId) return res.status(400).json({ error: 'userId required' })
  if (!(await verifyCaller(req, userId))) {
    return res.status(401).json({ error: 'Not authenticated as this user' })
  }
  if (product && !OPTIONAL_PRODUCTS.includes(product)) {
    return res.status(400).json({ error: `product must be one of: ${OPTIONAL_PRODUCTS.join(', ')}` })
  }
  // Mock mode makes no paid calls, and lets the app's "view as Pro" testing
  // switch work; with real Plaid, only paying users may add paid products.
  if (product && !isMockMode() && !(await isUserPro(userId))) {
    return res.status(403).json({ error: 'Connecting investments or loans is a Pro feature.' })
  }
  const supabase = getServiceClient()

  // First import of a newly connected product. A rate limit isn't fatal: the
  // product is saved, and Plaid's next DEFAULT_UPDATE webhook imports it.
  const runImport = async (item) => {
    try {
      return await importProduct(supabase, item, product)
    } catch (err) {
      if (!err.rateLimited) throw err
      console.error(`plaid/enroll: rate limited by Plaid during ${product} import:`, err.message)
      return { pending: true }
    }
  }

  const findItem = async () => {
    const { data } = await supabase.from('plaid_items').select('*')
      .eq('id', itemId).eq('user_id', userId).maybeSingle()
    return data
  }

  if (mode === 'create_link_token') {
    // Syncing relies entirely on Plaid's webhook, so a real connection made
    // without one would never update after the first import.
    if (!isMockMode() && !process.env.PLAID_WEBHOOK_URL) {
      return res.status(500).json({ error: 'PLAID_WEBHOOK_URL is not set — bank syncing needs it. Set it to https://<your-domain>/api/plaid/webhook.' })
    }
    try {
      let accessToken
      if (itemId) {
        if (!product) return res.status(400).json({ error: 'product required with itemId' })
        const item = await findItem()
        if (!item) return res.status(404).json({ error: 'Item not found' })
        accessToken = item.access_token
      }
      const { link_token } = await createLinkToken({
        userId,
        product,
        accessToken,
        webhookUrl: process.env.PLAID_WEBHOOK_URL || undefined,
      })
      return res.status(200).json({ linkToken: link_token, mock: isMockMode() })
    } catch (err) {
      console.error('plaid/enroll (create_link_token) error:', err.message)
      return res.status(500).json({ error: err.message })
    }
  }

  if (mode === 'add_product') {
    if (!itemId || !product) return res.status(400).json({ error: 'itemId and product required' })
    const item = await findItem()
    if (!item) return res.status(404).json({ error: 'Item not found' })
    const products = [...new Set([...(item.products || ['transactions']), product])]
    const { error } = await supabase.from('plaid_items').update({ products }).eq('id', item.id)
    if (error) return res.status(500).json({ error: error.message })
    try {
      const imported = await runImport({ ...item, products })
      return res.status(200).json({ success: true, products, imported, mock: isMockMode() })
    } catch (err) {
      console.error(`plaid/enroll (add_product ${product}) error:`, err.message)
      return res.status(500).json({ error: err.message })
    }
  }

  if (mode === 'exchange') {
    let { publicToken, institutionId, institutionName } = req.body || {}

    if (isMockMode()) {
      const mock = product ? mockProductItem(product) : mockItem()
      publicToken     = publicToken     || mock.publicToken
      institutionName = institutionName || mock.institution.name
      institutionId   = institutionId   || mock.institution.institution_id
    }
    if (!publicToken) return res.status(400).json({ error: 'publicToken required' })

    try {
      const { access_token, item_id } = await exchangePublicToken(publicToken, { product })

      const { data: item, error: itemErr } = await supabase
        .from('plaid_items')
        .upsert({
          user_id:          userId,
          item_id,
          access_token,
          institution_id:   institutionId || null,
          institution_name: institutionName || null,
          status:           'connected',
          products:         [product || 'transactions'],
        }, { onConflict: 'user_id,item_id' })
        .select()
        .single()
      if (itemErr) throw itemErr

      // Brokerage / loan-only connection: import just that product
      if (product) {
        const imported = await runImport(item)
        return res.status(200).json({ success: true, itemId: item.id, imported, mock: isMockMode() })
      }

      // Initial import: accounts + transactions + balances in one go
      let result
      try {
        result = await syncItem(supabase, item)
      } catch (err) {
        if (err.rateLimited) {
          // The item itself is saved above, so the user isn't stuck — the
          // next SYNC_UPDATES_AVAILABLE webhook will pull the data in.
          console.error('plaid/enroll: rate limited by Plaid during initial sync:', err.message)
          return res.status(200).json({
            success: true,
            itemId: item.id,
            accountCount: 0,
            synced: 0,
            pending: true,
            mock: isMockMode(),
          })
        }
        throw err
      }

      res.status(200).json({
        success: true,
        itemId: item.id,
        accountCount: result.accounts,
        synced: result.synced,
        mock: isMockMode(),
      })
    } catch (err) {
      console.error('plaid/enroll (exchange) error:', err.message)
      res.status(500).json({ error: err.message })
    }
    return
  }

  res.status(400).json({ error: "mode must be 'create_link_token', 'exchange' or 'add_product'" })
}
