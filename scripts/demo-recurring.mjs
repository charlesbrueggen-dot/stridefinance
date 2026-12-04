// Prints what the shared recurring-charge detector finds in a set of fake
// transactions. Run with:  npm run demo:recurring
import { findRecurringCharges } from '../src/lib/recurring.js'
import { FIXTURE_ROWS, FIXTURE_TODAY } from '../src/lib/recurring.fixtures.js'

const money = n => `$${n.toFixed(2)}`
const found = findRecurringCharges(FIXTURE_ROWS, { today: FIXTURE_TODAY })

console.log(`\nPretend today is ${FIXTURE_TODAY}. Looked at ${FIXTURE_ROWS.length} fake transactions.\n`)
console.table(found.map(r => ({
  Merchant: r.merchant,
  'Usual amount': money(r.typicalAmount),
  'How often': r.frequency,
  'Last charge': r.lastChargeDate,
  'Next charge': r.nextChargeDate,
  'Per month': money(r.monthlyAmount),
  Confidence: r.confidence,
})))
const total = found.reduce((s, r) => s + r.monthlyAmount, 0)
console.log(`Total recurring: about ${money(total)} per month.`)
console.log('Not flagged (on purpose): groceries at random amounts, a one-off Best Buy purchase, paychecks, savings transfers.\n')
