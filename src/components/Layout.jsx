import { useState, useEffect } from 'react'
import { Outlet, useLocation, Link } from 'react-router-dom'
import {
  LayoutDashboard, MessageCircle, ArrowUpRight, ArrowDownRight, DollarSign,
  Landmark, PieChart, BarChart3, Target, HandCoins, Repeat, Moon, Sun, X,
  MoreHorizontal, Settings as SettingsIcon, AlertTriangle, RefreshCw, Sunset,
} from 'lucide-react'
import { useAuth } from '../App'
import { useTransactions } from '../hooks/useTransactions'
import { netWorthHistory } from '../lib/netWorthHistory'
import { fmtCompact } from '../lib/format'
import Sparkline from './Sparkline'
import { BillBell } from './BillAlerts'
import { useUpgrade } from './UpgradeModal'

// Grouped navigation — every route keeps working, they're just organized by intent.
const NAV_SECTIONS = [
  {
    title: 'Overview',
    items: [
      { path: '/', label: 'Dashboard', Icon: LayoutDashboard },
      { path: '/networth', label: 'Net Worth', Icon: DollarSign },
      { path: '/analytics', label: 'Analytics', Icon: BarChart3 },
      { path: '/coach', label: 'Coach', Icon: MessageCircle, pro: true },
    ],
  },
  {
    title: 'Money',
    items: [
      { path: '/accounts', label: 'Accounts & Cards', Icon: Landmark },
      { path: '/income', label: 'Income', Icon: ArrowUpRight },
      { path: '/expenses', label: 'Expenses', Icon: ArrowDownRight },
      { path: '/subscriptions', label: 'Subscriptions', Icon: Repeat },
    ],
  },
  {
    title: 'Planning',
    items: [
      { path: '/goals', label: 'Goals & Budgets', Icon: Target },
      { path: '/investments', label: 'Investments', Icon: PieChart },
      { path: '/loans', label: 'Loans & Debts', Icon: HandCoins },
      { path: '/retirement', label: 'Retirement', Icon: Sunset },
    ],
  },
]

// Mobile bottom bar: the four most-used destinations + a "More" sheet with the rest.
const BOTTOM_ITEMS = [
  { path: '/', label: 'Home', Icon: LayoutDashboard },
  { path: '/accounts', label: 'Accounts', Icon: Landmark },
  { path: '/coach', label: 'Coach', Icon: MessageCircle },
  { path: '/analytics', label: 'Analytics', Icon: BarChart3 },
]

const MORE_ITEMS = [
  { path: '/income', label: 'Income', Icon: ArrowUpRight },
  { path: '/expenses', label: 'Expenses', Icon: ArrowDownRight },
  { path: '/networth', label: 'Net Worth', Icon: DollarSign },
  { path: '/goals', label: 'Goals & Budgets', Icon: Target },
  { path: '/investments', label: 'Investments', Icon: PieChart },
  { path: '/subscriptions', label: 'Subscriptions', Icon: Repeat },
  { path: '/loans', label: 'Loans & Debts', Icon: HandCoins },
  { path: '/retirement', label: 'Retirement', Icon: Sunset },
  { path: '/settings', label: 'Settings', Icon: SettingsIcon },
]

function Logo({ dark, size = 36 }) {
  return <img src={dark ? '/logo-dark.png' : '/logo.png'} alt="Stride" style={{ width: size, height: size }} className="object-contain" />
}

