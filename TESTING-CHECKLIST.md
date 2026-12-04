# Stride: test checklist for the `feature/ui-and-retention` branch

Work through this once as a **Free** user and once as a **Pro** user.
Tick each box as you go. If something doesn't match, note what you saw and on which screen.

Test on **your phone** as well as a computer. Every new piece was built to work on small screens.

---

## Before you start: switching a test account between Free and Pro

There are two ways. Use **A** for quick checks and **B** when you need everything to really work.

### A. Quick switch: only changes what you *see*, only on this browser
Good for checking locks, badges and popups. Pro features that run on the server (AI Coach chat, bank sync, AI categorizing) will still refuse, because the server checks your real plan.

- **Free account → see it as Pro:** Settings → Stride Pro → **"Give Pro for free (testing)"** → enter the dev password (`devtool`) → Unlock.
  To undo: Settings → "Testing (remove before launch)" → **Turn off**.
- **Real Pro account → see it as Free:** Settings → "Testing (remove before launch)" → **View as Free**.
  To undo: **Restore Pro view**.
- **After switching, refresh the page** (pull down on your phone, or press F5) so every screen picks up the change.

### B. Real switch: the account really becomes Pro or Free everywhere
1. Open **supabase.com** → your project → **Authentication → Users**. Find the test account and copy its **User UID**.
2. Go to **Table Editor → `subscriptions`**.
   - **Make Pro:** find the row with that `user_id` and set `status` to `active`. If there's no row, click **Insert row**, paste the UID into `user_id`, set `status` to `active` and save.
   - **Make Free:** set `status` back to `free`. Don't delete the row.
3. Refresh Stride.

> Use a **test account**, not a real customer, so nobody's billing gets mixed up.
> Real Stripe checkout charges a real card unless Stripe is in test mode.

---

## 1. Expandable transactions (Free AND Pro)
- [ ] Home → **Recent Activity**: tap a transaction. It opens and shows details (amount, date, category, account, etc.). Tap again and it closes.
- [ ] Opening another transaction closes the first one.
- [ ] **Accounts** → transactions list: same behaviour. Swiping a row still works as before.
- [ ] Long names wrap neatly on a phone and don't overflow.

## 2. Pro locks on Home
**Free:**
- [ ] The **AI Coach** banner and the **Subscription alerts** card (if shown) have a small **PRO** badge and look slightly faded.
- [ ] Tapping one opens a popup: "*… is a Pro feature*", "*$6.99/month*", **Upgrade to Pro** and **Maybe later**.
- [ ] **Maybe later** (or the Esc key) closes it. **Upgrade to Pro** goes to the normal Stripe checkout.
- [ ] The **+ Add** menu: Subscription and Investment show a PRO badge and open the same popup. Loan/Debt has no badge and opens the add-debt form.
- [ ] Quick-access tiles: **Bank Sync** and **Investments** show a PRO badge and open the popup. **Loans & Debts** opens normally.
- [ ] Loans & Debts (free): you can add credit cards, personal loans, medical and other debt and use the Payoff Plan. Student Loan, Mortgage and Auto Loan, the Student Loans tab and **Connect loans** show a PRO badge and open the upgrade popup.

**Pro:**
- [ ] No PRO badges anywhere. The AI Coach banner opens the Coach, and the tiles and Add menu open their pages normally.

## 3. Recurring charges
Built into sections 4, 7 and 8. Nothing separate to test.

## 4. One free AI insight a month
**Free:**
- [ ] With a few weeks of imported spending, Home shows a **free insight** card with one specific tip that includes a $ amount.
- [ ] Below it are 3 blurred "more insights" teasers and an **Unlock with Pro** button that opens the upgrade popup.
- [ ] Refresh the page a few times: **the same insight** comes back. It doesn't change or use more AI.
- [ ] On an account with no transactions, the card asks you to **import transactions** instead.

**Pro:**
- [ ] The free insight card is **not shown**. Pro users have the full AI Coach.

## 5. Import reminder
**Free:**
- [ ] If your last CSV import was **more than 7 days ago**, a reminder banner appears on Home and Accounts, saying how many days ago.
- [ ] **Import now** opens the import screen. **Learn about Pro** opens the upgrade popup.
- [ ] **X** hides it. It stays hidden for **3 days**, then comes back if you still haven't imported.
- [ ] Accounts → Import: a short note says Pro syncs your bank automatically.
- [ ] After a successful import, the reminder goes away.
- [ ] A brand-new account that has **never** imported does not see the reminder.

