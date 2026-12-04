// src/lib/weeklyRecap.js
// Phase 8: the weekly recap email's numbers and HTML. Pure JS (no Supabase,
// no Resend) so it can be tested; api/weekly-recap.js loads the data and
// sends it.
import { localToday } from './recurring.js'
import { buildUpcomingCharges } from './upcomingCharges.js'
import { computeStrideSavings } from './savings.js'
import { tidyName } from './freeInsight.js'

const round2 = n => Math.round(n * 100) / 100
const money = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n || 0)
const shortDate = s => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const weekday = s => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return localToday(d)
}

const isSpend = r => (r.kind ?? 'expense') === 'expense' && !!r.date
const spendIn = (rows, start, end) => rows.filter(r => isSpend(r) && r.date.slice(0, 10) >= start && r.date.slice(0, 10) <= end)
const sum = rows => round2(rows.reduce((s, r) => s + (Math.abs(Number(r.amount)) || 0), 0))

// The recap covers the 7 days ending yesterday (sent Sunday morning, so
// last Sunday → Saturday), compared with the 7 days before that.
export function buildWeeklyRecap({ rows = [], tracked = [], today = localToday() } = {}) {
  const weekEnd = addDays(today, -1)
  const weekStart = addDays(today, -7)
  const prevEnd = addDays(today, -8)
  const prevStart = addDays(today, -14)

  const week = spendIn(rows, weekStart, weekEnd)
  const spent = sum(week)
  const prevSpent = sum(spendIn(rows, prevStart, prevEnd))

  const byCat = {}
  for (const r of week) {
    const cat = r.subcategory || r.category || 'Other'
    byCat[cat] = (byCat[cat] || 0) + (Math.abs(Number(r.amount)) || 0)
  }
  const topCategories = Object.entries(byCat)
    .map(([name, amount]) => ({ name, amount: round2(amount) }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3)

  const upcoming = buildUpcomingCharges({ rows, tracked, today, days: 7 })
  const savings = computeStrideSavings({ tracked, rows, today })

  return {
    weekStart, weekEnd,
    spent, prevSpent,
    change: prevSpent > 0 ? round2(spent - prevSpent) : null,
    transactions: week.length,
    topCategories,
    upcoming: upcoming.slice(0, 6),
    upcomingTotal: round2(upcoming.reduce((s, c) => s + c.amount, 0)),
    savingsTotal: savings.total,
    // Only email people with something recent to report.
    hasData: spendIn(rows, addDays(today, -30), weekEnd).length > 0,
  }
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// Returns { subject, html, text } for one user's recap.
export function renderRecapEmail(recap, { appUrl, unsubscribeUrl, settingsUrl, isTest = false }) {
  const range = `${shortDate(recap.weekStart)} – ${shortDate(recap.weekEnd)}`
  const subject = `${isTest ? '[Test] ' : ''}Your Stride week: ${money(recap.spent)} spent (${range})`

  let changeLine = ''
  if (recap.change !== null) {
    const pct = recap.prevSpent > 0 ? Math.round(Math.abs(recap.change) / recap.prevSpent * 100) : 0
    // A tiny previous week makes percentages silly ("3629% higher"), so only
    // show one when it's meaningful.
    const pctText = recap.prevSpent >= 50 && pct > 0 && pct <= 200 ? ` (${pct}% ${recap.change <= 0 ? 'lower' : 'higher'})` : ''
    changeLine = recap.change <= 0
      ? `${money(Math.abs(recap.change))} less than the week before${pctText}. Nice.`
      : `${money(recap.change)} more than the week before${pctText}.`
  }

  const rowsHtml = (items, render) => items.map(render).join('')
  const td = 'padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;color:#111827;'
  const tdR = td + 'text-align:right;font-weight:700;white-space:nowrap;'

  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f3f6fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f6fa;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:24px;border:1px solid #e5e7eb;">
<tr><td>
  <p style="margin:0 0 4px;font-size:13px;color:#6b7280;">Your weekly recap · ${esc(range)}</p>
  ${isTest ? '<p style="margin:0 0 8px;font-size:12px;color:#b45309;font-weight:700;">This is a test email you asked for from Settings.</p>' : ''}
  <h1 style="margin:0 0 6px;font-size:24px;color:#111827;">You spent ${esc(money(recap.spent))} last week</h1>
  ${changeLine ? `<p style="margin:0 0 18px;font-size:14px;color:#374151;">${esc(changeLine)}</p>` : '<div style="height:12px"></div>'}

  ${recap.transactions === 0 ? `<p style="margin:0 0 18px;font-size:14px;color:#374151;">No spending recorded for this week yet. Import your latest transactions to keep your recap accurate.</p>` : ''}

  ${recap.topCategories.length ? `
  <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:.04em;">Where it went</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:18px;">
    ${rowsHtml(recap.topCategories, c => `<tr><td style="${td}">${esc(c.name)}</td><td style="${tdR}">${esc(money(c.amount))}</td></tr>`)}
  </table>` : ''}

  ${recap.upcoming.length ? `
  <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:.04em;">Coming up this week · ${esc(money(recap.upcomingTotal))}</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:18px;">
    ${rowsHtml(recap.upcoming, c => `<tr><td style="${td}">${esc(tidyName(c.name))}<br><span style="font-size:12px;color:#6b7280;">${esc(weekday(c.date))}</span></td><td style="${tdR}">${esc(money(c.amount))}</td></tr>`)}
  </table>` : ''}

  ${recap.savingsTotal > 0 ? `
  <p style="margin:0 0 18px;padding:12px 14px;background:#ecfdf5;border-radius:12px;font-size:14px;color:#065f46;">
    <strong>Stride has helped you save ${esc(money(recap.savingsTotal))}</strong> from subscriptions you cancelled.
  </p>` : ''}

  <p style="margin:0 0 8px;"><a href="${esc(appUrl)}" style="display:inline-block;background:#1f6fb2;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 18px;border-radius:10px;">Open Stride</a></p>
</td></tr></table>
<p style="max-width:520px;margin:14px auto 0;font-size:12px;color:#6b7280;line-height:1.5;">
  You're getting this because weekly recaps are on in Stride.
  <a href="${esc(unsubscribeUrl)}" style="color:#6b7280;">Unsubscribe</a> ·
  <a href="${esc(settingsUrl)}" style="color:#6b7280;">Email settings</a>
</p>
</td></tr></table></body></html>`

  const text = [
    `Your weekly recap (${range})`,
    isTest ? 'This is a test email you asked for from Settings.' : '',
    '',
    `You spent ${money(recap.spent)} last week.`,
    changeLine,
    recap.topCategories.length ? '\nWhere it went:\n' + recap.topCategories.map(c => `  ${c.name}: ${money(c.amount)}`).join('\n') : '',
    recap.upcoming.length ? `\nComing up this week (${money(recap.upcomingTotal)}):\n` + recap.upcoming.map(c => `  ${weekday(c.date)}: ${tidyName(c.name)} ${money(c.amount)}`).join('\n') : '',
    recap.savingsTotal > 0 ? `\nStride has helped you save ${money(recap.savingsTotal)} from subscriptions you cancelled.` : '',
    '',
    `Open Stride: ${appUrl}`,
    `Unsubscribe: ${unsubscribeUrl}`,
  ].filter(l => l !== '').join('\n')

  return { subject, html, text }
}
