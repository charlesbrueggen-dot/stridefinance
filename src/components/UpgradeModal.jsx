// src/components/UpgradeModal.jsx
// App-wide "Upgrade to Pro" popup. Any component can open it with
//   const { openUpgrade } = useUpgrade(); openUpgrade('Bank sync')
// and it names that feature, quotes the price, and starts the EXISTING
// Stripe checkout (src/lib/checkout.js). Purely a UI layer — Pro features
// stay protected server-side and by each page's ProGate regardless.
import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react'
import { Lock, Zap, Check, X } from 'lucide-react'
import { startProCheckout, PRO_PRICE_LABEL } from '../lib/checkout'
import { useIsPro } from '../hooks/useIsPro'

const PRO_PERKS = [
  'Automatic bank sync (Plaid)',
  'AI Coach with your real numbers',
  'Investments & subscription tracking',
  'Student loans, mortgages & auto loans, imported from your bank',
]

const UpgradeContext = createContext({ openUpgrade: () => {}, isPro: false, proLoading: true })
// { openUpgrade(featureName), isPro, proLoading } — isPro comes from the app's
// existing useIsPro() check, run once here so every ProLock on a page shares it.
export const useUpgrade = () => useContext(UpgradeContext)

export function UpgradeProvider({ userId, children }) {
  const [feature, setFeature] = useState(null) // null = closed
  const { isPro, proLoading } = useIsPro(userId)
  const openUpgrade = useCallback(name => setFeature(name || 'This feature'), [])
  const close = useCallback(() => setFeature(null), [])
  return (
    <UpgradeContext.Provider value={{ openUpgrade, isPro, proLoading }}>
      {children}
      {feature && <UpgradeModal feature={feature} userId={userId} onClose={close} />}
    </UpgradeContext.Provider>
  )
}

function UpgradeModal({ feature, userId, onClose }) {
  const [upgrading, setUpgrading] = useState(false)
  const primaryRef = useRef(null)

  // Esc closes; focus the main button so keyboard users land inside the popup.
  useEffect(() => {
    primaryRef.current?.focus()
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const handleUpgrade = async () => {
    setUpgrading(true)
    const redirecting = await startProCheckout(userId)
    if (!redirecting) setUpgrading(false)
  }

  return (
    <div className="modal-overlay" onClick={onClose} style={{ padding: 16 }}>
      <div className="modal-box text-center relative" role="dialog" aria-modal="true" aria-labelledby="upgrade-title"
        onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
        <button onClick={onClose} aria-label="Close" className="absolute top-4 right-4 text-muted hover:text-primary">
          <X size={18} />
        </button>
        <div className="icon-chip mx-auto mb-4" style={{ width: 56, height: 56, borderRadius: 18 }}>
          <Lock size={24} />
        </div>
        <div className="mb-3"><span className="pro-pill"><Lock size={10} /> PRO</span></div>
        <h2 id="upgrade-title" className="text-xl font-black text-primary mb-2">{feature} is a Pro feature</h2>
        <p className="text-muted text-sm mb-5">
          It's part of Stride Pro for {PRO_PRICE_LABEL}/month. Cancel anytime.
        </p>
        <div className="text-left rounded-2xl p-4 mb-5" style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)' }}>
          {PRO_PERKS.map(perk => (
            <div key={perk} className="flex items-center gap-2 py-1.5">
              <Check size={14} style={{ color: 'var(--positive)' }} className="flex-shrink-0" />
              <span className="text-sm text-primary">{perk}</span>
            </div>
          ))}
        </div>
        <button ref={primaryRef} onClick={handleUpgrade} disabled={upgrading} className="btn-primary w-full justify-center py-3 mb-2">
          {upgrading ? 'Redirecting…' : <><Zap size={16} /> Upgrade to Pro</>}
        </button>
        <button onClick={onClose} className="btn-secondary w-full justify-center py-2.5">Maybe later</button>
      </div>
    </div>
  )
}
