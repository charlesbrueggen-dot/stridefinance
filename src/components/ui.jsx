// src/components/ui.jsx
// Shared presentational building blocks for the redesigned pages.
// Purely visual — no data logic lives here.
import { Link } from 'react-router-dom'
import { fmtCurrency } from '../lib/format'

/** A money amount with the cents set smaller and muted ($1,240.50 → "$1,240" + ".50").
 *  `signed` adds a + for positive values; negatives always get a true minus sign. */
export function Money({ value, signed = false, className = '', style, cents = true }) {
  const n = Number(value) || 0
  const [whole, frac] = fmtCurrency(Math.abs(n)).split('.')
  const sign = n < 0 ? '−' : signed && n > 0 ? '+' : ''
  return (
    <span className={`tnum ${className}`} style={style}>
      {sign}{whole}{cents && frac != null && <span className="money-cents">.{frac}</span>}
    </span>
  )
}

/** Header row for a section on a page: small title on the left, optional link/action right. */
export function SectionHeader({ title, action }) {
  return (
    <div className="flex items-baseline justify-between gap-3 mb-3">
      <h2 className="section-heading">{title}</h2>
      {action}
    </div>
  )
}

/** Plain "See all" style link used in section headers. */
export function SeeAll({ to, children = 'See all' }) {
  return <Link to={to} className="see-all">{children}</Link>
}

/** Standard page header: title + subtitle on the left, action buttons on the right. */
export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="page-title text-2xl sm:text-3xl font-black text-primary tracking-tight">{title}</h1>
        {subtitle && <p className="text-muted text-[15px] mt-1.5">{subtitle}</p>}
      </div>
      {children && <div className="flex items-center gap-2 flex-wrap">{children}</div>}
    </div>
  )
}

/** Small metric. Label, number, optional sub line. No accent stripes: if a value
 *  needs color (up/down), pass it through `valueStyle` so only the number changes.
 *  `plain` drops the card frame, for metrics laid out inside one shared card.
 *  (`tone` and `Icon` are accepted for older call sites and ignored.) */
// eslint-disable-next-line no-unused-vars
export function StatCard({ label, value, sub, Icon, tone, onClick, valueStyle, plain = false }) {
  const interactive = !!onClick
  return (
    <div
      className={`${plain ? 'stat-plain' : 'card'} p-5 ${interactive ? 'card-tap' : ''}`}
      onClick={onClick}
      role={interactive ? 'link' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={interactive ? e => { if (e.key === 'Enter') onClick() } : undefined}
    >
      <p className="text-muted text-sm font-medium mb-1.5">{label}</p>
      <p className="stat-value text-primary tnum" style={valueStyle}>{value}</p>
      {sub && <div className="text-xs text-muted mt-1">{sub}</div>}
    </div>
  )
}

/** Pill-style segmented tabs. `tabs` = [{value, label, Icon?}] or plain strings.
 *  Always one line: if the pills don't fit (phones), the row scrolls sideways
 *  instead of wrapping into messy extra rows. Same look on every page. */
export function SegTabs({ tabs, active, onChange, small }) {
  return (
    <div className="pill-scroll" role="tablist">
      {tabs.map(t => {
        const tab = typeof t === 'string' ? { value: t, label: t } : t
        return (
          <button
            key={tab.value}
            onClick={() => onChange(tab.value)}
            role="tab"
            aria-selected={active === tab.value}
            className={`seg-tab ${active === tab.value ? 'seg-tab-active' : ''}`}
            style={small ? { padding: '5px 12px', fontSize: 12 } : undefined}
          >
            {tab.Icon && <tab.Icon size={14} />} {tab.label}
          </button>
        )
      })}
    </div>
  )
}

/** Empty state used inside cards: a quiet icon, one line of title, one of help. */
export function EmptyState({ Icon, title, sub, children }) {
  return (
    <div className="text-center py-10 px-4">
      {Icon && <Icon size={24} className="mx-auto mb-3 text-muted" aria-hidden="true" />}
      <p className="font-semibold text-primary">{title}</p>
      {sub && <p className="text-muted text-sm mt-1.5 max-w-xs mx-auto leading-relaxed">{sub}</p>}
      {children && <div className="mt-4 flex justify-center gap-3 flex-wrap">{children}</div>}
    </div>
  )
}

/** Section heading between cards. */
export function SectionTitle({ children, right }) {
  return (
    <div className="flex items-center justify-between mb-3 mt-6">
      <h2 className="section-heading flex items-center gap-1.5">{children}</h2>
      {right}
    </div>
  )
}

/** Skeleton primitives */
export function Sk({ w = '100%', h = 14, className = '', style }) {
  return <div className={`skeleton ${className}`} style={{ width: w, height: h, ...style }} />
}

/** Full-page skeleton shown while a page's data loads. Mirrors the real layout:
 *  title (or big hero number), one strip of metrics, then a list. */
export function PageSkeleton({ stats = 4, hero = true }) {
  return (
    <div className="page-enter" aria-busy="true" aria-label="Loading">
      <div className="mb-10">
        <Sk w={160} h={14} className="mb-3" />
        <Sk w={hero ? 260 : 200} h={hero ? 52 : 28} className="mb-3" />
        <Sk w={280} h={14} />
      </div>
      {stats > 0 && (
        <div className="card grid grid-cols-2 lg:grid-cols-4 stat-strip mb-10">
          {Array.from({ length: stats }).map((_, i) => (
            <div key={i} className="p-5">
              <Sk w="50%" h={12} className="mb-3" />
              <Sk w="75%" h={22} />
            </div>
          ))}
        </div>
      )}
      <Sk w={140} h={14} className="mb-3" />
      <div className="card px-5 py-1">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 py-3.5" style={{ borderBottom: i < 3 ? '1px solid var(--card-border)' : undefined }}>
            <Sk w={32} h={32} style={{ borderRadius: 8, flexShrink: 0 }} />
            <div className="flex-1">
              <Sk w="45%" h={13} className="mb-2" />
              <Sk w="28%" h={11} />
            </div>
            <Sk w={70} h={16} />
          </div>
        ))}
      </div>
    </div>
  )
}
