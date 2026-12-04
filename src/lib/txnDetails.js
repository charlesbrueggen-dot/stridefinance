// src/lib/txnDetails.js
// Builds the label/value list shown when a TransactionRow is expanded.
// Display only — reads fields that are already on the row object, never
// fetches anything. Empty/missing fields are dropped so the UI never shows
// "undefined", "null" or a label with nothing after it.

// True when a value is worth showing (not null/undefined/blank/"null"/"undefined").
export function hasValue(v) {
  if (v === null || v === undefined) return false
  if (typeof v === 'string') {
    const s = v.trim()
    return s !== '' && s.toLowerCase() !== 'null' && s.toLowerCase() !== 'undefined'
  }
  return true
}

// "2026-12-03" → "Thu, Dec 3, 2026" (short, so it fits on one line on a phone). Date-only strings are parsed as a
// LOCAL date (new Date('2026-12-03') would be UTC midnight, which shows as
// the previous day in US time zones).
export function formatFullDate(dateStr) {
  if (!hasValue(dateStr)) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr))
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(dateStr)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
}

const SOURCE_LABELS = {
  csv_import: 'Imported from file',
  plaid: 'Bank sync',
  teller: 'Bank sync',
  manual: 'Added manually',
}

const KIND_LABELS = { income: 'Income', expense: 'Expense', transfer: 'Transfer' }

// txn: any income/expense/account_transactions row.
// opts.title: the title already shown in the row header (merchant is only
//   listed separately when it differs from this).
// opts.accountName: resolved account name, if the caller knows it.
// opts.amountText / opts.amountColor: the row's already-formatted amount, so
//   the expanded view uses exactly the same sign and color rules.
export function buildTxnDetails(txn, { title, accountName, amountText, amountColor } = {}) {
  if (!txn) return []
  const rows = []
  const add = (label, value, color) => { if (hasValue(value)) rows.push({ label, value: String(value).trim(), color }) }

  add('Amount', amountText, amountColor)
  add('Date', formatFullDate(txn.date))
  add('Type', KIND_LABELS[txn.kind])

  if (txn.kind === 'income') {
    add('Category', txn.source)
  } else if (txn.kind === 'expense') {
    const parts = [txn.category, txn.subcategory].filter(hasValue)
    add('Category', parts.join(' › '))
  }
  add('Label', txn.label)

  const acctName = accountName ?? txn.accounts?.name
  add('Account', acctName)
  if (hasValue(txn.card_last4)) {
    add('Card', [txn.card_type, `··${txn.card_last4}`].filter(hasValue).join(' '))
  }

  if (hasValue(txn.merchant) && txn.merchant.trim().toLowerCase() !== String(title || '').trim().toLowerCase()) {
    add('Merchant', txn.merchant)
  }

  if (txn.status === 'pending') add('Status', 'Pending')
  else if (txn.status === 'posted') add('Status', 'Posted')

  if (txn.recurring === true) add('Recurring', 'Yes')
  add('Source', SOURCE_LABELS[txn.source_type])
  add('Notes', txn.notes)

  return rows
}