// Cheap sidebar trend indicator — reuses data the TransactionProvider already
// loads app-wide (accounts + synced transactions), so it costs zero extra
// network requests. It's a cash-position trend, not the full net worth figure
// shown on the Net Worth page (that also folds in investments/assets/loans),
// but for most users cash dominates net worth, so it's a fair approximation
// for a glanceable sidebar sparkline.
function SidebarNetWorth() {
  const { accounts, expenseTxns, incomeTxns } = useTransactions()
  if (accounts.length === 0) return null
  const currentCash = accounts.reduce((s, a) => s + (a.type === 'Credit Card' ? -a.balance : a.balance), 0)
  const history = netWorthHistory({ allIncome: incomeTxns, allExpenses: expenseTxns, currentCash, months: 6 })
  const values = history.map(h => h.total)
  if (values.every(v => v === values[0])) return null // flat/no history yet — nothing worth showing

  return (
    <Link to="/networth" className="no-underline block px-3 py-3 mb-1 rounded-xl transition-colors hover:opacity-80"
      style={{ background: 'var(--nav-soft)' }}>
      <p className="text-xs text-muted font-semibold mb-1">Net worth (cash)</p>
      <p className="font-black text-primary text-sm mb-1.5 tnum">{fmtCompact(currentCash)}</p>
      <Sparkline values={values} height={24} />
    </Link>
  )
}

