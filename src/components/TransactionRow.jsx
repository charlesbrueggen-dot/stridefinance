// src/components/TransactionRow.jsx
// One shared, expandable transaction row — used by Recent Activity on the
// Dashboard and by the transaction lists on Accounts and Expenses. Click/tap (or Enter/Space
// when focused) toggles it open in place; the parent owns which row is open
// so only one is expanded at a time. Display only: it renders whatever the
// caller passes in and never fetches or writes data.
import { useId } from 'react'
import { ChevronDown } from 'lucide-react'

export default function TransactionRow({
  expanded = false,
  onToggle,
  logo,            // left-hand icon/logo node
  title,           // main text — truncated when closed, wraps when open
  badges,          // optional small pills shown next to the title
  meta,            // optional muted line under the title
  amountText,      // already-formatted amount incl. sign, e.g. "-$12.00"
  amountColor,     // CSS color for the amount (caller keeps its own rules)
  actions,         // optional trailing buttons (edit/delete); clicks don't toggle
  details = [],    // [{ label, value, color? }] from buildTxnDetails()
  variant = 'list', // 'list' = divider rows inside a card, 'card' = each row its own card
}) {
  const detailsId = useId()

  const onKeyDown = e => {
    // Only react to keys pressed on the row itself, not on nested buttons.
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle?.() }
  }
  const stop = e => e.stopPropagation()

  const outerClass = variant === 'card' ? 'card txn-row txn-row-card' : 'txn-row txn-row-list'

  return (
    <div className={outerClass}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-controls={detailsId}
        onClick={onToggle}
        onKeyDown={onKeyDown}
        className="txn-row-head flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          {logo}
          <div className="min-w-0 flex-1">
            {/* Line 1: the name gets the whole width. Line 2: small badges, then
                the muted details — so every row lines up the same way. */}
            <p className={`font-semibold text-sm text-primary min-w-0 ${expanded ? 'break-words' : 'truncate'}`}>
              {title}
            </p>
            {(badges || meta) && (
              <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                {badges}
                {meta && <p className={`text-xs text-muted min-w-0 flex-1 ${expanded ? 'break-words' : 'truncate'}`}>{meta}</p>}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="font-black text-sm tnum whitespace-nowrap text-right" style={{ color: amountColor }}>{amountText}</span>
          {actions && <div className="flex items-center gap-2" onClick={stop} onKeyDown={stop}>{actions}</div>}
          <ChevronDown size={16} aria-hidden="true"
            className="text-muted txn-row-chevron"
            style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)' }} />
        </div>
      </div>

      {/* Grid-rows trick: animates 0fr → 1fr so the panel slides to its real height */}
      <div id={detailsId} className="txn-row-panel" aria-hidden={!expanded}
        style={{ gridTemplateRows: expanded ? '1fr' : '0fr' }}>
        <div style={{ overflow: 'hidden', minHeight: 0 }}>
          {details.length > 0 && (
            <dl className="txn-row-details">
              {details.map(d => (
                <div key={d.label} className="txn-row-detail">
                  <dt className="text-xs text-muted">{d.label}</dt>
                  <dd className="text-sm text-primary font-semibold break-words" style={d.color ? { color: d.color } : undefined}>
                    {d.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </div>
  )
}
