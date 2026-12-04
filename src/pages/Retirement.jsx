// src/pages/Retirement.jsx
// Retirement Planner (Pro). "Will I have enough?" — runs 1,000 simulated
// markets from today to the end of the plan and reports the chance the money
// lasts, alongside the steady-return projection. Everything is in today's
// dollars (math in src/lib/retirement.js).
// Inputs autosave per user (retirement_plans.inputs, JSON), 800ms after a change.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sunset, Info, RotateCcw, ChevronDown, X, Plus } from 'lucide-react'
import { ComposedChart, Area, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine, ReferenceDot } from 'recharts'
import { supabase } from '../lib/supabase'
import { useAuth } from '../App'
import { useIsPro } from '../hooks/useIsPro'
import ProGate from '../components/ProGate'
import { PageHeader, PageSkeleton } from '../components/ui'
import { fmtCompact, plural } from '../lib/format'
import {
  DEFAULT_RETIREMENT_INPUTS, normalizeInputs, projectRetirement, retireAgeScenarios,
  simulateRetirement, successLabel, improvePlan, addScenario, removeScenario, loadScenario,
  summarizePlan, socialSecurityAnnual, ssClaimFactor, SUCCESS_TARGET, SIMULATION_RUNS, MAX_SCENARIOS,
} from '../lib/retirement'
import { Badge, TONE_COLOR, chartTooltipProps } from '../components/debts/debtUi'

const FIELDS = {
  you: [
    { key: 'currentAge', label: 'Your age', step: 1, suffix: 'yrs' },
    { key: 'retireAge', label: 'Retire at', step: 1, suffix: 'yrs' },
    { key: 'lifeExpectancy', label: 'Plan until age', step: 1, suffix: 'yrs', hint: 'Planning to 90+ is safer than the average.' },
  ],
  saving: [
    { key: 'currentSavings', label: 'Saved for retirement now', step: 100, prefix: '$', hint: '401(k), IRA, Roth IRA, brokerage meant for retirement.' },
    { key: 'monthlyContribution', label: 'You add each month', step: 25, prefix: '$' },
    { key: 'contributionRaisePct', label: 'Raise contributions yearly by', step: 0.5, suffix: '%', hint: 'On top of inflation, e.g. as your pay grows.' },
  ],
  employer: [
    { key: 'annualSalary', label: 'Yearly salary', step: 1000, prefix: '$' },
    { key: 'employerMatchPct', label: 'Employer matches', step: 5, suffix: '%', hint: 'e.g. 50% = 50¢ per $1 you put in' },
    { key: 'employerMatchUpToPct', label: 'On up to', step: 1, suffix: '% of pay' },
  ],
  needs: [
    { key: 'annualSpending', label: 'Yearly spending in retirement', step: 1000, prefix: '$', hint: "In today's dollars. Many people plan on 70–80% of their current pay." },
    { key: 'socialSecurityMonthly', label: 'Social Security per month at age 67', step: 50, prefix: '$', hint: 'Your estimate is at ssa.gov/myaccount.' },
  ],
  assumptions: [
    { key: 'returnPreRetirement', label: 'Average return while working', step: 0.5, suffix: '%/yr' },
    { key: 'volatilityPreRetirement', label: 'Ups and downs while working', step: 1, suffix: '%/yr', hint: 'How much a typical year swings. Stocks are around 15–20%.' },
    { key: 'returnInRetirement', label: 'Average return in retirement', step: 0.5, suffix: '%/yr' },
    { key: 'volatilityInRetirement', label: 'Ups and downs in retirement', step: 1, suffix: '%/yr' },
    { key: 'inflation', label: 'Inflation', step: 0.25, suffix: '%/yr' },
  ],
}

// Whole dollars throughout: cents are noise in a 30-year plan.
const wholeDollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const fmt = n => wholeDollars.format(n || 0)
const pct = r => `${Math.round(r * 100)}%`
const lastsLabel = (runsOutAt, lifeExpectancy) => (runsOutAt == null ? `${lifeExpectancy}+` : String(runsOutAt))

// Waits until typing pauses before the heavier simulation work runs.
function useDebounced(value, ms) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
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

