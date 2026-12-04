import { describe, it, expect } from 'vitest'
import {
  projectRetirement, targetNestEgg, employerMatchMonthly, realRate, requiredMonthlyContribution,
  DEFAULT_RETIREMENT_INPUTS, normalizeInputs, ssClaimFactor, socialSecurityAnnual, lifeEventsByAge,
  mulberry32, simulateRetirement, successLabel, improvePlan, addScenario, removeScenario, loadScenario,
  summarizePlan, retireAgeScenarios, SS_CLAIM_FACTORS, MAX_SCENARIOS,
} from './retirement'

const D = DEFAULT_RETIREMENT_INPUTS
// Smaller, faster simulations for tests. Same code path as the real 1,000 runs.
const FAST = { runs: 300 }

describe('retirement math (existing behavior)', () => {
  it('real rate strips inflation', () => {
    expect(realRate(7, 3)).toBeCloseTo(0.0388, 3)
  })
  it('caps employer match at the match limit', () => {
    // $500/mo on $60K = 10% of salary; match 50% up to 6% → 3% of 60K / 12 = $150
    expect(employerMatchMonthly({ monthlyContribution: 500, annualSalary: 60000, employerMatchPct: 50, employerMatchUpToPct: 6 })).toBeCloseTo(150, 5)
  })
  it('needs no nest egg when Social Security covers spending', () => {
    expect(targetNestEgg({ ...D, retireAge: 67, annualSpending: 20000, socialSecurityMonthly: 2000 })).toBe(0)
  })
  it('paying the required contribution puts you on track', () => {
    const req = requiredMonthlyContribution(D)
    expect(req).toBeGreaterThan(0)
    const p = projectRetirement({ ...D, monthlyContribution: req })
    expect(p.onTrackPct).toBeGreaterThanOrEqual(99.9)
  })
  it('more contributions → bigger balance', () => {
    const a = projectRetirement({ monthlyContribution: 200 })
    const b = projectRetirement({ monthlyContribution: 800 })
    expect(b.atRetirement).toBeGreaterThan(a.atRetirement)
    expect(b.atRetirementNominal).toBeGreaterThan(b.atRetirement)
  })
  it('contributions grow exactly like a month-by-month loop', () => {
    // 1 year, $1,000/mo, no match, 0% raise, 6.17% real (≈0.5%/mo)
    const r = Math.pow(1.005, 12) - 1
    const inflation = 3
    const nominal = ((1 + r) * (1 + inflation / 100) - 1) * 100
    const p = projectRetirement({ ...D, currentAge: 64, retireAge: 65, currentSavings: 0, monthlyContribution: 1000,
      annualSalary: 0, contributionRaisePct: 0, returnPreRetirement: nominal, inflation })
    let loop = 0
    for (let m = 0; m < 12; m++) loop = loop * 1.005 + 1000
    expect(p.atRetirement).toBeCloseTo(loop, 6)
  })
  it('a balance exactly equal to the target lasts to life expectancy, not longer', () => {
    const inputs = { ...D, currentAge: 64, retireAge: 65, monthlyContribution: 0, annualSalary: 0 }
    const target = targetNestEgg(inputs)
    // Start one year out with enough to land exactly on target at 65.
    const r = realRate(inputs.returnPreRetirement, inputs.inflation)
    const p = projectRetirement({ ...inputs, currentSavings: target / (1 + r) })
    expect(p.atRetirement).toBeCloseTo(target, 2)
    expect(p.runsOutAt).toBe(inputs.lifeExpectancy)
  })
})

describe('old saved plans', () => {
  it('load with every new field filled in from the defaults', () => {
    const old = { currentAge: 40, retireAge: 60, socialSecurityMonthly: 2100 } // saved before this update
    const n = normalizeInputs(old)
    expect(n).toMatchObject({ currentAge: 40, retireAge: 60, socialSecurityMonthly: 2100,
      socialSecurityClaimAge: 67, volatilityPreRetirement: 15, volatilityInRetirement: 10, lifeEvents: [], scenarios: [], stressTest: false })
  })
  it('survive junk in the list fields', () => {
    expect(normalizeInputs({ lifeEvents: 'oops', scenarios: null })).toMatchObject({ lifeEvents: [], scenarios: [] })
  })
})

