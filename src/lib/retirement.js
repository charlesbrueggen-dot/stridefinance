// src/lib/retirement.js
// Pure math for the Retirement Planner. Everything is modeled in TODAY'S dollars:
// returns are converted to "real" returns (above inflation), so a $1,000 contribution
// in 20 years is worth what $1,000 buys today, and the answer reads naturally
// ("you'll have the equivalent of $850K"). Nominal (future-dollar) figures are derived
// at the end for display.
//
// One engine (runPath) powers both the steady projection and the Monte Carlo
// simulation, so the two always agree on how savings, the employer match,
// Social Security, life events and spending work. Only the yearly return differs.

export const DEFAULT_RETIREMENT_INPUTS = {
  currentAge: 30,
  retireAge: 65,
  lifeExpectancy: 92,
  currentSavings: 25000,
  monthlyContribution: 500,
  annualSalary: 70000,
  employerMatchPct: 50,     // employer adds 50¢ per $1 you contribute…
  employerMatchUpToPct: 6,  // …on contributions up to 6% of salary
  contributionRaisePct: 1,  // raise contributions this much per year above inflation
  returnPreRetirement: 7,   // nominal % per year while working
  returnInRetirement: 5,    // nominal % per year once retired (usually more conservative)
  volatilityPreRetirement: 15, // yearly ups and downs (standard deviation, %) while working
  volatilityInRetirement: 10,  // …and once retired
  inflation: 3,
  annualSpending: 56000,    // desired yearly spending in retirement, today's dollars
  socialSecurityMonthly: 1900, // benefit if claimed at 67 (full retirement age), today's dollars
  socialSecurityClaimAge: 67,
  lifeEvents: [],           // [{ id, label, age, amount, type: 'expense' | 'income' }]
  stressTest: false,        // drop the market 30% in the year you retire
  scenarios: [],            // up to MAX_SCENARIOS saved copies: [{ id, name, inputs }]
}

export const SIMULATION_RUNS = 1000
export const SIMULATION_SEED = 20261203
export const SUCCESS_TARGET = 0.85
export const MAX_SCENARIOS = 3
export const CRASH_DROP = 0.30

const num = v => Number(v) || 0
export const realRate = (nominalPct, inflationPct) => (1 + num(nominalPct) / 100) / (1 + num(inflationPct) / 100) - 1

// Saved plans from before a field existed still load: defaults first, saved values on top.
export function normalizeInputs(raw = {}) {
  const merged = { ...DEFAULT_RETIREMENT_INPUTS, ...raw }
  return {
    ...merged,
    lifeEvents: Array.isArray(merged.lifeEvents) ? merged.lifeEvents : [],
    scenarios: Array.isArray(merged.scenarios) ? merged.scenarios : [],
  }
}

// Employer match in dollars per month, given what you put in.
export function employerMatchMonthly({ monthlyContribution, annualSalary, employerMatchPct, employerMatchUpToPct }) {
  const salary = num(annualSalary)
  if (salary <= 0 || num(employerMatchPct) <= 0) return 0
  const yourPct = (num(monthlyContribution) * 12) / salary * 100
  const matchedPct = Math.min(yourPct, num(employerMatchUpToPct))
  return (salary * matchedPct / 100) * (num(employerMatchPct) / 100) / 12
}

// ── Social Security ─────────────────────────────────────────────────────────
// Share of the age-67 benefit you get, by the age you start claiming.
export const SS_CLAIM_FACTORS = { 62: 0.70, 63: 0.75, 64: 0.80, 65: 0.867, 66: 0.933, 67: 1, 68: 1.08, 69: 1.16, 70: 1.24 }

export function ssClaimFactor(claimAge) {
  const age = Math.min(70, Math.max(62, Math.round(num(claimAge) || 67)))
  return SS_CLAIM_FACTORS[age]
}

// Yearly benefit (today's dollars) once it starts.
export function socialSecurityAnnual(inputs) {
  return num(inputs.socialSecurityMonthly) * 12 * ssClaimFactor(inputs.socialSecurityClaimAge)
}

