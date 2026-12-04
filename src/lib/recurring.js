import { localDateKey } from './format'
// src/lib/recurring.js
// THE shared recurring-charge (subscription/bill) detector. Used by the
// Subscriptions page, the Home insight/alerts, celebrations and the weekly
// recap email — so every feature agrees on what counts as "recurring".
//
// Pure JavaScript, no React and no Supabase, so it also runs in Node
// (Vercel API routes, tests, scripts/demo-recurring.mjs).
//
// Sign convention: the app stores account_transactions.amount as a POSITIVE
// number and carries direction in `kind` ('income' | 'expense' | 'transfer'),
// see src/lib/txSign.js. CSV imports are normalized to that on the way in.
// We still take Math.abs() of every amount so a negative-spend row from any
// other source can't flip the math. Rows with NO `kind` (e.g. the manual
// `expenses` table) are treated as expenses — never pass income rows without
// a kind.
//
// Moved here unchanged from src/hooks/useSubscriptions.js (which re-exports
// everything for backward compatibility), plus findRecurringCharges() — the
// simple, documented shape the new features use.

const MS_PER_DAY = 1000 * 60 * 60 * 24

export const CATEGORIES = [
  'Streaming & Media', 'Music', 'Software & Cloud', 'Gaming',
  'Wellness & Education', 'Reading & News', 'Shopping & Delivery',
  'Security & VPN', 'Bills & Utilities', 'Other',
]

