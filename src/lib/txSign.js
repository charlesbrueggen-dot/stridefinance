// src/lib/txSign.js
// Shared sign convention for account_transactions: `amount` is always stored
// as a positive number, and direction is carried separately in `kind`
// ('income' | 'expense'). Input convention: negative amount = money out,
// positive = money in. Used by the CSV importer. (Plaid uses the opposite
// sign, so it has its own normalizePlaidAmount in api/plaid/_sync-core.js.)
export function normalizeSignedAmount(rawAmount) {
  const amount = Number(rawAmount)
  const kind = amount > 0 ? 'income' : 'expense'
  return { amount: Math.abs(amount), kind }
}
