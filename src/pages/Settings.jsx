// src/pages/Settings.jsx
// App settings: appearance, account, Pro status, data export, and the
// Clear All Data danger zone (moved here from the Dashboard so a
// permanently-destructive action no longer sits on the most-visited page).
import { useState, useEffect } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
  Moon, Sun, LogOut, Zap, Download, Trash2, AlertTriangle, X,
  User, Palette, Database, ShieldCheck, FlaskConical, Users, Copy, Check, LogOut as LeaveIcon, Bell, Mail,
} from 'lucide-react'
import { supabase, authHeader } from '../lib/supabase'
import { fmtDate } from '../lib/format'
import { useAuth } from '../App'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../components/ui'
import { FORCE_FREE_KEY, FORCE_PRO_KEY, FREE_PRO_UNLOCK_ALLOWED } from '../hooks/useIsPro'
import { useHousehold } from '../hooks/useHousehold'
import { useBillAlerts } from '../components/BillAlerts'

// Every table that holds the user's actual financial records — cleared by "Clear All Data".
// Deliberately excludes `subscriptions` (Stripe/Pro billing status) and `plaid_items`
// (bank connection credentials) since those are account/connection state, not "your data" —
// wiping them would silently cancel Pro access or break an existing bank link.
const CLEAR_DATA_TABLES = [
  'income', 'expenses', 'investments', 'loans', 'goals', 'assets',
  'account_transactions', 'accounts', 'balance', 'balance_accounts', 'balance_gains',
  'tracked_subscriptions',
  'debt_payments', 'debts', 'coach_messages', 'coach_conversations', 'retirement_plans',
]
const CLEAR_CONFIRM_PHRASE = 'DELETE'
// DEV-TESTING-TOGGLE: gates the local "give Pro for free" preview below.
// Remove alongside FORCE_PRO_KEY before shipping publicly.
const DEV_PRO_PASSWORD = import.meta.env.DEV ? 'devtool' : null

function SettingsSection({ Icon, title, children }) {
  return (
    <div className="card p-5 mb-4">
      <div className="flex items-center gap-2 mb-4">
        <div className="icon-chip" style={{ width: 32, height: 32, borderRadius: 10 }}><Icon size={15} /></div>
        <h2 className="font-black text-primary">{title}</h2>
      </div>
      {children}
    </div>
  )
}

function SettingsRow({ label, sub, children }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3" style={{ borderBottom: '1px solid var(--card-border)' }}>
      <div className="min-w-0">
        <p className="font-semibold text-primary text-sm">{label}</p>
        {sub && <p className="text-muted text-xs mt-0.5">{sub}</p>}
      </div>
      <div className="flex-shrink-0">{children}</div>
    </div>
  )
}

// Small On/Off switch matching the Style (Clean/Classic) control.
function OnOffToggle({ label, value, onChange }) {
  return (
    <div className="flex rounded-xl p-1" role="group" aria-label={label}
      style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)' }}>
      {[[true, 'On'], [false, 'Off']].map(([v, text]) => (
        <button key={text} onClick={() => onChange(v)} aria-pressed={value === v}
          className="px-3 py-1.5 rounded-lg text-xs font-bold transition-all"
          style={value === v
            ? { background: 'var(--card-bg-solid)', color: 'var(--text-primary)', boxShadow: '0 1px 3px var(--shadow-color)' }
            : { color: 'var(--text-muted)' }}>
          {text}
        </button>
      ))}
    </div>
  )
}

