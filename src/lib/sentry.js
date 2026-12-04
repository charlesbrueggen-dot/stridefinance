import * as Sentry from '@sentry/react'

// Error reporting. The DSN only lets the app send errors to Sentry; it is
// meant to be public and is not a secret key.
const DSN = 'https://b21d5bc5ccae49a48e2094a2c1349aeb@o4512540844163072.ingest.us.sentry.io/4512540849799168'

// Strip anything after "?" or "#" so tokens or emails in links never reach Sentry.
function cleanUrl(url) {
  return typeof url === 'string' ? url.split(/[?#]/)[0] : url
}

export function initSentry() {
  // Only report from the real site, not while developing locally.
  if (!import.meta.env.PROD) return

  Sentry.init({
    dsn: DSN,
    environment: import.meta.env.MODE,
    // Errors only: no session replay or performance tracing, so no screen
    // contents or finance data are recorded.
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend(event) {
      if (event.request) {
        event.request.url = cleanUrl(event.request.url)
        delete event.request.cookies
        delete event.request.headers
        delete event.request.query_string
      }
      return event
    },
    beforeBreadcrumb(crumb) {
      // Drop console logs; they could include account data.
      if (crumb.category === 'console') return null
      if (crumb.data?.url) crumb.data.url = cleanUrl(crumb.data.url)
      if (crumb.data?.to) crumb.data.to = cleanUrl(crumb.data.to)
      if (crumb.data?.from) crumb.data.from = cleanUrl(crumb.data.from)
      return crumb
    },
  })
}

// Tag errors with the signed-in user's id only (never email or name).
export function setSentryUser(id) {
  Sentry.setUser(id ? { id } : null)
}

export const ErrorBoundary = Sentry.ErrorBoundary