// Benefit counted in a given retirement year. Benefits start at the claim age,
// so anyone retiring earlier pays all of their spending from savings until then.
// (Claiming while still working isn't modeled. It's counted from retirement.)
function ssInYear(inputs, age) {
  return age >= Math.round(num(inputs.socialSecurityClaimAge) || 67) ? socialSecurityAnnual(inputs) : 0
}

// What savings must cover in a retirement year: spending minus Social Security.
function spendingGap(inputs, age) {
  return Math.max(0, num(inputs.annualSpending) - ssInYear(inputs, age))
}

// ── Life events ─────────────────────────────────────────────────────────────
// { age: net dollars } — income positive, expenses negative. Bad rows are ignored.
export function lifeEventsByAge(inputs) {
  const out = {}
  for (const e of inputs.lifeEvents || []) {
    const age = Math.round(num(e?.age))
    const amount = Math.abs(num(e?.amount))
    if (!age || !amount) continue
    out[age] = (out[age] || 0) + (e.type === 'income' ? amount : -amount)
  }
  return out
}

// ── The engine ──────────────────────────────────────────────────────────────
// Walks one possible future from today to `endAge`, a year at a time.
//   returnFor(yearIndex, phase) → real yearly return (phase: 'work' | 'retire')
// Working years: life event at the start of the year, then a year of growth plus
// monthly contributions and employer match. (12 end-of-month payments grow to
// payment × r / rm, exactly what a month-by-month loop gives.)
// Retirement years: life event and that year's withdrawal at the start, then growth.
function runPath(inputs, { monthlyContribution, returnFor, endAge, events }) {
  const currentAge = num(inputs.currentAge)
  const retireAge = num(inputs.retireAge)
  let balance = num(inputs.currentSavings)
  let contrib = num(monthlyContribution)
  const balances = [balance]
  let atRetirement = balance
  let runsOutAt = null
  let y = 0

  for (let age = currentAge; age < endAge; age++, y++) {
    balance += events[age] || 0
    if (age < retireAge) {
      const r = returnFor(y, 'work')
      const rm = Math.pow(1 + r, 1 / 12) - 1
      const growthOfPayments = Math.abs(rm) < 1e-12 ? 12 : r / rm
      const match = employerMatchMonthly({ ...inputs, monthlyContribution: contrib })
      balance = Math.max(0, balance) * (1 + r) + (contrib + match) * growthOfPayments
      contrib *= 1 + num(inputs.contributionRaisePct) / 100
      if (age + 1 === retireAge) atRetirement = balance
    } else {
      balance -= spendingGap(inputs, age)
      if (balance < -1) { // $1 slack so rounding never ends a plan that exactly works
        if (runsOutAt == null) runsOutAt = age
        balance = 0
      }
      balance *= 1 + returnFor(y, 'retire')
    }
    balances.push(Math.max(0, balance))
  }
  if (retireAge <= currentAge) atRetirement = num(inputs.currentSavings)
  return { balances, atRetirement, runsOutAt }
}

const steadyReturns = inputs => {
  const work = realRate(inputs.returnPreRetirement, inputs.inflation)
  const retire = realRate(inputs.returnInRetirement, inputs.inflation)
  return (_y, phase) => (phase === 'work' ? work : retire)
}

// Nest egg (today's dollars) needed at retirement to pay every year's gap
// (spending − Social Security, ± life events) until life expectancy, earning the
// real retirement return. Withdrawals at the start of each year.
export function targetNestEgg(raw) {
  const inputs = normalizeInputs(raw)
  const retireAge = num(inputs.retireAge)
  const end = num(inputs.lifeExpectancy)
  const r = realRate(inputs.returnInRetirement, inputs.inflation)
  const events = lifeEventsByAge(inputs)
  let pv = 0
  for (let age = retireAge; age < end; age++) {
    const need = spendingGap(inputs, age) - (events[age] || 0)
    pv += need / Math.pow(1 + r, age - retireAge)
  }
  return Math.max(0, pv)
}

