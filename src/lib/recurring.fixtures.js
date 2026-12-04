// src/lib/recurring.fixtures.js
// Fake transactions for the recurring-charge tests and demo script
// (scripts/demo-recurring.mjs). "Today" for all of these is 2026-12-03.
export const FIXTURE_TODAY = '2026-12-03'

const tx = (description, amount, date, extra = {}) => ({ description, amount, date, kind: 'expense', source_type: 'csv_import', ...extra })

export const FIXTURE_ROWS = [
  // Known streaming service, monthly → confirmed, next 2026-12-18
  tx('NETFLIX.COM 866-579-7172', 15.49, '2026-09-18'),
  tx('NETFLIX.COM 866-579-7172', 15.49, '2026-10-18'),
  tx('NETFLIX.COM 866-579-7172', 15.49, '2026-11-18'),

  // Unknown merchant, monthly, one slightly different amount → confirmed
  tx('IRON TEMPLE GYM', 40.00, '2026-08-05'),
  tx('IRON TEMPLE GYM', 40.00, '2026-09-05'),
  tx('IRON TEMPLE GYM', 41.00, '2026-10-05'),
  tx('IRON TEMPLE GYM', 40.00, '2026-11-05'),

  // Weekly coffee subscription → next charge is today
  tx('BEAN BOX WEEKLY', 12.00, '2026-11-05'),
  tx('BEAN BOX WEEKLY', 12.00, '2026-11-12'),
  tx('BEAN BOX WEEKLY', 12.00, '2026-11-19'),
  tx('BEAN BOX WEEKLY', 12.00, '2026-11-26'),

  // Yearly, only two charges → "likely", next 2026-12-10
  tx('NAMECHEAP DOMAIN RENEWAL', 20.00, '2024-12-10'),
  tx('NAMECHEAP DOMAIN RENEWAL', 20.00, '2025-12-10'),

  // Spending stored as NEGATIVE numbers (another import convention) → still detected, positive amount
  tx('SPOTIFY USA', -11.99, '2026-09-02'),
  tx('SPOTIFY USA', -11.99, '2026-10-02'),
  tx('SPOTIFY USA', -11.99, '2026-11-02'),

  // Manual `expenses` row style: no `kind` at all → treated as spending
  { description: 'Car insurance', amount: 120, date: '2026-09-15' },
  { description: 'Car insurance', amount: 120, date: '2026-10-15' },
  { description: 'Car insurance', amount: 120, date: '2026-11-15' },

  // NOT recurring: groceries at random amounts/dates
  tx('KROGER #1234', 82.13, '2026-10-02'),
  tx('KROGER #1234', 45.90, '2026-10-19'),
  tx('KROGER #1234', 133.07, '2026-11-01'),
  tx('KROGER #1234', 61.20, '2026-11-24'),

  // NOT recurring: a one-off purchase
  tx('BEST BUY 00123', 299.99, '2026-11-20'),

  // Ignored: income and transfers, even though they repeat
  tx('ACME PAYROLL', 2500, '2026-10-01', { kind: 'income' }),
  tx('ACME PAYROLL', 2500, '2026-11-01', { kind: 'income' }),
  tx('ACME PAYROLL', 2500, '2026-12-01', { kind: 'income' }),
  tx('TRANSFER TO SAVINGS', 200, '2026-10-01', { kind: 'transfer' }),
  tx('TRANSFER TO SAVINGS', 200, '2026-11-01', { kind: 'transfer' }),
]
