// src/components/debts/DebtFormModal.jsx
// Add / edit a debt. The form changes with the debt type: credit cards ask for a limit,
// intro APR and an optional linked account; student loans ask for loan type, repayment
// plan, status and forgiveness progress; installment loans ask for the original amount
// and term.
import { useState } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import {
  DEBT_KINDS, STUDENT_LOAN_TYPES, REPAYMENT_PLANS, LOAN_STATUSES, FORGIVENESS_PROGRAMS,
  isProDebtKind, BIG_LOANS_FEATURE,
} from '../../lib/debtPayoff'
import { KIND_ICON } from './debtUi'
import { useProLocked, ProBadge } from '../ProLock'
import { useUpgrade } from '../UpgradeModal'

const blank = kind => ({
  kind, name: '', lender: '', balance: '', apr: '', minimum_payment: '', due_day: '',
  credit_limit: '', promo_apr: '', promo_end_date: '', annual_fee: '', account_id: '',
  loan_type: kind === 'student_loan' ? 'federal_unsubsidized' : '',
  repayment_plan: kind === 'student_loan' ? 'standard' : '',
  loan_status: kind === 'student_loan' ? 'repayment' : '',
  forgiveness_program: 'none', qualifying_payments: '',
  original_balance: '', start_date: '', term_months: '', notes: '',
})

const toForm = d => Object.fromEntries(Object.entries({ ...blank(d.kind), ...d }).map(([k, v]) => [k, v == null ? '' : v]))

const NUMERIC = ['balance', 'apr', 'minimum_payment', 'due_day', 'credit_limit', 'promo_apr', 'annual_fee', 'qualifying_payments', 'original_balance', 'term_months']
const KEYS = ['kind', 'name', 'lender', 'notes', 'account_id', 'promo_end_date', 'loan_type', 'repayment_plan', 'loan_status', 'forgiveness_program', 'start_date', ...NUMERIC]

function Field({ label, hint, children, className = '' }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted mt-1">{hint}</p>}
    </div>
  )
}