export default function Settings() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { dark, setDark, look, setLook } = useOutletContext()
  const billAlerts = useBillAlerts()

  const [realIsPro, setRealIsPro] = useState(false)
  const [proLoading, setProLoading] = useState(true)
  const [upgrading, setUpgrading] = useState(false)
  const [exporting, setExporting] = useState(false)

  const [showProPasswordModal, setShowProPasswordModal] = useState(false)
  const [proPassword, setProPassword] = useState('')
  const [proPasswordError, setProPasswordError] = useState('')

  const [showClearModal, setShowClearModal] = useState(false)
  const [clearConfirmText, setClearConfirmText] = useState('')
  const [clearing, setClearing] = useState(false)

  const {
    household, members, inviteCodes, loading: householdLoading,
    createHousehold, generateInviteCode, revokeInviteCode, redeemInviteCode, leaveHousehold,
  } = useHousehold(user.id)
  const [joinCode, setJoinCode] = useState('')
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState('')
  const [creatingHousehold, setCreatingHousehold] = useState(false)
  const [generatingCode, setGeneratingCode] = useState(false)
  const [copiedCodeId, setCopiedCodeId] = useState(null)
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false)

  const handleCreateHousehold = async () => {
    setCreatingHousehold(true)
    await createHousehold(`${user.email?.split('@')[0] || 'My'}'s Household`)
    setCreatingHousehold(false)
  }

  const handleGenerateCode = async () => {
    setGeneratingCode(true)
    await generateInviteCode()
    setGeneratingCode(false)
  }

  const handleJoin = async e => {
    e.preventDefault()
    if (!joinCode.trim()) return
    setJoining(true); setJoinError('')
    const { error } = await redeemInviteCode(joinCode)
    setJoining(false)
    if (error) setJoinError(error.message || 'That code is invalid or expired.')
    else setJoinCode('')
  }

  const handleCopyCode = code => {
    navigator.clipboard?.writeText(code)
    setCopiedCodeId(code)
    setTimeout(() => setCopiedCodeId(null), 1500)
  }

  const handleLeave = async () => {
    await leaveHousehold()
    setShowLeaveConfirm(false)
  }

  // DEV-TESTING-TOGGLE — lets a real Pro subscriber preview the free-tier
  // experience without touching their actual subscription, and (password-
  // gated) lets a free account preview the Pro experience without paying.
  // Both are local to this browser only. Remove this state/section +
  // FORCE_FREE_KEY/FORCE_PRO_KEY in src/hooks/useIsPro.js before shipping
  // publicly.
  const [forcedFree, setForcedFree] = useState(() => localStorage.getItem(FORCE_FREE_KEY) === '1')
  const [forcedPro, setForcedPro] = useState(() => FREE_PRO_UNLOCK_ALLOWED && localStorage.getItem(FORCE_PRO_KEY) === '1')
  const isPro = (realIsPro || forcedPro) && !forcedFree

  const toggleForcedFree = () => {
    const next = !forcedFree
    if (next) localStorage.setItem(FORCE_FREE_KEY, '1')
    else localStorage.removeItem(FORCE_FREE_KEY)
    setForcedFree(next)
    // Every Pro-gated page reads this once on mount, so a full reload is the
    // simplest way to make sure every open page reflects the new setting.
    window.location.reload()
  }

  const disableForcedPro = () => {
    localStorage.removeItem(FORCE_PRO_KEY)
    setForcedPro(false)
    window.location.reload()
  }

  const handleProPasswordSubmit = e => {
    e.preventDefault()
    if (!FREE_PRO_UNLOCK_ALLOWED || proPassword !== DEV_PRO_PASSWORD) {
      setProPasswordError('Wrong password.')
      return
    }
    localStorage.setItem(FORCE_PRO_KEY, '1')
    window.location.reload()
  }

  const closeProPasswordModal = () => {
    setShowProPasswordModal(false)
    setProPassword('')
    setProPasswordError('')
  }

  useEffect(() => {
    const checkPro = async () => {
      const { data } = await supabase
        .from('subscriptions').select('status, current_period_end')
        .eq('user_id', user.id).eq('status', 'active').maybeSingle()
      setRealIsPro(!!data)
      setProLoading(false)
    }
    checkPro()
  }, [user.id])

  const handleUpgrade = async () => {
    setUpgrading(true)
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
        body: JSON.stringify({ userId: user.id }),
      })
      const data = await res.json()
      if (data.url) window.location.href = data.url
      else setUpgrading(false)
    } catch { setUpgrading(false) }
  }

  // Phase 8: weekly recap email on/off + "send me a test" (to your own email only).
  const weeklyOn = billAlerts?.prefs?.weekly_email_enabled !== false
  const [testEmail, setTestEmail] = useState({ sending: false, message: '', ok: false })
  // Hidden until email is set up on the server (RESEND_API_KEY etc. in Vercel);
  // then they appear on their own, with no code change needed.
  const [emailReady, setEmailReady] = useState(false)
  useEffect(() => {
    let alive = true
    fetch('/api/weekly-recap?action=status')
      .then(r => (r.ok ? r.json() : { ready: false }))
      .then(b => { if (alive) setEmailReady(b?.ready === true) })
      .catch(() => {})
    return () => { alive = false }
  }, [])
  const handleTestEmail = async () => {
    setTestEmail({ sending: true, message: '', ok: false })
    try {
      const res = await fetch('/api/weekly-recap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
        body: JSON.stringify({ userId: user.id, action: 'test' }),
      })
      const body = await res.json().catch(() => ({}))
      setTestEmail(res.ok
        ? { sending: false, ok: true, message: `Sent to ${body.sentTo}. It can take a minute to arrive (check spam too).` }
        : { sending: false, ok: false, message: body.error || "Couldn't send the test email." })
    } catch {
      setTestEmail({ sending: false, ok: false, message: "Couldn't reach the server. Try again in a moment." })
    }
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    navigate('/auth')
  }

  // One-click backup: every money record (manual + synced) as a single CSV.
  const handleExport = async () => {
    setExporting(true)
    try {
      const [{ data: inc }, { data: exp }, { data: txns }] = await Promise.all([
        supabase.from('income').select('*').eq('user_id', user.id),
        supabase.from('expenses').select('*').eq('user_id', user.id),
        supabase.from('account_transactions').select('*').eq('user_id', user.id),
      ])
      const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`
      const rows = ['Type,Date,Description,Category,Amount']
      ;(inc || []).forEach(i => rows.push(['Income', i.date, esc(i.source), i.frequency || 'one-time', i.amount].join(',')))
      ;(exp || []).forEach(e => rows.push(['Expense', e.date, esc(e.description), `${e.category || ''} / ${e.subcategory || ''}`, e.amount].join(',')))
      ;(txns || []).forEach(t => rows.push([`Account ${t.kind}`, t.date, esc(t.description), `${t.category || t.source || ''}`, t.amount].join(',')))
      const blob = new Blob([rows.join('\n')], { type: 'text/csv' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'stride-export.csv'
      a.click()
    } finally {
      setExporting(false)
    }
  }

  const handleClearAllData = async () => {
    setClearing(true)
    await Promise.all(CLEAR_DATA_TABLES.map(table => supabase.from(table).delete().eq('user_id', user.id)))
    window.location.reload()
  }

  return (
    <div>
      <PageHeader title="Settings" subtitle="Appearance, account, and your data" />

      <SettingsSection Icon={Palette} title="Appearance">
        <SettingsRow label="Theme" sub={dark ? 'Dark mode' : 'Light mode'}>
          <button onClick={() => setDark(!dark)} className="btn-secondary text-sm">
            {dark ? <Sun size={15} /> : <Moon size={15} />} Switch to {dark ? 'light' : 'dark'}
          </button>
        </SettingsRow>
        <SettingsRow label="Style"
          sub={look === 'classic'
            ? 'Classic: the original blue glass look'
            : 'Clean: white cards and dark text, with a dark gray night mode'}>
          <div className="flex rounded-xl p-1" style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)' }}>
            {[['modern', 'Clean'], ['classic', 'Classic']].map(([v, label]) => (
              <button key={v} onClick={() => setLook(v)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold transition-all"
                style={look === v
                  ? { background: 'var(--card-bg-solid)', color: 'var(--text-primary)', boxShadow: '0 1px 3px var(--shadow-color)' }
                  : { color: 'var(--text-muted)' }}>
                {label}
              </button>
            ))}
          </div>
        </SettingsRow>
      </SettingsSection>

      {billAlerts && (
        <SettingsSection Icon={Bell} title="Notifications">
          <SettingsRow label="Bill & subscription alerts"
            sub={billAlerts.enabled
              ? 'On: the bell shows charges due in the next 1–3 days'
              : 'Off: no bell and no upcoming-bills card'}>
            <OnOffToggle label="Bill & subscription alerts" value={billAlerts.enabled} onChange={billAlerts.setEnabled} />
          </SettingsRow>
          {emailReady && <>
          <SettingsRow label="Weekly recap email"
            sub={weeklyOn
              ? 'On: a short recap of your week every Sunday morning (US Central)'
              : 'Off: no weekly emails'}>
            <OnOffToggle label="Weekly recap email" value={weeklyOn}
              onChange={v => billAlerts.setPreference('weekly_email_enabled', v)} />
          </SettingsRow>
          <div className="pt-3">
            <button onClick={handleTestEmail} disabled={testEmail.sending} className="btn-secondary text-sm">
              <Mail size={14} /> {testEmail.sending ? 'Sending…' : 'Send me a test recap'}
            </button>
            {testEmail.message && (
              <p className="text-xs mt-2" style={{ color: testEmail.ok ? 'var(--positive)' : 'var(--negative-strong)' }}>
                {testEmail.message}
              </p>
            )}
          </div>
          </>}
        </SettingsSection>
      )}

      <SettingsSection Icon={User} title="Account">
        <SettingsRow label="Signed in as" sub={user?.email}>
          <button onClick={handleSignOut} className="text-sm font-bold px-4 py-2 rounded-xl inline-flex items-center gap-1.5"
            style={{ color: 'var(--negative)', background: 'var(--negative-bg)' }}>
            <LogOut size={14} /> Sign Out
          </button>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection Icon={Users} title="Household">
        {householdLoading ? (
          <p className="text-muted text-sm py-2">Loading…</p>
        ) : !household ? (
          <>
            <p className="text-muted text-sm mb-4">
              Share accounts, transactions, income, expenses, goals, and budgets with a partner or family member.
              Investments, loans, subscriptions, and AI Coach stay personal.
            </p>
            <button onClick={handleCreateHousehold} disabled={creatingHousehold} className="btn-primary text-sm mb-5">
              {creatingHousehold ? 'Creating…' : <><Users size={14} /> Create a Household</>}
            </button>
            <div style={{ borderTop: '1px solid var(--card-border)' }} className="pt-4">
              <label className="label">Have an invite code?</label>
              <form onSubmit={handleJoin} className="flex gap-2">
                <input className="input-field flex-1" placeholder="e.g., K7QM3XRP" value={joinCode}
                  onChange={e => setJoinCode(e.target.value.toUpperCase())} maxLength={8} />
                <button type="submit" disabled={joining || !joinCode.trim()} className="btn-secondary px-4">
                  {joining ? 'Joining…' : 'Join'}
                </button>
              </form>
              {joinError && <p className="text-xs mt-2" style={{ color: 'var(--negative-strong)' }}>{joinError}</p>}
            </div>
          </>
        ) : (
          <>
            <SettingsRow label={household.name} sub={`${members.length} member${members.length !== 1 ? 's' : ''}`}>
              <button onClick={() => setShowLeaveConfirm(true)} className="text-sm font-semibold px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5"
                style={{ color: 'var(--negative)', background: 'var(--negative-bg)' }}>
                <LeaveIcon size={14} /> Leave
              </button>
            </SettingsRow>

            <div className="py-3" style={{ borderBottom: '1px solid var(--card-border)' }}>
              <p className="text-xs font-bold text-muted uppercase tracking-wider mb-2">Members</p>
              <div className="space-y-1.5">
                {members.map(m => (
                  <div key={m.user_id} className="flex justify-between text-sm">
                    <span className="text-primary">{m.user_id === user.id ? `You (${user.email})` : 'Household member'}</span>
                    <span className="text-muted text-xs">joined {fmtDate(new Date(m.joined_at))}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="py-3">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-muted uppercase tracking-wider">Invite codes</p>
                <button onClick={handleGenerateCode} disabled={generatingCode} className="btn-secondary text-xs px-3 py-1.5">
                  {generatingCode ? 'Generating…' : '+ New Code'}
                </button>
              </div>
              {inviteCodes.length === 0 ? (
                <p className="text-muted text-xs">No active invite codes. Generate one to invite someone.</p>
              ) : (
                <div className="space-y-2">
                  {inviteCodes.map(c => (
                    <div key={c.id} className="flex items-center justify-between p-2.5 rounded-xl" style={{ border: '1px solid var(--card-border)' }}>
                      <div>
                        <p className="font-mono font-bold text-primary tracking-widest">{c.code}</p>
                        <p className="text-xs text-muted">Expires {fmtDate(new Date(c.expires_at))}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => handleCopyCode(c.code)} className="text-muted hover:text-primary p-1.5">
                          {copiedCodeId === c.code ? <Check size={15} /> : <Copy size={15} />}
                        </button>
                        <button onClick={() => revokeInviteCode(c.id)} className="text-muted hover:text-red-500 p-1.5"><Trash2 size={15} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </SettingsSection>

      {/* Leave household confirmation */}
      {showLeaveConfirm && (
        <div className="modal-overlay" onClick={() => setShowLeaveConfirm(false)}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <p className="font-black text-lg text-primary mb-3">Leave household?</p>
            <p className="text-muted text-sm mb-5">
              You'll stop sharing accounts, transactions, income, expenses, goals, and budgets with this household.
              Your own data stays. It just goes back to being private.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => setShowLeaveConfirm(false)} className="btn-secondary justify-center">Cancel</button>
              <button onClick={handleLeave} className="btn-primary justify-center" style={{ background: '#ef4444', borderColor: '#ef4444' }}>Leave</button>
            </div>
          </div>
        </div>
      )}

      <SettingsSection Icon={ShieldCheck} title="Stride Pro">
        <SettingsRow
          label={proLoading ? 'Checking…' : isPro ? 'Pro is active' : 'Free plan'}
          sub={isPro ? 'You have Coach, bank sync, investments and more.' : 'Adds Coach, automatic bank sync, investments, student loans, mortgages and more.'}
        >
          {proLoading ? null : isPro ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold"
              style={{ background: 'var(--nav-item-active)', color: 'var(--accent-text)' }}>
              Active
            </span>
          ) : (
            <div className="flex flex-col items-end gap-2">
              <button onClick={handleUpgrade} disabled={upgrading} className="btn-primary text-sm">
                {upgrading ? 'Redirecting…' : <>Upgrade for $6.99/mo</>}
              </button>
              {FREE_PRO_UNLOCK_ALLOWED && (
                <button onClick={() => setShowProPasswordModal(true)} className="text-xs text-muted hover:text-primary underline">
                  Give Pro for free (testing)
                </button>
              )}
            </div>
          )}
        </SettingsRow>
      </SettingsSection>

      {/* DEV-TESTING-TOGGLE — password-gated "give Pro for free" prompt; remove before launch */}
      {showProPasswordModal && (
        <div className="modal-overlay" onClick={closeProPasswordModal}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ maxWidth: 380 }}>
            <div className="flex items-center justify-between mb-4">
              <p className="font-black text-lg flex items-center gap-2">
                <FlaskConical size={18} /> Unlock Pro (testing)
              </p>
              <button onClick={closeProPasswordModal} aria-label="Close" className="text-muted hover:text-primary"><X size={20} /></button>
            </div>
            <p className="text-muted text-sm mb-4">
              Enter the dev password to preview Pro features locally, without paying.
            </p>
            <form onSubmit={handleProPasswordSubmit}>
              <input
                type="password"
                className="input-field mb-2"
                value={proPassword}
                onChange={e => { setProPassword(e.target.value); setProPasswordError('') }}
                placeholder="Password"
                autoFocus
              />
              {proPasswordError && (
                <p className="text-xs mb-2" style={{ color: 'var(--negative)' }}>{proPasswordError}</p>
              )}
              <div className="grid grid-cols-2 gap-3 mt-3">
                <button type="button" onClick={closeProPasswordModal} className="btn-secondary justify-center">Cancel</button>
                <button type="submit" className="btn-primary justify-center">Unlock</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DEV-TESTING-TOGGLE — only shown to real Pro subscribers; remove before launch */}
      {!proLoading && realIsPro && (
        <SettingsSection Icon={FlaskConical} title="Testing (remove before launch)">
          <SettingsRow
            label={forcedFree ? 'Viewing as: Free user' : 'Viewing as: your real plan (Pro)'}
            sub="Preview the app as a free user without cancelling or touching your actual subscription."
          >
            <button onClick={toggleForcedFree} className="btn-secondary text-sm">
              {forcedFree ? 'Restore Pro view' : 'View as Free'}
            </button>
          </SettingsRow>
        </SettingsSection>
      )}

      {/* DEV-TESTING-TOGGLE — only shown when the free-Pro password unlock is active; remove before launch */}
      {!proLoading && !realIsPro && forcedPro && (
        <SettingsSection Icon={FlaskConical} title="Testing (remove before launch)">
          <SettingsRow
            label="Viewing as: Pro (test unlock)"
            sub="Local preview only. Your account isn't subscribed."
          >
            <button onClick={disableForcedPro} className="btn-secondary text-sm">Turn off</button>
          </SettingsRow>
        </SettingsSection>
      )}

      <SettingsSection Icon={Database} title="Your Data">
        <SettingsRow label="Export everything" sub="Download all income, expenses, and transactions as a CSV backup.">
          <button onClick={handleExport} disabled={exporting} className="btn-secondary text-sm">
            <Download size={14} /> {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        </SettingsRow>
        <SettingsRow label="Clear all data" sub="Permanently delete every record. Cannot be undone.">
          <button onClick={() => setShowClearModal(true)}
            className="text-sm font-bold px-4 py-2 rounded-xl inline-flex items-center gap-1.5"
            style={{ color: 'var(--negative)', background: 'var(--negative-bg)' }}>
            <Trash2 size={14} /> Clear
          </button>
        </SettingsRow>
      </SettingsSection>

      {/* Clear All Data confirmation modal */}
      {showClearModal && (
        <div className="modal-overlay" onClick={() => !clearing && setShowClearModal(false)}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="flex items-center justify-between mb-4">
              <p className="font-black text-lg flex items-center gap-2 px-3 py-1.5 rounded-lg" style={{ background: 'var(--negative-bg)', color: 'var(--negative)' }}>
                <AlertTriangle size={20} /> Clear All Data
              </p>
              {!clearing && (
                <button onClick={() => setShowClearModal(false)} className="text-muted hover:text-primary"><X size={20} /></button>
              )}
            </div>
            <p className="text-muted text-sm mb-4">
              This permanently deletes all your income, expenses, investments, loans, goals, assets,
              accounts, and synced transactions. This cannot be undone. Your Pro subscription and any
              connected bank link are not affected.
            </p>
            <label className="label">Type {CLEAR_CONFIRM_PHRASE} to confirm</label>
            <input
              className="input-field mb-4"
              value={clearConfirmText}
              onChange={e => setClearConfirmText(e.target.value)}
              placeholder={CLEAR_CONFIRM_PHRASE}
              disabled={clearing}
              autoFocus
            />
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setShowClearModal(false)} disabled={clearing} className="btn-secondary justify-center">
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearAllData}
                disabled={clearing || clearConfirmText !== CLEAR_CONFIRM_PHRASE}
                className="btn-primary justify-center"
                style={{ background: '#ef4444', borderColor: '#ef4444' }}
              >
                {clearing ? 'Clearing…' : 'Permanently Delete Everything'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
