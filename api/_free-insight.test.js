// Proves the cost-control rule in api/free-insight.js: Claude is called at
// most once per user per month, no matter how many times Home loads.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FIXTURE_ROWS } from '../src/lib/recurring.fixtures.js'

// ── Tiny in-memory stand-in for the Supabase service client ────────────────
const db = { free_insights: [], account_transactions: [], expenses: [] }
function query(table) {
  const filters = []
  let op = 'select', payload = null, opts = {}
  const rows = () => db[table].filter(r => filters.every(([k, v]) => r[k] === v))
  const run = () => {
    if (op === 'upsert') {
      const dup = db[table].find(r => r.user_id === payload.user_id && r.month === payload.month)
      if (dup && opts.ignoreDuplicates) return { data: [], error: null }
      const row = { id: String(db[table].length + 1), created_at: new Date().toISOString(), ...payload }
      db[table].push(row)
      return { data: [row], error: null }
    }
    if (op === 'update') { const rs = rows(); rs.forEach(r => Object.assign(r, payload)); return { data: rs, error: null } }
    return { data: rows(), error: null }
  }
  const b = {
    select: () => b,
    eq: (k, v) => { filters.push([k, v]); return b },
    gte: () => b,
    upsert: (p, o) => { op = 'upsert'; payload = p; opts = o; return b },
    update: p => { op = 'update'; payload = p; return b },
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    single: async () => ({ data: run().data[0], error: null }),
    then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
  }
  return b
}

vi.mock('./_supabase.js', () => ({
  getServiceClient: () => ({ from: query }),
  verifyCaller: async (_req, id) => id === 'user-1',
}))
vi.mock('./_requirePro.js', () => ({ isUserPro: async () => false }))
const create = vi.fn(async () => ({
  stop_reason: 'end_turn',
  content: [{ type: 'text', text: 'You pay about $241 a month for 6 recurring charges. Stride Pro tracks them for you.' }],
}))
vi.mock('@anthropic-ai/sdk', () => {
  class Anthropic { constructor() { this.beta = { messages: { create } } } }
  Anthropic.APIError = class extends Error {}
  return { default: Anthropic }
})

const { default: handler } = await import('./free-insight.js')

function call(userId = 'user-1') {
  return new Promise(resolve => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this }, json(body) { resolve({ status: this.statusCode, body }) } }
    handler({ method: 'POST', body: { userId }, headers: { authorization: 'Bearer t' } }, res)
  })
}

describe('api/free-insight cost control', () => {
  beforeEach(() => {
    db.free_insights = []
    db.account_transactions = FIXTURE_ROWS.map(r => ({ ...r, user_id: 'user-1' }))
    db.expenses = []
    create.mockClear()
    process.env.ANTHROPIC_API_KEY = 'test-key'
  })

  it('calls Claude once, then serves the saved insight', async () => {
    const first = await call()
    expect(first.body).toMatchObject({ source: 'ai', kind: 'subscriptions' })
    const second = await call()
    const third = await call()
    expect(second.body.insight).toBe(first.body.insight)
    expect(third.body.insight).toBe(first.body.insight)
    expect(create).toHaveBeenCalledTimes(1)
    expect(db.free_insights).toHaveLength(1)
  })

  it('two simultaneous loads still make only one Claude call', async () => {
    await Promise.all([call(), call()])
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('saves the template sentence if Claude fails, and does not retry', async () => {
    create.mockRejectedValueOnce(new Error('boom'))
    const first = await call()
    expect(first.body.source).toBe('template')
    expect(first.body.insight).toMatch(/recurring charges/)
    await call()
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('returns empty (and saves nothing) when there is no data', async () => {
    db.account_transactions = []
    const r = await call()
    expect(r.body).toEqual({ empty: true })
    expect(db.free_insights).toHaveLength(0)
    expect(create).not.toHaveBeenCalled()
  })

  it('rejects callers who are not signed in as that user', async () => {
    const r = await call('someone-else')
    expect(r.status).toBe(401)
    expect(create).not.toHaveBeenCalled()
  })
})
