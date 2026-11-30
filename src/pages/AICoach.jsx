// src/pages/AICoach.jsx
// Stride Coach — AI chat about the user's own finances. Conversations are saved
// (coach_conversations + coach_messages) and listed in a history panel, Claude-style:
// start a new chat, reopen an old one, rename or delete it. On phones the history
// opens as a slide-over panel.
import { useState, useEffect, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Bot, ArrowUp, Plus, MessageSquare, PanelLeft, Pencil, Trash2, Check, X, Search } from 'lucide-react'
import ProGate from '../components/ProGate'
import { PageSkeleton } from '../components/ui'
import { useAuth } from '../App'
import { supabase, authHeader } from '../lib/supabase'
import { fmtCurrency as fmt } from '../lib/format'
import { useTransactions } from '../hooks/useTransactions'
import { bucketMonthlyTotals, computeSavingsRate } from '../lib/savingsRate'
import { useDarkMode } from '../hooks/useDarkMode'
import { useIsPro } from '../hooks/useIsPro'
import { DEBT_KINDS, minPaymentOf } from '../lib/debtPayoff'

const SAVINGS_RATE_MONTHS = 6
const MODEL = 'claude-haiku-4-5-20251001'
const HISTORY_SENT = 30 // most recent messages sent to the model per request

const SYSTEM_PROMPT = (d) => `You are Stride Coach, a sharp and supportive personal finance coach built into the Stride Finance app. You have a warm but direct style — you don't sugarcoat, but you're always encouraging.

Today is ${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}.

Here is the user's current financial data from their Stride dashboard:

INCOME:
- Total Income: ${fmt(d.totalIncome)}
- Sources: ${d.income.slice(0, 25).map(i => `${i.source}: ${fmt(i.amount)} (${i.frequency || 'one-time'})`).join(', ') || 'None yet'}

EXPENSES:
- Total Expenses: ${fmt(d.totalExpenses)}
- This Month: ${fmt(d.monthExpenses)}
- By Category: ${d.expensesByCategory.map(([cat, amt]) => `${cat}: ${fmt(amt)}`).join(', ') || 'None yet'}
- This month's top spending: ${d.monthTop.map(([cat, amt]) => `${cat}: ${fmt(amt)}`).join(', ') || 'None yet'}

SAVINGS RATE (avg. over the last ${SAVINGS_RATE_MONTHS} months): ${d.savingsRate}%
SURPLUS/DEFICIT: ${d.surplus >= 0 ? '+' : ''}${fmt(d.surplus)}

GOALS: ${d.goals.map(g => `${g.title || g.name} (target: ${fmt(g.target_amount)}, saved: ${fmt(g.current_amount)}${g.target_date ? `, by ${g.target_date}` : ''})`).join(', ') || 'No goals set yet'}

DEBTS: ${d.debts.map(x => `${x.name} — ${DEBT_KINDS[x.kind]?.label || x.kind}, balance ${fmt(x.balance)}, ${x.apr}% APR, minimum ${fmt(minPaymentOf(x))}/mo`).join('; ') || 'None recorded'}

PERSONAL IOUs: ${d.loans.length} active (money lent to or borrowed from people)

Guidelines:
- Reference their ACTUAL numbers when giving advice — be specific, not generic
- Keep responses concise (2-4 short paragraphs max unless they ask for detail)
- Use plain language, no jargon
- If they haven't entered much data yet, encourage them to add it so you can give better advice
- You can suggest they navigate to specific pages in the app (Income, Expenses, Goals & Budgets, Loans & Debts, Retirement, etc.)
- Never make up financial data — only use what's provided above
- Format numbers in USD when referencing amounts
- You are not a licensed financial advisor; for big decisions (investments, taxes, legal) suggest checking with a professional`

const WELCOME = "Hey! I'm your Stride Coach 👋 I've pulled up your financial data and I'm ready to help. Ask me anything — analyzing your spending, planning for a goal, paying down debt, or figuring out how to save more. What's on your mind?"

const STARTERS = [
  "How's my savings rate looking?",
  'Where am I overspending?',
  'Which debt should I pay off first?',
  'Help me reach my goals faster',
]

const titleFrom = text => {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > 60 ? t.slice(0, 57).trimEnd() + '…' : t
}

// Groups conversations like Claude's sidebar: Today, Yesterday, Previous 7 days, …
function groupConversations(list) {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const day = 86400000
  const groups = [['Today', []], ['Yesterday', []], ['Previous 7 days', []], ['Previous 30 days', []], ['Older', []]]
  list.forEach(c => {
    const t = new Date(c.updated_at)
    const idx = t >= startOfToday ? 0 : t >= startOfToday - day ? 1 : t >= startOfToday - 7 * day ? 2 : t >= startOfToday - 30 * day ? 3 : 4
    groups[idx][1].push(c)
  })
  return groups.filter(([, items]) => items.length)
}

