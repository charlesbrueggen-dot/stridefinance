import { useNavigate } from 'react-router-dom'
import { Frown } from 'lucide-react'

export default function Cancel() {
  const navigate = useNavigate()

  return (
    <div className="flex flex-col items-center justify-center min-h-screen text-center px-6 page-bg page-enter">
      <div className="flex justify-center mb-4 text-muted"><Frown size={52} /></div>
      <h2 className="text-xl font-black text-primary mb-2">Payment cancelled</h2>
      <p className="text-muted text-sm mb-8">You haven't been charged. You can upgrade whenever you like.</p>
      <button onClick={() => navigate('/')} className="btn-primary px-8">
        Back to Stride
      </button>
    </div>
  )
}