// Curated list of common subscription billers. `aliases` are lowercase
// substrings that show up in real bank/card statement descriptors for that
// biller (e.g. "NETFLIX.COM", "GOOGLE *NETFLIX", "APPLE.COM/BILL"). Anything
// NOT matched here (Uber rides, gas, groceries…) is never treated as a
// subscription, no matter how often it repeats.
const SUBSCRIPTION_MERCHANTS = [
  { name: 'Netflix',                category: 'Streaming & Media',    aliases: ['netflix'],                                        url: 'https://www.netflix.com/youraccount' },
  { name: 'Spotify',                category: 'Music',                 aliases: ['spotify'],                                        url: 'https://www.spotify.com/account/subscription/' },
  { name: 'Hulu',                   category: 'Streaming & Media',    aliases: ['hulu'],                                           url: 'https://secure.hulu.com/account' },
  { name: 'Disney+',                category: 'Streaming & Media',    aliases: ['disneyplus', 'disney plus', 'disney+'],           url: 'https://www.disneyplus.com/account/subscription' },
  { name: 'Max (HBO)',              category: 'Streaming & Media',    aliases: ['hbomax', 'hbo max', 'max.com'],                   url: 'https://www.max.com/settings/subscription' },
  { name: 'Paramount+',             category: 'Streaming & Media',    aliases: ['paramount'],                                      url: 'https://www.paramountplus.com/account/' },
  { name: 'Peacock',                category: 'Streaming & Media',    aliases: ['peacock'],                                        url: 'https://www.peacocktv.com/account/subscriptions' },
  { name: 'ESPN+',                  category: 'Streaming & Media',    aliases: ['espn plus', 'espn+'],                             url: 'https://www.espn.com/watch/plans' },
  { name: 'YouTube Premium/TV',     category: 'Streaming & Media',    aliases: ['youtube premium', 'youtubepremium', 'youtube tv'],url: 'https://www.youtube.com/paid_memberships' },
  { name: 'Crunchyroll',            category: 'Streaming & Media',    aliases: ['crunchyroll'],                                    url: 'https://www.crunchyroll.com/acct/membership' },
  { name: 'SiriusXM',               category: 'Streaming & Media',    aliases: ['siriusxm', 'sirius xm'],                          url: 'https://care.siriusxm.com/manage' },
  { name: 'Twitch',                 category: 'Streaming & Media',    aliases: ['twitch'],                                         url: 'https://www.twitch.tv/subscriptions' },
  { name: 'Patreon',                category: 'Streaming & Media',    aliases: ['patreon'],                                        url: 'https://www.patreon.com/settings/memberships' },
  { name: 'Apple Subscriptions',    category: 'Software & Cloud',     aliases: ['apple.com/bill', 'apple.com bill', 'apple music', 'apple tv+', 'icloud'], url: 'https://apps.apple.com/account/subscriptions' },
  { name: 'Google Play/One',        category: 'Software & Cloud',     aliases: ['google *', 'google play', 'google one', 'google storage'], url: 'https://play.google.com/store/account/subscriptions' },
  { name: 'Adobe Creative Cloud',   category: 'Software & Cloud',     aliases: ['adobe'],                                          url: 'https://account.adobe.com/plans' },
  { name: 'Microsoft 365',         category: 'Software & Cloud',     aliases: ['microsoft 365', 'office 365', 'msft *'],          url: 'https://account.microsoft.com/services' },
  { name: 'Dropbox',                category: 'Software & Cloud',     aliases: ['dropbox'],                                        url: 'https://www.dropbox.com/account/plan' },
  { name: 'Notion',                 category: 'Software & Cloud',     aliases: ['notion'],                                         url: 'https://www.notion.so/my-account' },
  { name: 'Canva',                  category: 'Software & Cloud',     aliases: ['canva'],                                          url: 'https://www.canva.com/settings/billing' },
  { name: 'ChatGPT Plus',           category: 'Software & Cloud',     aliases: ['openai', 'chatgpt'],                              url: 'https://chatgpt.com/#settings/Subscription' },
  { name: 'Grammarly',              category: 'Software & Cloud',     aliases: ['grammarly'],                                      url: 'https://account.grammarly.com/subscription' },
  { name: 'LinkedIn Premium',       category: 'Software & Cloud',     aliases: ['linkedin'],                                       url: 'https://www.linkedin.com/premium/manage/' },
  { name: 'PlayStation Plus',       category: 'Gaming',                aliases: ['playstation', 'sony interactive'],               url: 'https://www.playstation.com/en-us/support/subscriptions/cancel-ps-plus-membership/' },
  { name: 'Xbox Game Pass',         category: 'Gaming',                aliases: ['xbox', 'msft *xbox'],                            url: 'https://account.microsoft.com/services' },
  { name: 'Nintendo Switch Online', category: 'Gaming',                aliases: ['nintendo'],                                      url: 'https://www.nintendo.com/switch/online-service/' },
  { name: 'Peloton',                category: 'Wellness & Education', aliases: ['peloton'],                                        url: 'https://www.onepeloton.com/account/subscriptions' },
  { name: 'Planet Fitness',         category: 'Wellness & Education', aliases: ['planet fitness'],                                url: 'https://www.planetfitness.com/my-account' },
  { name: 'Equinox',                category: 'Wellness & Education', aliases: ['equinox'],                                       url: 'https://www.equinox.com/account' },
  { name: 'Duolingo',               category: 'Wellness & Education', aliases: ['duolingo'],                                      url: 'https://www.duolingo.com/settings/subscription' },
  { name: 'Calm',                   category: 'Wellness & Education', aliases: ['calm.com', 'calm subscription'],                url: 'https://www.calm.com/manage-subscription' },
  { name: 'Headspace',              category: 'Wellness & Education', aliases: ['headspace'],                                     url: 'https://www.headspace.com/subscriptions/manage' },
  { name: 'Audible',                category: 'Reading & News',       aliases: ['audible'],                                       url: 'https://www.audible.com/account/membership' },
  { name: 'Kindle Unlimited',       category: 'Reading & News',       aliases: ['kindle unlimited'],                              url: 'https://www.amazon.com/kindle-dbs/subscribe/kuninvite' },
  { name: 'The New York Times',     category: 'Reading & News',       aliases: ['nytimes', 'new york times'],                     url: 'https://myaccount.nytimes.com/seg/subscription' },
  { name: 'Wall Street Journal',    category: 'Reading & News',       aliases: ['wall street journal', ' wsj'],                   url: 'https://myaccount.wsj.com/subscription' },
  { name: 'Washington Post',        category: 'Reading & News',       aliases: ['washington post'],                              url: 'https://subscribe.washingtonpost.com/account/' },
  { name: 'Amazon Prime',           category: 'Shopping & Delivery',  aliases: ['amazon prime', 'amzn prime', 'prime video'],     url: 'https://www.amazon.com/mc/pipelines/cancellation' },
  { name: 'DoorDash DashPass',      category: 'Shopping & Delivery',  aliases: ['doordash'],                                      url: 'https://www.doordash.com/consumer/dashpass/' },
  { name: 'Instacart+',             category: 'Shopping & Delivery',  aliases: ['instacart'],                                     url: 'https://www.instacart.com/express' },
  { name: 'Walmart+',                category: 'Shopping & Delivery',  aliases: ['walmart plus', 'walmart+'],                      url: 'https://www.walmart.com/plus' },
  { name: 'Costco Membership',      category: 'Shopping & Delivery',  aliases: ['costco whse', 'costco membership'],             url: 'https://customerservice.costco.com/' },
  { name: "Sam's Club Membership",  category: 'Shopping & Delivery',  aliases: ["sam's club", 'sams club'],                      url: 'https://www.samsclub.com/account/membership' },
  { name: 'HelloFresh',             category: 'Shopping & Delivery',  aliases: ['hellofresh'],                                    url: 'https://www.hellofresh.com/settings/subscription' },
  { name: 'Blue Apron',             category: 'Shopping & Delivery',  aliases: ['blue apron'],                                    url: 'https://www.blueapron.com/account' },
  { name: 'NordVPN',                category: 'Security & VPN',       aliases: ['nordvpn'],                                       url: 'https://my.nordaccount.com/billing/' },
  { name: 'ExpressVPN',             category: 'Security & VPN',       aliases: ['expressvpn'],                                    url: 'https://www.expressvpn.com/subscriptions' },
  { name: 'Norton/LifeLock',        category: 'Security & VPN',       aliases: ['norton', 'lifelock'],                            url: 'https://my.norton.com/extspa/account' },
  { name: 'McAfee',                 category: 'Security & VPN',       aliases: ['mcafee'],                                        url: 'https://www.mcafee.com/mysubscriptions' },
]

