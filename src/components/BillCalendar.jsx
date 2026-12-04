// src/components/BillCalendar.jsx
// Month-grid view of everything with a known upcoming date — subscriptions,
// recurring expenses (bills), recurring income. All from data the app already
// collects; this just aggregates and lays it out on a calendar.
// Tap a day to see only that day's items in the list below; tap it again (or
// "Show all") to go back to the whole month.
import { useState, useMemo } from 'react'
import { CalendarDays } from 'lucide-react'
import MonthFlipper, { monthKeyNow } from './MonthFlipper'
import MerchantLogo from './MerchantLogo'
import { fmtCurrency as fmt, fmtDate, localDateKey, plural } from '../lib/format'
import { eventsByDay } from '../lib/billCalendar'

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
// Dot colors (see --cal-* in index.css): bright amber / red / green that stay
// easy to tell apart even as tiny dots. The darker text tones (--warning,
// --negative) looked almost the same at dot size in light mode.
const KIND_COLOR = { subscription: 'var(--cal-sub)', expense: 'var(--cal-bill)', income: 'var(--cal-income)' }
const KIND_LABEL = { subscription: 'Subscriptions', expense: 'Bills', income: 'Income' }
const KIND_SINGULAR = { subscription: 'Subscription', expense: 'Bill', income: 'Income' }

export default function BillCalendar({ events }) {
  const [viewMonth, setViewMonth] = useState(monthKeyNow())
  const [selectedDay, setSelectedDay] = useState(null)

  const byDay = useMemo(() => eventsByDay(events, viewMonth), [events, viewMonth])

  const [y, m] = viewMonth.split('-').map(Number)
  const firstDow = new Date(y, m - 1, 1).getDay()
  const daysInMonth = new Date(y, m, 0).getDate()
  const todayKey = localDateKey()

  const cells = [...Array(firstDow).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]
  const monthEvents = Object.values(byDay).flat().sort((a, b) => a.day - b.day)
  const shownEvents = selectedDay ? (byDay[selectedDay] || []) : monthEvents
  const selectedKey = selectedDay ? `${viewMonth}-${String(selectedDay).padStart(2, '0')}` : null

  const changeMonth = key => { setViewMonth(key); setSelectedDay(null) }

  return (
    <div>
      <div className="flex items-center justify-between mb-4 gap-2">
        <p className="text-xs text-muted whitespace-nowrap">{plural(monthEvents.length, 'item')} this month</p>
        <MonthFlipper value={viewMonth} onChange={changeMonth} />
      </div>

      <div className="grid grid-cols-7 gap-1 mb-4">
        {DOW.map((d, i) => (
          <div key={i} className="text-center text-xs font-bold text-muted py-1">{d}</div>
        ))}
        {cells.map((day, i) => {
          if (day === null) return <div key={i} />
          const dateKey = `${viewMonth}-${String(day).padStart(2, '0')}`
          const dayEvents = byDay[day] || []
          const isToday = dateKey === todayKey
          const isSelected = selectedDay === day
          return (
            <button key={i} type="button"
              onClick={() => setSelectedDay(isSelected ? null : day)}
              aria-pressed={isSelected}
              aria-label={`${fmtDate(dateKey)}${isToday ? ', today' : ''}: ${plural(dayEvents.length, 'item')}`}
              className="rounded-lg flex flex-col items-center justify-start pt-1 transition-colors"
              style={{
                minHeight: 44,
                background: isSelected ? 'var(--seg-active-bg)' : isToday ? 'var(--info-bg)' : 'var(--input-bg)',
                border: isSelected ? '1px solid var(--seg-active-bg)' : isToday ? '1px solid var(--accent)' : '1px solid var(--card-border)',
              }}>
              <span className="text-xs font-semibold"
                style={{ color: isSelected ? 'var(--seg-active-text)' : isToday ? 'var(--accent-text)' : 'var(--text-muted)' }}>
                {day}
              </span>
              <span className="flex gap-0.5 flex-wrap justify-center mt-0.5 px-0.5">
                {dayEvents.slice(0, 4).map((e, idx) => (
                  <span key={idx}
                    className="w-1.5 h-1.5 rounded-full inline-block flex-shrink-0"
                    style={{ background: KIND_COLOR[e.kind], boxShadow: isSelected ? '0 0 0 1px var(--card-bg-solid)' : undefined }} />
                ))}
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex gap-4 flex-wrap mb-5 text-xs">
        {Object.entries(KIND_LABEL).map(([kind, label]) => (
          <span key={kind} className="flex items-center gap-1.5 text-muted">
            <span className="w-2 h-2 rounded-full inline-block" style={{ background: KIND_COLOR[kind] }} /> {label}
          </span>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 mb-2 min-h-[28px]">
        <p className="text-xs font-bold text-muted uppercase tracking-wider">
          {selectedKey ? fmtDate(selectedKey) : 'All this month'}
        </p>
        {selectedDay && (
          <button type="button" onClick={() => setSelectedDay(null)} className="seg-tab" style={{ padding: '4px 12px', fontSize: 12 }}>
            Show all
          </button>
        )}
      </div>

      {shownEvents.length === 0 ? (
        <div className="text-center py-8 text-muted text-sm flex flex-col items-center gap-2">
          <CalendarDays size={22} className="opacity-50" />
          {selectedDay ? 'Nothing due this day.' : 'Nothing scheduled this month.'}
        </div>
      ) : (
        <div className="space-y-2">
          {shownEvents.map((e, i) => (
            <div key={i} className="flex items-center gap-3 p-3 rounded-xl" style={{ border: '1px solid var(--card-border)' }}>
              <MerchantLogo name={e.label} FallbackIcon={CalendarDays} size={32}
                fallbackBg={`color-mix(in srgb, ${KIND_COLOR[e.kind]} 14%, transparent)`} fallbackColor={KIND_COLOR[e.kind]} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-primary text-sm truncate">{e.label}</p>
                <p className="text-xs text-muted flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full inline-block flex-shrink-0" style={{ background: KIND_COLOR[e.kind] }} />
                  {KIND_SINGULAR[e.kind]} · {fmtDate(e.date)}
                </p>
              </div>
              <p className="font-black text-sm tnum flex-shrink-0" style={{ color: e.kind === 'income' ? 'var(--positive-strong)' : 'var(--text-primary)' }}>
                {e.kind === 'income' ? '+' : ''}{fmt(e.amount)}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
