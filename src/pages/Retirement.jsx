// src/pages/Retirement.jsx
// Retirement Planner (Pro). "Will I have enough?" — projects savings to retirement and
// then spends them down, all in today's dollars (math in src/lib/retirement.js).
// Inputs autosave per user (retirement_plans table).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sunset, Target, PiggyBank, Building2, Info, TrendingUp, CheckCircle2, AlertTriangle, RotateCcw } from 'lucide-react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine } from 'recharts'
import { supabase } from '../lib/supabase'
import { useAuth } from '../App'
import { useIsPro } from '../hooks/useIsPro'
import ProGate from '../components/ProGate'
import { PageHeader, PageSkeleton } from '../components/ui'
import { fmtCurrency as fmt, fmtCompact } from '../lib/format'
import { DEFAULT_RETIREMENT_INPUTS, projectRetirement, retireAgeScenarios } from '../lib/retirement'
import { Bar, Metric, chartTooltipProps } from '../components/debts/debtUi'

const FIELDS = {
  you: [
    { key: 'currentAge', label: 'Your age', step: 1, suffix: 'yrs' },
    { key: 'retireAge', label: 'Retire at', step: 1, suffix: 'yrs' },
    { key: 'lifeExpectancy', label: 'Plan until age', step: 1, suffix: 'yrs', hint: 'Planning to 90+ is safer than the average.' },
  ],
  saving: [
    { key: 'currentSavings', label: 'Saved for retirement now', step: 100, prefix: '$', hint: '401(k), IRA, Roth IRA, brokerage meant for retirement.' },
    { key: 'monthlyContribution', label: 'You add each month', step: 25, prefix: '$' },
    { key: 'contributionRaisePct', label: 'Raise contributions yearly by', step: 0.5, suffix: '%', hint: 'On top of inflation — e.g., as your pay grows.' },
  ],
  employer: [
    { key: 'annualSalary', label: 'Yearly salary', step: 1000, prefix: '$' },
    { key: 'employerMatchPct', label: 'Employer matches', step: 5, suffix: '%', hint: 'e.g., 50% = 50¢ per $1 you put in' },
    { key: 'employerMatchUpToPct', label: '…on up to', step: 1, suffix: '% of pay' },
  ],
  needs: [
    { key: 'annualSpending', label: 'Yearly spending in retirement', step: 1000, prefix: '$', hint: "In today's dollars. Many people plan on 70–80% of their current pay." },
    { key: 'socialSecurityMonthly', label: 'Social Security per month', step: 50, prefix: '$', hint: 'Get your estimate at ssa.gov/myaccount.' },
  ],
  assumptions: [
    { key: 'returnPreRetirement', label: 'Return while working', step: 0.5, suffix: '%/yr' },
    { key: 'returnInRetirement', label: 'Return in retirement', step: 0.5, suffix: '%/yr' },
    { key: 'inflation', label: 'Inflation', step: 0.25, suffix: '%/yr' },
  ],
}

