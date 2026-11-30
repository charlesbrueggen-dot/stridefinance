# Stride Finance — Competitor Research & Roadmap

_Research date: November 29, 2026. This is research and planning only. The only file changed is this one._

**How to read this:** Part 1 is what Stride has today. Part 2 covers each competitor. Part 3 is the big comparison table. Part 4 is the ranked list of what to build. Part 5 is design notes. Sources are at the bottom.

**A note on sources:** Web search did not return Reddit threads directly. The "what users love / complain about" sections therefore draw on Trustpilot, BBB, app-store summaries, company community forums, and review sites that quote Reddit. Many review sites earn affiliate money, so I treated their praise with caution and leaned on complaints that showed up in several places. Prices change often, and sources sometimes disagreed. Where they did, I list both numbers.

---

## Part 1 — What Stride has right now

Status key: **Done** = works end to end. **Half-built** = works but has a real gap, or depends on something not switched on yet. **Placeholder** = not real yet, or leftover code.

### Screens (pages)

| Screen | What's on it | Status | Notes |
|---|---|---|---|
| **Sign in / Sign up** (`src/pages/Auth.jsx`) | Email + password | **Half-built** | No "forgot password" link and no Google/Apple sign-in. A user who forgets their password is locked out. |
| **Dashboard** (`src/pages/Dashboard.jsx`) | Greeting, month flipper, stat cards, spending pie, income pie, category totals vs. budgets, recent activity, setup checklist, "Unlocked with Pro" checklist, insights card, upcoming bills, quick-access tiles, "+ Add" menu | **Done** | Lots on one page. Two pie charts back to back. |
| **Income** (`src/pages/Income.jsx`) | Income list, source breakdown pie, recurring vs. one-time, search | **Done** | |
| **Expenses** (`src/pages/Expenses.jsx`) | All spending (manual + bank), filters, date ranges, swipe to edit/delete, bulk re-categorize | **Done** | Income and expenses are separate pages. Competitors use one "Transactions" list. |
| **Net Worth** (`src/pages/NetWorth.jsx`) | Cash, card debt, physical assets (house, car), history | **Done** | History is estimated from cash flow, not from saved daily snapshots. |
| **Accounts & Cards** (`src/pages/Accounts.jsx`) — 4 tabs | **Accounts** (manual accounts), **Connect Bank** (Plaid), **Import** (CSV/Excel), **Rules** (auto-categorize rules) | **Half-built** | Accounts, Import and Rules are done. **Bank sync runs in mock mode**: it shows fake Chase data until real Plaid keys are added (`src/hooks/usePlaid.js`, `api/plaid/`). |
| **Investments** (`src/pages/Investments.jsx`) | Manually entered holdings (stocks, ETFs, crypto, bonds, funds), live price refresh via Yahoo, growth chart, allocation | **Half-built** | Good manual tracker. It can't link brokerage or 401(k) accounts. |
| **Analytics** (`src/pages/Analytics.jsx`) — 5 tabs | Overview, Cash Flow, Spending, Net Worth, Loans; 3M/6M/1Y ranges; savings-rate trend | **Done** | |
| **Goals & Budgets** (`src/pages/Goals.jsx` + `Budgets.jsx`) | Savings goals with "on track by" projection; monthly category budgets with rollover | **Done** | |
| **Loans & Debts** (`src/pages/Loans.jsx`) | Money **you lent to or borrowed from a person**, with interest and a "settled" flag | **Half-built** | This is an IOU tracker. It doesn't cover credit cards, student loans, car loans or mortgages, and has no payoff plan, which is what people expect from "Loans & Debts" in a Pro tier. |
| **Subscriptions** (`src/pages/Subscriptions.jsx`) — 2 tabs | Auto-detected recurring charges, manual add, renewal badges, "cancel" deep links, negotiation tips, **Bill Calendar** | **Done** | "Cancel" marks the item cancelled and opens the provider's site. It can't cancel for you, and that's fine. |
| **AI Coach** (`src/pages/AICoach.jsx`) | Chat with Claude (Haiku 4.5) using a summary of your numbers, starter questions | **Half-built** | Works, but **chats aren't saved**: leaving the page wipes the conversation. The Coach only sees totals, not individual transactions, and can't do anything in the app. |
| **Settings** (`src/pages/Settings.jsx`) | Appearance, account, **Household** (invite codes, members), Pro status, CSV export, Clear All Data, **Testing toggles** | **Done** (but see below) | Household members show as "Household member" with no name. Testing section must be removed before launch. |
| **Payment success / cancel** (`src/pages/success.jsx`, `cancel.jsx`) + Stripe (`api/checkout.js`, `api/webhook.js`, `api/verify-payment.js`) | Stripe checkout for $7/mo Pro | **Done** | |

### Behind-the-scenes features

| Feature | Status | Notes |
|---|---|---|
| Rule-based auto-categorization (`src/hooks/useTransactions.js`) | **Done** | Big keyword list plus user rules. |
| AI categorization for CSV imports, Pro only (`api/categorize.js`) | **Done** | Uses Claude Haiku 4.5. |
| Insights / "coach nudges" (`src/lib/insights.js`) | **Done** | Free, no AI cost. Example: "Dining is 40% above your 3-month average". |
| Merchant logos (`src/lib/merchantLogo.js`) | **Done** | |
| Budget rollover (`src/lib/budgetRollover.js`) | **Done** | |
| Household sharing (`src/hooks/useHousehold.js`) | **Done** | |
| Dark mode | **Done** | |
| Installable web app (PWA: `public/manifest.json`, icons) | **Done** | |
| Pro gate / upgrade screens (`src/components/ProGate.jsx`) | **Done** | |
| Email or push notifications (bill due, overspending, weekly recap) | **Missing** | No code for this anywhere. |

### Placeholders and leftovers (clean up before launch)

