// api/plaid/_remove-items.js
// Shared "disconnect a bank" logic, used by:
//   - disconnect.js       (user clicks Disconnect)
//   - ../webhook.js       (Stripe: subscription cancelled → user is back on Free)
//   - cleanup.js          (daily cron: inactive 30+ days, or no longer Pro)
//
// Plaid bills per connected Item per month, so every Item we stop needing
// should be removed on Plaid's side (POST /item/remove), not just hidden.
// Transaction history is kept; the accounts simply become manual accounts.
import { removeItem } from './_plaid-client.js'

// Removes one plaid_items row (revoke on Plaid's side first, then clean up
// locally). Throws if Plaid refuses, so the row is kept and can be retried.
export async function removePlaidItem(supabase, item) {
  try {
    await removeItem(item.access_token)
  } catch (err) {
    // ITEM_NOT_FOUND = Plaid already has no record of it: nothing left to
    // revoke (and nothing left to bill), safe to clean up locally.
    if (err.errorCode !== 'ITEM_NOT_FOUND') throw err
  }

  await supabase
    .from('accounts')
    .update({ plaid_account_id: null, plaid_item_id: null, sync_status: 'manual' })
    .eq('plaid_item_id', item.id)
    .eq('user_id', item.user_id)

  const { error } = await supabase
    .from('plaid_items')
    .delete()
    .eq('id', item.id)
    .eq('user_id', item.user_id)
  if (error) throw error
}

// Removes every Plaid item a user has. One failure doesn't stop the rest;
// failed items stay in the table and the daily cleanup job retries them.
export async function removeAllPlaidItemsForUser(supabase, userId) {
  const { data: items, error } = await supabase
    .from('plaid_items')
    .select('*')
    .eq('user_id', userId)
  if (error) throw error

  let removed = 0
  let failed = 0
  for (const item of items || []) {
    try {
      await removePlaidItem(supabase, item)
      removed++
    } catch (err) {
      failed++
      console.error(`[plaid:remove] item ${item.id} for user ${userId} failed:`, err.message)
    }
  }
  if (removed || failed) console.log(`[plaid:remove] user ${userId}: removed ${removed}, failed ${failed}`)
  return { removed, failed }
}