describe('Social Security claiming age', () => {
  it('uses the official reduction / increase per claiming age', () => {
    expect(ssClaimFactor(62)).toBe(0.70)
    expect(ssClaimFactor(65)).toBe(0.867)
    expect(ssClaimFactor(67)).toBe(1)
    expect(ssClaimFactor(70)).toBe(1.24)
    expect(Object.keys(SS_CLAIM_FACTORS)).toHaveLength(9)
  })
  it('clamps out-of-range ages and falls back to 67', () => {
    expect(ssClaimFactor(55)).toBe(0.70)
    expect(ssClaimFactor(75)).toBe(1.24)
    expect(ssClaimFactor('')).toBe(1)
  })
  it('turns the age-67 monthly amount into a yearly benefit', () => {
    expect(socialSecurityAnnual({ socialSecurityMonthly: 2000, socialSecurityClaimAge: 70 })).toBeCloseTo(29760, 6)
    expect(socialSecurityAnnual({ socialSecurityMonthly: 2000, socialSecurityClaimAge: 62 })).toBeCloseTo(16800, 6)
  })

  const base = { ...D, currentAge: 60, retireAge: 62, lifeExpectancy: 90, annualSpending: 50000, socialSecurityMonthly: 2000,
    returnInRetirement: 3, inflation: 3 } // 0% real in retirement → easy to check by hand

  it('target: savings cover all spending until benefits start', () => {
    // Retire 62, claim 67: 5 years × $50K, then 23 years × ($50K − $24K)
    expect(targetNestEgg({ ...base, socialSecurityClaimAge: 67 })).toBeCloseTo(5 * 50000 + 23 * 26000, 4)
    // Claim at 62: 28 years × ($50K − $16.8K)
    expect(targetNestEgg({ ...base, socialSecurityClaimAge: 62 })).toBeCloseTo(28 * 33200, 4)
    // Claim at 70: 8 years × $50K, then 20 × ($50K − $29,760)
    expect(targetNestEgg({ ...base, socialSecurityClaimAge: 70 })).toBeCloseTo(8 * 50000 + 20 * 20240, 4)
  })
  it('target: retiring after the claim age just uses the bigger benefit from day one', () => {
    expect(targetNestEgg({ ...base, retireAge: 68, socialSecurityClaimAge: 62 })).toBeCloseTo(22 * 33200, 4)
  })
  it('drawdown: spends the full amount before the claim age, then the gap', () => {
    const p = projectRetirement({ ...base, currentSavings: 1_000_000, monthlyContribution: 0, annualSalary: 0,
      returnPreRetirement: 3, socialSecurityClaimAge: 67 })
    const at = age => p.series.find(s => s.age === age).balance
    expect(at(62) - at(63)).toBeCloseTo(50000, -1)   // before benefits
    expect(at(67) - at(68)).toBeCloseTo(26000, -1)   // after benefits
  })
  it('required contribution reflects the break-even of claiming later', () => {
    const need = (claim, lifeExpectancy) => requiredMonthlyContribution({ ...D, retireAge: 62, socialSecurityClaimAge: claim, lifeExpectancy })
    // Short retirement: bridging 8 years with no benefit costs more than the bigger checks return.
    expect(need(70, 75)).toBeGreaterThan(need(62, 75))
    // Long retirement: the 24% larger checks for decades win.
    expect(need(70, 92)).toBeLessThan(need(62, 92))
  })
  it('paying the required contribution still lands on target with a later claim age', () => {
    const inputs = { ...D, retireAge: 60, socialSecurityClaimAge: 70 }
    const req = requiredMonthlyContribution(inputs)
    expect(projectRetirement({ ...inputs, monthlyContribution: req }).onTrackPct).toBeGreaterThanOrEqual(99.9)
  })
})