// Balance at retirement (today's dollars) for a given monthly contribution,
// steady returns, with any life events before retirement.
function balanceAtRetirement(inputs, monthlyContribution) {
  return runPath(inputs, {
    monthlyContribution,
    returnFor: steadyReturns(inputs),
    endAge: num(inputs.retireAge),
    events: lifeEventsByAge(inputs),
  }).atRetirement
}

// Smallest monthly contribution that reaches the target nest egg (bisection).
export function requiredMonthlyContribution(raw) {
  const inputs = normalizeInputs(raw)
  const target = targetNestEgg(inputs)
  if (balanceAtRetirement(inputs, 0) >= target) return 0
  let lo = 0, hi = 50000
  if (balanceAtRetirement(inputs, hi) < target) return null
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (balanceAtRetirement(inputs, mid) >= target) hi = mid
    else lo = mid
  }
  return hi
}

// The steady, one-line projection (average returns every year).
export function projectRetirement(raw) {
  const inputs = normalizeInputs(raw)
  const currentAge = num(inputs.currentAge)
  const yearsToRetire = Math.max(0, num(inputs.retireAge) - currentAge)
  const endAge = Math.max(num(inputs.lifeExpectancy), 100)
  const { balances, atRetirement, runsOutAt } = runPath(inputs, {
    monthlyContribution: inputs.monthlyContribution,
    returnFor: steadyReturns(inputs),
    endAge,
    events: lifeEventsByAge(inputs),
  })
  const target = targetNestEgg(inputs)
  const inflationFactor = Math.pow(1 + num(inputs.inflation) / 100, yearsToRetire)

  return {
    inputs,
    yearsToRetire,
    retirementYears: Math.max(0, num(inputs.lifeExpectancy) - num(inputs.retireAge)),
    atRetirement,                                        // today's dollars
    atRetirementNominal: atRetirement * inflationFactor, // future dollars
    target,
    targetNominal: target * inflationFactor,
    onTrackPct: target > 0 ? Math.min(999, (atRetirement / target) * 100) : 100,
    shortfall: Math.max(0, target - atRetirement),
    runsOutAt,                                           // null = lasts to age 100+
    safeIncome4Pct: atRetirement * 0.04,                 // classic 4% rule, today's dollars / year
    annualGap: spendingGap(inputs, Math.max(num(inputs.retireAge), Math.round(num(inputs.socialSecurityClaimAge) || 67))),
    socialSecurityAnnual: socialSecurityAnnual(inputs),
    employerMatch: employerMatchMonthly(inputs),
    requiredMonthly: requiredMonthlyContribution(inputs),
    series: balances.map((b, i) => ({ age: currentAge + i, balance: Math.round(b) })),
  }
}

// ── Monte Carlo ─────────────────────────────────────────────────────────────
// Small, fast, seeded random generator (mulberry32), so the same inputs always
// give the same answer, and a re-render never changes the number.
export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Standard normal draws: runs × years, the same for every call with the same
// seed. Reusing the same "market history" across what-ifs means that saving
// more can only help, which keeps the "improve my plan" search honest.
const normalCache = new Map()
function standardNormals(runs, years, seed) {
  const key = `${runs}|${years}|${seed}`
  if (normalCache.has(key)) return normalCache.get(key)
  const rand = mulberry32(seed)
  const z = new Float64Array(runs * years)
  for (let i = 0; i < z.length; i += 2) {
    const u1 = Math.max(rand(), 1e-12), u2 = rand()
    const mag = Math.sqrt(-2 * Math.log(u1))
    z[i] = mag * Math.cos(2 * Math.PI * u2)
    if (i + 1 < z.length) z[i + 1] = mag * Math.sin(2 * Math.PI * u2)
  }
  if (normalCache.size > 20) normalCache.clear()
  normalCache.set(key, z)
  return z
}