function NumberField({ f, value, onChange }) {
  return (
    <div>
      <label className="label">{f.label}</label>
      <div className="relative">
        {f.prefix && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted text-sm">{f.prefix}</span>}
        <input type="number" className="input-field tnum" step={f.step} min="0" value={value}
          style={{ paddingLeft: f.prefix ? 24 : undefined, paddingRight: f.suffix ? 56 : undefined }}
          onChange={e => onChange(f.key, e.target.value === '' ? '' : Number(e.target.value))} />
        {f.suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted text-xs">{f.suffix}</span>}
      </div>
      {f.hint && <p className="text-xs text-muted mt-1">{f.hint}</p>}
    </div>
  )
}

function Section({ Icon, title, children }) {
  return (
    <div className="mb-5 last:mb-0">
      <p className="text-sm font-black text-primary mb-3 flex items-center gap-1.5"><Icon size={14} /> {title}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">{children}</div>
    </div>
  )
}

export default function Retirement() {
  const { user } = useAuth()
  const { isPro, proLoading } = useIsPro(user.id)
  const [inputs, setInputs] = useState(DEFAULT_RETIREMENT_INPUTS)
  const [loaded, setLoaded] = useState(false)
  const [portfolio, setPortfolio] = useState(0)
  const [saveState, setSaveState] = useState('')
  const saveTimer = useRef(null)

  useEffect(() => {
    const load = async () => {
      const [{ data: plan }, { data: inv }] = await Promise.all([
        supabase.from('retirement_plans').select('inputs').eq('user_id', user.id).maybeSingle(),
        supabase.from('investments').select('shares, current_price, avg_cost').eq('user_id', user.id),
      ])
      if (plan?.inputs) setInputs({ ...DEFAULT_RETIREMENT_INPUTS, ...plan.inputs })
      setPortfolio((inv || []).reduce((s, i) => s + Number(i.shares) * Number(i.current_price || i.avg_cost), 0))
      setLoaded(true)
    }
    load()
  }, [user.id])

  // Autosave 800ms after the last change
  const update = (key, value) => {
    setInputs(prev => {
      const next = { ...prev, [key]: value }
      clearTimeout(saveTimer.current)
      setSaveState('Saving…')
      saveTimer.current = setTimeout(async () => {
        const { error } = await supabase.from('retirement_plans').upsert({ user_id: user.id, inputs: next, updated_at: new Date().toISOString() })
        setSaveState(error ? 'Not saved' : 'Saved')
      }, 800)
      return next
    })
  }
  useEffect(() => () => clearTimeout(saveTimer.current), [])

  const clean = useMemo(() => Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v === '' ? 0 : v])), [inputs])
  const valid = clean.retireAge > clean.currentAge && clean.lifeExpectancy > clean.retireAge
  const p = useMemo(() => (valid ? projectRetirement(clean) : null), [clean, valid])
  const scenarios = useMemo(() => (valid ? retireAgeScenarios(clean) : []), [clean, valid])

  if (proLoading || !loaded) return <PageSkeleton stats={4} hero={false} />

  if (!isPro) return (
    <ProGate
      feature="Retirement Planner"
      Icon={Sunset}
      description="See if you're on track to retire when you want: your projected nest egg, how long it will last, how much you need to save each month, and what changes if you retire earlier or later."
      userId={user.id}
    />
  )

  const onTrack = p && p.onTrackPct >= 100
  const tone = !p ? 'var(--text-muted)' : p.onTrackPct >= 100 ? 'var(--positive)' : p.onTrackPct >= 75 ? 'var(--warning)' : 'var(--negative)'

  return (
    <div>
      <PageHeader title="Retirement Planner" subtitle="Will you have enough? All amounts are in today's dollars.">
        {saveState && <span className="text-xs text-muted">{saveState}</span>}
        <button onClick={() => Object.entries(DEFAULT_RETIREMENT_INPUTS).forEach(([k, v]) => update(k, v))} className="btn-secondary text-sm"><RotateCcw size={14} /> Reset</button>
      </PageHeader>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Inputs */}
        <div className="lg:col-span-2 card p-5 self-start">
          <Section Icon={Sunset} title="About you">{FIELDS.you.map(f => <NumberField key={f.key} f={f} value={inputs[f.key]} onChange={update} />)}</Section>
          <Section Icon={PiggyBank} title="Your savings">
            {FIELDS.saving.map(f => <NumberField key={f.key} f={f} value={inputs[f.key]} onChange={update} />)}
            {portfolio > 0 && Math.round(portfolio) !== Math.round(clean.currentSavings) && (
              <button onClick={() => update('currentSavings', Math.round(portfolio))} className="text-xs font-semibold text-left text-primary underline">
                Use my Investments total ({fmt(portfolio)})
              </button>
            )}
          </Section>
          <Section Icon={Building2} title="Employer match">{FIELDS.employer.map(f => <NumberField key={f.key} f={f} value={inputs[f.key]} onChange={update} />)}</Section>
          <Section Icon={Target} title="What you'll need">{FIELDS.needs.map(f => <NumberField key={f.key} f={f} value={inputs[f.key]} onChange={update} />)}</Section>
          <Section Icon={TrendingUp} title="Assumptions">{FIELDS.assumptions.map(f => <NumberField key={f.key} f={f} value={inputs[f.key]} onChange={update} />)}</Section>
        </div>

        {/* Results */}
        <div className="lg:col-span-3 space-y-4">
          {!p ? (
            <div className="card p-5 text-sm" style={{ color: 'var(--warning)' }}>Your retirement age needs to be after your current age, and your "plan until" age after retirement.</div>
          ) : (
            <>
              <div className="card p-5">
                <div className="flex items-start gap-3 mb-4">
                  <div className="icon-chip" style={{ background: onTrack ? 'var(--positive-bg)' : 'var(--warning-bg)', color: onTrack ? 'var(--positive)' : 'var(--warning)' }}>
                    {onTrack ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                  </div>
                  <div>
                    <p className="text-sm text-muted font-semibold">{onTrack ? "You're on track" : "You're not quite on track yet"}</p>
                    <p className="text-3xl font-black tnum leading-tight" style={{ color: tone }}>{Math.round(p.onTrackPct)}%<span className="text-base text-muted font-semibold"> of your goal</span></p>
                    <p className="text-sm text-muted mt-1">
                      {p.runsOutAt && p.runsOutAt <= clean.lifeExpectancy
                        ? <>Your savings would run out around <b className="text-primary">age {p.runsOutAt}</b> — before age {clean.lifeExpectancy}.</>
                        : <>Your savings should last past <b className="text-primary">age {clean.lifeExpectancy}</b>{p.runsOutAt ? ` (to about age ${p.runsOutAt})` : ''}.</>}
                    </p>
                  </div>
                </div>
                <Bar pct={Math.min(100, p.onTrackPct)} color={tone} height={10} />

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
                  <Metric label={`At age ${clean.retireAge}`} value={fmtCompact(p.atRetirement)} sub={`≈ ${fmtCompact(p.atRetirementNominal)} in future $`} />
                  <Metric label="You'll need" value={fmtCompact(p.target)} sub={`to cover ${fmtCompact(p.annualGap)}/yr for ${p.retirementYears} yrs`} />
                  <Metric label={p.shortfall > 0 ? 'Gap' : 'Cushion'} value={fmtCompact(Math.abs(p.atRetirement - p.target))} tone={p.shortfall > 0 ? 'negative' : 'positive'} />
                  <Metric label="4% rule income" value={`${fmtCompact(p.safeIncome4Pct)}/yr`} sub={`${fmt(p.safeIncome4Pct / 12)}/mo + Social Security`} />
                </div>
              </div>

              {/* Action box */}
              <div className="card p-5">
                <p className="font-black text-primary mb-2">What it takes</p>
                {p.requiredMonthly == null ? (
                  <p className="text-sm text-muted">This goal isn't reachable by saving alone — try retiring later or spending less.</p>
                ) : p.requiredMonthly <= clean.monthlyContribution ? (
                  <p className="text-sm text-primary">You only need <b>{fmt(p.requiredMonthly)}/mo</b> to hit your goal — you're saving {fmt(clean.monthlyContribution - p.requiredMonthly)} more than that. 🎉</p>
                ) : (
                  <p className="text-sm text-primary">Save <b>{fmt(p.requiredMonthly)}/mo</b> to get there — that's <b>{fmt(p.requiredMonthly - clean.monthlyContribution)} more</b> than now.</p>
                )}
                <ul className="mt-3 space-y-1.5 text-sm text-muted">
                  {p.employerMatch > 0 && <li>• Your employer adds about <b className="text-primary">{fmt(p.employerMatch)}/mo</b> — free money already included.</li>}
                  {clean.annualSalary > 0 && clean.employerMatchPct > 0 && (clean.monthlyContribution * 12) / clean.annualSalary * 100 < clean.employerMatchUpToPct && (
                    <li style={{ color: 'var(--warning)' }}>• You're not getting the full match. Contributing {fmt(clean.annualSalary * clean.employerMatchUpToPct / 100 / 12)}/mo would unlock it.</li>
                  )}
                  <li>• Each extra year you work adds savings <i>and</i> shortens retirement — see the table below.</li>
                  <li>• Paying off high-interest debt first often beats investing. <Link to="/loans?tab=plan" className="text-primary underline">See your payoff plan</Link>.</li>
                </ul>
              </div>

              {/* Chart */}
              <div className="card p-5">
                <p className="font-black text-primary mb-1">Your savings over time</p>
                <p className="text-xs text-muted mb-3">Grows until {clean.retireAge}, then you live off it. Today's dollars.</p>
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={p.series} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="retFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
                    <XAxis dataKey="age" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} minTickGap={20} />
                    <YAxis tickFormatter={v => fmtCompact(v)} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} width={56} />
                    <Tooltip formatter={v => [fmt(v), 'Savings']} labelFormatter={a => `Age ${a}`} {...chartTooltipProps} />
                    <ReferenceLine x={clean.retireAge} stroke="var(--text-muted)" strokeDasharray="4 4" label={{ value: 'Retire', fill: 'var(--text-muted)', fontSize: 10, position: 'top' }} />
                    <ReferenceLine y={p.target} stroke="var(--positive)" strokeDasharray="4 4" label={{ value: 'Goal', fill: 'var(--positive)', fontSize: 10, position: 'insideTopLeft' }} />
                    <Area type="monotone" dataKey="balance" stroke="var(--accent)" strokeWidth={2.5} fill="url(#retFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* Scenarios */}
              {scenarios.length > 0 && (
                <div className="card p-5">
                  <p className="font-black text-primary mb-3">What if you retire at a different age?</p>
                  <div className="overflow-x-auto -mx-1">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-xs text-muted text-left">
                          <th className="py-2 px-1 font-semibold">Retire at</th>
                          <th className="py-2 px-1 font-semibold text-right">You'd have</th>
                          <th className="py-2 px-1 font-semibold text-right">On track</th>
                          <th className="py-2 px-1 font-semibold text-right">Save / mo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {scenarios.map(s => (
                          <tr key={s.age} style={{ borderTop: '1px solid var(--card-border)', background: s.age === clean.retireAge ? 'var(--nav-item-active)' : undefined }}>
                            <td className="py-2 px-1 text-primary font-semibold">{s.age}</td>
                            <td className="py-2 px-1 text-right tnum text-primary">{fmtCompact(s.atRetirement)}</td>
                            <td className="py-2 px-1 text-right tnum font-semibold" style={{ color: s.onTrackPct >= 100 ? 'var(--positive)' : s.onTrackPct >= 75 ? 'var(--warning)' : 'var(--negative)' }}>{Math.round(s.onTrackPct)}%</td>
                            <td className="py-2 px-1 text-right tnum text-muted">{s.requiredMonthly == null ? '—' : fmt(s.requiredMonthly)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <p className="text-xs text-muted flex gap-1.5"><Info size={12} className="flex-shrink-0 mt-0.5" />
                This is an estimate based on steady average returns. Real markets go up and down, and taxes aren't included. It's a planning tool, not financial advice.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
