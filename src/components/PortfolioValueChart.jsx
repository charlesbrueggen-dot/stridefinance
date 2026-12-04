// src/components/PortfolioValueChart.jsx
// "Portfolio value over time" line on the Investments page, with 1M/3M/6M/1Y/All
// buttons. History is rebuilt from real past closing prices × the shares held
// (see src/lib/portfolioHistory.js) — nothing new is stored in the database.
import { useEffect, useMemo, useState } from 'react'
import { ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { TrendingUp, Info } from 'lucide-react'
import { SegTabs } from './ui'
import { fmtCurrency as fmt, fmtDate, localDateKey } from '../lib/format'
import { RANGES, boughtOn, buildPortfolioSeries, fetchRangeFor, historySymbol, rangeStart } from '../lib/portfolioHistory'

// Past prices for one symbol, cached for the day in this browser tab.
async function loadHistory(sym, range) {
  const key = `stride-hist-${sym}-${range}-${localDateKey()}`
  try {
    const hit = sessionStorage.getItem(key)
    if (hit) return JSON.parse(hit)
  } catch { /* private mode */ }
  const res = await fetch(`/api/stock-price?symbol=${encodeURIComponent(sym)}&history=${range}`)
  if (!res.ok) throw new Error('no history')
  const { points } = await res.json()
  if (!Array.isArray(points) || !points.length) throw new Error('no history')
  try { sessionStorage.setItem(key, JSON.stringify(points)) } catch { /* full / private */ }
  return points
}

function ChartTip({ active, payload }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="rounded-xl px-3 py-2 text-xs"
      style={{ background: 'var(--modal-bg)', border: '1px solid var(--card-border)', boxShadow: '0 6px 20px var(--shadow-color)' }}>
      <p className="text-muted mb-0.5">{fmtDate(d.date)}</p>
      <p className="text-primary font-bold tnum">{fmt(d.value)}</p>
      <p className="text-muted tnum">Invested {fmt(d.invested)}</p>
    </div>
  )
}

