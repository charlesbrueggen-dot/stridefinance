import { useState } from 'react'
import { supabase } from '../lib/supabase'

// Sign in / create account / forgot password. Colors come from theme variables, so the
// page follows both the new look and the "Classic blue" look (see src/index.css).
export default function Auth() {
  const [mode, setMode] = useState('login') // 'login' | 'signup' | 'forgot'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [needsConfirmation, setNeedsConfirmation] = useState(false)
  const [resending, setResending] = useState(false)
  const dark = document.documentElement.classList.contains('dark')

  const switchMode = newMode => {
    setMode(newMode)
    setError('')
    setMessage('')
    setNeedsConfirmation(false)
  }

  const handleSubmit = async e => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')
    setNeedsConfirmation(false)

    if (mode === 'forgot') {
      // Supabase emails a one-time link that opens /reset-password with a recovery
      // session, where the user picks a new password (src/pages/ResetPassword.jsx).
      // The success message is the same whether or not the email has an account, so
      // this form can't be used to find out who uses Stride.
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (error && /rate|limit|seconds/i.test(error.message)) setError('Too many attempts. Wait a minute, then try again.')
      else if (error) setError(error.message)
      else setMessage(`If an account exists for ${email}, a reset link is on its way. Check your inbox (and spam folder).`)
      setLoading(false)
      return
    }

    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        setError(error.message)
        if (error.message.toLowerCase().includes('confirm')) setNeedsConfirmation(true)
      }
    } else {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      })
      if (error) setError(error.message)
      else {
        setMessage('Check your email for a confirmation link.')
        setNeedsConfirmation(true)
      }
    }
    setLoading(false)
  }

  const handleResend = async () => {
    setResending(true)
    setError('')
    setMessage('')
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) setError(error.message)
    else setMessage('We sent the confirmation email again. Check your inbox.')
    setResending(false)
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 auth-bg">
      <div className="w-full max-w-md page-enter">
        <div className="text-center mb-8">
          <img src={dark ? '/logo-dark.png' : '/logo.png'} alt="Stride" className="w-24 h-24 object-contain mx-auto mb-4" />
          <h1 className="text-4xl font-black text-primary tracking-tight">Stride</h1>
          <p className="text-muted mt-2 text-sm font-medium">Money, made clear.</p>
        </div>

        <div className="card p-8" style={{ borderRadius: 24 }}>
          {mode === 'forgot' ? (
            <div className="mb-6">
              <p className="font-black text-primary text-lg">Reset your password</p>
              <p className="text-muted text-sm mt-1">Enter the email you signed up with and we'll send you a link to choose a new password.</p>
            </div>
          ) : (
            <div className="flex rounded-xl p-1 mb-7" style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)' }}>
              {[['login', 'Sign In'], ['signup', 'Create Account']].map(([m, label]) => (
                <button key={m} type="button" onClick={() => switchMode(m)}
                  className="flex-1 py-2.5 rounded-lg text-sm font-bold transition-all"
                  style={mode === m
                    ? { background: 'var(--card-bg-solid)', color: 'var(--text-primary)', boxShadow: '0 1px 3px var(--shadow-color)' }
                    : { background: 'transparent', color: 'var(--text-muted)' }}>
                  {label}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="mb-4">
              <label className="label">Email</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" required className="input-field" autoComplete="email" />
            </div>

            {mode !== 'forgot' && (
              <div className="mb-6">
                <div className="flex items-center justify-between">
                  <label className="label">Password</label>
                  {mode === 'login' && (
                    <button type="button" onClick={() => switchMode('forgot')} className="text-xs font-semibold mb-1.5 text-muted hover:text-primary underline-offset-2 hover:underline">
                      Forgot password?
                    </button>
                  )}
                </div>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" required minLength={6} className="input-field"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
              </div>
            )}

            {error && <div className="mb-4 p-3 rounded-xl text-sm font-medium" style={{ background: 'var(--negative-bg)', border: '1px solid var(--negative)', color: 'var(--negative)' }}>{error}</div>}
            {message && <div className="mb-4 p-3 rounded-xl text-sm font-medium" style={{ background: 'var(--positive-bg)', border: '1px solid var(--positive)', color: 'var(--positive)' }}>{message}</div>}

            {needsConfirmation && (
              <button type="button" onClick={handleResend} disabled={resending || !email}
                className="mb-4 w-full text-center text-sm font-semibold underline text-primary">
                {resending ? 'Resending...' : 'Resend confirmation email'}
              </button>
            )}

            <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-3 text-base">
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : mode === 'forgot' ? 'Send reset link' : 'Create Account'}
            </button>

            {mode === 'forgot' && (
              <button type="button" onClick={() => switchMode('login')} className="mt-4 w-full text-center text-sm font-semibold text-muted hover:text-primary">
                ← Back to sign in
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  )
}