// Collapsible input group. Header shows a one-line summary when closed.
function Section({ title, summary, open, onToggle, first, children }) {
  return (
    <div className={`py-4 last:pb-0 ${first ? 'pt-0' : ''}`} style={first ? undefined : { borderTop: '1px solid var(--card-border)' }}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 text-left">
        {/* Title on top, summary underneath — so long titles never squeeze the summary */}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-black text-primary">{title}</span>
          {summary && <span className="block text-xs text-muted truncate mt-0.5">{summary}</span>}
        </span>
        <ChevronDown size={16} className="text-muted flex-shrink-0"
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </button>
      {open && <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3 mt-3">{children}</div>}
    </div>
  )
}

// Small slider with its value on the right. Writes to the same inputs as the form.
function QuickSlider({ label, value, display, min, max, step, onChange }) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1">
        <span className="text-sm text-muted">{label}</span>
        <span className="text-sm font-bold text-primary tnum">{display}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label}
        onChange={e => onChange(Number(e.target.value))} />
    </div>
  )
}

function HowItWorks({ lifeExpectancy }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDown = e => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  return (
    <span ref={ref} className="relative inline-block flex-shrink-0">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="text-xs text-muted hover:text-primary inline-flex items-center gap-1 whitespace-nowrap underline underline-offset-2">
        <Info size={12} /> How this works
      </button>
      {open && (
        <span role="dialog" className="absolute left-0 top-6 z-20 w-64 max-w-[80vw] rounded-xl p-3 text-xs text-primary leading-relaxed"
          style={{ background: 'var(--modal-bg)', border: '1px solid var(--card-border)', boxShadow: '0 8px 24px var(--shadow-color)' }}>
          We play out {SIMULATION_RUNS.toLocaleString()} possible futures where returns swing up and down around your
          average each year. Your chance of success is the share of those futures where the money lasts to {lifeExpectancy}.
        </span>
      )}
    </span>
  )
}

