// api/plaid/_mock-data.js
// Realistic sample data shaped exactly like Plaid API responses
// (https://plaid.com/docs/api/products/transactions/, /docs/api/accounts/).
// Used by _plaid-client.js while PLAID_USE_MOCKS is on, so the entire
// enroll -> sync -> UI flow can be built and tested without Plaid credentials.
//
// Sign convention (opposite of the old Teller mocks!): Plaid's `amount` is
// positive when money leaves the account (a purchase/debit) and negative
// when money comes in (a deposit/credit) — see normalizePlaidAmount in
// _sync-core.js.
//
// Categories use real Plaid Personal Finance Category `detailed` codes
// (https://plaid.com/documents/pfc-taxonomy-all.csv) so the PFC_CATEGORY_MAP
// in _sync-core.js is exercised the same way it will be against real data.
//
// Dates are generated relative to "today" so the mock data always looks fresh.

const MOCK_ITEM_ID     = 'item_mock_o3q7k2xrpq'
const MOCK_INSTITUTION = { institution_id: 'ins_3', name: 'Chase' }

export function mockItem() {
  return {
    publicToken: 'public-sandbox-mock-do-not-use-in-production',
    accessToken: 'access-sandbox-mock-do-not-use-in-production',
    itemId: MOCK_ITEM_ID,
    institution: MOCK_INSTITUTION,
  }
}

export function mockAccounts() {
  return [
    {
      account_id: 'plaid_mock_checking01',
      mask: '4821',
      name: 'Chase Total Checking',
      official_name: 'Chase Total Checking(SM)',
      subtype: 'checking',
      type: 'depository',
      balances: { available: 2350.0, current: 2418.63, iso_currency_code: 'USD' },
    },
    {
      account_id: 'plaid_mock_savings01',
      mask: '9377',
      name: 'Chase Premier Savings',
      official_name: 'Chase Premier Savings',
      subtype: 'savings',
      type: 'depository',
      balances: { available: 8752.4, current: 8752.4, iso_currency_code: 'USD' },
    },
    {
      account_id: 'plaid_mock_credit01',
      mask: '5512',
      name: 'Chase Freedom Unlimited',
      official_name: 'Chase Freedom Unlimited',
      subtype: 'credit card',
      type: 'credit',
      // Plaid convention: for credit accounts, `current` is positive = amount owed.
      balances: { available: 4513.71, current: 486.29, iso_currency_code: 'USD' },
    },
  ]
}

