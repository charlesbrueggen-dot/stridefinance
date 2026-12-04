// api/plaid/webhook.js
// Receives webhooks from Plaid (configure the URL in the Plaid dashboard, or
// set PLAID_WEBHOOK_URL so enroll.js registers it at link-token creation:
// https://<your-domain>/api/plaid/webhook).
//
// Handled events:
//   TRANSACTIONS / SYNC_UPDATES_AVAILABLE  → new transaction data ready → re-sync item
//   HOLDINGS / DEFAULT_UPDATE               → holdings changed → re-import investments
//   LIABILITIES / DEFAULT_UPDATE            → loan details changed → re-import debts
//                                              (both only for items the user added
//                                              that product to — see _product-import.js)
//   ITEM / ERROR                            → item broke (e.g. login invalidated) →
//                                              mark item disconnected
//
// TODO: once PLAID_CLIENT_ID/PLAID_SECRET are set, real webhooks will start
// arriving and get verified via verifyWebhookSignature() in
// _plaid-client.js (JWT/ES256, per Plaid's webhook verification docs). Until
// then, requests are only accepted in mock mode.
import { getServiceClient } from './_supabase.js'
import { syncItem } from './_sync-core.js'
import { verifyWebhookSignature } from './_plaid-client.js'
import { importHoldings, importLiabilities, hasProduct } from './_product-import.js'

// Body parsing is disabled so the raw payload is available for JWT
// signature verification (parsing + re-stringifying would corrupt it).
export const config = { api: { bodyParser: false } }

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', chunk => { data += chunk })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  try {
    const rawBody = await readRawBody(req)

    if (!(await verifyWebhookSignature(rawBody, req.headers['plaid-verification']))) {
      return res.status(401).json({ error: 'Invalid webhook signature' })
    }

    const event = JSON.parse(rawBody)
    const webhookType = event.webhook_type
    const webhookCode = event.webhook_code
    const plaidItemId = event.item_id

    const supabase = getServiceClient()
    const { data: item } = plaidItemId
      ? await supabase
          .from('plaid_items')
          .select('*')
          .eq('item_id', plaidItemId)
          .maybeSingle()
      : { data: null }

    if (!item) {
      // Unknown item — ack anyway so Plaid doesn't retry forever
      console.warn(`plaid/webhook: no item found for ${plaidItemId} (${webhookType}/${webhookCode})`)
      return res.status(200).json({ received: true })
    }

    if (webhookType === 'TRANSACTIONS' && webhookCode === 'SYNC_UPDATES_AVAILABLE') {
      try {
        // This webhook is the ONLY thing that keeps bank data fresh (there's
        // no manual sync), so it ignores the short cooldown — e.g. Plaid's
        // first update often lands seconds after the initial import in
        // enroll.js, and skipping it would leave new data unsynced for hours.
        const result = await syncItem(supabase, item, { ignoreCooldown: true })
        return res.status(200).json({ received: true, synced: result.synced, skipped: result.skipped })
      } catch (err) {
        // Answer with an error so Plaid re-delivers the webhook later and the
        // sync is retried — with no manual sync, nothing else would pick it up.
        console.error(`plaid/webhook: sync failed for item ${item.id}:`, err.message)
        return res.status(500).json({ received: false, error: err.message })
      }
    }

    const productImport =
      webhookType === 'HOLDINGS' && webhookCode === 'DEFAULT_UPDATE' ? ['investments', importHoldings]
      : webhookType === 'LIABILITIES' && webhookCode === 'DEFAULT_UPDATE' ? ['liabilities', importLiabilities]
      : null
    if (productImport) {
      const [product, run] = productImport
      // Never call a paid endpoint for a product the user didn't add
      if (!hasProduct(item, product)) return res.status(200).json({ received: true, skipped: true })
      try {
        const result = await run(supabase, item)
        return res.status(200).json({ received: true, ...result })
      } catch (err) {
        // Error → Plaid re-delivers the webhook later, so the import is retried
        console.error(`plaid/webhook: ${product} import failed for item ${item.id}:`, err.message)
        return res.status(500).json({ received: false, error: err.message })
      }
    }

    if (webhookType === 'ITEM' && webhookCode === 'ERROR') {
      // User needs to reconnect via Plaid Link; keep data, flag the state
      await supabase
        .from('plaid_items')
        .update({ status: 'disconnected' })
        .eq('id', item.id)
      return res.status(200).json({ received: true })
    }

    // Unhandled event type — acknowledge without action
    res.status(200).json({ received: true })
  } catch (err) {
    console.error('plaid/webhook error:', err.message)
    res.status(500).json({ error: err.message })
  }
}