function normalizeMerchant(txn) {
  return (txn.merchant || txn.description || '')
    .trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+\d{2,}\s*$/, '')
    .trim()
}

// The same merchant key detectRecurring() assigns (and tracked_subscriptions
// stores), for a single transaction. Null if the row has no usable name.
export function merchantKeyOf(txn) {
  const text = `${txn.merchant || ''} ${txn.description || ''}`.trim()
  if (!text) return null
  const known = matchKnownMerchant(text)
  const normalized = normalizeMerchant(txn)
  if (!normalized && !known) return null
  return (known ? `known-${known.name}` : `tagged-${normalized}`).toLowerCase().replace(/[^a-z0-9]+/g, '-')
}

function fallbackSearchUrl(name) {
  return `https://www.google.com/search?q=${encodeURIComponent(`cancel ${name} subscription`)}`
}

function matchKnownMerchant(text) {
  const t = (text || '').toLowerCase()
  return SUBSCRIPTION_MERCHANTS.find(m => m.aliases.some(a => t.includes(a)))
}

// Public: resolve the best cancel URL we have for a subscription name.
export function getCancelUrl(name) {
  return matchKnownMerchant(name)?.url || fallbackSearchUrl(name)
}

export function addInterval(dateStr, frequency) {
  const d = new Date(dateStr + 'T12:00:00')
  if (frequency === 'weekly') d.setDate(d.getDate() + 7)
  else if (frequency === 'yearly') d.setFullYear(d.getFullYear() + 1)
  else d.setMonth(d.getMonth() + 1)
  return localDateKey(d)
}

export function computeNextBillingDate(lastChargeDate, frequency) {
  return addInterval(lastChargeDate, frequency)
}

// Keeps rolling a next-billing date forward (by its frequency) until it's
// today or later — handles the case where the app hasn't been opened in a
// while so the stored estimate has drifted into the past.
// `todayStr` ('YYYY-MM-DD') is injectable so tests/emails get stable results.
// Defaults to the user's LOCAL date (the old UTC date rolled a charge due
// "today" a full cycle ahead every evening in US time zones).
export function rollForward(dateStr, frequency, todayStr = localToday()) {
  if (!dateStr) return dateStr
  let d = dateStr
  let guard = 0
  while (d < todayStr && guard < 1000) { d = addInterval(d, frequency); guard++ }
  return d
}

// Today's date as 'YYYY-MM-DD' in local time.
export function localToday(now = new Date()) {
  return localDateKey(now)
}

export function daysUntil(dateStr, todayStr = localToday()) {
  if (!dateStr) return null
  const target = new Date(dateStr + 'T00:00:00')
  const today   = new Date(todayStr + 'T00:00:00')
  return Math.round((target - today) / MS_PER_DAY)
}

