// src/lib/importReminder.js
// Rules for the free-user "your last import was N days ago" banner (Phase 5).
const DAY = 24 * 60 * 60 * 1000
export const REMIND_AFTER_DAYS = 7  // show once the last import is older than this
export const SNOOZE_DAYS = 3        // hidden this long after the user dismisses it

// Whole calendar days between a timestamp and now (local time).
export function daysSince(iso, now = new Date()) {
  if (!iso) return null
  const then = new Date(iso)
  if (Number.isNaN(then.getTime())) return null
  const a = new Date(then.getFullYear(), then.getMonth(), then.getDate())
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((b - a) / DAY)
}

// lastImportAt: ISO string or null (never imported → no banner; the free
// insight card already invites first-time importers).
// dismissedAt: ISO string or null.
export function shouldShowImportReminder({ lastImportAt, dismissedAt, now = new Date() }) {
  const days = daysSince(lastImportAt, now)
  if (days === null || days <= REMIND_AFTER_DAYS) return false
  if (dismissedAt) {
    const since = now - new Date(dismissedAt)
    if (since >= 0 && since < SNOOZE_DAYS * DAY) return false
  }
  return true
}

// "23 days ago", "1 day ago"
export const daysAgoLabel = d => `${d} day${d === 1 ? '' : 's'} ago`