| Item | Status | Why it matters |
|---|---|---|
| `src/pages/UnderConstruction.jsx` | **Placeholder (unused)** | No longer used by any route. It contains a hard-coded access code that anyone can read in the browser. Delete it. |
| Settings → "Testing (remove before launch)" + `FORCE_PRO_KEY` in `src/hooks/useIsPro.js` | **Placeholder** | Lets a browser show Pro screens without paying. The server still blocks paid AI calls, but bank and investment screens unlock visually. Remove before launch. |
| Root `index.css`, root `stock-price.js`, `src/pages/api/addInvestments.js` | **Leftover** | Old copies that aren't used. Confusing for future work. |
| `README.md` "7 tables" setup steps | **Out of date** | Schema now has 19 tables. |

---

## Part 2 — The competitors

### 1. Rocket Money (formerly Truebill)

- **Main screens:** Dashboard (money in, money out, "safe to spend"), Recurring/Subscriptions, Spending (categories), Budgets, Net Worth, Credit Score (FICO 2 via Experian), Savings Goals ("Smart Savings" autopilot that moves small amounts every 1–3 business days).
- **Look:** Bright, light, card-based mobile app with a bold brand color, big friendly numbers, and a "here's what we found for you" tone. It's built around action buttons like "Cancel this" and "Lower this bill".
- **Standout features:** Finding hidden subscriptions; a **cancellation concierge** (their staff cancel for you); **bill negotiation** (they call your provider and take 35–60% of the first-year savings). From **November 2, 2026**, bill negotiation is only for Premium+ members, according to Rocket Money's help center.
- **Price:** Free tier (basic tracking and subscription list). **Premium is "pay what you want," roughly $7–$14/month**, with a 7-day trial. **Premium+ is $15/month** and adds "Rowan", an AI assistant you text.
- **Users love:** It's "arguably the best app on the market for finding hidden recurring costs." It's easy to set up and has a real free tier.
- **Users complain:** Surprise bill-negotiation fees. Some say they were charged when savings didn't show up. Cancelling Premium is confusing and doesn't stop active negotiations. A legal complaint filed with the CFPB (an allegation, not a finding) claims "dark patterns" in negotiation. Budgeting is lighter than Monarch or YNAB.

### 2. Monarch Money — "the Mint replacement"