// ── Pattern-based recurrence rules ──────────────────────────────────────────
// A repeat is only "near" a billing cycle if its average gap lands inside one
// of these windows, and every individual gap stays within `tolerance` days of
// that average — that's what "roughly consistent, near a common cycle" means
// operationally. Deliberately provider-agnostic: nothing here references a
// merchant name.
const CADENCES = [
  { frequency: 'weekly',  target: 7,   tolerance: 3  },
  { frequency: 'monthly', target: 30,  tolerance: 6  },
  { frequency: 'yearly',  target: 365, tolerance: 20 },
]

function classifyCadence(avgGapDays) {
  let best = null
  for (const c of CADENCES) {
    if (Math.abs(avgGapDays - c.target) <= c.tolerance) {
      if (!best || Math.abs(avgGapDays - c.target) < Math.abs(avgGapDays - best.target)) best = c
    }
  }
  return best
}

// Amounts count as "the same charge" within $0.50 or 3% of the average,
// whichever is larger — the flat $0.50 covers typical monthly noise (sales
// tax rounding), the 3% keeps bigger annual-plan tax deltas from breaking
// the match without also matching two unrelated similar-priced charges.
function amountsConsistent(amounts) {
  const avg = amounts.reduce((s, a) => s + a, 0) / amounts.length
  const tolerance = Math.max(0.5, avg * 0.03)
  return amounts.every(a => Math.abs(a - avg) <= tolerance)
}

function avgGapDays(sorted) {
  const gaps = []
  for (let i = 1; i < sorted.length; i++) {
    gaps.push((new Date(sorted[i].date) - new Date(sorted[i - 1].date)) / MS_PER_DAY)
  }
  return gaps
}

// Provider-agnostic: every expense is grouped by its normalized description
// and flagged as recurring purely from amount + interval regularity — no
// merchant name has to appear on any predefined list. The known-merchant list
// (and a prior "Wants > Subscriptions" tag) are used only as a fast path that
// skips the wait for a confirming repeat; they never gate detection for
// anything else, so a niche or brand-new service is caught the same way a
// well-known one is, the moment its pattern is confirmed.
export function detectRecurring(transactions, { today = localToday() } = {}) {
  const groups = {}
  for (const raw of transactions || []) {
    // Rows without a kind (manual `expenses` table) count as spending.
    if ((raw.kind ?? 'expense') !== 'expense' || !raw.date) continue
    const amount = Math.abs(Number(raw.amount))
    if (!Number.isFinite(amount) || amount === 0) continue
    const t = { ...raw, amount }
    const text = `${t.merchant || ''} ${t.description || ''}`.trim()
    if (!text) continue

    const known = matchKnownMerchant(text)
    const normalized = normalizeMerchant(t)
    if (!normalized && !known) continue

    const name = known ? known.name : (t.merchant || t.description).trim()
    // "tagged-" prefix kept for backward compatibility with merchant_key
    // values already saved in tracked_subscriptions — it no longer implies
    // anything was tagged, it's just "not a known-list match".
    const key = (known ? `known-${known.name}` : `tagged-${normalized}`).toLowerCase().replace(/[^a-z0-9]+/g, '-')
    ;(groups[key] ||= { known, name, txns: [] }).txns.push(t)
  }

  const results = []
  for (const [key, group] of Object.entries(groups)) {
    const sorted = [...group.txns].sort((a, b) => new Date(a.date) - new Date(b.date))
    const last = sorted[sorted.length - 1]
    const amounts = sorted.map(t => t.amount)
    const avgAmount = amounts.reduce((s, a) => s + a, 0) / amounts.length

    // A prior manual/auto category tag is treated the same as a known-list
    // match — it's user/app-provided signal, not a brand-name whitelist — so
    // it also gets the instant fast path instead of waiting for a repeat.
    const isFastPath = !!group.known || group.txns.some(t => t.category === 'Wants' && t.subcategory === 'Subscriptions')

    let frequency, confidence
    if (isFastPath) {
      confidence = 'confirmed'
      frequency = 'monthly'
      if (sorted.length >= 2) {
        const gaps = avgGapDays(sorted)
        const avgGap = gaps.reduce((s, g) => s + g, 0) / gaps.length
        frequency = classifyCadence(avgGap)?.frequency || (avgGap <= 10 ? 'weekly' : avgGap >= 300 ? 'yearly' : 'monthly')
      }
    } else if (sorted.length === 1) {
      // Not enough data yet — surface it as "monitoring", don't flag it as
      // a real subscription and don't silently drop it either.
      confidence = 'possible'
      frequency = null
    } else {
      const gaps = avgGapDays(sorted)
      const avgGap = gaps.reduce((s, g) => s + g, 0) / gaps.length
      const cadence = classifyCadence(avgGap)
      const regular = cadence && gaps.every(g => Math.abs(g - avgGap) <= cadence.tolerance)
      if (!cadence || !regular || !amountsConsistent(amounts)) continue // doesn't look periodic — not a subscription

      frequency = cadence.frequency
      // 1 confirmed interval (2 occurrences) could still be a coincidental
      // repeat, so it's "likely" rather than "confirmed"; 2+ confirmed
      // intervals (3+ occurrences) is enough to call it confirmed.
      confidence = gaps.length >= 2 ? 'confirmed' : 'likely'
    }

    results.push({
      merchantKey: key,
      name:        group.name,
      category:    group.known?.category || 'Other',
      amount:      avgAmount,
      medianAmount: median(amounts),
      frequency:   frequency || 'monthly',
      confidence,
      lastDate:    last.date,
      nextDate:    confidence === 'possible' ? null : rollForward(computeNextBillingDate(last.date, frequency || 'monthly'), frequency || 'monthly', today),
      occurrences: sorted.length,
      cancelUrl:   group.known?.url || fallbackSearchUrl(group.name),
    })
  }
  const rank = { confirmed: 2, likely: 1, possible: 0 }
  return results.sort((a, b) => rank[b.confidence] - rank[a.confidence] || monthlyEquivalent(b) - monthlyEquivalent(a))
}

