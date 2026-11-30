import { describe, it, expect } from 'vitest'
import { projectRetirement, targetNestEgg, employerMatchMonthly, realRate, requiredMonthlyContribution, DEFAULT_RETIREMENT_INPUTS } from './retirement'

describe('retirement math', () => {
  it('real rate strips inflation', () => {
    expect(realRate(7, 3)).toBeCloseTo(0.0388, 3)
  })
  it('caps employer match at the match limit', () => {
    // $500/mo on $60K = 10% of salary; match 50% up to 6% → 3% of 60K / 12 = $150
    expect(employerMatchMonthly({ monthlyContribution: 500, annualSalary: 60000, employerMatchPct: 50, employerMatchUpToPct: 6 })).toBeCloseTo(150, 5)
  })
  it('needs no nest egg when Social Security covers spending', () => {
    expect(targetNestEgg({ ...DEFAULT_RETIREMENT_INPUTS, annualSpending: 20000, socialSecurityMonthly: 2000 })).toBe(0)
  })
  it('paying the required contribution puts you on track', () => {
    const req = requiredMonthlyContribution(DEFAULT_RETIREMENT_INPUTS)
    expect(req).toBeGreaterThan(0)
    const p = projectRetirement({ ...DEFAULT_RETIREMENT_INPUTS, monthlyContribution: req })
    expect(p.onTrackPct).toBeGreaterThanOrEqual(99.9)
  })
  it('more contributions → bigger balance', () => {
    const a = projectRetirement({ monthlyContribution: 200 })
    const b = projectRetirement({ monthlyContribution: 800 })
    expect(b.atRetirement).toBeGreaterThan(a.atRetirement)
    expect(b.atRetirementNominal).toBeGreaterThan(b.atRetirement)
  })
})
