// src/components/ProLock.jsx
// Reusable visual lock for Pro-only entry points.
//
//   <ProLock feature="Investments"> <SomeCardOrLink/> </ProLock>
//
// Pro users (or while the Pro check is still loading): children render
// exactly as they are, no badge. Free users: children look slightly muted,
// get a lock + "PRO" pill in the corner and an "Upgrade to Pro to unlock"
// tooltip, and any click/Enter inside opens the upgrade popup instead of
// navigating. Visual only — never a substitute for the server-side checks.
import { Lock } from 'lucide-react'
import { useUpgrade } from './UpgradeModal'

export function ProBadge({ className = '', style }) {
  return (
    <span className={`pro-pill ${className}`} style={style} aria-label="Pro feature">
      <Lock size={10} aria-hidden="true" /> PRO
    </span>
  )
}

// True when the current user should see locks (free, and the check finished).
export function useProLocked() {
  const { isPro, proLoading } = useUpgrade()
  return !proLoading && !isPro
}

export default function ProLock({ feature, children, className = '', badge = 'corner' }) {
  const { openUpgrade } = useUpgrade()
  const locked = useProLocked()
  if (!locked) return children

  const intercept = e => {
    e.preventDefault()
    e.stopPropagation()
    openUpgrade(feature)
  }
  const onKeyDownCapture = e => {
    if (e.key === 'Enter' || e.key === ' ') intercept(e)
  }

  return (
    <div className={`pro-lock ${className}`} data-tip="Upgrade to Pro to unlock"
      onClickCapture={intercept} onKeyDownCapture={onKeyDownCapture}>
      <div className="pro-lock-content">{children}</div>
      {badge === 'corner' && <ProBadge className="pro-lock-badge" />}
    </div>
  )
}