export function monthlyEquivalent({ amount, frequency }) {
  if (frequency === 'weekly') return amount * (52 / 12)
  if (frequency === 'yearly') return amount / 12
  return amount
}

function median(nums) {
  const s = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

// ── The simple API the newer features use ───────────────────────────────────
// findRecurringCharges(rows, options) → array of:
//   {
//     merchant:        'Netflix'           display name
//     typicalAmount:   15.49               median charge, always positive
//     frequency:       'weekly' | 'monthly' | 'yearly'
//     lastChargeDate:  '2026-11-18'
//     nextChargeDate:  '2026-12-18'        predicted, today or later
//     monthlyAmount:   15.49               cost normalized to one month
//     confidence:      'confirmed' | 'likely'
//     occurrences, category, merchantKey, cancelUrl
//   }
// rows: account_transactions (CSV-imported, synced or manual) and/or manual
//   `expenses` rows. Income/transfers are ignored.
// options.today:  'YYYY-MM-DD' (defaults to local today)
// options.includeLikely: include 2-charge "likely" matches (default true).
//   Single one-off charges ("possible") are never returned — there's no way
//   to predict a next date from one data point.
// options.includeStopped: also return charges that seem to have stopped
//   (no charge for over two cycles). Default false — "you're paying X" must
//   not count something the user already cancelled.
const STOPPED_AFTER_DAYS = { weekly: 21, monthly: 62, yearly: 400 }
export function findRecurringCharges(rows, { today = localToday(), includeLikely = true, includeStopped = false } = {}) {
  return detectRecurring(rows, { today })
    .filter(d => d.confidence === 'confirmed' || (includeLikely && d.confidence === 'likely'))
    .filter(d => includeStopped || -daysUntil(d.lastDate, today) <= STOPPED_AFTER_DAYS[d.frequency])
    .map(d => {
      return {
        merchant:       d.name,
        // Median, not average: one odd charge (a refund-adjusted month, a
        // one-time add-on) shouldn't skew the "usual" amount.
        typicalAmount:  Math.round(d.medianAmount * 100) / 100,
        frequency:      d.frequency,
        lastChargeDate: d.lastDate,
        nextChargeDate: d.nextDate,
        monthlyAmount:  Math.round(monthlyEquivalent({ amount: d.medianAmount, frequency: d.frequency }) * 100) / 100,
        confidence:     d.confidence,
        occurrences:    d.occurrences,
        category:       d.category,
        merchantKey:    d.merchantKey,
        cancelUrl:      d.cancelUrl,
      }
    })
}

