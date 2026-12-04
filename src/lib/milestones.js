// src/lib/milestones.js
// Phase 6: which small wins has the user earned? Pure JS, no React/Supabase.
// The celebrator (src/components/MilestoneCelebrator.jsx) compares this list
// with the milestones already shown (user_milestones) and celebrates new ones.
//
// Every milestone is based only on data the user actually has — nothing is
// celebrated from missing data (e.g. a week with no transactions at all is
// never counted as "under budget").

const DAY = 86400000
export const GOAL_STEPS = [25, 50, 75, 100]
const WEEKS_FOR_STREAK = 3

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const parseDay = s => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d) }

// Monday of the week containing `day` (local time).
function weekStart(day) {
  const d = new Date(day.getFullYear(), day.getMonth(), day.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

// The last `n` COMPLETE Monday–Sunday weeks before today, oldest first.
export function lastCompleteWeeks(today, n = WEEKS_FOR_STREAK) {
  const thisMonday = weekStart(parseDay(today))
  const weeks = []
  for (let i = n; i >= 1; i--) {
    const start = new Date(thisMonday.getTime() - i * 7 * DAY)
    const end = new Date(start.getTime() + 6 * DAY)
    weeks.push({ start: ymd(start), end: ymd(end) })
  }
  return weeks
}

// Under budget for each of the last 3 complete weeks, judged only on the
// categories the user set a monthly budget for (weekly share = monthly × 12/52).
// Requires: budgets existed before the streak began, and the user has some
// spending recorded in every one of those weeks.
export function underBudgetStreak({ budgets = [], spendRows = [], today }) {
  const weeks = lastCompleteWeeks(today)
  const active = budgets.filter(b => Number(b.monthly_limit) > 0 && (!b.created_at || b.created_at.slice(0, 10) <= weeks[0].start))
  if (active.length === 0) return null
  const weeklyAllowance = active.reduce((s, b) => s + Number(b.monthly_limit), 0) * 12 / 52
  const budgeted = new Set(active.map(b => `${b.category}|${b.subcategory}`))

  const spend = []
  for (const r of spendRows) {
    if ((r.kind ?? 'expense') !== 'expense' || !r.date) continue
    spend.push({ date: r.date.slice(0, 10), amount: Math.abs(Number(r.amount)) || 0, key: `${r.category}|${r.subcategory}` })
  }
  for (const w of weeks) {
    const inWeek = spend.filter(r => r.date >= w.start && r.date <= w.end)
    if (inWeek.length === 0) return null // no data that week — can't claim a win
    const budgetedSpend = inWeek.filter(r => budgeted.has(r.key)).reduce((s, r) => s + r.amount, 0)
    if (budgetedSpend > weeklyAllowance) return null
  }
  return { weeks: weeks.length, weeklyAllowance }
}

// Returns every milestone the user has earned right now, most important first:
// [{ key, title, message, icon, priority, group? }]
// `icon` is a name the toast maps to a lucide icon: trophy | target | party | import | budget | goal
// `group` ties a goal's 25/50/75/100% steps together so only the highest new
// one is celebrated (the lower ones are marked as seen at the same time).
export function computeEarnedMilestones({ goals = [], budgets = [], spendRows = [], hasImported = false, today }) {
  const out = []

  for (const g of goals) {
    const target = Number(g.target_amount)
    if (!(target > 0)) continue
    const pct = (Number(g.current_amount) || 0) / target * 100
    for (const step of GOAL_STEPS) {
      if (pct < step) continue
      out.push({
        key: `goal_${g.id}_${step}`,
        group: `goal_${g.id}`,
        step,
        icon: step === 100 ? 'trophy' : 'target',
        title: step === 100 ? `You reached your "${g.title}" goal` : `${step}% of the way to "${g.title}"`,
        message: step === 100 ? 'Every dollar is there.' : 'Nice progress. Keep it going.',
        priority: step === 100 ? 100 : 40 + step / 5,
      })
    }
  }

  const streak = underBudgetStreak({ budgets, spendRows, today })
  if (streak) {
    out.push({
      key: 'under_budget_3_weeks', icon: 'party', priority: 80,
      title: `Under budget ${streak.weeks} weeks in a row`,
      message: 'Every budgeted category stayed on track each week.',
    })
  }

  if (hasImported) out.push({ key: 'first_import', icon: 'import', priority: 30, title: 'First import done', message: 'Your transactions are in. We can start spotting patterns now.' })
  if (budgets.length > 0) out.push({ key: 'first_budget', icon: 'budget', priority: 31, title: 'You created your first budget', message: "We'll let you know how you're tracking against it." })
  if (goals.length > 0) out.push({ key: 'first_goal', icon: 'goal', priority: 32, title: 'You set your first goal', message: 'Add to it whenever you like.' })

  return out.sort((a, b) => b.priority - a.priority)
}

// Given earned milestones and the set of keys already shown, decide what to
// celebrate next. Returns { show: milestone|null, alsoMarkSeen: [keys] }.
// For a goal, only its highest unseen step is shown; the lower unseen steps
// are marked seen with it so they never pop up later out of order.
export function nextCelebration(earned, shownKeys) {
  const seen = new Set(shownKeys)
  const fresh = earned.filter(m => !seen.has(m.key))
  if (fresh.length === 0) return { show: null, alsoMarkSeen: [] }
  const show = fresh[0]
  const alsoMarkSeen = show.group
    ? fresh.filter(m => m.group === show.group && m.key !== show.key).map(m => m.key)
    : []
  return { show, alsoMarkSeen }
}