describe('life events', () => {
  it('nets events by age; income adds, expenses subtract; bad rows are skipped', () => {
    expect(lifeEventsByAge({ lifeEvents: [
      { age: 32, amount: 60000, type: 'expense' },
      { age: 55, amount: 100000, type: 'income' },
      { age: 55, amount: -10000, type: 'expense' },  // negative typed in → still an expense
      { age: '', amount: 5, type: 'income' },
      { age: 40, amount: 0, type: 'income' },
    ] })).toEqual({ 32: -60000, 55: 90000 })
  })
  it('a house down payment lowers the balance at retirement; an inheritance raises it', () => {
    const plain = projectRetirement(D).atRetirement
    const house = projectRetirement({ ...D, lifeEvents: [{ age: 32, amount: 60000, type: 'expense' }] }).atRetirement
    const gift = projectRetirement({ ...D, lifeEvents: [{ age: 55, amount: 100000, type: 'income' }] }).atRetirement
    expect(house).toBeLessThan(plain)
    expect(gift).toBeGreaterThan(plain)
    // $100K at 55 grows 10 years at the real working return
    expect(gift - plain).toBeCloseTo(100000 * Math.pow(1 + realRate(7, 3), 10), 0)
  })
  it('events in retirement change the target nest egg', () => {
    const t = targetNestEgg(D)
    expect(targetNestEgg({ ...D, lifeEvents: [{ age: 70, amount: 40000, type: 'expense' }] })).toBeGreaterThan(t)
    expect(targetNestEgg({ ...D, lifeEvents: [{ age: 70, amount: 40000, type: 'income' }] })).toBeLessThan(t)
  })
  it('apply in the simulation too', () => {
    const a = simulateRetirement(D, FAST).successRate
    const b = simulateRetirement({ ...D, lifeEvents: [{ age: 66, amount: 300000, type: 'expense' }] }, FAST).successRate
    expect(b).toBeLessThan(a)
  })
})

describe('simulation', () => {
  it('seeded generator repeats exactly', () => {
    const a = mulberry32(42), b = mulberry32(42)
    const xs = Array.from({ length: 5 }, a), ys = Array.from({ length: 5 }, b)
    expect(xs).toEqual(ys)
    expect(xs.every(x => x >= 0 && x < 1)).toBe(true)
  })
  it('gives the same answer every time for the same inputs', () => {
    expect(simulateRetirement(D, FAST).successRate).toBe(simulateRetirement(D, FAST).successRate)
  })
  it('returns 10th/50th/90th percentile bands for every age, in order', () => {
    const s = simulateRetirement(D, FAST)
    expect(s.bands).toHaveLength(D.lifeExpectancy - D.currentAge + 1)
    expect(s.bands[0]).toMatchObject({ age: 30, p10: 25000, p50: 25000, p90: 25000 })
    expect(s.bands.every(b => b.p10 <= b.p50 && b.p50 <= b.p90)).toBe(true)
  })
  it('with zero volatility it matches the steady projection', () => {
    const calm = { ...D, volatilityPreRetirement: 0, volatilityInRetirement: 0 }
    const s = simulateRetirement(calm, { runs: 20 })
    const p = projectRetirement(calm)
    expect(s.medianAtRetirement).toBeCloseTo(p.atRetirement, 4)
    expect(s.successRate).toBe(p.runsOutAt == null || p.runsOutAt >= calm.lifeExpectancy ? 1 : 0)
  })
  it('the median outcome is near the steady projection', () => {
    const s = simulateRetirement(D)
    const p = projectRetirement(D)
    // Lognormal: median sits a bit under the average path, but in the same ballpark.
    expect(s.medianAtRetirement / p.atRetirement).toBeGreaterThan(0.7)
    expect(s.medianAtRetirement / p.atRetirement).toBeLessThan(1.1)
  })
  it('saving more never lowers the chance of success', () => {
    const a = simulateRetirement({ ...D, monthlyContribution: 300 }, FAST).successRate
    const b = simulateRetirement({ ...D, monthlyContribution: 900 }, FAST).successRate
    expect(b).toBeGreaterThanOrEqual(a)
  })
  it('a 30% crash the year you retire lowers the chance of success', () => {
    const inputs = { ...D, monthlyContribution: 700 }
    const normal = simulateRetirement(inputs, { ...FAST, crash: false }).successRate
    const crash = simulateRetirement(inputs, { ...FAST, crash: true }).successRate
    expect(crash).toBeLessThan(normal)
    // The stressTest input turns it on by default
    expect(simulateRetirement({ ...inputs, stressTest: true }, FAST).successRate).toBe(crash)
  })
  it('reports when the money runs out in the middle case', () => {
    const broke = simulateRetirement({ ...D, monthlyContribution: 0, currentSavings: 0, annualSalary: 0 }, FAST)
    expect(broke.successRate).toBe(0)
    expect(broke.medianRunsOutAt).toBeGreaterThanOrEqual(65)
    expect(broke.medianRunsOutAt).toBeLessThan(92)
    const rich = simulateRetirement({ ...D, currentSavings: 5_000_000 }, FAST)
    expect(rich.medianRunsOutAt).toBeNull()
  })
  it('claiming at 70 vs 62 changes the result', () => {
    const at62 = simulateRetirement({ ...D, socialSecurityClaimAge: 62 }, FAST).successRate
    const at70 = simulateRetirement({ ...D, socialSecurityClaimAge: 70 }, FAST).successRate
    expect(at70).not.toBe(at62)
  })
})