// Transaction templates, newest first. daysAgo is relative to today.
// amount: Plaid convention — positive = money out (debit), negative = money in (credit).
const TXN_TEMPLATES = {
  plaid_mock_checking01: [
    { daysAgo: 0,  amount: 6.4,     name: 'STARBUCKS #10233',        merchant: 'Starbucks',        detailed: 'FOOD_AND_DRINK_COFFEE', pending: true },
    { daysAgo: 1,  amount: 42.51,   name: "TRADER JOE'S #552",       merchant: "Trader Joe's",     detailed: 'FOOD_AND_DRINK_GROCERIES' },
    { daysAgo: 2,  amount: 15.49,   name: 'NETFLIX.COM',             merchant: 'Netflix',          detailed: 'ENTERTAINMENT_TV_AND_MOVIES' },
    { daysAgo: 3,  amount: 84.2,    name: 'SHELL OIL 5744221',       merchant: 'Shell',             detailed: 'TRANSPORTATION_GAS' },
    { daysAgo: 5,  amount: -2450.0, name: 'ACME CORP PAYROLL',       merchant: 'Acme Corp',         detailed: 'INCOME_SALARY' },
    { daysAgo: 6,  amount: 28.94,   name: 'CHIPOTLE 2211',           merchant: 'Chipotle',          detailed: 'FOOD_AND_DRINK_RESTAURANT' },
    { daysAgo: 8,  amount: 119.99,  name: 'AMAZON.COM*RT4Y88',       merchant: 'Amazon',            detailed: 'GENERAL_MERCHANDISE_ONLINE_MARKETPLACES' },
    { daysAgo: 10, amount: 500.0,   name: 'TRANSFER TO SAVINGS',     merchant: 'Chase',              detailed: 'TRANSFER_OUT_SAVINGS' },
    { daysAgo: 12, amount: 65.3,    name: 'COMCAST XFINITY',         merchant: 'Comcast',            detailed: 'RENT_AND_UTILITIES_INTERNET_AND_CABLE' },
    { daysAgo: 14, amount: 1250.0,  name: 'OAKWOOD PROPERTY RENT',   merchant: 'Oakwood Property',   detailed: 'RENT_AND_UTILITIES_RENT' },
    { daysAgo: 16, amount: 54.75,   name: 'KROGER #423',             merchant: 'Kroger',             detailed: 'FOOD_AND_DRINK_GROCERIES' },
    { daysAgo: 19, amount: -2450.0, name: 'ACME CORP PAYROLL',       merchant: 'Acme Corp',          detailed: 'INCOME_SALARY' },
    { daysAgo: 21, amount: 32.0,    name: 'PLANET FITNESS',          merchant: 'Planet Fitness',     detailed: 'PERSONAL_CARE_GYMS_AND_FITNESS_CENTERS' },
    { daysAgo: 24, amount: 92.13,   name: 'GEICO AUTO INSURANCE',    merchant: 'GEICO',              detailed: 'GENERAL_SERVICES_INSURANCE' },
    { daysAgo: 27, amount: 18.6,    name: 'UBER TRIP HELP.UBER.COM', merchant: 'Uber',               detailed: 'TRANSPORTATION_TAXIS_AND_RIDE_SHARES' },
  ],
  plaid_mock_savings01: [
    { daysAgo: 3,  amount: -4.12,  name: 'INTEREST PAYMENT',       merchant: 'Chase', detailed: 'INCOME_INTEREST_EARNED' },
    { daysAgo: 10, amount: -500.0, name: 'TRANSFER FROM CHECKING', merchant: 'Chase', detailed: 'TRANSFER_IN_ACCOUNT_TRANSFER' },
    { daysAgo: 33, amount: -3.98,  name: 'INTEREST PAYMENT',       merchant: 'Chase', detailed: 'INCOME_INTEREST_EARNED' },
    { daysAgo: 40, amount: -500.0, name: 'TRANSFER FROM CHECKING', merchant: 'Chase', detailed: 'TRANSFER_IN_ACCOUNT_TRANSFER' },
  ],
  // TODO: verify sign convention for credit accounts against real Plaid data
  // once credentials arrive. Mocked here per Plaid's documented convention:
  // purchases positive, payments (money received on this account) negative.
  plaid_mock_credit01: [
    { daysAgo: 1,  amount: 34.99,  name: 'SPOTIFY USA',       merchant: 'Spotify',      detailed: 'ENTERTAINMENT_MUSIC_AND_AUDIO', pending: true },
    { daysAgo: 2,  amount: 76.42,  name: 'TARGET 00028312',   merchant: 'Target',       detailed: 'GENERAL_MERCHANDISE_SUPERSTORES' },
    { daysAgo: 4,  amount: 145.6,  name: 'DELTA AIR 0062341', merchant: 'Delta',        detailed: 'TRAVEL_FLIGHTS' },
    { daysAgo: 7,  amount: 52.18,  name: 'OLIVE GARDEN 1544', merchant: 'Olive Garden', detailed: 'FOOD_AND_DRINK_RESTAURANT' },
    { daysAgo: 9,  amount: -350.0, name: 'PAYMENT THANK YOU', merchant: 'Chase',        detailed: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' },
    { daysAgo: 13, amount: 89.99,  name: 'BEST BUY #1023',    merchant: 'Best Buy',     detailed: 'GENERAL_MERCHANDISE_ELECTRONICS' },
    { daysAgo: 17, amount: 122.1,  name: 'WHOLE FOODS MKT',   merchant: 'Whole Foods',  detailed: 'FOOD_AND_DRINK_GROCERIES' },
  ],
}

function isoDaysAgo(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString().split('T')[0]
}

function buildTransactions() {
  const out = []
  for (const [accountId, txns] of Object.entries(TXN_TEMPLATES)) {
    txns.forEach((t, i) => {
      out.push({
        transaction_id: `txn_mock_${accountId.slice(-10)}_${String(i).padStart(4, '0')}`,
        account_id: accountId,
        amount: t.amount,
        iso_currency_code: 'USD',
        date: isoDaysAgo(t.daysAgo),
        name: t.name,
        merchant_name: t.merchant,
        pending: !!t.pending,
        personal_finance_category: { primary: t.detailed.split('_')[0], detailed: t.detailed, confidence_level: 'VERY_HIGH' },
      })
    })
  }
  return out
}

// Mimics /transactions/sync's cursor-based pagination. Since this is fixed
// mock data (not a live ledger), the first call (no cursor) returns
// everything as `added`; any later call with that cursor returns nothing new
// — there's nothing further to page through, and no server-side state
// changes for mock data to notice between calls.
const MOCK_CURSOR = 'mock-cursor-initial-sync-complete'

export function mockSync(cursor) {
  if (cursor === MOCK_CURSOR) {
    return { added: [], modified: [], removed: [], next_cursor: MOCK_CURSOR, has_more: false }
  }
  return { added: buildTransactions(), modified: [], removed: [], next_cursor: MOCK_CURSOR, has_more: false }
}

// ── Investments & Liabilities (optional, separately billed products) ─────────
// A connection made just for one of these products (e.g. a brokerage with no
// checking account) gets its own item id + institution, so in mock mode it
// doesn't overwrite the sample Chase bank connection (all mock items would
// otherwise share one item_id and collide on plaid_items' (user_id, item_id)).
const MOCK_PRODUCT_ITEMS = {
  investments: { itemId: 'item_mock_brokerage01', institution: { institution_id: 'ins_115616', name: 'Vanguard' } },
  liabilities: { itemId: 'item_mock_loans01',     institution: { institution_id: 'ins_116944', name: 'Nelnet' } },
}

export function mockProductItem(product) {
  const p = MOCK_PRODUCT_ITEMS[product]
  if (!p) return mockItem()
  return {
    publicToken: `public-sandbox-mock-${product}-do-not-use-in-production`,
    accessToken: `access-sandbox-mock-${product}-do-not-use-in-production`,
    itemId: p.itemId,
    institution: p.institution,
  }
}

// Shaped like POST /investments/holdings/get
// (https://plaid.com/docs/api/products/investments/#investmentsholdingsget).
// `cost_basis` is the TOTAL cost of the position, not per share.
export function mockHoldings() {
  const accounts = [
    {
      account_id: 'plaid_mock_brokerage01',
      mask: '7310',
      name: 'Individual Brokerage',
      official_name: 'Individual Brokerage Account',
      subtype: 'brokerage',
      type: 'investment',
      balances: { available: null, current: 24781.5, iso_currency_code: 'USD' },
    },
    {
      account_id: 'plaid_mock_ira01',
      mask: '2208',
      name: 'Roth IRA',
      official_name: 'Roth IRA',
      subtype: 'roth',
      type: 'investment',
      balances: { available: null, current: 13190.4, iso_currency_code: 'USD' },
    },
  ]
  const securities = [
    { security_id: 'sec_mock_vti',   ticker_symbol: 'VTI',   name: 'Vanguard Total Stock Market ETF',       type: 'etf',          close_price: 289.42 },
    { security_id: 'sec_mock_aapl',  ticker_symbol: 'AAPL',  name: 'Apple Inc.',                            type: 'equity',       close_price: 231.18, sector: 'Electronic Technology' },
    { security_id: 'sec_mock_msft',  ticker_symbol: 'MSFT',  name: 'Microsoft Corp.',                       type: 'equity',       close_price: 428.5,  sector: 'Technology Services' },
    { security_id: 'sec_mock_vfiax', ticker_symbol: 'VFIAX', name: 'Vanguard 500 Index Fund Admiral Shares', type: 'mutual fund', close_price: 532.1 },
    { security_id: 'sec_mock_cash',  ticker_symbol: null,    name: 'Vanguard Federal Money Market Fund',    type: 'cash',         close_price: 1 },
  ]
  const holdings = [
    { account_id: 'plaid_mock_brokerage01', security_id: 'sec_mock_vti',   quantity: 40,     institution_price: 289.42, institution_value: 11576.8, cost_basis: 9420.0,  iso_currency_code: 'USD' },
    { account_id: 'plaid_mock_brokerage01', security_id: 'sec_mock_aapl',  quantity: 25,     institution_price: 231.18, institution_value: 5779.5,  cost_basis: 4310.25, iso_currency_code: 'USD' },
    { account_id: 'plaid_mock_brokerage01', security_id: 'sec_mock_msft',  quantity: 12,     institution_price: 428.5,  institution_value: 5142.0,  cost_basis: 4605.6,  iso_currency_code: 'USD' },
    { account_id: 'plaid_mock_brokerage01', security_id: 'sec_mock_cash',  quantity: 2283.2, institution_price: 1,      institution_value: 2283.2,  cost_basis: 2283.2,  iso_currency_code: 'USD' },
    { account_id: 'plaid_mock_ira01',       security_id: 'sec_mock_vfiax', quantity: 24.789, institution_price: 532.1,  institution_value: 13190.4, cost_basis: 11250.0, iso_currency_code: 'USD' },
  ]
  return { accounts, holdings, securities, item: { item_id: MOCK_PRODUCT_ITEMS.investments.itemId } }
}

// Shaped like POST /liabilities/get
// (https://plaid.com/docs/api/products/liabilities/#liabilitiesget).
// The credit card reuses the sample Chase card from mockAccounts(), so adding
// Liabilities to the Chase connection links the debt to that existing account.
function isoDaysAhead(n) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toISOString().split('T')[0]
}