// Yearly returns are lognormal, so a year can't lose more than 100%, with the
// AVERAGE equal to the user's average return and the spread equal to their
// volatility. Converted to real (after-inflation) returns like everything else.
function lognormalParams(meanPct, volPct) {
  const m = 1 + num(meanPct) / 100
  const s = Math.max(0, num(volPct)) / 100
  const sigma = Math.sqrt(Math.log(1 + (s * s) / (m * m)))
  return { mu: Math.log(m) - sigma * sigma / 2, sigma }
}

// Runs `runs` simulated futures. Success = the money lasts through life expectancy.
// Returns { successRate, bands: [{ age, p10, p50, p90 }] (if wanted),
//           medianAtRetirement, medianRunsOutAt (null = lasts), runs }
export function simulateRetirement(raw, { runs = SIMULATION_RUNS, seed = SIMULATION_SEED, crash, bands = true } = {}) {
  const inputs = normalizeInputs(raw)
  const currentAge = num(inputs.currentAge)
  const retireAge = num(inputs.retireAge)
  const endAge = num(inputs.lifeExpectancy)
  const years = Math.max(1, endAge - currentAge)
  const z = standardNormals(runs, years, seed)
  const work = lognormalParams(inputs.returnPreRetirement, inputs.volatilityPreRetirement)
  const retire = lognormalParams(inputs.returnInRetirement, inputs.volatilityInRetirement)
  const infl = 1 + num(inputs.inflation) / 100
  const crashYear = retireAge - currentAge // first year of retirement
  const withCrash = crash ?? !!inputs.stressTest
  const events = lifeEventsByAge(inputs)

  const byAge = bands ? Array.from({ length: years + 1 }, () => new Float64Array(runs)) : null
  const atRet = new Float64Array(runs)
  const runsOut = new Float64Array(runs)
  let successes = 0

  for (let run = 0; run < runs; run++) {
    const base = run * years
    const returnFor = (y, phase) => {
      if (withCrash && y === crashYear && phase === 'retire') return (1 - CRASH_DROP) / infl - 1
      const p = phase === 'work' ? work : retire
      return Math.exp(p.mu + p.sigma * z[base + y]) / infl - 1
    }
    const path = runPath(inputs, { monthlyContribution: inputs.monthlyContribution, returnFor, endAge, events })
    if (path.runsOutAt == null) successes++
    runsOut[run] = path.runsOutAt == null ? Infinity : path.runsOutAt
    atRet[run] = path.atRetirement
    if (byAge) for (let i = 0; i <= years; i++) byAge[i][run] = path.balances[i] ?? 0
  }

  const pct = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))]
  const sortedRunsOut = runsOut.slice().sort()
  const medianOut = pct(sortedRunsOut, 0.5)
  return {
    runs,
    successRate: successes / runs,
    medianAtRetirement: pct(atRet.slice().sort(), 0.5),
    medianRunsOutAt: Number.isFinite(medianOut) ? medianOut : null,
    bands: byAge
      ? byAge.map((vals, i) => {
          const s = vals.slice().sort()
          return { age: currentAge + i, p10: pct(s, 0.1), p50: pct(s, 0.5), p90: pct(s, 0.9) }
        })
      : null,
  }
}

const successOnly = (inputs, opts) => simulateRetirement(inputs, { ...opts, bands: false }).successRate

// Strong (85%+), Good (70–84%), Needs work (50–69%), At risk (under 50%).
export function successLabel(rate) {
  const pct = Math.round(num(rate) * 100)
  if (pct >= 85) return { label: 'Strong', tone: 'positive' }
  if (pct >= 70) return { label: 'Good', tone: 'info' }
  if (pct >= 50) return { label: 'Needs work', tone: 'warning' }
  return { label: 'At risk', tone: 'negative' }
}

