// src/lib/retirement.js
// Pure math for the Retirement Planner. Everything is modeled in TODAY'S dollars:
// returns are converted to "real" returns (above inflation), so a $1,000 contribution
// in 20 years is worth what $1,000 buys today, and the answer reads naturally
// ("you'll have the equivalent of $850K"). Nominal (future-dollar) figures are derived
// at the end for display.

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
  inflation: 3,
  annualSpending: 56000,    // desired yearly spending in retirement, today's dollars
  socialSecurityMonthly: 1900, // estimated benefit, today's dollars
}

const num = v => Number(v) || 0
export const realRate = (nominalPct, inflationPct) => (1 + num(nominalPct) / 100) / (1 + num(inflationPct) / 100) - 1

// Employer match in dollars per month, given what you put in.
export function employerMatchMonthly({ monthlyContribution, annualSalary, employerMatchPct, employerMatchUpToPct }) {
  const salary = num(annualSalary)
  if (salary <= 0 || num(employerMatchPct) <= 0) return 0
  const yourPct = (num(monthlyContribution) * 12) / salary * 100
  const matchedPct = Math.min(yourPct, num(employerMatchUpToPct))
  return (salary * matchedPct / 100) * (num(employerMatchPct) / 100) / 12
}

// Nest egg (today's dollars) needed at retirement so that, earning the real retirement
// return, it pays the yearly gap (spending minus Social Security) until life expectancy.
export function targetNestEgg(inputs) {
  const years = Math.max(0, num(inputs.lifeExpectancy) - num(inputs.retireAge))
  const gap = Math.max(0, num(inputs.annualSpending) - num(inputs.socialSecurityMonthly) * 12)
  const r = realRate(inputs.returnInRetirement, inputs.inflation)
  if (years === 0 || gap === 0) return 0
  if (Math.abs(r) < 1e-9) return gap * years
  // Withdrawals at the start of each year (annuity due)
  return gap * (1 - Math.pow(1 + r, -years)) / r * (1 + r)
}

// Balance at retirement (today's dollars) for a given monthly contribution.
function accumulate(inputs, monthlyContribution) {
  const years = Math.max(0, num(inputs.retireAge) - num(inputs.currentAge))
  const rm = Math.pow(1 + realRate(inputs.returnPreRetirement, inputs.inflation), 1 / 12) - 1
  let balance = num(inputs.currentSavings)
  const yearly = [{ age: num(inputs.currentAge), balance }]
  let contrib = num(monthlyContribution)
  for (let y = 0; y < years; y++) {
    const match = employerMatchMonthly({ ...inputs, monthlyContribution: contrib })
    for (let m = 0; m < 12; m++) balance = balance * (1 + rm) + contrib + match
    yearly.push({ age: num(inputs.currentAge) + y + 1, balance })
    contrib *= 1 + num(inputs.contributionRaisePct) / 100
  }
  return { balance, yearly }
}

// Spends down from retirement: returns the yearly balances and the age money runs out
// (null if it lasts past life expectancy — or to age 110 when we keep going).
function drawdown(inputs, startBalance) {
  const r = realRate(inputs.returnInRetirement, inputs.inflation)
  const gap = Math.max(0, num(inputs.annualSpending) - num(inputs.socialSecurityMonthly) * 12)
  let balance = startBalance
  const yearly = []
  let runsOutAt = null
  for (let age = num(inputs.retireAge); age < 110; age++) {
    balance = (balance - gap) * (1 + r)
    if (balance <= 0 && runsOutAt == null) { runsOutAt = age + 1; balance = 0 }
    yearly.push({ age: age + 1, balance: Math.max(0, balance) })
    if (runsOutAt != null && age + 1 >= num(inputs.lifeExpectancy)) break
    if (runsOutAt == null && age + 1 >= Math.max(num(inputs.lifeExpectancy), 100)) break
  }
  return { yearly, runsOutAt }
}

// Smallest monthly contribution that reaches the target nest egg (bisection).
export function requiredMonthlyContribution(inputs) {
  const target = targetNestEgg(inputs)
  if (accumulate(inputs, 0).balance >= target) return 0
  let lo = 0, hi = 50000
  if (accumulate(inputs, hi).balance < target) return null
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (accumulate(inputs, mid).balance >= target) hi = mid
    else lo = mid
  }
  return hi
}

export function projectRetirement(raw) {
  const inputs = { ...DEFAULT_RETIREMENT_INPUTS, ...raw }
  const yearsToRetire = Math.max(0, num(inputs.retireAge) - num(inputs.currentAge))
  const { balance: atRetirement, yearly: accumYearly } = accumulate(inputs, inputs.monthlyContribution)
  const { yearly: drawYearly, runsOutAt } = drawdown(inputs, atRetirement)
  const target = targetNestEgg(inputs)
  const inflationFactor = Math.pow(1 + num(inputs.inflation) / 100, yearsToRetire)
  const match = employerMatchMonthly(inputs)

  // Ideal path: the target nest egg grown/drawn the same way, for the chart's dashed line.
  const series = [...accumYearly, ...drawYearly].map(p => ({ age: p.age, balance: Math.round(p.balance) }))

  return {
    inputs,
    yearsToRetire,
    retirementYears: Math.max(0, num(inputs.lifeExpectancy) - num(inputs.retireAge)),
    atRetirement,                                   // today's dollars
    atRetirementNominal: atRetirement * inflationFactor, // future dollars
    target,
    targetNominal: target * inflationFactor,
    onTrackPct: target > 0 ? Math.min(999, (atRetirement / target) * 100) : 100,
    shortfall: Math.max(0, target - atRetirement),
    runsOutAt,                                      // null = lasts past life expectancy
    safeIncome4Pct: atRetirement * 0.04,            // classic 4% rule, today's dollars / year
    annualGap: Math.max(0, num(inputs.annualSpending) - num(inputs.socialSecurityMonthly) * 12),
    employerMatch: match,
    requiredMonthly: requiredMonthlyContribution(inputs),
    series,
  }
}

// "What if I retire at…" comparison rows.
export function retireAgeScenarios(inputs, ages = [60, 62, 65, 67, 70]) {
  return ages
    .filter(a => a > num(inputs.currentAge) && a < num(inputs.lifeExpectancy))
    .map(age => {
      const p = projectRetirement({ ...inputs, retireAge: age })
      return { age, atRetirement: p.atRetirement, target: p.target, onTrackPct: p.onTrackPct, runsOutAt: p.runsOutAt, requiredMonthly: p.requiredMonthly }
    })
}