export default function DebtFormModal({ userId, debt, defaultKind = 'credit_card', cardAccounts = [], onClose, onSaved }) {
  const proLocked = useProLocked()
  const { openUpgrade } = useUpgrade()
  const [form, setForm] = useState(() => (debt ? toForm(debt) : blank(proLocked && isProDebtKind(defaultKind) ? 'credit_card' : defaultKind)))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const kind = form.kind
  const isCard = kind === 'credit_card'
  const isStudent = kind === 'student_loan'
  const isInstallment = !isCard
  const linked = isCard && form.account_id

  const save = async e => {
    e.preventDefault()
    setSaving(true); setError('')
    const payload = { user_id: userId, updated_at: new Date().toISOString() }
    KEYS.forEach(k => {
      const v = form[k]
      if (NUMERIC.includes(k)) payload[k] = v === '' || v == null ? null : Number(v)
      else payload[k] = v === '' ? null : v
    })
    payload.name = (payload.name || '').trim() || DEBT_KINDS[kind].label
    if (payload.balance == null) payload.balance = 0
    if (payload.apr == null) payload.apr = 0
    if (payload.minimum_payment == null) payload.minimum_payment = 0
    if (payload.qualifying_payments == null) payload.qualifying_payments = 0
    if (linked) {
      const acc = cardAccounts.find(a => a.id === form.account_id)
      if (acc) payload.balance = Math.abs(Number(acc.balance) || 0)
    }
    const { error: err } = debt
      ? await supabase.from('debts').update(payload).eq('id', debt.id).eq('user_id', userId)
      : await supabase.from('debts').insert(payload)
    setSaving(false)
    if (err) { setError(err.message); return }
    onSaved()
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 600 }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-5">
          <p className="font-black text-lg text-primary">{debt ? `Edit ${DEBT_KINDS[kind].label}` : 'Add a debt'}</p>
          <button onClick={onClose} aria-label="Close" className="text-muted hover:text-primary"><X size={20} /></button>
        </div>

        {!debt && (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mb-5">
            {Object.entries(DEBT_KINDS).map(([k, meta]) => {
              const Icon = KIND_ICON[k]
              const active = kind === k
              const kindLocked = proLocked && isProDebtKind(k)
              return (
                <button type="button" key={k} onClick={() => kindLocked ? openUpgrade(BIG_LOANS_FEATURE) : setForm(f => ({ ...blank(k), name: f.name, balance: f.balance, apr: f.apr, minimum_payment: f.minimum_payment, due_day: f.due_day, lender: f.lender }))}
                  className="rounded-xl p-2.5 text-xs font-bold flex flex-col items-center gap-1 transition-colors"
                  style={{ border: `1px solid ${active ? 'var(--accent)' : 'var(--card-border)'}`, background: active ? 'var(--nav-item-active)' : 'transparent', color: active ? 'var(--text-primary)' : 'var(--text-muted)', opacity: kindLocked ? 0.7 : 1 }}>
                  <Icon size={17} /> {meta.label}
                  {kindLocked && <ProBadge />}
                </button>
              )
            })}
          </div>
        )}

        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Name">
              <input className="input-field" required value={form.name} onChange={e => set('name', e.target.value)}
                placeholder={isCard ? 'e.g., Chase Freedom' : isStudent ? 'e.g., Direct Unsubsidized 2022' : 'e.g., Honda Civic loan'} />
            </Field>
            <Field label={isStudent ? 'Loan servicer' : isCard ? 'Card issuer' : 'Lender'}>
              <input className="input-field" value={form.lender} onChange={e => set('lender', e.target.value)}
                placeholder={isStudent ? 'e.g., MOHELA, Nelnet, Aidvantage' : isCard ? 'e.g., Chase' : 'e.g., Ally'} />
            </Field>
          </div>

          {isCard && cardAccounts.length > 0 && (
            <Field label="Link to a card in Accounts (optional)" hint="Linked cards use that account's balance automatically, so you never update it twice.">
              <select className="input-field" value={form.account_id} onChange={e => set('account_id', e.target.value)}>
                <option value="">Not linked, I'll enter the balance</option>
                {cardAccounts.map(a => <option key={a.id} value={a.id}>{a.name}{a.institution ? ` · ${a.institution}` : ''}</option>)}
              </select>
            </Field>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Balance ($)" className="col-span-2 sm:col-span-1">
              <input className="input-field" type="number" step="0.01" min="0" required={!linked} disabled={!!linked}
                value={linked ? (Math.abs(Number(cardAccounts.find(a => a.id === form.account_id)?.balance) || 0)) : form.balance}
                onChange={e => set('balance', e.target.value)} placeholder="0.00" />
            </Field>
            <Field label="APR (%)">
              <input className="input-field" type="number" step="0.001" min="0" value={form.apr} onChange={e => set('apr', e.target.value)} placeholder={isCard ? '24.99' : '6.53'} />
            </Field>
            <Field label="Min. payment">
              <input className="input-field" type="number" step="0.01" min="0" value={form.minimum_payment} onChange={e => set('minimum_payment', e.target.value)} placeholder="$/mo" />
            </Field>
            <Field label="Due day">
              <input className="input-field" type="number" min="1" max="31" value={form.due_day} onChange={e => set('due_day', e.target.value)} placeholder="15" />
            </Field>
          </div>

          {isCard && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Credit limit ($)" hint="Used for your utilization (credit score) meter.">
                  <input className="input-field" type="number" step="0.01" min="0" value={form.credit_limit} onChange={e => set('credit_limit', e.target.value)} placeholder="5000" />
                </Field>
                <Field label="Annual fee ($)">
                  <input className="input-field" type="number" step="0.01" min="0" value={form.annual_fee} onChange={e => set('annual_fee', e.target.value)} placeholder="0" />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Intro / promo APR (%)" hint="e.g., 0% balance transfer">
                  <input className="input-field" type="number" step="0.001" min="0" value={form.promo_apr} onChange={e => set('promo_apr', e.target.value)} placeholder="0" />
                </Field>
                <Field label="Promo ends">
                  <input className="input-field" type="date" value={form.promo_end_date} onChange={e => set('promo_end_date', e.target.value)} />
                </Field>
              </div>
            </>
          )}

          {isStudent && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Loan type">
                  <select className="input-field" value={form.loan_type} onChange={e => set('loan_type', e.target.value)}>
                    {STUDENT_LOAN_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </Field>
                <Field label="Repayment plan">
                  <select className="input-field" value={form.repayment_plan} onChange={e => set('repayment_plan', e.target.value)}>
                    {REPAYMENT_PLANS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </Field>
                <Field label="Status">
                  <select className="input-field" value={form.loan_status} onChange={e => set('loan_status', e.target.value)}>
                    {LOAN_STATUSES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </Field>
                <Field label="Forgiveness program">
                  <select className="input-field" value={form.forgiveness_program} onChange={e => set('forgiveness_program', e.target.value)}>
                    {FORGIVENESS_PROGRAMS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </Field>
              </div>
              {form.forgiveness_program !== 'none' && (
                <Field label="Qualifying payments made so far" hint="Find this on studentaid.gov or your servicer's site. Logging a payment below adds to it.">
                  <input className="input-field" type="number" min="0" value={form.qualifying_payments} onChange={e => set('qualifying_payments', e.target.value)} placeholder="0" />
                </Field>
              )}
            </>
          )}

          {isInstallment && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Original amount ($)">
                <input className="input-field" type="number" step="0.01" min="0" value={form.original_balance} onChange={e => set('original_balance', e.target.value)} placeholder="25000" />
              </Field>
              <Field label={isStudent ? 'Repayment started' : 'Loan start date'}>
                <input className="input-field" type="date" value={form.start_date} onChange={e => set('start_date', e.target.value)} />
              </Field>
              <Field label="Term (months)">
                <input className="input-field" type="number" min="1" value={form.term_months} onChange={e => set('term_months', e.target.value)} placeholder={isStudent ? '120' : '60'} />
              </Field>
            </div>
          )}

          <Field label="Notes (optional)">
            <input className="input-field" value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Anything worth remembering" />
          </Field>

          {error && <p className="text-sm" style={{ color: 'var(--negative)' }}>{error}</p>}

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary justify-center">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary justify-center">{saving ? 'Saving…' : debt ? 'Save changes' : 'Add debt'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
