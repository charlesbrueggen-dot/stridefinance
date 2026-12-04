// Proves the rules in api/weekly-recap.js: only the cron (with the secret)
// sends to everyone, people who turned it off or have no recent data are
// skipped, nobody gets two in one week, unsubscribe links can't be forged,
// and test emails go only to the signed-in user, rate-limited.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const db = { user_preferences: [], account_transactions: [], expenses: [], tracked_subscriptions: [] }
const users = []
function query(table) {
  const filters = []
  let op = 'select', payload = null
  const rows = () => db[table].filter(r => filters.every(([k, v]) => r[k] === v))
  const run = () => {
    if (op === 'upsert') {
      const existing = db[table].find(r => r.user_id === payload.user_id)
      if (existing) Object.assign(existing, payload); else db[table].push({ ...payload })
      return { data: null, error: null }
    }
    return { data: rows(), error: null }
  }
  const b = {
    select: () => b,
    eq: (k, v) => { filters.push([k, v]); return b },
    gte: () => b,
    upsert: p => { op = 'upsert'; payload = p; return b },
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
  }
  return b
}
const auth = {
  admin: {
    listUsers: async ({ page }) => ({ data: { users: page === 1 ? users : [] }, error: null }),
    getUserById: async id => ({ data: { user: users.find(u => u.id === id) || null }, error: null }),
  },
}
vi.mock('./_supabase.js', () => ({
  getServiceClient: () => ({ from: query, auth }),
  verifyCaller: async (req, id) => req.headers.authorization === `Bearer token-${id}`,
}))

const sent = []
globalThis.fetch = vi.fn(async (_url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, text: async () => '' } })

const { default: handler, unsubscribeToken } = await import('./weekly-recap.js')

function call(req) {
  return new Promise(resolve => {
    const res = {
      statusCode: 200, headers: {},
      status(c) { this.statusCode = c; return this },
      setHeader(k, v) { this.headers[k] = v; return this },
      json(body) { resolve({ status: this.statusCode, body }) },
      send(body) { resolve({ status: this.statusCode, body }) },
      end() { resolve({ status: this.statusCode }) },
    }
    handler({ headers: {}, query: {}, body: {}, ...req }, res)
  })
}
const cron = (secret = 'cron-secret') => call({ method: 'GET', headers: { authorization: `Bearer ${secret}` } })
const recent = () => new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10)

describe('api/weekly-recap', () => {
  beforeEach(() => {
    Object.assign(process.env, { RESEND_API_KEY: 're_test', RECAP_FROM_EMAIL: 'Stride <r@x.test>', CRON_SECRET: 'cron-secret', NEXT_PUBLIC_URL: 'https://app.test' })
    users.length = 0
    users.push(
      { id: 'a', email: 'a@x.test', email_confirmed_at: '2026-01-01' },  // has data → gets one
      { id: 'b', email: 'b@x.test', email_confirmed_at: '2026-01-01' },  // turned off
      { id: 'c', email: 'c@x.test', email_confirmed_at: '2026-01-01' },  // no recent data
      { id: 'd', email: 'd@x.test', email_confirmed_at: null },          // unconfirmed email
    )
    db.user_preferences = [{ user_id: 'b', weekly_email_enabled: false }]
    db.account_transactions = ['a', 'b', 'd'].map(u => ({ user_id: u, kind: 'expense', amount: 20, date: recent(), description: 'Cafe' }))
    db.expenses = []
    db.tracked_subscriptions = []
    sent.length = 0
  })

  it('refuses a cron call without the secret', async () => {
    expect((await cron('wrong')).status).toBe(401)
    expect(sent).toHaveLength(0)
  })

  it('sends only to opted-in, confirmed users with recent data', async () => {
    const r = await cron()
    expect(r.body).toMatchObject({ sent: 1, skippedOff: 1, skippedNoData: 1 })
    expect(sent.map(e => e.to[0])).toEqual(['a@x.test'])
    expect(sent[0].headers['List-Unsubscribe']).toContain(`u=a&t=${unsubscribeToken('a')}`)
  })

  it('never sends the same person two recaps in one week', async () => {
    await cron()
    const again = await cron()
    expect(again.body).toMatchObject({ sent: 0, skippedRecent: 1 })
    expect(sent).toHaveLength(1)
  })

  it('unsubscribes with a valid link and rejects a forged one', async () => {
    const bad = await call({ method: 'GET', query: { action: 'unsubscribe', u: 'a', t: 'forged' } })
    expect(bad.status).toBe(400)
    // Opening the link (or a scanner opening it) only shows a confirm button.
    const view = await call({ method: 'GET', query: { action: 'unsubscribe', u: 'a', t: unsubscribeToken('a') } })
    expect(view.body).toContain('method="POST"')
    expect(db.user_preferences.find(p => p.user_id === 'a')).toBeUndefined()
    const ok = await call({ method: 'POST', query: { action: 'unsubscribe', u: 'a', t: unsubscribeToken('a') } })
    expect(ok.status).toBe(200)
    expect(db.user_preferences.find(p => p.user_id === 'a').weekly_email_enabled).toBe(false)
    expect((await cron()).body.sent).toBe(0)
  })

  it('sends a test email only to the signed-in user, and rate-limits it', async () => {
    expect((await call({ method: 'POST', body: { userId: 'a', action: 'test' }, headers: { authorization: 'Bearer token-c' } })).status).toBe(401)
    const ok = await call({ method: 'POST', body: { userId: 'c', action: 'test' }, headers: { authorization: 'Bearer token-c' } })
    expect(ok.body).toEqual({ ok: true, sentTo: 'c@x.test' })
    expect(sent[0].subject.startsWith('[Test]')).toBe(true)
    const tooSoon = await call({ method: 'POST', body: { userId: 'c', action: 'test' }, headers: { authorization: 'Bearer token-c' } })
    expect(tooSoon.status).toBe(429)
  })

  it('reports whether email is set up, without sending anything', async () => {
    expect((await call({ method: 'GET', query: { action: 'status' } })).body).toEqual({ ready: true })
    delete process.env.CRON_SECRET
    expect((await call({ method: 'GET', query: { action: 'status' } })).body).toEqual({ ready: false })
    expect(sent).toHaveLength(0)
  })

  it('explains clearly when email is not set up yet', async () => {
    delete process.env.RESEND_API_KEY
    const r = await call({ method: 'POST', body: { userId: 'c', action: 'test' }, headers: { authorization: 'Bearer token-c' } })
    expect(r.status).toBe(503)
    expect(r.body.error).toContain('RESEND_API_KEY')
  })
})
