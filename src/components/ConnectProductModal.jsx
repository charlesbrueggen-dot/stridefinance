// src/components/ConnectProductModal.jsx
// "Connect brokerage" (Investments page) / "Connect loans" (Loans page).
// Plaid bills Investments and Liabilities separately, so they're only ever
// added here, when the user asks. The user picks either:
//   - a bank they already connected → Plaid "update mode" adds the product to it
//   - a different institution        → a new connection with just that product
// The server imports the holdings / loans straight away; after that Plaid's
// webhooks keep them up to date (no refresh button).
// Only rendered on Pro pages, and only mounted while open (usePlaid asks the
// server for a link token when it mounts).
import { useState } from 'react'
import { X, Landmark, Plus, RefreshCw, AlertTriangle, FlaskConical, Check } from 'lucide-react'
import { usePlaid } from '../hooks/usePlaid'

const COPY = {
  investments: {
    title: 'Connect a brokerage',
    intro: 'Import your stocks, ETFs and funds from a brokerage or retirement account. They stay up to date automatically.',
    newLabel: 'Connect a different brokerage',
    newSub: 'Vanguard, Fidelity, Schwab, Robinhood and more',
    demo: 'Demo mode — Plaid isn’t set up yet, so this imports sample holdings.',
    done: r => `Imported ${r?.holdings ?? 0} holding${r?.holdings === 1 ? '' : 's'}.`,
  },
  liabilities: {
    title: 'Connect your loans',
    intro: 'Import credit cards, student loans and mortgages with their balances, rates and minimum payments. They stay up to date automatically.',
    newLabel: 'Connect a different lender',
    newSub: 'Loan servicers like Nelnet or MOHELA, mortgage lenders and card issuers',
    demo: 'Demo mode — Plaid isn’t set up yet, so this imports sample loans.',
    done: r => `Imported ${r?.debts ?? 0} loan${r?.debts === 1 ? '' : 's'}${r?.added != null && r.added !== r.debts ? ` (${r.added} new)` : ''}.`,
  },
}

export default function ConnectProductModal({ userId, product, onClose, onImported }) {
  const { connectedItems, connecting, error, mockMode, ready, connectProduct } = usePlaid(userId)
  const [busyId, setBusyId] = useState(null)
  const [doneMsg, setDoneMsg] = useState('')
  const copy = COPY[product]

  const banks = connectedItems.filter(i => i.status === 'connected' && (i.products || ['transactions']).includes('transactions'))

  const connect = async itemId => {
    setBusyId(itemId || 'new')
    setDoneMsg('')
    const result = await connectProduct(product, itemId)
    setBusyId(null)
    if (!result) return
    setDoneMsg(result.imported?.pending
      ? 'Connected. Your data will appear in a few minutes.'
      : copy.done(result.imported))
    onImported?.()
  }

  const disabled = !ready || connecting

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <p className="font-black text-lg text-primary">{copy.title}</p>
          <button onClick={onClose} className="text-muted hover:text-primary" aria-label="Close"><X size={20} /></button>
        </div>
        <p className="text-muted text-sm mb-4">{copy.intro}</p>

        {mockMode && ready && (
          <div className="mb-4 p-3 rounded-xl text-xs font-medium flex items-start gap-1.5"
            style={{ background: 'var(--info-bg)', border: '1px solid var(--info)', color: 'var(--info)' }}>
            <FlaskConical size={14} className="flex-shrink-0 mt-0.5" /> {copy.demo}
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-xl text-xs font-medium flex items-center gap-1.5"
            style={{ background: 'var(--negative-bg)', border: '1px solid var(--negative)', color: 'var(--negative)' }}>
            <AlertTriangle size={14} className="flex-shrink-0" /> {error}
          </div>
        )}

        {doneMsg && (
          <div className="mb-4 p-3 rounded-xl text-xs font-medium flex items-center gap-1.5"
            style={{ background: 'var(--positive-bg)', border: '1px solid var(--positive)', color: 'var(--positive)' }}>
            <Check size={14} className="flex-shrink-0" /> {doneMsg}
          </div>
        )}

        {banks.length > 0 && (
          <>
            <p className="text-xs font-extrabold text-muted uppercase tracking-widest mb-2">Add to a bank you’ve connected</p>
            <div className="space-y-2 mb-4">
              {banks.map(item => {
                const has = (item.products || []).includes(product)
                return (
                  <button key={item.id} type="button" disabled={disabled || has}
                    onClick={() => connect(item.id)}
                    className="w-full flex items-center gap-3 p-3 rounded-xl text-left transition-colors"
                    style={{ border: '1px solid var(--card-border)', opacity: (disabled && busyId !== item.id) || has ? 0.6 : 1 }}>
                    <Landmark size={18} className="text-muted flex-shrink-0" />
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-primary text-sm truncate">{item.institution_name || 'Connected bank'}</span>
                      <span className="block text-xs text-muted">{has ? 'Already added, updates automatically' : 'Uses your existing connection'}</span>
                    </span>
                    {busyId === item.id && <RefreshCw size={15} className="animate-spin text-muted" />}
                    {has && <Check size={15} style={{ color: 'var(--positive)' }} />}
                  </button>
                )
              })}
            </div>
          </>
        )}

        <button type="button" disabled={disabled} onClick={() => connect(null)}
          className="btn-primary w-full justify-center">
          {busyId === 'new'
            ? <><RefreshCw size={16} className="animate-spin" /> Connecting…</>
            : !ready
              ? <><RefreshCw size={16} className="animate-spin" /> Getting ready…</>
              : <><Plus size={16} /> {copy.newLabel}</>}
        </button>
        <p className="text-xs text-muted text-center mt-2">{copy.newSub}</p>
      </div>
    </div>
  )
}
