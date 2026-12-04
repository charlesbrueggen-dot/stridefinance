import { describe, it, expect } from 'vitest'
import { computeEarnedMilestones, nextCelebration, underBudgetStreak, lastCompleteWeeks } from './milestones'

const TODAY = '2026-12-03' // a Thursday → last complete weeks: Nov 9–15, 16–22, 23–29

describe('lastCompleteWeeks', () => {
  it('returns the three Monday–Sunday weeks before this one', () => {
    expect(lastCompleteWeeks(TODAY)).toEqual([
      { start: '2026-11-09', end: '2026-11-15' },
      { start: '2026-11-16', end: '2026-11-22' },
      { start: '2026-11-23', end: '2026-11-29' },
    ])
  })
})

describe('underBudgetStreak', () => {
  // $520/month dining budget → $120/week allowance
  const budgets = [{ category: 'Wants', subcategory: 'Dining', monthly_limit: 520, created_at: '2026-10-01T00:00:00Z' }]
  const dine = (date, amount) => ({ kind: 'expense', category: 'Wants', subcategory: 'Dining', date, amount })

  it('celebrates three weeks under budget', () => {
    const rows = [dine('2026-11-10', 100), dine('2026-11-18', 90), dine('2026-11-25', 110)]
    expect(underBudgetStreak({ budgets, spendRows: rows, today: TODAY })).toMatchObject({ weeks: 3, weeklyAllowance: 120 })
  })
  it('breaks the streak when one week goes over', () => {
    const rows = [dine('2026-11-10', 100), dine('2026-11-18', 150), dine('2026-11-25', 110)]
    expect(underBudgetStreak({ budgets, spendRows: rows, today: TODAY })).toBeNull()
  })
  it('never counts a week with no data as a win', () => {
    const rows = [dine('2026-11-10', 100), dine('2026-11-25', 110)]
    expect(underBudgetStreak({ budgets, spendRows: rows, today: TODAY })).toBeNull()
  })
  it('needs the budget to exist before the streak started', () => {
    const newBudget = [{ ...budgets[0], created_at: '2026-11-20T00:00:00Z' }]
    const rows = [dine('2026-11-10', 1), dine('2026-11-18', 1), dine('2026-11-25', 1)]
    expect(underBudgetStreak({ budgets: newBudget, spendRows: rows, today: TODAY })).toBeNull()
  })
  it('ignores spending in categories without a budget', () => {
    const rows = [dine('2026-11-10', 100), dine('2026-11-18', 90), dine('2026-11-25', 110),
      { kind: 'expense', category: 'Needs', subcategory: 'Rent', date: '2026-11-18', amount: 2000 }]
    expect(underBudgetStreak({ budgets, spendRows: rows, today: TODAY })).not.toBeNull()
  })
})

describe('computeEarnedMilestones + nextCelebration', () => {
  const goal = (pct) => ({ id: 'g1', title: 'Vacation', target_amount: 1000, current_amount: pct * 10 })

  it('earns goal steps up to the current percentage', () => {
    const keys = computeEarnedMilestones({ goals: [goal(60)], today: TODAY }).map(m => m.key)
    expect(keys).toEqual(expect.arrayContaining(['goal_g1_25', 'goal_g1_50', 'first_goal']))
    expect(keys).not.toContain('goal_g1_75')
  })

  it('shows only the highest new goal step and marks the lower ones seen', () => {
    const earned = computeEarnedMilestones({ goals: [goal(80)], today: TODAY })
    const { show, alsoMarkSeen } = nextCelebration(earned, [])
    expect(show.key).toBe('goal_g1_75')
    expect(alsoMarkSeen.sort()).toEqual(['goal_g1_25', 'goal_g1_50'])
  })

  it('celebrates reaching 100% above everything else', () => {
    const earned = computeEarnedMilestones({ goals: [goal(100)], hasImported: true, budgets: [{ monthly_limit: 10 }], today: TODAY })
    expect(nextCelebration(earned, []).show.title).toBe('You reached your "Vacation" goal!')
  })

  it('never repeats a milestone already shown', () => {
    const earned = computeEarnedMilestones({ hasImported: true, today: TODAY })
    expect(nextCelebration(earned, []).show.key).toBe('first_import')
    expect(nextCelebration(earned, ['first_import']).show).toBeNull()
  })

  it('earns first budget / first goal / first import', () => {
    const keys = computeEarnedMilestones({ goals: [goal(0)], budgets: [{ monthly_limit: 50 }], hasImported: true, today: TODAY }).map(m => m.key)
    expect(keys).toEqual(expect.arrayContaining(['first_import', 'first_budget', 'first_goal']))
  })

  it('ignores goals with no target', () => {
    expect(computeEarnedMilestones({ goals: [{ id: 'x', title: 'X', target_amount: 0, current_amount: 5 }], today: TODAY })
      .filter(m => m.group)).toEqual([])
  })
})
