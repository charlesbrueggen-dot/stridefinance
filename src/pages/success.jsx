import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PartyPopper, AlertTriangle, ArrowRight } from 'lucide-react'
import { useAuth } from '../App'
import { authHeader } from '../lib/supabase'

export default function Success() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [status, setStatus] = useState('verifying')
  const [errorDetail, setErrorDetail] = useState('')

  useEffect(() => {
    if (!user) return

    const sessionId = new URLSearchParams(window.location.search).get('session_id')
    if (!sessionId) {
      setErrorDetail('No session_id in URL')
      setStatus('error')
      return
    }

    ;(async () => {
      try {
        const r = await fetch('/api/verify-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
          body: JSON.stringify({ sessionId }),
        })
        const data = await r.json()
        if (data.success) setStatus('success')
        else { setErrorDetail(data.error); setStatus('error') }
      } catch (err) {
        setErrorDetail(err.message); setStatus('error')
      }
    })()
  }, [user])

  return (
    <div className="flex flex-col items-center justify-center min-h-screen text-center px-6 page-bg page-enter">
      {status === 'verifying' && (
        <>
          <div className="w-10 h-10 border-4 border-t-transparent rounded-full animate-spin mb-6"
            style={{ borderColor: '#10b981', borderTopColor: 'transparent' }} />
          <h1 className="text-xl font-black text-primary">Activating your Pro account…</h1>
          <p className="text-muted text-sm mt-2">Just a moment</p>
        </>
      )}
      {status === 'success' && (
        <>
          <div className="flex justify-center mb-4 text-primary"><PartyPopper size={52} /></div>
          <h1 className="text-2xl font-black text-primary mb-2">Welcome to Pro</h1>
          <p className="text-muted text-sm mb-8">Coach and the rest of Pro are ready to use.</p>
          <button onClick={() => navigate('/coach')} className="btn-primary px-8">
            Open AI Coach <ArrowRight size={16} />
          </button>
        </>
      )}
      {status === 'error' && (
        <>
          <div className="flex justify-center mb-4" style={{ color: 'var(--negative-strong)' }}><AlertTriangle size={52} /></div>
          <h1 className="text-xl font-black text-primary mb-2">We couldn't turn on Pro yet</h1>
          <p className="text-muted text-sm mb-2">Your payment went through. Contact support and we'll turn on Pro for you.</p>
          {errorDetail && (
            <p className="text-xs font-mono mb-6 px-4 py-2 rounded-lg"
              style={{ background: 'var(--negative-bg)', color: 'var(--negative)', border: '1px solid var(--negative)' }}>
              {errorDetail}
            </p>
          )}
          <button onClick={() => navigate('/')} className="btn-primary px-8">Go Home</button>
        </>
      )}
    </div>
  )
}
