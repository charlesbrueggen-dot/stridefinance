// src/pages/ResetPassword.jsx
// Landing page for the "Forgot password?" email link. Supabase signs the user in with a
// short-lived recovery session when the link is opened; this page lets them set a new
// password with it. Without that session (link expired or already used) it explains
// what happened and points back to sign in.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { KeyRound, CheckCircle2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../App'

export default function ResetPassword({ onDone }) {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const dark = document.documentElement.classList.contains('dark')

  const submit = async e => {
    e.preventDefault()
    setError('')
    if (password.length < 6) return setError('Use at least 6 characters.')
    if (password !== confirm) return setError("Those passwords don't match.")
    setSaving(true)
    const { error } = await supabase.auth.updateUser({ password })
    setSaving(false)
    if (error) return setError(error.message)
    setDone(true)
    onDone?.()
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 auth-bg">
      <div className="w-full max-w-md page-enter">
        <div className="text-center mb-6">
          <img src={dark ? '/logo-dark.png' : '/logo.png'} alt="Stride" className="w-16 h-16 object-contain mx-auto mb-3" />
        </div>
        <div className="card p-8" style={{ borderRadius: 24 }}>
          {loading ? (
            <p className="text-muted text-sm text-center">Checking your link…</p>
          ) : done ? (
            <div className="text-center">
              <CheckCircle2 size={40} className="mx-auto mb-3" style={{ color: 'var(--positive)' }} />
              <h1 className="font-black text-primary text-lg mb-1">Password updated</h1>
              <p className="text-muted text-sm mb-6">You're signed in with your new password.</p>
              <button onClick={() => navigate('/', { replace: true })} className="btn-primary w-full justify-center py-3">Go to my dashboard</button>
            </div>
          ) : !user ? (
            <div className="text-center">
              <KeyRound size={36} className="mx-auto mb-3 text-muted" />
              <h1 className="font-black text-primary text-lg mb-1">This link has expired</h1>
              <p className="text-muted text-sm mb-6">Reset links work once and only for a short time. Request a new one from the sign-in page.</p>
              <button onClick={() => navigate('/auth', { replace: true })} className="btn-primary w-full justify-center py-3">Back to sign in</button>
            </div>
          ) : (
            <form onSubmit={submit}>
              <h1 className="font-black text-primary text-lg">Choose a new password</h1>
              <p className="text-muted text-sm mt-1 mb-6">For {user.email}</p>
              <div className="mb-4">
                <label className="label">New password</label>
                <input type="password" className="input-field" value={password} onChange={e => setPassword(e.target.value)} minLength={6} required autoComplete="new-password" placeholder="At least 6 characters" />
              </div>
              <div className="mb-6">
                <label className="label">Confirm new password</label>
                <input type="password" className="input-field" value={confirm} onChange={e => setConfirm(e.target.value)} minLength={6} required autoComplete="new-password" />
              </div>
              {error && <div className="mb-4 p-3 rounded-xl text-sm font-medium" style={{ background: 'var(--negative-bg)', border: '1px solid var(--negative)', color: 'var(--negative)' }}>{error}</div>}
              <button type="submit" disabled={saving} className="btn-primary w-full justify-center py-3 text-base">{saving ? 'Saving…' : 'Save new password'}</button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