**Pro:**
- [ ] The reminder banner and the Pro note on the import screen are **not shown**.

## 6. Celebrations (Free AND Pro)
- [ ] Create your **first goal** → a small popup with confetti: "You set your first goal".
- [ ] Add money to that goal to pass **25%**, then **50%**, **75%** and **100%** → one celebration each time.
- [ ] Jump straight from 0% to 80% → you see only the **75%** one, not three in a row.
- [ ] Create your **first budget** → "You created your first budget".
- [ ] Your **first CSV import** → "First import done".
- [ ] Each celebration shows **only once**, even on another phone or computer.
- [ ] At most 3 show per visit. Each disappears after about 7 seconds or with the X.
- [ ] On a phone, the popup sits **above the bottom menu**, not behind it.
- [ ] (Harder to test) Staying under your budgets for 3 full weeks in a row → "Under budget 3 weeks in a row".

## 7. Bill & subscription alerts (Free AND Pro)
Needs a few months of a repeating charge (e.g. Netflix, a gym, insurance) in your imports.
- [ ] Home shows **Upcoming bills & subscriptions** with each charge, its date and a total for the next 30 days. "Show more" expands the list.
- [ ] Groceries, one-off purchases, paychecks and transfers are **not** listed.
- [ ] A **bell** appears at the top (phone) or next to the Stride logo (computer).
- [ ] If a charge is due in **1–3 days**, the bell shows a **red number**. Tapping it lists those charges and the number goes away.
- [ ] "See all upcoming…" in the bell scrolls to the Home card.
- [ ] Settings → Notifications → **Bill & subscription alerts: Off** → the bell and the Home card disappear. Turn it back **On** → they return.
- [ ] The setting carries over to your other devices.
- **Free:** [ ] The card says it's based on your imports, with a "**Pro keeps it up to date**" link that opens the upgrade popup.
- **Pro:** [ ] The card says your bank sync keeps it up to date (no upgrade link).

## 8. "Stride helped you save" and cancelling (Free AND Pro)
- [ ] On the upcoming bills card, each charge has a **Cancel?** link. Tapping it opens a popup:
  - [ ] A link to the company's cancel page. For companies Stride doesn't know, it says **"Search how to cancel …"**.
  - [ ] **I cancelled it** → "Marked as cancelled", with **Undo**. The charge leaves the upcoming list.
  - [ ] **I want to cancel (remind me)** → the charge gets a "**Planning to cancel**" tag and its link changes to "**Did you cancel?**".
- [ ] The **Stride helped you save $X** card does **not** appear while the amount is $0. Right after you cancel, it's still $0.
- [ ] Once a cancelled subscription's billing date has passed (plus 3 days) with no new charge, the card appears. Tapping it shows the breakdown, e.g. "Cancelled Aug 10 · 4 charges skipped × $17.99".
- [ ] "Planning to cancel" items are listed underneath but **not** added to the total.
- [ ] If that company charges you again after you marked it cancelled, it counts $0 and the card suggests double-checking.

## 9. Weekly recap email (on hold)
Email isn't set up yet, so:
- [ ] Settings → Notifications shows **only** "Bill & subscription alerts". There's no email switch or test button yet.
- When you set up email later (see the Resend guide from our chat), the **Weekly recap email** switch and **Send me a test recap** button appear on their own.

---

## Things that should still work exactly as before
- [ ] Sign in / sign out
- [ ] Adding income, expenses, goals and budgets
- [ ] **CSV import.** This was actually broken on `main` (a missing import crashed it). It's fixed on this branch.
- [ ] Upgrade → Stripe checkout → back to the app as Pro
- [ ] AI Coach (Pro)
- [ ] Dark mode and the Clean/Classic style switch
- [ ] Export CSV and Clear All Data in Settings

---

## Before launching publicly
- Remove the **testing tools**: the "Give Pro for free (testing)" link, the dev password and the "Testing (remove before launch)" section in Settings. Anyone could find that password in the website's code. It can only change what someone *sees*, not unlock paid server features, but it shouldn't ship.
- This branch has **not** been merged into `main`. Merging and deploying are up to you.