function ChartTooltip({ active, payload, events }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  const here = events.filter(e => Math.round(Number(e.age)) === d.age)
  return (
    <div style={chartTooltipProps.contentStyle} className="px-3 py-2">
      <p className="text-xs text-muted mb-1">Age {d.age}</p>
      <p className="text-xs text-primary"><b className="tnum">{fmt(d.mid)}</b> typical</p>
      <p className="text-xs text-muted tnum">{fmtCompact(d.low)} to {fmtCompact(d.high)} (8 in 10 outcomes)</p>
      {here.map(e => (
        <p key={e.id} className="text-xs mt-1" style={{ color: e.type === 'income' ? 'var(--positive)' : 'var(--negative)' }}>
          {e.label || (e.type === 'income' ? 'Income' : 'Expense')}: {e.type === 'income' ? '+' : '−'}{fmt(Math.abs(Number(e.amount) || 0))}
        </p>
      ))}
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
  // Every section starts closed; the one-line summaries show what's inside.
  const [open, setOpen] = useState({ you: false, saving: false, needs: false, events: false, assumptions: false })
  const [scenarioName, setScenarioName] = useState('')
  const [scenarioMsg, setScenarioMsg] = useState('')
  const saveTimer = useRef(null)

  useEffect(() => {
    const load = async () => {
      const [{ data: plan }, { data: inv }] = await Promise.all([
        supabase.from('retirement_plans').select('inputs').eq('user_id', user.id).maybeSingle(),
        supabase.from('investments').select('shares, current_price, avg_cost').eq('user_id', user.id),
      ])
      if (plan?.inputs) {
        const saved = normalizeInputs(plan.inputs)
        setInputs(saved)
      }
      setPortfolio((inv || []).reduce((s, i) => s + Number(i.shares) * Number(i.current_price || i.avg_cost), 0))
      setLoaded(true)
    }
    load()
  }, [user.id])

  // Every change goes through here. Autosaves 800ms after the last change.
  const apply = patch => {
    setInputs(prev => {
      const next = { ...prev, ...patch }
      clearTimeout(saveTimer.current)
      setSaveState('Saving…')
      saveTimer.current = setTimeout(async () => {
        const { error } = await supabase.from('retirement_plans').upsert({ user_id: user.id, inputs: next, updated_at: new Date().toISOString() })
        setSaveState(error ? 'Not saved' : 'Saved')
      }, 800)
      return next
    })
  }
  const update = (key, value) => apply({ [key]: value })
  useEffect(() => () => clearTimeout(saveTimer.current), [])

  const clean = useMemo(() => Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v === '' ? 0 : v])), [inputs])
  const valid = clean.retireAge > clean.currentAge && clean.lifeExpectancy > clean.retireAge
  const p = useMemo(() => (valid ? projectRetirement(clean) : null), [clean, valid])

  // Heavier simulation work waits until typing pauses (sliders included).
  const settled = useDebounced(clean, 250)
  const settledValid = settled.retireAge > settled.currentAge && settled.lifeExpectancy > settled.retireAge
  const stale = settled !== clean
  const sim = useMemo(() => (settledValid ? simulateRetirement(settled) : null), [settled, settledValid])
  const simNoCrash = useMemo(
    () => (settledValid && settled.stressTest ? simulateRetirement(settled, { crash: false, bands: false }) : null),
    [settled, settledValid])
  const fix = useMemo(() => (settledValid ? improvePlan(settled) : null), [settled, settledValid])
  const ssAt70 = useMemo(
    () => (settledValid && Math.round(settled.socialSecurityClaimAge) < 70
      ? simulateRetirement({ ...settled, socialSecurityClaimAge: 70 }, { bands: false }).successRate : null),
    [settled, settledValid])
  const ageRows = useMemo(() => (settledValid ? retireAgeScenarios(settled) : []), [settled, settledValid])
  const savedRows = useMemo(
    () => (settled.scenarios || []).map(s => ({ ...s, summary: summarizePlan(s.inputs) })),
    [settled.scenarios])

  if (proLoading || !loaded) return <PageSkeleton stats={4} hero={false} />

  if (!isPro) return (
    <ProGate
      feature="Retirement Planner"
      Icon={Sunset}
      description="See if you're on track to retire when you want: your chance of success across 1,000 simulated markets, how long your money lasts, and the smallest change that gets your plan where it needs to be."
      userId={user.id}
    />
  )

  const events = clean.lifeEvents || []
  const claimAge = Math.round(clean.socialSecurityClaimAge) || 67
  const ssMonthly = socialSecurityAnnual(clean) / 12
  const label = sim ? successLabel(sim.successRate) : null
  const endBand = sim?.bands?.[sim.bands.length - 1]
  const chartData = (sim?.bands || []).map(b => ({ age: b.age, low: b.p10, span: Math.max(0, b.p90 - b.p10), high: b.p90, mid: b.p50 }))
  const midAt = age => chartData.find(d => d.age === age)?.mid ?? 0

  const setEvents = list => update('lifeEvents', list)
  const addEvent = () => {
    setEvents([...events, { id: `e${Date.now().toString(36)}`, label: '', age: Math.min(clean.lifeExpectancy - 1, clean.currentAge + 5), amount: 10000, type: 'expense' }])
    setOpen(o => ({ ...o, events: true }))
  }
  const editEvent = (id, patch) => setEvents(events.map(e => (e.id === id ? { ...e, ...patch } : e)))

  const saveScenario = () => {
    const r = addScenario(inputs.scenarios, scenarioName, clean)
    setScenarioMsg(r.error || '')
    if (!r.error) { update('scenarios', r.list); setScenarioName('') }
  }

  const retireMax = Math.max(clean.currentAge + 1, Math.min(80, clean.lifeExpectancy - 1))
  const savingsMax = Math.max(5000, Math.ceil((clean.monthlyContribution * 2) / 500) * 500)
  const spendingMax = Math.max(150000, Math.ceil((clean.annualSpending * 1.5) / 10000) * 10000)
  const notFullMatch = clean.annualSalary > 0 && clean.employerMatchPct > 0 &&
    (clean.monthlyContribution * 12) / clean.annualSalary * 100 < clean.employerMatchUpToPct

  return (
    <div>
      <PageHeader title="Retirement Planner" subtitle="Whether you're on track to retire. Amounts are in today's dollars.">
        {saveState && <span className="text-xs text-muted">{saveState}</span>}
        <button onClick={() => apply({ ...DEFAULT_RETIREMENT_INPUTS, scenarios: inputs.scenarios })} className="btn-secondary text-sm"><RotateCcw size={14} /> Reset</button>
      </PageHeader>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* ── Inputs ── */}
        <div className="lg:col-span-2 card p-5 self-start">
          <Section first title="About you" open={open.you} onToggle={() => setOpen(o => ({ ...o, you: !o.you }))}
            summary={`${clean.currentAge}, retiring at ${clean.retireAge}`}>
            {FIELDS.you.map(f => <NumberField key={f.key} f={f} value={inputs[f.key]} onChange={update} />)}
          </Section>

          <Section title="Savings" open={open.saving} onToggle={() => setOpen(o => ({ ...o, saving: !o.saving }))}
            summary={`${fmtCompact(clean.currentSavings)} + ${fmt(clean.monthlyContribution)}/mo`}>
            {FIELDS.saving.map(f => <NumberField key={f.key} f={f} value={inputs[f.key]} onChange={update} />)}
            {portfolio > 0 && Math.round(portfolio) !== Math.round(clean.currentSavings) && (
              <button onClick={() => update('currentSavings', Math.round(portfolio))} className="text-xs font-semibold text-left text-primary underline">
                Use my Investments total ({fmt(portfolio)})
              </button>
            )}
            {FIELDS.employer.map(f => <NumberField key={f.key} f={f} value={inputs[f.key]} onChange={update} />)}
          </Section>

          <Section title="Spending and Social Security" open={open.needs} onToggle={() => setOpen(o => ({ ...o, needs: !o.needs }))}
            summary={`${fmtCompact(clean.annualSpending)}/yr, claim at ${claimAge}`}>
            {FIELDS.needs.map(f => <NumberField key={f.key} f={f} value={inputs[f.key]} onChange={update} />)}
            <div className="sm:col-span-2 lg:col-span-1 xl:col-span-2">
              <div className="flex items-baseline justify-between">
                <label className="label">Start Social Security at</label>
                <span className="text-sm font-bold text-primary tnum">{claimAge}</span>
              </div>
              <input type="range" min="62" max="70" step="1" value={claimAge} aria-label="Start Social Security at"
                onChange={e => update('socialSecurityClaimAge', Number(e.target.value))} />
              <div className="flex justify-between text-[11px] text-muted tnum"><span>62</span><span>67</span><span>70</span></div>
              <p className="text-xs text-muted mt-1">
                At {claimAge} you'd get <b className="text-primary tnum">{fmt(ssMonthly)}/mo</b> ({Math.round(ssClaimFactor(claimAge) * 100)}% of your age-67 amount).
                {claimAge > clean.retireAge && ` Your savings cover everything from ${clean.retireAge} until then.`}
              </p>
            </div>
          </Section>

          <Section title="Life events" open={open.events} onToggle={() => setOpen(o => ({ ...o, events: !o.events }))}
            summary={events.length ? plural(events.length, 'event') : 'None added'}>
            <div className="sm:col-span-2 lg:col-span-1 xl:col-span-2 space-y-2">
              <p className="text-xs text-muted">One-time costs or money coming in, like a house down payment or an inheritance.</p>
              {events.map(e => (
                <div key={e.id} className="rounded-xl p-3" style={{ border: '1px solid var(--card-border)' }}>
                  <div className="flex gap-2">
                    <input className="input-field flex-1" placeholder="e.g. House down payment" value={e.label} maxLength={40}
                      aria-label="Event name" onChange={ev => editEvent(e.id, { label: ev.target.value })} />
                    <button type="button" onClick={() => setEvents(events.filter(x => x.id !== e.id))}
                      className="text-muted hover:text-primary px-2" aria-label={`Delete ${e.label || 'event'}`}><X size={16} /></button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    <select className="input-field" value={e.type} aria-label="Expense or income"
                      onChange={ev => editEvent(e.id, { type: ev.target.value })}>
                      <option value="expense">Expense</option>
                      <option value="income">Income</option>
                    </select>
                    <div className="relative">
                      <input type="number" className="input-field tnum" min="0" step="1" value={e.age} aria-label="Age"
                        style={{ paddingRight: 34 }}
                        onChange={ev => editEvent(e.id, { age: ev.target.value === '' ? '' : Number(ev.target.value) })} />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted text-xs">age</span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted text-sm">$</span>
                      <input type="number" className="input-field tnum" min="0" step="1000" value={e.amount} aria-label="Amount"
                        style={{ paddingLeft: 20 }}
                        onChange={ev => editEvent(e.id, { amount: ev.target.value === '' ? '' : Math.abs(Number(ev.target.value)) })} />
                    </div>
                  </div>
                </div>
              ))}
              <button type="button" onClick={addEvent} className="btn-secondary text-sm"><Plus size={14} /> Add an event</button>
            </div>
          </Section>

          <Section title="Assumptions" open={open.assumptions} onToggle={() => setOpen(o => ({ ...o, assumptions: !o.assumptions }))}
            summary={`${clean.returnPreRetirement}% / ${clean.returnInRetirement}% returns, ${clean.inflation}% inflation`}>
            {FIELDS.assumptions.map(f => <NumberField key={f.key} f={f} value={inputs[f.key]} onChange={update} />)}
          </Section>
        </div>

        {/* ── Results ── */}
        <div className="lg:col-span-3 space-y-4">
          {!p ? (
            <div className="card p-5 text-sm" style={{ color: 'var(--warning)' }}>Your retirement age needs to be after your current age, and your "plan until" age after retirement.</div>
          ) : (
            <>
              {/* Headline */}
              <div className="card p-5">
                {/* Title, then the "How this works" link on its own line — no squeezing */}
                <div className="flex flex-col items-start gap-0.5">
                  <p className="text-sm text-muted font-semibold leading-snug">Chance your money lasts to {clean.lifeExpectancy}</p>
                  <HowItWorks lifeExpectancy={clean.lifeExpectancy} />
                </div>
                {sim ? (
                  <div style={{ opacity: stale ? 0.55 : 1, transition: 'opacity .15s' }}>
                    <div className="flex items-center gap-3 mt-1">
                      <p className="text-5xl sm:text-6xl font-black tnum leading-none" style={{ color: TONE_COLOR[label.tone] }}>{pct(sim.successRate)}</p>
                      <Badge tone={label.tone}>{label.label}</Badge>
                    </div>
                    <p className="text-sm text-primary mt-3">
                      {sim.medianRunsOutAt != null
                        ? <>In a typical market you'd run out at <b>{sim.medianRunsOutAt}</b>.</>
                        : <>In a typical market you'd still have <b className="tnum">{fmtCompact(endBand?.p50 || 0)}</b> at {clean.lifeExpectancy}.</>}
                      {' '}<span className="text-muted">It lasts in {Math.round(sim.successRate * SIMULATION_RUNS).toLocaleString()} of {SIMULATION_RUNS.toLocaleString()} simulated markets.</span>
                    </p>
                    {clean.stressTest && simNoCrash && (
                      <p className="text-sm text-muted mt-1">
                        With a 30% drop the year you retire. Without it: <b className="text-primary tnum">{pct(simNoCrash.successRate)}</b>.
                      </p>
                    )}
                  </div>
                ) : <div className="skeleton mt-2" style={{ width: 140, height: 56 }} />}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 mt-5 pt-4" style={{ borderTop: '1px solid var(--card-border)' }}>
                  <div>
                    <p className="text-xs text-muted">Of your goal</p>
                    <p className="font-black text-primary tnum">{Math.round(p.onTrackPct)}%</p>
                    <p className="text-xs text-muted">if returns were steady</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">At {clean.retireAge}</p>
                    <p className="font-black text-primary tnum">{sim ? fmtCompact(sim.medianAtRetirement) : '—'}</p>
                    <p className="text-xs text-muted">typical outcome</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">You'll need</p>
                    <p className="font-black text-primary tnum">{fmtCompact(p.target)}</p>
                    <p className="text-xs text-muted">at {clean.retireAge}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Social Security</p>
                    <p className="font-black text-primary tnum">{fmt(ssMonthly)}/mo</p>
                    <p className="text-xs text-muted">from age {claimAge}</p>
                  </div>
                </div>

                <label className="flex items-center gap-2 mt-4 text-sm text-primary cursor-pointer select-none">
                  <input type="checkbox" checked={!!clean.stressTest} onChange={e => update('stressTest', e.target.checked)}
                    style={{ accentColor: 'var(--positive)', width: 16, height: 16 }} />
                  Stress test: the market drops 30% the year I retire
                </label>
              </div>

              {/* Quick changes + improve */}
              <div className="card p-5">
                <p className="font-black text-primary mb-3">Try a change</p>
                <div className="space-y-4">
                  <QuickSlider label="Retire at" value={clean.retireAge} display={clean.retireAge}
                    min={clean.currentAge + 1} max={retireMax} step={1} onChange={v => update('retireAge', v)} />
                  <QuickSlider label="Save each month" value={clean.monthlyContribution} display={fmt(clean.monthlyContribution)}
                    min={0} max={savingsMax} step={25} onChange={v => update('monthlyContribution', v)} />
                  <QuickSlider label="Spend each year in retirement" value={clean.annualSpending} display={fmt(clean.annualSpending)}
                    min={0} max={spendingMax} step={1000} onChange={v => update('annualSpending', v)} />
                </div>

                <div className="mt-5 pt-4" style={{ borderTop: '1px solid var(--card-border)', opacity: stale ? 0.55 : 1 }}>
                  {!fix ? null : fix.alreadyThere ? (
                    <p className="text-sm text-primary">This plan is at {pct(SUCCESS_TARGET)} or better. Nothing needs to change.</p>
                  ) : !fix.saveMore && !fix.retireLater && !fix.spendLess ? (
                    <p className="text-sm text-primary">No single change gets this plan to {pct(SUCCESS_TARGET)}. Try a mix of saving more, retiring later and spending less.</p>
                  ) : (
                    <>
                      <p className="text-sm text-primary mb-2">To get to {pct(SUCCESS_TARGET)}, any one of these would do it:</p>
                      <ul className="text-sm">
                        {fix.saveMore != null && (
                          <li className="flex items-center justify-between gap-3 py-2" style={{ borderTop: '1px solid var(--card-border)' }}>
                            <span className="text-primary">Save <b className="tnum">{fmt(fix.saveMore)}</b> more a month <span className="text-muted">({fmt(clean.monthlyContribution + fix.saveMore)} total)</span></span>
                            <button className="text-xs font-bold underline flex-shrink-0" style={{ color: 'var(--accent)' }}
                              onClick={() => update('monthlyContribution', clean.monthlyContribution + fix.saveMore)}>Use this</button>
                          </li>
                        )}
                        {fix.retireLater != null && (
                          <li className="flex items-center justify-between gap-3 py-2" style={{ borderTop: '1px solid var(--card-border)' }}>
                            <span className="text-primary">Retire <b className="tnum">{fix.retireLater}</b> {fix.retireLater === 1 ? 'year' : 'years'} later, at {clean.retireAge + fix.retireLater}</span>
                            <button className="text-xs font-bold underline flex-shrink-0" style={{ color: 'var(--accent)' }}
                              onClick={() => update('retireAge', clean.retireAge + fix.retireLater)}>Use this</button>
                          </li>
                        )}
                        {fix.spendLess != null && (
                          <li className="flex items-center justify-between gap-3 py-2" style={{ borderTop: '1px solid var(--card-border)' }}>
                            <span className="text-primary">Spend <b className="tnum">{fmt(fix.spendLess)}</b> less a year <span className="text-muted">({fmt(Math.max(0, clean.annualSpending - fix.spendLess))} total)</span></span>
                            <button className="text-xs font-bold underline flex-shrink-0" style={{ color: 'var(--accent)' }}
                              onClick={() => update('annualSpending', Math.max(0, clean.annualSpending - fix.spendLess))}>Use this</button>
                          </li>
                        )}
                      </ul>
                    </>
                  )}
                  <ul className="mt-3 space-y-1.5 text-sm text-muted">
                    {ssAt70 != null && sim && (
                      <li>Waiting until 70 to start Social Security would take you from {pct(sim.successRate)} to <b className="text-primary">{pct(ssAt70)}</b>.</li>
                    )}
                    {p.employerMatch > 0 && <li>Your employer adds about <b className="text-primary">{fmt(p.employerMatch)}/mo</b>. That's already counted.</li>}
                    {notFullMatch && (
                      <li style={{ color: 'var(--warning)' }}>You're not getting the full match. Putting in {fmt(clean.annualSalary * clean.employerMatchUpToPct / 100 / 12)}/mo would get all of it.</li>
                    )}
                    <li>Paying off high-interest debt first often beats investing. <Link to="/loans?tab=plan" className="text-primary underline">See your payoff plan</Link>.</li>
                  </ul>
                </div>
              </div>

              {/* Chart */}
              <div className="card p-5">
                <p className="font-black text-primary mb-1">Your savings over time</p>
                <p className="text-xs text-muted mb-3">
                  The line is the typical outcome. The shaded band is where 8 in 10 outcomes land.
                  {events.length > 0 && ' Dots mark your life events.'}
                </p>
                <div style={{ opacity: stale ? 0.55 : 1 }}>
                  <ResponsiveContainer width="100%" height={260}>
                    <ComposedChart data={chartData} margin={{ top: 14, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
                      <XAxis dataKey="age" type="number" domain={['dataMin', 'dataMax']} allowDecimals={false}
                        tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} minTickGap={20} />
                      <YAxis tickFormatter={v => fmtCompact(v)} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} width={56} />
                      <Tooltip content={<ChartTooltip events={events} />} />
                      <Area type="monotone" dataKey="low" stackId="range" stroke="none" fill="transparent" isAnimationActive={false} />
                      <Area type="monotone" dataKey="span" stackId="range" stroke="none" fill="var(--accent)" fillOpacity={0.16} isAnimationActive={false} />
                      <Line type="monotone" dataKey="mid" stroke="var(--accent)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                      <ReferenceLine x={clean.retireAge} stroke="var(--text-muted)" strokeDasharray="4 4"
                        label={{ value: 'Retire', fill: 'var(--text-muted)', fontSize: 10, position: 'top' }} />
                      {events.filter(e => Number(e.age) >= clean.currentAge && Number(e.age) <= clean.lifeExpectancy && Number(e.amount)).map(e => (
                        <ReferenceDot key={e.id} x={Math.round(Number(e.age))} y={midAt(Math.round(Number(e.age)))} r={5}
                          fill={e.type === 'income' ? 'var(--positive)' : 'var(--negative)'} stroke="var(--modal-bg)" strokeWidth={2} />
                      ))}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Saved versions */}
              <div className="card p-5">
                <div className="flex items-baseline justify-between gap-3 mb-3">
                  <p className="font-black text-primary">Saved versions</p>
                  <p className="text-xs text-muted">{(inputs.scenarios || []).length} of {MAX_SCENARIOS}</p>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-muted text-left">
                      <th className="py-2 pr-1 font-semibold">Plan</th>
                      <th className="py-2 px-1 font-semibold text-right">Retire</th>
                      <th className="py-2 px-1 font-semibold text-right">Chance</th>
                      <th className="py-2 px-1 font-semibold text-right">At retire</th>
                      <th className="py-2 pl-1 font-semibold text-right">Lasts to</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sim && (
                      <tr style={{ borderTop: '1px solid var(--card-border)', background: 'var(--nav-item-active)' }}>
                        <td className="py-2 pr-1 text-primary font-semibold">Current plan</td>
                        <td className="py-2 px-1 text-right tnum text-primary">{clean.retireAge}</td>
                        <td className="py-2 px-1 text-right tnum font-semibold" style={{ color: TONE_COLOR[label.tone] }}>{pct(sim.successRate)}</td>
                        <td className="py-2 px-1 text-right tnum text-primary">{fmtCompact(sim.medianAtRetirement)}</td>
                        <td className="py-2 pl-1 text-right tnum text-primary">{lastsLabel(sim.medianRunsOutAt, clean.lifeExpectancy)}</td>
                      </tr>
                    )}
                    {savedRows.map(s => (
                      <tr key={s.id} style={{ borderTop: '1px solid var(--card-border)' }}>
                        <td className="py-2 pr-1 align-top">
                          <p className="text-primary font-semibold break-words">{s.name}</p>
                          <p className="text-xs mt-0.5">
                            <button className="underline font-semibold" style={{ color: 'var(--accent)' }}
                              onClick={() => { apply(loadScenario(inputs, s)); setScenarioMsg(`Loaded "${s.name}".`) }}>Load</button>
                            <span className="text-muted"> · </span>
                            <button className="underline text-muted hover:text-primary"
                              onClick={() => { update('scenarios', removeScenario(inputs.scenarios, s.id)); setScenarioMsg('') }}>Delete</button>
                          </p>
                        </td>
                        <td className="py-2 px-1 text-right tnum text-primary align-top">{s.summary.retireAge}</td>
                        <td className="py-2 px-1 text-right tnum font-semibold align-top" style={{ color: TONE_COLOR[successLabel(s.summary.successRate).tone] }}>{pct(s.summary.successRate)}</td>
                        <td className="py-2 px-1 text-right tnum text-primary align-top">{fmtCompact(s.summary.medianAtRetirement)}</td>
                        <td className="py-2 pl-1 text-right tnum text-primary align-top">{lastsLabel(s.summary.runsOutAt, s.summary.lifeExpectancy)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-muted mt-2">"At retire" and "Lasts to" are the typical outcome.</p>
                {(inputs.scenarios || []).length < MAX_SCENARIOS && (
                  <form className="flex gap-2 mt-3" onSubmit={e => { e.preventDefault(); saveScenario() }}>
                    <input className="input-field flex-1" placeholder="Name this version, e.g. Retire at 60" value={scenarioName}
                      maxLength={40} aria-label="Version name" onChange={e => { setScenarioName(e.target.value); setScenarioMsg('') }} />
                    <button type="submit" className="btn-secondary text-sm flex-shrink-0">Save</button>
                  </form>
                )}
                {scenarioMsg && <p className="text-xs text-muted mt-2">{scenarioMsg}</p>}
              </div>

              {/* Retire-age table */}
              {ageRows.length > 0 && (
                <div className="card p-5">
                  <p className="font-black text-primary mb-3">What if you retire at a different age?</p>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-muted text-left">
                        <th className="py-2 pr-1 font-semibold">Retire at</th>
                        <th className="py-2 px-1 font-semibold text-right">Chance</th>
                        <th className="py-2 px-1 font-semibold text-right">You'd have</th>
                        <th className="py-2 px-1 font-semibold text-right">Of goal</th>
                        <th className="py-2 pl-1 font-semibold text-right">Save / mo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ageRows.map(s => (
                        <tr key={s.age} style={{ borderTop: '1px solid var(--card-border)', background: s.age === clean.retireAge ? 'var(--nav-item-active)' : undefined }}>
                          <td className="py-2 pr-1 text-primary font-semibold">{s.age}</td>
                          <td className="py-2 px-1 text-right tnum font-semibold" style={{ color: TONE_COLOR[successLabel(s.successRate).tone] }}>{pct(s.successRate)}</td>
                          <td className="py-2 px-1 text-right tnum text-primary">{fmtCompact(s.atRetirement)}</td>
                          <td className="py-2 px-1 text-right tnum text-muted">{Math.round(s.onTrackPct)}%</td>
                          <td className="py-2 pl-1 text-right tnum text-muted">{s.requiredMonthly == null ? '—' : fmt(s.requiredMonthly)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="text-xs text-muted mt-2">"You'd have", "Of goal" and "Save / mo" use steady average returns.</p>
                </div>
              )}

              <p className="text-xs text-muted flex gap-1.5"><Info size={12} className="flex-shrink-0 mt-0.5" />
                These results are simulations, not predictions. Real markets won't follow any of these paths exactly, and taxes aren't included. This is a planning tool, not financial advice.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
