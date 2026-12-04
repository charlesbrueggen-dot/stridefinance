// api/chat.js
// AI Coach endpoint. Cost controls live here on the server, not in the
// browser, so they can't be bypassed:
//   - Model, output length and effort are fixed here (Claude Haiku 5.5).
//   - The system prompt is built here from a compact summary (monthly
//     category totals, balances, goals, debts), with every list capped —
//     never raw transaction lists. See src/lib/aiCoach.js.
//   - Only the most recent messages are sent, each capped in length.
//   - Each user gets AI_MONTHLY_MESSAGE_LIMIT messages per calendar month,
//     counted atomically in Supabase (ai_usage + claim_ai_message()). A
//     message that fails is given back.
//
// POST body: { userId, summary, messages: [{ role, content }] }
import Anthropic from '@anthropic-ai/sdk'
import { isUserPro } from './_requirePro.js'
import { verifyCaller, getServiceClient } from './_supabase.js'
import { AI_MONTHLY_MESSAGE_LIMIT, COACH_MODEL, buildCoachSystemPrompt } from '../src/lib/aiCoach.js'

const HISTORY_SENT = 20       // most recent messages sent to the model
const MAX_MESSAGE_CHARS = 4000

const LIMIT_MESSAGE =
  `You've used all ${AI_MONTHLY_MESSAGE_LIMIT} of your AI Coach messages for this month — nice work putting your coach to use! ` +
  'Your messages reset on the 1st. In the meantime, your dashboard, budgets and insights keep updating as usual.'

function cleanMessages(raw) {
  const list = (Array.isArray(raw) ? raw : [])
    .filter(m => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-HISTORY_SENT)
    .map(m => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }))
  while (list.length && list[0].role !== 'user') list.shift()
  return list
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: { message: 'Method not allowed' } })
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: { message: 'ANTHROPIC_API_KEY is not set in environment variables' } })
  }

  const { userId, summary, messages: rawMessages } = req.body || {}
  if (!(await verifyCaller(req, userId))) {
    return res.status(401).json({ error: { message: 'Not authenticated as this user' } })
  }
  if (!(await isUserPro(userId))) {
    return res.status(403).json({ error: { message: 'Pro subscription required' } })
  }

  const messages = cleanMessages(rawMessages)
  if (!messages.length || messages[messages.length - 1].role !== 'user') {
    return res.status(400).json({ error: { message: 'Send at least one message' } })
  }

  // Take one message from this month's allowance before spending anything.
  const supabase = getServiceClient()
  const { data: used, error: claimErr } = await supabase.rpc('claim_ai_message', {
    p_user_id: userId, p_limit: AI_MONTHLY_MESSAGE_LIMIT,
  })
  if (claimErr) {
    console.error('chat: could not check AI usage:', claimErr.message)
    return res.status(500).json({ error: { message: 'Could not check your AI message allowance. Please try again.' } })
  }
  if (used == null) {
    return res.status(429).json({
      limitReached: true,
      error: { message: LIMIT_MESSAGE },
      usage: { used: AI_MONTHLY_MESSAGE_LIMIT, limit: AI_MONTHLY_MESSAGE_LIMIT },
    })
  }
  const giveBack = () => supabase.rpc('release_ai_message', { p_user_id: userId }).then(() => {}, () => {})

  try {
    const client = new Anthropic()
    const response = await client.messages.create({
      model: COACH_MODEL,
      max_tokens: 2048,
      output_config: { effort: 'low' }, // chat doesn't need deep thinking; keeps output tokens down
      system: [{ type: 'text', text: buildCoachSystemPrompt(summary), cache_control: { type: 'ephemeral' } }],
      messages,
    })

    if (response.stop_reason === 'refusal') {
      await giveBack()
      return res.status(200).json({
        reply: "Sorry — I can't help with that one. Try asking me about your spending, savings, goals or debts.",
        usage: { used: used - 1, limit: AI_MONTHLY_MESSAGE_LIMIT },
      })
    }

    const reply = response.content.filter(b => b.type === 'text').map(b => b.text).join('').trim()
      || 'Sorry, I could not generate a response.'
    return res.status(200).json({ reply, usage: { used, limit: AI_MONTHLY_MESSAGE_LIMIT } })
  } catch (err) {
    await giveBack()
    if (err instanceof Anthropic.RateLimitError) {
      return res.status(503).json({ error: { message: 'The coach is busy right now — please try again in a minute.' } })
    }
    if (err instanceof Anthropic.APIError) {
      console.error(`chat: Anthropic API error ${err.status}:`, err.message)
      return res.status(502).json({ error: { message: 'The coach is unavailable right now. Please try again shortly.' } })
    }
    console.error('chat error:', err.message)
    return res.status(500).json({ error: { message: err.message } })
  }
}