export default function Layout({ dark, setDark, look, setLook }) {
  const [moreOpen, setMoreOpen] = useState(false)
  const { user } = useAuth()
  const location = useLocation()
  const { error: txnLoadError } = useTransactions()
  const { isPro, proLoading } = useUpgrade()
  const [bannerDismissed, setBannerDismissed] = useState(false)

  // Close the "More" sheet whenever the route changes
  useEffect(() => { setMoreOpen(false) }, [location.pathname])

  const isActive = path => location.pathname === path
  // Highlight "More" when the current page lives inside the sheet
  const moreActive = MORE_ITEMS.some(i => isActive(i.path))

  return (
    <div className="min-h-screen page-bg">

      {/* ══════════ DESKTOP SIDEBAR (lg and up) ══════════ */}
      <aside
        className="hidden lg:flex flex-col fixed inset-y-0 left-0 w-64 z-40 nav-bg"
        style={{ borderRight: '1px solid var(--card-border)' }}
      >
        <div className="flex items-center justify-between pr-4">
        <Link to="/" className="flex items-center gap-2.5 no-underline px-5 pt-5 pb-4">
          <Logo dark={dark} size={40} />
          <span className="font-black text-xl text-primary tracking-tight">Stride</span>
        </Link>
          <div className="pt-1"><BillBell placement="desktop" /></div>
        </div>

        <div className="px-3">
          <SidebarNetWorth />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {NAV_SECTIONS.map(section => (
            <div key={section.title}>
              <p className="nav-section-title">{section.title}</p>
              {section.items.map(item => (
                <Link key={item.path} to={item.path}
                  aria-current={isActive(item.path) ? 'page' : undefined}
                  aria-current={isActive(item.path) ? 'page' : undefined}
                  className={`nav-item mb-0.5 ${isActive(item.path) ? 'nav-item-active' : ''}`}>
                  <item.Icon size={18} />
                  <span className="flex-1">{item.label}</span>
                  {item.pro && !isPro && !proLoading && <span className="nav-pro">Pro</span>}
                </Link>
              ))}
            </div>
          ))}
        </nav>


        {/* Sidebar footer: settings, theme, account, sign out */}
        <div className="px-4 py-4" style={{ borderTop: '1px solid var(--card-border)' }}>
          <Link to="/settings" className={`nav-item mb-1 ${isActive('/settings') ? 'nav-item-active' : ''}`}>
            <SettingsIcon size={18} />
            <span>Settings</span>
          </Link>
          <button onClick={() => setDark(!dark)}
            className="nav-item w-full mb-1">
            {dark ? <Sun size={18} /> : <Moon size={18} />}
            <span>{dark ? 'Light mode' : 'Dark mode'}</span>
          </button>
          <p className="text-xs text-muted truncate mt-2 px-1">{user?.email}</p>
        </div>
      </aside>

      {/* ══════════ MOBILE TOP BAR (below lg) ══════════ */}
      <nav className="lg:hidden nav-bg sticky top-0 z-40" style={{ borderBottom: '1px solid var(--card-border)' }}>
        <div className="flex items-center justify-between px-4 h-14">
          <Link to="/" className="flex items-center gap-2.5 no-underline">
            <Logo dark={dark} size={36} />
            <span className="font-black text-lg text-primary tracking-tight">Stride</span>
          </Link>
          <div className="flex items-center gap-2">
            <BillBell placement="mobile" />
            <button onClick={() => setDark(!dark)} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="icon-btn">
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button onClick={() => setMoreOpen(true)} aria-label="More pages" aria-haspopup="dialog"
              className="icon-btn">
              <MoreHorizontal size={18} />
            </button>
          </div>
        </div>
      </nav>

      {/* ══════════ MOBILE "MORE" SHEET ══════════ */}
      {moreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-0 bg-black/65 backdrop-blur-sm"></div>
          <div
            className="absolute inset-x-0 bottom-0 rounded-t-2xl max-h-[85vh] overflow-y-auto"
            role="dialog" aria-modal="true" aria-label="More pages"
            style={{ background: 'var(--modal-bg)', borderTop: '1px solid var(--card-border)', animation: 'sheet-in 0.2s ease-out' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 pt-5 pb-3">
              <div className="flex items-center gap-2.5">
                <Logo dark={dark} size={32} />
                <span className="font-black text-primary text-lg tracking-tight">Stride</span>
              </div>
              <button onClick={() => setMoreOpen(false)} aria-label="Close" className="icon-btn"><X size={18} /></button>
            </div>
            <div className="px-4 pb-3 grid grid-cols-2 gap-2">
              {MORE_ITEMS.map(item => (
                <Link key={item.path} to={item.path}
                  className={`nav-item ${isActive(item.path) ? 'nav-item-active' : ''}`}
                  style={{ border: '1px solid var(--card-border)' }}>
                  <item.Icon size={18} />
                  <span className="text-sm">{item.label}</span>
                </Link>
              ))}
            </div>
            <div className="px-6 py-4" style={{ borderTop: '1px solid var(--card-border)' }}>
              <p className="text-xs text-muted truncate">{user?.email}</p>
            </div>
            <div style={{ height: 'env(safe-area-inset-bottom)' }} />
          </div>
        </div>
      )}

      {/* ══════════ MOBILE BOTTOM NAV ══════════ */}
      <div className="bottomnav lg:hidden">
        {BOTTOM_ITEMS.map(item => {
          const active = isActive(item.path)
          return (
            <Link key={item.path} to={item.path} aria-current={active ? 'page' : undefined}
              className={`bottomnav-item ${active ? 'bottomnav-item-active' : ''}`}>
              <item.Icon size={20} />
              <span>{item.label}</span>
            </Link>
          )
        })}
        <button onClick={() => setMoreOpen(true)}
          className={`bottomnav-item ${moreActive ? 'bottomnav-item-active' : ''}`}>
          <MoreHorizontal size={20} />
          <span>More</span>
        </button>
      </div>

      {/* ══════════ PAGE CONTENT ══════════ */}
      <main className="lg:pl-64">
        <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto pb-24 lg:pb-8">
          {/* Surfaces a failed accounts/transactions load instead of silently showing
              an empty app — Supabase resolves successfully even on a backend error
              (data: null, error: {...}), so without this a broken query looked
              exactly like "all my data is gone". */}
          {txnLoadError && !bannerDismissed && (
            <div className="rounded-2xl p-4 mb-4 flex items-center justify-between gap-3 flex-wrap"
              style={{ background: 'var(--negative-bg)', border: '1px solid var(--negative)' }}>
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle size={18} style={{ color: 'var(--negative)' }} className="flex-shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold text-sm" style={{ color: 'var(--negative)' }}>We couldn't load your accounts and transactions</p>
                  <p className="text-xs text-muted">Your data is safe. This is a connection problem, so try refreshing.</p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button onClick={() => window.location.reload()}
                  className="text-xs font-bold px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5"
                  style={{ background: 'var(--negative)', color: '#fff' }}>
                  <RefreshCw size={12} /> Refresh
                </button>
                <button onClick={() => setBannerDismissed(true)} aria-label="Dismiss" className="text-muted hover:text-primary p-1"><X size={16} /></button>
              </div>
            </div>
          )}
          <div className="page-enter" key={location.pathname}>
            <Outlet context={{ dark, setDark, look, setLook }} />
          </div>
        </div>
      </main>
    </div>
  )
}