export function mockLiabilities() {
  const card = mockAccounts().find(a => a.account_id === 'plaid_mock_credit01')
  const accounts = [
    { ...card, balances: { ...card.balances, limit: 5000 } },
    {
      account_id: 'plaid_mock_student01',
      mask: '0412',
      name: 'Direct Unsubsidized Loan',
      official_name: 'Federal Direct Unsubsidized Stafford Loan',
      subtype: 'student',
      type: 'loan',
      balances: { available: null, current: 18420.77, iso_currency_code: 'USD' },
    },
    {
      account_id: 'plaid_mock_mortgage01',
      mask: '8890',
      name: 'Home Mortgage',
      official_name: '30 Year Fixed Rate Mortgage',
      subtype: 'mortgage',
      type: 'loan',
      balances: { available: null, current: 241380.12, iso_currency_code: 'USD' },
    },
  ]
  const liabilities = {
    credit: [{
      account_id: 'plaid_mock_credit01',
      aprs: [
        { apr_percentage: 24.99, apr_type: 'purchase_apr', balance_subject_to_apr: 486.29, interest_charge_amount: 9.84 },
        { apr_percentage: 29.99, apr_type: 'cash_apr',     balance_subject_to_apr: 0,      interest_charge_amount: 0 },
      ],
      is_overdue: false,
      last_payment_amount: 350,
      last_statement_balance: 612.4,
      minimum_payment_amount: 35,
      next_payment_due_date: isoDaysAhead(12),
    }],
    student: [{
      account_id: 'plaid_mock_student01',
      account_number: '4277003005',
      expected_payoff_date: isoDaysAhead(365 * 7),
      guarantor: 'DEPT OF ED',
      interest_rate_percentage: 5.5,
      is_overdue: false,
      loan_name: 'Direct Unsubsidized Stafford Loan',
      loan_status: { type: 'repayment', end_date: null },
      minimum_payment_amount: 212.6,
      next_payment_due_date: isoDaysAhead(18),
      origination_date: '2019-08-15',
      origination_principal_amount: 27000,
      pslf_status: { estimated_eligibility_date: null, payments_made: 26, payments_remaining: 94 },
      repayment_plan: { type: 'standard', description: 'Standard Repayment' },
    }],
    mortgage: [{
      account_id: 'plaid_mock_mortgage01',
      interest_rate: { percentage: 6.125, type: 'fixed' },
      loan_term: '30 year',
      loan_type_description: 'conventional',
      maturity_date: '2053-06-01',
      next_monthly_payment: 1823.45,
      next_payment_due_date: isoDaysAhead(20),
      origination_date: '2023-06-01',
      origination_principal_amount: 250000,
    }],
  }
  return { accounts, liabilities, item: { item_id: MOCK_PRODUCT_ITEMS.liabilities.itemId } }
}