- **Main screens:** Dashboard (**customizable widgets**), Accounts, Transactions, **Cash Flow** (includes a **Sankey diagram**: a "river" chart showing income flowing into categories), Reports, Budget (**Flex** or **Category** mode, with **rollovers**), Recurring, **Goals 3.0** (separate planning for saving vs. paying off debt), Investments, Weekly Recap, AI Assistant.
- **Look:** Clean white background, one warm brand accent color, colorful but calm charts, lots of white space. Reviewers call it "clean, colorful, and thoughtfully designed." Web and mobile both have full features.
- **Standout features:** Built for **couples and households** (one subscription covers multiple people, shared budget, "who needs to review this" tagging). **Weekly Recap** on the dashboard plus a weekly email. **AI Assistant** that explains spending, cash flow and net worth, and always asks before changing anything. **Receipt scanning**. Equity compensation tracking. Cash-flow projection (full "Forecasting" is in the Plus tier).
- **Price:** No free plan, 7-day trial. **Core: $14.99/month or $99.99/year.** **Plus** (launched April 2026): sources say $199/year or $299/year. It adds long-term forecasting, rental and business tracking, and a free couple's will.
- **Users love:** It's the most common landing spot for ex-Mint users ("we tested Monarch, Empower and Credit Karma… Monarch won"). Polish, couples features, and a smooth first-run experience.
- **Users complain:** **Bank connections dropping** and needing manual reconnecting (the #1 complaint). **Duplicate transactions after re-linking**. Support replies taking about 24 hours. Price ($100/year for something Mint gave away free).

### 3. Copilot Money

- **Main tabs:** Dashboard (with a **"To Review" inbox** of new transactions), Transactions, Cash Flow, Accounts, Investments (benchmarked against market indexes), Categories (budgets), **Recurrings** (paid vs. still-due this month), Goals.
- **Look:** Widely called **the best-designed finance app** for Apple users: rich colors, smooth animations, native iOS feel, iOS widgets, Apple Watch, Siri, Mac app. A web version arrived January 2026 but is missing some iOS features (Goals, Cash Flow, Month/Year in Review).
- **Standout features:** **AI categorization that learns from your corrections.** After about 30 reviewed transactions it starts suggesting categories. **Budget "rebalancing"** moves money between categories based on real spending, without changing your total. "Month in Review" and "Year in Review".
- **Price:** No free tier. **$13/month or $95/year**, 1-month trial.
- **Users love:** Design. The review inbox makes staying on top of spending feel like clearing email. Categorization accuracy.
- **Users complain:** **No Android**, so mixed iPhone/Android couples can't share it. The web app lags behind. No free plan.

### 4. YNAB (You Need A Budget)

- **Main tabs:** **Home** (formerly "Spotlight"), **Plan** (the budget: a green **"Ready to Assign"** banner tells you how many dollars still need a job), Accounts, **Reflect** (Spending Breakdown, Net Worth, **Age of Money**: how many days old your money is when you spend it).
- **Look:** Functional and spreadsheet-like on web, friendlier on mobile. Green/teal brand. Strong teaching voice ("give every dollar a job").
- **Standout features:** **Zero-based budgeting** (every dollar assigned). **Targets** (save $X by date Y for each category). **Loan Planner**: enter an extra payment and see time and interest saved. It only handles one debt at a time, not a combined plan. Sharing with family. Lots of free workshops and teaching.
- **Price:** **$14.99/month or $109/year**, 34-day trial. Free for college students (general knowledge, not re-checked).
- **Users love:** The method changes habits. Fans call it life-changing. Few true alternatives for zero-based budgeting.
- **Users complain:** **Price increases** ($84 → $99 → $109 per year). **Steep learning curve.** Sync problems. It needs daily discipline.

### 5. PocketGuard

- **Main screens:** Overview built around one number, **"In My Pocket"** (income minus bills minus savings goals = what's safe to spend, and how long it has to last). Budgets, Bills, Goals, **Debt Payoff Plan**, Transactions.
- **Look:** Simple, number-first mobile app; big green "safe to spend" figure in the middle.
- **Standout features:** "In My Pocket". **Debt payoff planner** (snowball or avalanche style). Unlimited custom rules on Plus (free gets about 5). Bill-lowering tools.
- **Price:** Sources disagree. Some say a very limited free tier, while Ramsey says there's only a 7-day trial. **Plus is about $12.99/month or $74.99/year**, with a lifetime option around $149.99.
- **Users love:** One simple number answers "can I afford this?" Good for people who tend to overspend.
- **Users complain:** **Sync problems with specific banks** (AmEx, HSBC, Marcus, Synchrony, PayPal named). Unanswered support tickets. Trouble cancelling the trial or subscription. The free version is tightly capped.

### 6. Quicken Simplifi

- **Main screens:** Dashboard, **Spending Plan** (income minus bills, transfers and savings = what's safe to spend this month), **Projected Cash Flow** (forecasts your balances **up to 12 months ahead**), Transactions, Reports, Watchlists (track spending on specific things), Savings Goals, Investments (basic), "AI Assist".
- **Look:** Clean, light, card-based, modern "Quicken" look. Clean interface is a common praise.
- **Standout features:** **12-month cash-flow forecast**, so you can see a shortfall coming and move money or delay a purchase. Spending Plan. Very low price.
- **Price:** No free plan. **About $2.99–$3.99/month first year** (billed yearly), renewing around **$5.99–$6.99/month**.
- **Users love:** Cheapest polished option. Forecasting. Categorization learns over time.
- **Users complain:** **Categorization feels random** ("plane tickets classified as coffee"). Some banks won't sync (USAA named). Buggy at times. No couples or joint mode. Weak investment tracking. Promo price jumps at renewal.

### 7. Empower Personal Dashboard (formerly Personal Capital)

- **Main screens:** Net Worth dashboard, Accounts, Cash Flow / Budgeting (light), Investments (holdings, allocation), **Retirement Planner**, **Fee Analyzer** (how much fund fees cost you by retirement), Investment Checkup.
- **Look:** Investment-dashboard style: big net-worth line chart, allocation donut, dense tables. More "brokerage" than "budget app".
- **Standout features:** Retirement planner and fee analyzer. One user found $1,750/year in hidden 401(k) fees.
- **Price:** **Dashboard is free.** They make money from wealth management (about 0.49%–0.89% of assets per year, $100k+ minimum).
- **Users love:** Free. Best free net-worth and investment view.
- **Users complain:** **Sales calls** after you link larger balances. Budgeting is light. Some accounts stop syncing. Paid advisory fees are high, and the SEC fined the firm about $6M over undisclosed advisor incentives.

---

## Part 3 — Comparison table

✓ = has it  ·  ✗ = doesn't  ·  ~ = partly / limited (explained in the notes)

| Feature | **Stride** | Rocket Money | Monarch | Copilot | YNAB | PocketGuard | Simplifi | Empower |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| **Price per month (paid tier)** | **$7** | $7–14 / $15 | $14.99 | $13 | $14.99 | ~$12.99 | ~$3–7 | Free |
| Has a free tier | ✓ | ✓ | ✗ | ✗ | ✗ | ~ | ✗ | ✓ |
| Automatic bank sync | ~ (mock) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| CSV / spreadsheet import | ✓ | ✗ | ✓ | ✓ | ✓ | ✗ | ✓ | ✗ |
| Manual accounts & transactions | ✓ | ~ | ✓ | ✓ | ✓ | ~ | ✓ | ~ |
| Auto-categorization rules | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ~ |
| AI categorization that learns | ~ (CSV only) | ✗ | ✓ | ✓ | ✗ | ✗ | ~ | ✗ |
| "To review" inbox for new transactions | ✗ | ✗ | ✓ | ✓ | ~ | ✗ | ✓ | ✗ |
| One combined Transactions list | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Split a transaction | ✗ | ✗ | ✓ | ✓ | ✓ | ✗ | ✓ | ✗ |
| Tags / notes on transactions | ~ (notes) | ✗ | ✓ | ✓ | ✓ | ✗ | ✓ | ✗ |
| Receipt scanning / attachments | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Category budgets | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ~ |
| Budget rollover | ✓ | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Zero-based / "assign every dollar" | ✗ | ✗ | ~ | ✗ | ✓ | ✗ | ✗ | ✗ |
| "Safe to spend" number | ✗ | ✓ | ~ (Flex) | ✗ | ~ | ✓ | ✓ | ✗ |
| Savings goals | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ~ |
| Auto-saving transfers | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Subscription / recurring detection | ✓ | ✓ | ✓ | ✓ | ~ | ✓ | ✓ | ✗ |
| Bill calendar | ✓ | ~ | ✓ | ✓ | ~ | ✓ | ✓ | ✗ |
| Cancel subscriptions for you | ✗ (links) | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Bill negotiation | ~ (tips) | ✓ | ✗ | ✗ | ✗ | ~ | ✗ | ✗ |
| Bill / overspending alerts (email/push) | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Weekly / monthly recap | ✗ | ~ | ✓ | ✓ | ~ | ✗ | ~ | ✗ |
| Cash-flow report | ✓ | ✓ | ✓ | ✓ | ✓ | ~ | ✓ | ✓ |
| Sankey "money flow" chart | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Cash-flow **forecast** (future balances) | ✗ | ✗ | ~ (Plus) | ✗ | ✗ | ✗ | ✓ | ✗ |
| Net worth tracking | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Physical assets (house, car) | ✓ | ✗ | ✓ | ✓ | ✓ | ✗ | ✗ | ✓ |
| Investment tracking | ~ (manual) | ✗ | ✓ | ✓ | ✗ | ✗ | ~ | ✓ |
| Retirement planner / fee analyzer | ✗ | ✗ | ~ (Plus) | ✗ | ✗ | ✗ | ✗ | ✓ |
| Debt payoff planner (cards, loans) | ✗ | ✗ | ✓ (Goals 3.0) | ✗ | ~ (one loan) | ✓ | ✗ | ✗ |
| Personal IOUs (lent/borrowed) | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Credit score | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| AI chat assistant | ✓ | ✓ (Premium+) | ✓ | ~ | ✗ | ✗ | ✓ | ✗ |
| Free rule-based insights | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ | ✓ |
| Household / partner sharing | ✓ | ✗ | ✓ | ~ | ✓ | ✗ | ✗ | ✗ |
| Customizable dashboard | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | ✓ | ✗ |
| Data export | ✓ | ~ | ✓ | ✓ | ✓ | ~ | ✓ | ~ |
| Web app | ✓ | ✓ | ✓ | ~ | ✓ | ✓ | ✓ | ✓ |
| Native iPhone / Android apps | ~ (PWA) | ✓ | ✓ | iOS only | ✓ | ✓ | ✓ | ✓ |
| Home-screen widgets | ✗ | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| Guided onboarding | ~ (checklist) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Dark mode | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ~ |
| Password reset / Google sign-in | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

_Competitor cells come from the sources at the bottom plus general product knowledge. "~" cells and minor features (exports, widgets, dark mode) are the least verified. Check them in the apps before putting them on a marketing page._

**What this table says:**
- **Stride's strengths:** it's the **cheapest paid app except Simplifi's promo**, it has a **real free tier** (most rivals don't), it already has **household sharing, budget rollover, a bill calendar, CSV import, and an AI coach**, and personal IOUs are something no rival tracks.
- **Stride's biggest gaps:** **real bank sync** (still mock), **alerts/notifications**, a **"safe to spend" number**, a **review inbox**, **debt payoff planning**, **forecasting**, and **password reset**.

---

## Part 4 — What Stride should build (ranked)

### Step zero: finish what's already started (do these before anything new)

| # | What | Why | Tier | Difficulty | Running cost |
|---|---|---|---|---|---|
| 0a | **Turn on real Plaid bank sync.** The code is built and waiting for keys (`src/hooks/usePlaid.js`, `api/plaid/`). | Every competitor syncs automatically, and bank sync is the main thing people pay for. Without it, Pro is mostly an AI chat. | Pro | **Medium** (Plaid approval + testing with real banks, especially the credit-card sign check noted in `api/plaid/_mock-data.js`) | **Yes.** Plaid charges per connected bank per month. Check Plaid's current pricing; it can eat a real share of $7. |
| 0b | **"Forgot password" link + Google sign-in** (`src/pages/Auth.jsx`) | Users who forget a password are stuck today. Every rival has this. | Free | **Easy** (Supabase has both built in) | No |
| 0c | **Remove the launch blockers:** Testing toggles in Settings, `UnderConstruction.jsx`, leftover root files | Avoids people unlocking Pro screens for free and avoids confusion. | — | **Easy** | No |

### Quick wins (easy + high value)

**1. "Safe to Spend" number on the Dashboard**
- **What it is:** One big number: "You can spend **$412** more this month." It's your expected income minus upcoming bills and subscriptions minus what you've promised to your savings goals minus what you've already spent.
- **Who has it:** PocketGuard ("In My Pocket"), Simplifi ("Spending Plan"), Rocket Money ("safe to spend"), Monarch (Flex budgeting).
- **Why users care:** It's PocketGuard's entire pitch, and reviewers call Simplifi's Spending Plan its "standout feature". People want "can I afford this?" answered at a glance, without studying charts.
- **Tier:** **Free.** It's the hook that brings people back daily.
- **Difficulty:** **Easy.** Stride already has income frequency (`src/lib/incomeFrequency.js`), subscriptions and bills (`useSubscriptions.js`), goals and budgets.
- **Running cost:** None.

**2. "To Review" inbox for new transactions**
- **What it is:** A short list on the Dashboard: "7 new transactions to review." Tap one to confirm or fix its category, then it disappears. Like clearing email.
- **Who has it:** Copilot (its signature habit), Monarch, Simplifi.
- **Why users care:** It turns "I should check my spending" into a 30-second daily habit. It's also how categorization gets fixed before it corrupts your budgets. Simplifi users complain loudly about wrong categories ("plane tickets as coffee"), and a review step catches those.
- **Tier:** **Free** (more useful once bank sync is on).
- **Difficulty:** **Easy.** Add a "reviewed" yes/no column to transactions and a Dashboard card.
- **Running cost:** None.

**3. Monthly Recap card ("Your November in review")**
- **What it is:** A card at the start of each month: total spent vs. last month, biggest category, best win ("You spent 30% less on dining!"), savings rate, net worth change. Later, a matching email (see #6).
- **Who has it:** Monarch (Weekly Recap + Month in Review), Copilot (Month & Year in Review).
- **Why users care:** It gives a reason to open the app and a feeling of progress. Design guides call telling people when a decision saved them money "positive reinforcement".
- **Tier:** **Free** card. The AI-written version can be Pro.
- **Difficulty:** **Easy.** `src/lib/insights.js` and `src/lib/savingsRate.js` already calculate most of it.
- **Running cost:** None. An optional AI summary costs a fraction of a cent per user per month with Haiku.

**4. Sankey "where your money went" chart**
- **What it is:** A "river" picture: income on the left splits into streams flowing into Housing, Food, Savings and so on, with stream width matching the amount.
- **Who has it:** Monarch. It's one of their most-shared features.
- **Why users care:** It's the most screenshot-able chart in personal finance, and makes the month click instantly.
- **Tier:** **Free** (good marketing: people share it).
- **Difficulty:** **Easy–Medium.** Recharts, which Stride already uses, has a built-in Sankey chart. Add it to the Cash Flow tab in `src/pages/Analytics.jsx`.
- **Running cost:** None.

**5. Save AI Coach conversations + let the Coach see more**
- **What it is:** Chats stay when you leave the page, with a list of past chats. Give the Coach this month's top merchants, budgets vs. actual, upcoming bills and goals, not just totals.
- **Who has it:** Monarch AI Assistant, Rocket Money Rowan, Simplifi AI Assist.
- **Why users care:** Losing a conversation when you tap away feels broken. Monarch's assistant explains spending, cash flow and net worth because it can see the detail.
- **Tier:** **Pro** (already).
- **Difficulty:** **Easy–Medium.** A new `coach_messages` table plus a richer summary in `src/pages/AICoach.jsx`.
- **Running cost:** **Yes, small.** A bit more data per message means slightly higher Claude costs. Still cents per active user per month on Haiku. Consider a monthly message cap.

### High value, medium effort

**6. Alerts: bill reminders, low balance, over-budget, weekly recap email**
- **What it is:** An email (later, phone notifications) like "Netflix renews tomorrow ($15.49)", "You've used 90% of your Dining budget", or "Your weekly recap is ready".
- **Who has it:** All seven, in some form.
- **Why users care:** Today Stride only helps when you remember to open it. Alerts are what stop late fees and surprise renewals, which is the main reason people use Rocket Money.
- **Tier:** Basic bill reminders **Free**. Custom alerts and push **Pro**.
- **Difficulty:** **Medium.** A daily scheduled job (Vercel Cron or Supabase scheduled function) plus an email service. Web push on iPhone only works if the app is added to the home screen.
- **Running cost:** **Yes, small.** Email services like Resend or Postmark have free tiers, then about $10–20/month.

**7. Real Debt Payoff Planner (credit cards, student loans, car, mortgage)**
- **What it is:** List your debts with balance, interest rate and minimum payment. Pick **Avalanche** (highest interest first, saves the most money) or **Snowball** (smallest balance first, quick wins). See your debt-free date, total interest, and how an extra $100/month changes it.
- **Who has it:** PocketGuard (Plus), Monarch (Goals 3.0 treats debt separately). YNAB has a Loan Planner, but reviewers note it "focuses on just one debt at a time."
- **Why users care:** Debt payoff is one of the biggest reasons people start budgeting. A combined plan across all debts is a gap even YNAB hasn't filled. Stride's current "Loans & Debts" is a person-to-person IOU tracker, which isn't what a Pro buyer expects from the name.
- **Tier:** **Pro.** It makes the Pro "Loans & Debts" promise real. Keep IOUs as a tab inside it.
- **Difficulty:** **Medium.** The math is simple. Stride's `src/lib/loanMath.js` is a start. Mostly UI work in `src/pages/Loans.jsx`.
- **Running cost:** None.

**8. Cash-flow forecast ("Will I run short before payday?")**
- **What it is:** A line chart of your checking balance for the next 30–90 days (later 12 months), drawn from your paydays, bills and subscriptions. Red warning if it dips below $0 or a minimum you choose.
- **Who has it:** Simplifi (12 months, its "signature feature"), Monarch (short projection in Core, full Forecasting in its $199+ Plus tier).
- **Why users care:** It prevents overdrafts and late fees. Monarch charges double for full forecasting, so offering it at $7 is a strong selling point.
- **Tier:** **Pro.**
- **Difficulty:** **Medium.** Stride already knows recurring income and bills (`incomeFrequency.js`, `useSubscriptions.js`, `BillCalendar.jsx`).
- **Running cost:** None.

**9. One "Transactions" page (merge Income + Expenses), plus split and tags**
- **What it is:** One searchable list of all money in and out, with filters. Let a user **split** one charge (a $120 Target trip into $80 groceries + $40 household) and add **tags** like "vacation" or "reimbursable".
- **Who has it:** All rivals have one list. Monarch, Copilot, YNAB and Simplifi have splits. Monarch, Copilot and Simplifi have tags.
- **Why users care:** Splits and tags are among the most requested features in budgeting forums. Big-box store purchases ruin category accuracy without splits.
- **Tier:** **Free** (list and tags), **Free** (splits).
- **Difficulty:** **Medium.** Splits touch budget math everywhere. Keep Income and Expenses as filtered views so nothing breaks.
- **Running cost:** None.

**10. Better household features**
- **What it is:** Show member names (not "Household member"), mark transactions as "Mine / Partner / Ours", and assign a transaction for a partner to review.
- **Who has it:** Monarch (built for couples), YNAB (sharing). Copilot can't do mixed iPhone/Android couples, a common complaint.
- **Why users care:** Couples are a big, loyal market. Monarch's top selling point over YNAB is couples support. Stride already has the hard part (`src/hooks/useHousehold.js`).
- **Tier:** **Free** to share, **Pro** for the extras (or count the household as one Pro subscription, like Monarch).
- **Difficulty:** **Easy–Medium.**
- **Running cost:** None.

**11. Budget styles + "rebalance" button**
- **What it is:** Let users pick **Category budgets** (today's style) or **Flex budget** (one "everything else" number after fixed bills and savings, like Monarch). Add a **Rebalance** button that moves money between categories based on real spending without changing the total, like Copilot.
- **Who has it:** Monarch (Flex/Category), Copilot (Rebalance), YNAB (zero-based "Ready to Assign").
- **Why users care:** YNAB's biggest complaint is that it's too strict and hard to learn. Flex gives beginners a simple start. Rebalance fixes the "my budget is always wrong" frustration.
- **Tier:** **Free.**
- **Difficulty:** **Medium.** Changes in `src/pages/Budgets.jsx`.
- **Running cost:** None.

### Bigger projects (later)

| # | Feature | Who has it | Why users care | Tier | Difficulty | Running cost |
|---|---|---|---|---|---|---|
| 12 | **Link brokerage / 401(k) accounts** (Plaid Investments) | Monarch, Copilot, Empower | Manual entry of holdings is tedious. Monarch was criticized until it added investments. | Pro | Medium | **Yes** (extra Plaid product fee) |
| 13 | **Retirement planner + fee checker** ("Will I have enough? Are fees eating my returns?") | Empower (its best-loved tool), Monarch Plus | One Empower user found $1,750/year in fees. Ties into your separate Stride Investment Simulator project. | Pro | Medium–Hard | None (math only) |
| 14 | **Receipt scanning** (snap a photo, AI fills in merchant, amount, category) | Monarch (new in 2026) | Good for cash or manual users and for splitting receipts. | Pro | Medium | **Yes** (Claude vision call per receipt + file storage) |
| 15 | **Customizable dashboard** (show, hide and reorder cards) | Monarch, Simplifi | Stride's Dashboard is crowded. Letting people hide sections fixes that. | Free | Medium | None |
| 16 | **Native app / home-screen widgets** | Copilot, Monarch, Rocket, YNAB | Widgets keep "safe to spend" in view. The PWA can't do real widgets. | Free | **Hard** (wrap with Capacitor or similar; App Store review) | Apple $99/yr, Google $25 once |
| 17 | **Subscription cancel guides** (step-by-step "how to cancel Netflix") | Rocket Money does it for you | Real cancel-for-you needs a staff team. Rocket users also complain about its fees. A free guide is the honest middle ground. | Free | Easy (content) | None |
| 18 | **Credit score** | Rocket Money | Nice to have, but competitors bundle it free and it needs a paid credit-bureau partner. | — | Hard | **Yes** (bureau fees) |
| 19 | **Auto-saving transfers / bill negotiation** | Rocket Money | Requires moving money or a call-center team, plus legal risk (see the CFPB complaint). **Recommendation: skip.** | — | Hard | Yes |

### Free vs. Pro after these changes (suggested)

- **Free:** budgets (category + flex), goals, CSV import, manual accounts, net worth, subscriptions + bill calendar, **Safe to Spend**, **review inbox**, **monthly recap card**, **Sankey chart**, **single Transactions list with splits/tags**, basic bill-reminder emails, household sharing.
- **Pro ($7):** bank sync, investment tracking (manual + linked), **debt payoff planner**, **cash-flow forecast**, AI Coach with saved chats, AI categorization, custom alerts, receipt scanning (later), retirement planner (later).

At $7, Stride Pro would include forecasting (Monarch charges $199+/year for its full version) and a multi-debt payoff plan (YNAB doesn't have one). That's a clear pitch: **"Monarch-level features at half the price, with a real free tier."**

---

## Part 5 — Design notes (to feel as polished as Monarch / Rocket Money)

1. **Switch light mode to a neutral, white-card look.** Light mode is now a blue page (`#2a7ab8`) with see-through white "glass" cards and white text. Monarch, Rocket, Copilot and Simplifi all use a white or very light gray background, near-black text, and **one** brand color for buttons and highlights. White text on mid-blue is harder to read, and it makes red/green money colors look muddy, which the comments in the CSS already work around. Keep the blue as the accent (buttons, active nav, charts).
   → `src/index.css` (the `:root` color variables, lines ~6–60; `.card` around line 120)

2. **Dark mode: stop making all text green.** In dark mode every heading and number is emerald (`--text-primary: #10b981`, muted text `#34d399`). Rivals use white and gray text and save green for "money in / good". Otherwise green numbers can't signal "positive" because everything is green.
   → `src/index.css` (the `.dark` block)

3. **Lighter font weights, bigger key numbers.** Titles and stat numbers use `font-black` (900, the heaviest weight). Polished apps use semibold or bold (600–700) and make the **one** key number big (for example 36–40px "Safe to Spend"), with smaller supporting numbers. Keep Inter and the `tnum` setting (lines up digits; already good).
   → `src/components/ui.jsx` (`PageHeader`, `StatCard`), then search pages for `font-black`

4. **Show change, not just totals.** Every stat card should say how it moved: "$2,340 spent · ▼ 12% vs. October" in green or red. Monarch's recap and Copilot's dashboard lead with the change.
   → `src/components/ui.jsx` (`StatCard`: add a `change` prop), `src/pages/Dashboard.jsx`

5. **Fewer pie charts, one chart color palette.** The Dashboard shows two pies back to back, and Analytics uses pies too. Pies are hard to compare. Monarch and Copilot mostly use **horizontal bars with merchant or category icons**, stacked monthly bars, and smooth line or area charts. Analytics also hard-codes its own rainbow `PIE_COLORS` instead of the shared palette. Use one palette everywhere, softer gridlines, no chart borders, and rounded bar ends.
   → `src/pages/Dashboard.jsx` (pies ~line 330 and 371), `src/pages/Analytics.jsx` (`PIE_COLORS` line ~29), `src/lib/chartTheme.jsx`

6. **Calmer Dashboard.** The Dashboard has about 10 sections. Top-tier apps lead with 3 things: **the key number** (Safe to Spend), **what needs attention** (review inbox, bills due soon), and **one trend chart**, then everything else below or behind "See all". Move "Quick access" tiles out, since the nav already does that job.
   → `src/pages/Dashboard.jsx`

7. **Mobile bottom bar like the rivals.** Today's bar is Home · Accounts · Coach · Analytics · More. Monarch, Copilot and Rocket put daily-use screens there: **Home · Transactions · Budget · Recurring · More**. Coach can be a floating button or a Dashboard card.
   → `src/components/Layout.jsx` (`BOTTOM_ITEMS`, `MORE_ITEMS`, `NAV_SECTIONS`)

8. **Plain-language subtitles.** Some page subtitles describe the database, not the user's benefit. Examples: "Full picture — manual entries + account transactions" (Analytics), "All spending — manual entries & account transactions" (Expenses). Try "Where your money went" and "Everything you've spent".
   → `src/pages/Analytics.jsx` (~line 188), `src/pages/Expenses.jsx` (~line 212), `src/pages/NetWorth.jsx` (~line 124)

9. **Empty states that show the payoff.** `EmptyState` is an icon plus a sentence. Better: a faded preview of what the screen *will* look like (sample chart), one clear button, and optionally **"Try with sample data"** so new users can explore before connecting a bank. Smashing Magazine's guidance: an empty state should never be "a dead end".
   → `src/components/ui.jsx` (`EmptyState`), used across all pages

10. **A real 3-step welcome after sign-up.** Today a new user lands straight on the Dashboard with a checklist. Rivals walk you through it: (1) "What's your main goal?" (save more, pay off debt, stop overspending), (2) your monthly take-home pay, (3) connect a bank or import a CSV. Then land on a Dashboard that already shows a Safe to Spend number. Use the goal answer to choose which cards appear first.
    → `src/pages/Auth.jsx` (after sign-up), new onboarding page in `src/pages/`, `src/components/SetupChecklist.jsx`, `src/App.jsx` (route)

11. **Spacing and card consistency.** Use one card padding (for example 20px desktop, 16px mobile), a consistent 16–24px gap between cards, one border radius (cards 16–18px, buttons and inputs 12px; already close), and a soft shadow instead of visible borders in light mode. `StatCard`'s colored left border strip looks dated next to Monarch's flat cards. Use a small colored icon chip instead.
    → `src/index.css` (`.card`, `.btn-*`, `.input-field`), `src/components/ui.jsx`

12. **Money formatting rules.** Use the same rules everywhere: `$1,234` (no cents) in big headline numbers, `$1,234.56` in lists, `$1.2k` only on chart axes, minus sign or red for money out, green "+" for money in. Analytics currently has its own `fmtShort`.
    → `src/lib/format.js` (single source), `src/pages/Analytics.jsx` (`fmtShort`)

---

## Sources

**Rocket Money**
- [Rocket Money — How much does Rocket Money cost?](https://www.rocketmoney.com/learn/personal-finance/how-much-does-rocket-money-cost)
- [Rocket Money Help Center — pricing / bill negotiation change](https://help.rocketmoney.com/en/articles/2217739-how-much-does-rocket-money-cost)
- [Rocket Money Terms of Service](https://rocketmoney.com/terms)
- [The Penny Hoarder — Rocket Money Review 2026](https://www.thepennyhoarder.com/budgeting/rocket-money-review/)
- [CNBC Select — Rocket Money review](https://www.cnbc.com/select/rocket-money-review/)
- [Wall Street Survivor — Premium vs Premium+ (Rowan)](https://www.wallstreetsurvivor.com/rocket-money-premium-vs-premium-plus/)
- [Rocket Money — What is Rocket Money](https://www.rocketmoney.com/learn/personal-finance/what-is-rocket-money)
- [Rocket Money onboarding page](https://onboarding.rocketmoney.com/pfm)
- [Motley Fool — Is Rocket Money worth paying for?](https://www.fool.com/money/banks/articles/is-rocket-money-worth-paying-for-heres-what-you-really-get)
- [Trustpilot — Rocket Money reviews](https://www.trustpilot.com/review/rocketmoney.com?page=5)
- [BBB — Rocket Money complaints](https://prod.bbb.org/us/md/silver-spring/profile/billing-services/rocket-money-inc-0241-236043013/complaints)
- [ConsumerAffairs — Rocket Money (Truebill)](https://www.consumeraffairs.com/finance/truebill.html)
- [EPIC — CFPB complaint (allegations)](https://epic.org/wp-content/uploads/2022/12/CFPB-Complaint-Final-Draft.pdf)
- [Inquirer — Rocket Money reviews and ratings 2026](https://usa.inquirer.net/166883/rocket-money-reviews-and-ratings)

**Monarch Money**
- [The Penny Hoarder — Monarch Money Review 2026](https://www.thepennyhoarder.com/budgeting/monarch-money-review/)
- [Motley Fool — Monarch Money review](https://www.fool.com/money/personal-finance/monarch-money-review)
- [NerdWallet — Monarch Money review](https://www.nerdwallet.com/finance/learn/monarch-money-app-review)
- [CNBC Select — Monarch review](https://www.cnbc.com/select/monarch-money-budgeting-app-review/)
- [Monarch — Visualize your cash flow (Sankey)](https://www.monarch.com/blog/visualize-your-cash-flow-like-never-before)
- [Monarch — Budgeting features](https://www.monarch.com/features/budgeting)
- [Monarch — Winter Release (AI Assistant, Weekly Recap, Goals)](https://www.monarch.com/blog/winter-release)
- [Monarch Help — About Monarch's AI features](https://help.monarch.com/hc/en-us/articles/16116906962452-About-Monarch-s-AI-Features)
- [Monarch Help — Monarch Plus tier](https://help.monarch.com/hc/en-us/articles/48349699981972-Monarch-Plus-Tier)
- [Monarch — Introducing Monarch Plus](https://www.monarch.com/blog/monarch-plus)
- [Getfinny — Monarch Core vs Plus 2026](https://getfinny.app/blog/monarch-money-core-vs-plus-2026)
- [Sacra — Monarch Money profile](https://sacra.com/c/monarch-money/)
- [Trustpilot — Monarch Money](https://fi.trustpilot.com/review/www.monarchmoney.com)
- [SaaSWorthy — Monarch reviews](https://www.saasworthy.com/product/monarch-money/reviews)
- [Gerald — Monarch reviews](https://joingerald.com/learn/cash-advance/monarch-reviews)
- [Monarch Help — Troubleshooting](https://help.monarch.com/hc/en-us/sections/32460829518740-Troubleshooting)

**Copilot Money**
- [The Penny Hoarder — Copilot Money Review 2026](https://www.thepennyhoarder.com/budgeting/budgeting-copilot-money-review/)
- [Copilot — App Store listing](https://apps.apple.com/us/app/id1447330651)
- [Copilot — Pricing](https://copilot.money/pricing/)
- [Copilot — Compare vs YNAB](https://www.copilot.money/compare/ynab)
- [Copilot Help — Dashboard tab](https://intercom.help/copilotmoney/en/articles/6045480-dashboard-tab-overview)
- [Copilot Help — Quick start guide](https://help.copilot.money/en/articles/11157550-quick-start-guide)
- [Copilot Help — Copilot for web](https://help.copilot.money/en/articles/11780342-copilot-money-for-web)
- [9to5Mac — Copilot Money now on the web](https://9to5mac.com/2026/01/01/copilot-money-brings-clarity-to-your-finances-now-on-the-web/)
- [Money with Katie — Copilot review](https://moneywithkatie.com/copilot-review-a-budgeting-app-that-finally-gets-it-right/)
- [GOBankingRates — Copilot review](https://www.gobankingrates.com/saving-money/budgeting/copilot-app/)
- [Freenance — Copilot Money review 2026](https://freenance.io/products/copilot-money-review-2026-budgeting-app-iphone-best-design/)

**YNAB**
- [The Penny Hoarder — YNAB Review 2026](https://www.thepennyhoarder.com/budgeting/ynab-review/)
- [YNAB Support — The Plan header (Ready to Assign)](https://support.ynab.com/en_us/the-plan-header-BkmiuJ_C9.md)
- [YNAB Support — Reflect](https://support.ynab.com/en_us/reflect-in-ynab-B1GJsrWkj)
- [YNAB Support — Age of Money](https://support.ynab.com/en_us/age-of-money-H1ZS84W1s.md)
- [YNAB Support — At Home in YNAB](https://support.ynab.com/en_us/spotlight-BkdHBZUokg.md)
- [YNAB — Loan Planner](https://www.ynab.com/ynab-loan-planner/)
- [YNAB Support — Getting out of debt](https://support.ynab.com/en_us/getting-out-of-debt-ByMlJW_C9)
- [Rob Berger — Best debt payoff apps](https://robberger.com/best-debt-payoff-apps/)
- [Trustpilot — YNAB](https://www.trustpilot.com/review/youneedabudget.com)
- [Pocketclear — YNAB complaints (competitor-written)](https://pocketclear.app/blog/ynab-complaints-problems.html)
- [Fortune — YNAB pros and cons](https://fortune.com/article/ynab-pros-and-cons)

**PocketGuard**
- [The Penny Hoarder — PocketGuard Review 2026](https://www.thepennyhoarder.com/budgeting/pocketguard-review/)
- [Ramsey Solutions — PocketGuard review](https://www.ramseysolutions.com/budgeting/pocketguard-budgeting-app-review)
- [NerdWallet — PocketGuard review](https://www.nerdwallet.com/finance/learn/pocketguard-app-review)
- [Experian — PocketGuard review](https://experian.com/blogs/ask-experian/pocketguard-budgeting-app-review/)
- [Money Crashers — PocketGuard review](https://www.moneycrashers.com/pocketguard-review/)
- [Money.ca — PocketGuard review](https://money.ca/managing-money/budgeting/pocketguard-canada-review)
- [Trustpilot — PocketGuard](https://ca.trustpilot.com/review/pocketguard.com)
- [Gerald — PocketGuard app](https://joingerald.com/learn/financial-wellness/pocketguard-app)

**Quicken Simplifi**
- [The Penny Hoarder — Simplifi Review 2026](https://www.thepennyhoarder.com/budgeting/simplifi-app/)
- [Money Crashers — Simplifi review 2026](https://www.moneycrashers.com/simplifi-quicken-review/)
- [Quicken — Simplifi product page](https://quicken.com/simplifi)
- [Quicken — Simplifi AI Assist](https://www.quicken.com/products/simplifi-ai-assist/)
- [Quicken blog — Cash flow software 2026](https://quicken.com/blog/best-personal-finance-software-for-cash-flow-and-expense-tracking)
- [Simplifi Community — "Why is the transaction categorization so bad"](https://community.simplifimoney.com/discussion/14378/why-is-the-transaction-categorization-so-bad)
- [Simplifi Community — "Festivus grievances"](https://community.simplifimoney.com/discussion/16119/festivus-is-over-but-i-still-have-grievances)
- [Quicken Community — Reviewed transactions not syncing](https://community.quicken.com/discussion/7943435/reviewed-transactions-not-syncing-mobile-desktop)
- [CBS News — Simplifi review](https://www.cbsnews.com/news/quicken-simplifi-product-review)
- [Gerald — Simplifi reviews](https://joingerald.com/learn/financial-wellness/quicken-simplifi-reviews)

**Empower**
- [Rob Berger — Empower review (2026)](https://robberger.com/empower-review/)
- [The Penny Hoarder — Empower App Review 2026](https://www.thepennyhoarder.com/budgeting/empower-app-review/)
- [Financial Samurai — Empower Personal Dashboard review](https://www.financialsamurai.com/empower-personal-dashboard-review/)
- [Benzinga — Empower retirement planner tested](https://www.benzinga.com/money/empower-personal-dashboard-review-retirement-planner-tool-tested)
- [MyBankTracker — Empower 2026 review](https://www.mybanktracker.com/blog/investing/personal-capital-review-310564)
- [BestGuide — Personal Capital / Empower review](https://bestguide.com/review/personal-capital-empower-retirement-planning/)
- [BankSync — "Free tools, endless upsells"](https://banksync.io/blog/empower-personal-dashboard-alternative)
- [HumbleDollar — "Off the hook"](https://humbledollar.com/2022/04/off-the-hook/)
- [Trustpilot — Personal Capital](https://ca.trustpilot.com/review/personalcapital.com)

**Mint shutdown / where users went**
- [Engadget — Intuit is shutting down Mint](https://www.engadget.com/intuit-is-closing-down-mint-its-popular-free-budget-tracking-app-054145229.html)
- [CNBC Select — Mint alternatives](https://www.cnbc.com/select/mint-budgeting-app-is-going-away-here-are-some-alternatives/)
- [Intuit Community — "What are you moving to?"](https://ttlc.intuit.com/community/other-financial-discussions/discussion/what-are-you-moving-to-now-that-mint-is-shutting-down/00/3106588)
- [NerdWallet — Mint closing: how to pick a new service](https://www.nerdwallet.com/article/finance/mint-app-closing-what-it-means-how-to-pick-a-new-budget-service?lv=true)

**Design / onboarding**
- [Smashing Magazine — The role of empty states in user onboarding](https://smashingmagazine.com/2017/02/user-onboarding-empty-states-mobile-apps)
- [UX Planet — Design practices for personal finance apps](https://uxplanet.org/using-design-practices-to-build-better-personal-finance-apps-f865663d01d)
- [Appcues — Fintech onboarding examples](https://appcues.com/blog/fintech-onboarding-examples)
