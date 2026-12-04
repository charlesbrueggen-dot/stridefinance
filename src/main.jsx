import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { initSentry, ErrorBoundary } from './lib/sentry'
import './index.css'

initSentry()

// Shown instead of a blank screen if the app crashes. The error is reported to Sentry.
function CrashScreen() {
  return (
    <div className="flex items-center justify-center min-h-screen page-bg p-6">
      <div className="text-center max-w-sm">
        <p className="font-bold text-primary text-lg mb-2">Something went wrong</p>
        <p className="text-sm text-muted mb-4">Reload the page to try again. If it keeps happening, let us know.</p>
        <button onClick={() => window.location.reload()} className="btn-primary justify-center mx-auto">
          Reload
        </button>
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary fallback={<CrashScreen />}>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