// Tiny formatter for the coach's replies: **bold**, and "- " / "1. " list lines.
function RichText({ text }) {
  const inline = s => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <b key={i}>{part.slice(2, -2)}</b> : part)
  return (
    <>
      {text.split('\n').map((line, i) => {
        const bullet = line.match(/^\s*[-•*]\s+(.*)/)
        const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)/)
        if (bullet) return <div key={i} className="flex gap-2 pl-1"><span>•</span><span>{inline(bullet[1])}</span></div>
        if (numbered) return <div key={i} className="flex gap-2 pl-1"><span>{numbered[1]}.</span><span>{inline(numbered[2])}</span></div>
        const h = line.match(/^#{1,4}\s+(.*)/)
        if (h) return <div key={i} className="font-bold mt-1">{inline(h[1])}</div>
        return line.trim() ? <div key={i}>{inline(line)}</div> : <div key={i} className="h-2" />
      })}
    </>
  )
}

export default function AICoach() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { isPro, proLoading } = useIsPro(user.id)
  const dark = useDarkMode()
  const { expenseTxns, incomeTxns } = useTransactions()

  const [conversations, setConversations] = useState([])
  const [convLoading, setConvLoading] = useState(true)
  const [activeId, setActiveId] = useState(null)
  const [messages, setMessages] = useState([])
  const [msgLoading, setMsgLoading] = useState(false)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [financialData, setFinancialData] = useState(null)
  const [dataLoading, setDataLoading] = useState(true)
  const [historyOpen, setHistoryOpen] = useState(false)  // mobile drawer
  const [search, setSearch] = useState('')
  const [renamingId, setRenamingId] = useState(null)
  const [renameText, setRenameText] = useState('')
  const [deletingId, setDeletingId] = useState(null)
  const bottomRef = useRef(null)
  const inputRef = useRef(null)
  // Mirrors activeId synchronously, so the ?c= URL effect below never reloads the chat
  // that a send just created (which would wipe the in-flight message).
  const activeIdRef = useRef(null)
  const selectChat = id => { activeIdRef.current = id; setActiveId(id) }

  // Deep link from Dashboard insight cards: /coach?ask=<prompt> prefills a new chat
  useEffect(() => {
    const ask = params.get('ask')
    if (ask) { setInput(ask); setTimeout(() => inputRef.current?.focus(), 100) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (isPro) localStorage.setItem(`stride-visited-coach-${user.id}`, '1')
  }, [isPro, user.id])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, sending])

  // ── Conversation list ────────────────────────────────────────────────────
  const loadConversations = async () => {
    const { data } = await supabase.from('coach_conversations').select('*')
      .eq('user_id', user.id).order('updated_at', { ascending: false }).limit(200)
    setConversations(data || [])
    setConvLoading(false)
  }
  useEffect(() => { loadConversations() }, [user.id])

  // Open ?c=<id> if present
  useEffect(() => {
    const c = params.get('c')
    if (c && c !== activeIdRef.current) openConversation(c)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  const openConversation = async id => {
    selectChat(id)
    setHistoryOpen(false)
    setMsgLoading(true)
    const { data } = await supabase.from('coach_messages').select('role, content, created_at')
      .eq('conversation_id', id).order('created_at', { ascending: true })
    setMessages(data || [])
    setMsgLoading(false)
    if (params.get('c') !== id) navigate(`/coach?c=${id}`, { replace: true })
  }

  const newChat = () => {
    selectChat(null)
    setMessages([])
    setInput('')
    setHistoryOpen(false)
    navigate('/coach', { replace: true })
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const renameConversation = async (id, title) => {
    const t = title.trim()
    setRenamingId(null)
    if (!t) return
    setConversations(cs => cs.map(c => (c.id === id ? { ...c, title: t } : c)))
    await supabase.from('coach_conversations').update({ title: t }).eq('id', id).eq('user_id', user.id)
  }

  const deleteConversation = async id => {
    setDeletingId(null)
    setConversations(cs => cs.filter(c => c.id !== id))
    if (id === activeId) newChat()
    await supabase.from('coach_conversations').delete().eq('id', id).eq('user_id', user.id)
  }

  // ── Financial snapshot for the system prompt ────────────────────────────
  useEffect(() => {
    const loadData = async () => {
      const [{ data: income }, { data: expenses }, { data: goals }, { data: loans }, { data: debts }] = await Promise.all([
        supabase.from('income').select('*').eq('user_id', user.id),
        supabase.from('expenses').select('*').eq('user_id', user.id),
        supabase.from('goals').select('*').eq('user_id', user.id),
        supabase.from('loans').select('*').eq('user_id', user.id).eq('settled', false),
        supabase.from('debts').select('*').eq('user_id', user.id).eq('paid_off', false),
      ])

      const allIncome = [
        ...(income || []),
        ...incomeTxns.map(t => ({ id: t.id, amount: t.amount, date: t.date, source: t.source || t.description || 'Account' })),
      ]
      const allExpenses = [
        ...(expenses || []),
        ...expenseTxns.map(t => ({ id: t.id, amount: t.amount, date: t.date, category: t.category || 'Wants', subcategory: t.subcategory })),
      ]

      const totalIncome = allIncome.reduce((s, i) => s + parseFloat(i.amount), 0)
      const totalExpenses = allExpenses.reduce((s, e) => s + parseFloat(e.amount), 0)
      const thisMonth = new Date().toISOString().slice(0, 7)
      const monthRows = allExpenses.filter(e => e.date?.slice(0, 7) === thisMonth)
      const monthExpenses = monthRows.reduce((s, e) => s + parseFloat(e.amount), 0)

      const catMap = {}
      allExpenses.forEach(e => { catMap[e.category] = (catMap[e.category] || 0) + parseFloat(e.amount) })
      const monthMap = {}
      monthRows.forEach(e => { const k = e.subcategory || e.category; monthMap[k] = (monthMap[k] || 0) + parseFloat(e.amount) })

      const monthlyTotals = bucketMonthlyTotals(allIncome, allExpenses, SAVINGS_RATE_MONTHS)
      const { rate: savingsRate } = computeSavingsRate(monthlyTotals)

      setFinancialData({
        income: allIncome, goals: goals || [], loans: loans || [], debts: debts || [],
        totalIncome, totalExpenses, monthExpenses, savingsRate, surplus: totalIncome - totalExpenses,
        expensesByCategory: Object.entries(catMap).sort((a, b) => b[1] - a[1]),
        monthTop: Object.entries(monthMap).sort((a, b) => b[1] - a[1]).slice(0, 6),
      })
      setDataLoading(false)
    }
    loadData()
  }, [user.id, incomeTxns, expenseTxns])

  // ── Send ─────────────────────────────────────────────────────────────────
  const sendMessage = async (preset) => {
    const text = (preset ?? input).trim()
    if (!text || sending || !financialData) return

    const userMsg = { role: 'user', content: text }
    const history = [...messages.filter(m => !m.error), userMsg]
    setMessages(prev => [...prev, userMsg])
    setInput('')
    setSending(true)

    try {
      // Create the conversation on the first message so empty chats never clutter history
      let convId = activeId
      if (!convId) {
        const { data: conv, error } = await supabase.from('coach_conversations')
          .insert({ user_id: user.id, title: titleFrom(text) }).select().single()
        if (error) throw new Error(`Couldn't save this chat: ${error.message}`)
        convId = conv.id
        selectChat(convId)
        setConversations(cs => [conv, ...cs])
        navigate(`/coach?c=${convId}`, { replace: true })
      }
      await supabase.from('coach_messages').insert({ user_id: user.id, conversation_id: convId, role: 'user', content: text })

      // Prompt caching on the system prompt and the latest turn (see Anthropic docs);
      // only the most recent messages are sent to keep long chats affordable.
      const outgoing = history.slice(-HISTORY_SENT).map(m => ({ role: m.role, content: m.content }))
      while (outgoing.length && outgoing[0].role !== 'user') outgoing.shift()
      const last = outgoing[outgoing.length - 1]
      outgoing[outgoing.length - 1] = { ...last, content: [{ type: 'text', text: last.content, cache_control: { type: 'ephemeral' } }] }

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
        body: JSON.stringify({
          userId: user.id,
          model: MODEL,
          max_tokens: 1024,
          system: [{ type: 'text', text: SYSTEM_PROMPT(financialData), cache_control: { type: 'ephemeral' } }],
          messages: outgoing,
        }),
      })
      if (!response.ok) {
        const err = await response.json().catch(() => ({}))
        throw new Error(err.error?.message || `Server error ${response.status}`)
      }
      const data = await response.json()
      const reply = data.content?.find(b => b.type === 'text')?.text || 'Sorry, I could not generate a response.'
      setMessages(prev => [...prev, { role: 'assistant', content: reply }])
      await supabase.from('coach_messages').insert({ user_id: user.id, conversation_id: convId, role: 'assistant', content: reply })
      const now = new Date().toISOString()
      await supabase.from('coach_conversations').update({ updated_at: now }).eq('id', convId).eq('user_id', user.id)
      setConversations(cs => [{ ...cs.find(c => c.id === convId), updated_at: now }, ...cs.filter(c => c.id !== convId)].filter(c => c.id))
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', content: `⚠️ ${err.message}`, error: true }])
    } finally {
      setSending(false)
      setTimeout(() => inputRef.current?.focus(), 100)
    }
  }

  const handleKey = e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() }
  }

  const filtered = useMemo(
    () => conversations.filter(c => !search || c.title.toLowerCase().includes(search.toLowerCase())),
    [conversations, search]
  )
  const groups = useMemo(() => groupConversations(filtered), [filtered])
  const activeTitle = conversations.find(c => c.id === activeId)?.title

  if (proLoading || dataLoading) return <PageSkeleton stats={3} hero={false} />

  if (!isPro) return (
    <ProGate
      feature="Stride AI Coach"
      Icon={Bot}
      description="Get personalized financial advice powered by AI — analyzing your real spending, income, debts and goals to give you specific, actionable guidance. Every conversation is saved so you can pick up where you left off."
      userId={user.id}
    />
  )

  // ── History panel (shared by desktop column and mobile drawer) ───────────
  const historyPanel = (
    <div className="flex flex-col h-full min-h-0">
      <button onClick={newChat} className="btn-primary text-sm justify-center w-full mb-3"><Plus size={15} /> New chat</button>
      <div className="relative mb-3">
        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input className="input-field" style={{ paddingLeft: 30, paddingTop: 7, paddingBottom: 7, fontSize: 13 }}
          placeholder="Search chats" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 -mx-1 px-1">
        {convLoading ? (
          <p className="text-xs text-muted px-2">Loading…</p>
        ) : groups.length === 0 ? (
          <p className="text-xs text-muted px-2 py-4 text-center">{search ? 'No chats match.' : 'Your conversations will appear here.'}</p>
        ) : groups.map(([label, items]) => (
          <div key={label} className="mb-3">
            <p className="text-xs font-bold text-muted px-2 mb-1">{label}</p>
            {items.map(c => {
              const active = c.id === activeId
              if (renamingId === c.id) {
                return (
                  <form key={c.id} onSubmit={e => { e.preventDefault(); renameConversation(c.id, renameText) }} className="flex items-center gap-1 px-1 py-1">
                    <input autoFocus className="input-field" style={{ padding: '5px 8px', fontSize: 13 }} value={renameText}
                      onChange={e => setRenameText(e.target.value)} onKeyDown={e => e.key === 'Escape' && setRenamingId(null)} />
                    <button type="submit" className="text-muted hover:text-primary p-1"><Check size={14} /></button>
                    <button type="button" onClick={() => setRenamingId(null)} className="text-muted hover:text-primary p-1"><X size={14} /></button>
                  </form>
                )
              }
              if (deletingId === c.id) {
                return (
                  <div key={c.id} className="rounded-lg px-2 py-2 text-xs" style={{ background: 'var(--negative-bg)' }}>
                    <p style={{ color: 'var(--negative)' }} className="font-semibold mb-1.5">Delete this chat?</p>
                    <div className="flex gap-2">
                      <button onClick={() => deleteConversation(c.id)} className="font-bold px-2 py-1 rounded-md" style={{ background: 'var(--negative)', color: '#fff' }}>Delete</button>
                      <button onClick={() => setDeletingId(null)} className="font-semibold px-2 py-1" style={{ color: 'var(--negative)' }}>Cancel</button>
                    </div>
                  </div>
                )
              }
              return (
                <div key={c.id} className="group flex items-center rounded-lg transition-colors"
                  style={{ background: active ? 'var(--nav-item-active)' : 'transparent' }}>
                  <button onClick={() => openConversation(c.id)} className="flex-1 min-w-0 text-left px-2 py-2 flex items-center gap-2">
                    <MessageSquare size={13} className="text-muted flex-shrink-0" />
                    <span className={`text-sm truncate ${active ? 'text-primary font-semibold' : 'text-muted'}`}>{c.title}</span>
                  </button>
                  <div className={`flex items-center pr-1 ${active ? 'flex' : 'hidden group-hover:flex'}`}>
                    <button title="Rename" onClick={() => { setRenamingId(c.id); setRenameText(c.title) }} className="text-muted hover:text-primary p-1"><Pencil size={12} /></button>
                    <button title="Delete" onClick={() => setDeletingId(c.id)} className="text-muted p-1 hover:opacity-70"><Trash2 size={12} /></button>
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )

  const showWelcome = !msgLoading && messages.length === 0

  return (
    <div className="flex gap-4 h-[calc(100dvh-215px)] lg:h-[calc(100dvh-130px)]" style={{ maxHeight: 860, minHeight: 420 }}>
      {/* Desktop history column */}
      <aside className="hidden lg:flex w-64 flex-shrink-0 card p-3 flex-col min-h-0">{historyPanel}</aside>

      {/* Mobile history drawer — portaled to <body> so it sits above the app's top bar
          and bottom tabs (the page wrapper's fade-in creates a stacking context that
          would otherwise trap it underneath them). */}
      {historyOpen && createPortal(
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setHistoryOpen(false)}>
          <div className="absolute inset-0 bg-black/50" />
          <div className="absolute inset-y-0 left-0 w-[85%] max-w-xs p-4 flex flex-col"
            style={{ background: 'var(--modal-bg)', borderRight: '1px solid var(--card-border)', animation: 'modal-pop 0.2s ease' }}
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <p className="font-black text-primary">Chats</p>
              <button onClick={() => setHistoryOpen(false)} className="text-muted hover:text-primary"><X size={20} /></button>
            </div>
            {historyPanel}
          </div>
        </div>,
        document.body
      )}

      {/* Chat column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="mb-3 flex-shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setHistoryOpen(true)} className="lg:hidden w-9 h-9 rounded-full flex items-center justify-center text-primary flex-shrink-0" style={{ background: 'var(--nav-soft)' }} title="Chat history">
              <PanelLeft size={17} />
            </button>
            <div className="w-10 h-10 rounded-full flex items-center justify-center overflow-hidden flex-shrink-0 coach-avatar">
              <img src={dark ? '/logo-dark.png' : '/logo.png'} alt="" className="w-7 h-7 object-contain" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-black text-primary tracking-tight truncate">{activeTitle || 'Stride Coach'}</h1>
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full inline-block" style={{ background: 'var(--positive)' }} />
                <p className="text-muted text-xs">Your AI finance coach · chats are saved</p>
              </div>
            </div>
          </div>
          {activeId && (
            <button onClick={newChat} className="btn-secondary text-xs flex-shrink-0" style={{ padding: '6px 10px' }}><Plus size={13} /> New</button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 pb-2 min-h-0 pr-1">
          {msgLoading && <p className="text-sm text-muted">Loading conversation…</p>}

          {showWelcome && (
            <>
              <div className="flex justify-start">
                <div className="max-w-[85%] px-4 py-3 text-sm leading-relaxed bubble-coach">{WELCOME}</div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {STARTERS.map(s => (
                  <button key={s} onClick={() => sendMessage(s)}
                    className="text-xs px-3 py-2 rounded-full font-semibold transition-opacity hover:opacity-75"
                    style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)', color: 'var(--text-muted)' }}>
                    {s}
                  </button>
                ))}
              </div>
            </>
          )}

          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] px-4 py-3 text-sm leading-relaxed ${msg.role === 'user' ? 'bubble-user' : 'bubble-coach'}`}>
                {msg.role === 'user' ? <span style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</span> : <RichText text={msg.content} />}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex justify-start">
              <div className="px-5 py-3 bubble-coach">
                <span className="flex gap-1 items-center">
                  {[0, 150, 300].map(d => <span key={d} className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ background: 'var(--text-muted)', animationDelay: `${d}ms` }} />)}
                </span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="flex-shrink-0 grid grid-cols-3 gap-2 my-3">
          {[
            { label: 'Total income', val: fmt(financialData.totalIncome) },
            { label: 'Spent this month', val: fmt(financialData.monthExpenses) },
            { label: 'Savings rate', val: `${financialData.savingsRate}%` },
          ].map(s => (
            <div key={s.label} className="card px-3 py-2 text-center">
              <p className="text-xs text-muted">{s.label}</p>
              <p className="text-sm font-black text-primary tnum">{s.val}</p>
            </div>
          ))}
        </div>

        <div className="flex-shrink-0 flex gap-2">
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKey}
            placeholder="Ask your coach anything…"
            disabled={sending}
            className="input-field resize-none"
            style={{ minHeight: '44px', maxHeight: '120px', lineHeight: '1.5', paddingTop: '10px' }}
          />
          <button onClick={() => sendMessage()} disabled={sending || !input.trim()} className="btn-primary px-4 flex-shrink-0" style={{ alignSelf: 'flex-end', height: '44px' }}>
            <ArrowUp size={18} />
          </button>
        </div>
      </div>
    </div>
  )
}