export default function PortfolioValueChart({ holdings, dark }) {
  const [range, setRange] = useState('1y')
  const [histories, setHistories] = useState({})
  const [status, setStatus] = useState('idle') // idle | loading | done
  const [missing, setMissing] = useState([])

  const symbols = useMemo(() => [...new Set(holdings.map(historySymbol).filter(Boolean))].sort(), [holdings])
  const earliest = useMemo(() => holdings.map(boughtOn).filter(Boolean).sort()[0] || null, [holdings])
  const fetchRange = fetchRangeFor(earliest)
  const symbolsKey = symbols.join(',')

  useEffect(() => {
    if (!symbols.length) { setHistories({}); setMissing([]); setStatus('done'); return }
    let cancelled = false
    setStatus('loading')
    Promise.all(symbols.map(s => loadHistory(s, fetchRange).then(p => [s, p]).catch(() => [s, null])))
      .then(results => {
        if (cancelled) return
        const ok = {}
        const bad = []
        for (const [s, p] of results) { if (p) ok[s] = p; else bad.push(s) }
        setHistories(ok)
        setMissing(bad)
        setStatus('done')
      })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbolsKey, fetchRange])

  const start = rangeStart(range, holdings)
  const data = useMemo(() => buildPortfolioSeries({ holdings, histories, start }), [holdings, histories, start])

  const firstPt = data[0]
  const lastPt = data[data.length - 1]
  const last = lastPt?.value ?? 0
  // Gain over the range, NOT counting money you added (buying more isn't a gain):
  // change in (value − invested). % is against what was at stake: the starting
  // value plus anything put in since.
  // "All" is simply your total gain vs. what you paid (same as the Gain/Loss card),
  // since the first day's closing price rarely equals the exact price you paid.
  const isAll = range === 'all'
  const added = firstPt && lastPt ? lastPt.invested - firstPt.invested : 0
  const change = !firstPt || !lastPt ? 0
    : isAll ? lastPt.value - lastPt.invested
    : (lastPt.value - lastPt.invested) - (firstPt.value - firstPt.invested)
  const base = isAll ? (lastPt?.invested ?? 0) : (firstPt?.value ?? 0) + added
  const changePct = base > 0 ? (change / base) * 100 : null
  const up = change >= 0
  // Axis labels with enough precision that no two ticks read the same
  // ("$14.3K, $14.3K" when the line only moves a few hundred dollars).
  const vals = data.flatMap(d => [d.value, d.invested])
  const span = vals.length ? Math.max(...vals) - Math.min(...vals) : 0
  const axisFmt = v => {
    const a = Math.abs(v)
    if (a >= 1e6) return `$${(v / 1e6).toFixed(span < 1e5 ? 2 : 1)}M`
    if (a >= 1e3) return `$${(v / 1e3).toFixed(span < 500 ? 2 : span < 5000 ? 1 : 0)}K`
    return `$${Math.round(v)}`
  }
  const lineColor = dark ? '#10b981' : '#1f6fb2' // the app's main accent in each theme
  const rangeLabel = range === 'all' ? 'since your first purchase' : `past ${RANGES.find(r => r.value === range)?.label}`

  return (
    <div className="card p-5 mb-6">
      <div className="flex items-center gap-2 font-semibold text-primary text-sm mb-1">
        <TrendingUp size={16} /><span>Portfolio Value</span>
      </div>
      <div className="flex items-baseline gap-2 flex-wrap mb-3">
        <p className="text-2xl font-black text-primary tnum">{fmt(last)}</p>
        {data.length > 1 && (
          <p className="text-xs font-semibold tnum whitespace-nowrap" style={{ color: up ? 'var(--positive-strong)' : 'var(--negative-strong)' }}>
            {up ? '+' : '−'}{fmt(Math.abs(change))}{changePct != null && ` (${up ? '+' : '−'}${Math.abs(changePct).toFixed(1)}%)`}
            <span className="text-muted font-normal"> {rangeLabel}</span>
          </p>
        )}
      </div>

      <div className="mb-3">
        <SegTabs small active={range} onChange={setRange} tabs={RANGES.map(r => ({ value: r.value, label: r.label }))} />
      </div>

      <div style={{ height: 220, opacity: status === 'loading' ? 0.5 : 1, transition: 'opacity .2s' }}>
        {data.length < 2 ? (
          <div className="h-full flex items-center justify-center text-muted text-sm">Not enough history yet</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 5, right: 4, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="portfolioFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={lineColor} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={lineColor} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={d => fmtDate(d)} minTickGap={36}
                tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis width={56} tickFormatter={axisFmt} domain={['auto', 'auto']} tickCount={4}
                tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTip />} cursor={{ stroke: 'var(--text-muted)', strokeDasharray: '3 3' }} />
              <Line type="stepAfter" dataKey="invested" name="Invested" stroke="var(--text-muted)" strokeWidth={1.5}
                strokeDasharray="4 4" dot={false} activeDot={false} isAnimationActive={false} />
              <Area type="monotone" dataKey="value" name="Value" stroke={lineColor} strokeWidth={2}
                fill="url(#portfolioFill)" dot={false} activeDot={{ r: 4, stroke: 'var(--card-bg-solid)', strokeWidth: 2 }} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="flex items-center gap-4 mt-2 text-xs text-muted flex-wrap">
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-0.5 rounded" style={{ background: lineColor }} /> Value</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 border-t border-dashed" style={{ borderColor: 'var(--text-muted)' }} /> Amount invested</span>
      </div>
      <p className="text-xs text-muted mt-2 flex items-start gap-1">
        <Info size={12} className="flex-shrink-0 mt-0.5" />
        <span>
          Based on each day's closing price × the shares you own, from the day you bought them (or added them to Stride, if no purchase date was saved).
          {missing.length > 0 && ` Couldn't load past prices for ${missing.join(', ')}, so ${missing.length === 1 ? 'it uses' : 'they use'} today's price.`}
        </span>
      </p>
    </div>
  )
}