// ── "Improve my plan" ───────────────────────────────────────────────────────
// The smallest single change that gets the chance of success to `target`:
//   saveMore    – extra $ per month (rounded up to $25)
//   retireLater – extra years of work
//   spendLess   – $ less per year in retirement (rounded up to $500)
// Each is null if that change alone can't get there. Same bisection idea as
// requiredMonthlyContribution, but judged by the simulation.
export function improvePlan(raw, { target = SUCCESS_TARGET, runs = SIMULATION_RUNS, seed = SIMULATION_SEED } = {}) {
  const inputs = normalizeInputs(raw)
  const opts = { runs, seed }
  const current = successOnly(inputs, opts)
  if (current >= target) return { current, alreadyThere: true, saveMore: null, retireLater: null, spendLess: null }
  const ok = patch => successOnly({ ...inputs, ...patch }, opts) >= target

  // Save more: bisect on the extra monthly amount.
  let saveMore = null
  const baseMonthly = num(inputs.monthlyContribution)
  if (ok({ monthlyContribution: baseMonthly + 20000 })) {
    let lo = 0, hi = 20000
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2
      if (ok({ monthlyContribution: baseMonthly + mid })) hi = mid; else lo = mid
    }
    saveMore = Math.ceil(hi / 25) * 25
  }

  // Retire later: try one more year at a time, up to 80 (and before life expectancy).
  let retireLater = null
  const lastAge = Math.min(80, num(inputs.lifeExpectancy) - 1)
  for (let age = num(inputs.retireAge) + 1; age <= lastAge; age++) {
    if (ok({ retireAge: age })) { retireLater = age - num(inputs.retireAge); break }
  }

  // Spend less: bisect on yearly spending.
  let spendLess = null
  const spending = num(inputs.annualSpending)
  if (spending > 0 && ok({ annualSpending: 0 })) {
    let lo = 0, hi = spending // lo always passes, hi fails
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2
      if (ok({ annualSpending: mid })) lo = mid; else hi = mid
    }
    spendLess = Math.ceil((spending - lo) / 500) * 500
  }

  return { current, alreadyThere: false, saveMore, retireLater, spendLess }
}

// ── Saved scenarios ─────────────────────────────────────────────────────────
// Snapshots of the plan, stored inside the same inputs JSON under `scenarios`.
const snapshot = inputs => {
  const { scenarios: _drop, ...rest } = normalizeInputs(inputs)
  return rest
}

export function addScenario(list = [], name, inputs, id = `s${Date.now().toString(36)}`) {
  const clean = String(name || '').trim().slice(0, 40)
  if (!clean) return { list, error: 'Give it a name first.' }
  if (list.length >= MAX_SCENARIOS) return { list, error: `You can keep ${MAX_SCENARIOS}. Delete one to save another.` }
  return { list: [...list, { id, name: clean, inputs: snapshot(inputs) }], error: null }
}

export function removeScenario(list = [], id) {
  return list.filter(s => s.id !== id)
}

// Loading a scenario replaces the plan but keeps the saved list.
export function loadScenario(currentInputs, scenario) {
  return normalizeInputs({ ...scenario.inputs, scenarios: normalizeInputs(currentInputs).scenarios })
}

// One row of the side-by-side comparison.
export function summarizePlan(raw, opts = {}) {
  const inputs = normalizeInputs(raw)
  const sim = simulateRetirement(inputs, { ...opts, bands: false })
  return {
    retireAge: num(inputs.retireAge),
    lifeExpectancy: num(inputs.lifeExpectancy),
    successRate: sim.successRate,
    medianAtRetirement: sim.medianAtRetirement,
    runsOutAt: sim.medianRunsOutAt,
  }
}

// "What if I retire at…" comparison rows, now with the chance of success.
export function retireAgeScenarios(raw, ages = [60, 62, 65, 67, 70], opts = {}) {
  const inputs = normalizeInputs(raw)
  return ages
    .filter(a => a > num(inputs.currentAge) && a < num(inputs.lifeExpectancy))
    .map(age => {
      const p = projectRetirement({ ...inputs, retireAge: age })
      return {
        age, atRetirement: p.atRetirement, target: p.target, onTrackPct: p.onTrackPct,
        runsOutAt: p.runsOutAt, requiredMonthly: p.requiredMonthly,
        successRate: successOnly({ ...inputs, retireAge: age }, opts),
      }
    })
}