describe('successLabel', () => {
  it('uses the four bands', () => {
    expect(successLabel(0.85).label).toBe('Strong')
    expect(successLabel(0.84).label).toBe('Good')
    expect(successLabel(0.70).label).toBe('Good')
    expect(successLabel(0.69).label).toBe('Needs work')
    expect(successLabel(0.50).label).toBe('Needs work')
    expect(successLabel(0.49).label).toBe('At risk')
  })
})

describe('improvePlan', () => {
  const shaky = { ...D, monthlyContribution: 300 }
  const fix = improvePlan(shaky, FAST)

  it('finds a save-more, retire-later and spend-less fix', () => {
    expect(fix.alreadyThere).toBe(false)
    expect(fix.current).toBeLessThan(0.85)
    expect(fix.saveMore).toBeGreaterThan(0)
    expect(fix.saveMore % 25).toBe(0)
    expect(fix.retireLater).toBeGreaterThan(0)
    expect(fix.spendLess).toBeGreaterThan(0)
    expect(fix.spendLess % 500).toBe(0)
  })
  it('each suggestion really reaches 85% on its own', () => {
    const rate = i => simulateRetirement(i, FAST).successRate
    expect(rate({ ...shaky, monthlyContribution: 300 + fix.saveMore })).toBeGreaterThanOrEqual(0.85)
    expect(rate({ ...shaky, retireAge: shaky.retireAge + fix.retireLater })).toBeGreaterThanOrEqual(0.85)
    expect(rate({ ...shaky, annualSpending: shaky.annualSpending - fix.spendLess })).toBeGreaterThanOrEqual(0.85)
  })
  it('and is the smallest such change (one step less falls short)', () => {
    const rate = i => simulateRetirement(i, FAST).successRate
    if (fix.retireLater > 1) expect(rate({ ...shaky, retireAge: shaky.retireAge + fix.retireLater - 1 })).toBeLessThan(0.85)
    expect(rate({ ...shaky, monthlyContribution: 300 + fix.saveMore - 100 })).toBeLessThan(0.85)
  })
  it('says so when the plan already clears 85%', () => {
    expect(improvePlan({ ...D, currentSavings: 3_000_000 }, FAST)).toMatchObject({ alreadyThere: true })
  })
})

describe('saved scenarios', () => {
  it('adds up to three, with names, and never nests the list inside itself', () => {
    let list = []
    for (const [i, name] of ['Retire at 60', 'Bigger house', 'Plan B'].entries()) {
      const r = addScenario(list, name, { ...D, scenarios: list }, `id${i}`)
      expect(r.error).toBeNull()
      list = r.list
    }
    expect(list.map(s => s.name)).toEqual(['Retire at 60', 'Bigger house', 'Plan B'])
    expect(list.every(s => s.inputs.scenarios === undefined)).toBe(true)
    const full = addScenario(list, 'Fourth', D)
    expect(full.error).toMatch(/keep 3/)
    expect(full.list).toHaveLength(MAX_SCENARIOS)
  })
  it('needs a name', () => {
    expect(addScenario([], '   ', D).error).toBeTruthy()
  })
  it('deletes by id and loads without losing the saved list', () => {
    const list = addScenario(addScenario([], 'A', { ...D, retireAge: 60 }, 'a').list, 'B', { ...D, retireAge: 70 }, 'b').list
    expect(removeScenario(list, 'a').map(s => s.id)).toEqual(['b'])
    const loaded = loadScenario({ ...D, retireAge: 65, scenarios: list }, list[1])
    expect(loaded.retireAge).toBe(70)
    expect(loaded.scenarios).toHaveLength(2)
  })
  it('summarizes a plan for the comparison table', () => {
    const s = summarizePlan(D, FAST)
    expect(s).toMatchObject({ retireAge: 65, lifeExpectancy: 92 })
    expect(s.successRate).toBeGreaterThanOrEqual(0)
    expect(s.medianAtRetirement).toBeGreaterThan(0)
  })
})

describe('retire-age table', () => {
  it('adds a chance of success that improves with later retirement', () => {
    const rows = retireAgeScenarios(D, [60, 65, 70], FAST)
    expect(rows.map(r => r.age)).toEqual([60, 65, 70])
    expect(rows[2].successRate).toBeGreaterThanOrEqual(rows[0].successRate)
  })
})
