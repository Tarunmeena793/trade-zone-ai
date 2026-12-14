# TradingT — Subscription plan (to build on 16 Dec 2026)

Saved on 14 Dec 2026 so we can pick this up "परसों". Nothing here is live yet.

## Goal
Paid plans unlock the AI features. Free users can still open the site, see live charts, zones and liquidity, so they get a taste and upgrade.

## Plans (prices are a first draft — Tarun to confirm)
| Plan | Price (draft) | What it unlocks |
|---|---|---|
| Free | ₹0 | Live charts, all timeframes, drawing tools, buy/sell zones, liquidity, search, calendar list |
| Pro | ₹499 / month | Voice assistant (ask by voice or text), voice commands, AI trade signals (auto + Check now), AI news summary, "Why this trade", Explain aloud, HD cloud voice |
| Pro yearly | ₹4,999 / year | Same as Pro, about 2 months free |
| Free trial | 3 days of Pro | Once per account |

Usage caps inside Pro (protects the AI bill): about 150 AI questions a day, auto signals at most every 5 minutes.

## Features that will be locked for free users
- Voice assistant answers (orb, typed questions, quick question buttons)
- Voice commands that call the AI (simple local commands like "5 मिनट का चार्ट" can stay free)
- AI trade signals: Auto signals switch and Check now
- "What is happening today?" AI summary (headlines + economic calendar stay free)
- Explain aloud, Read aloud, cloud HD voices
- Chart screenshot / CSV analysis
- Chrome extension panel's AI parts (the chart in the panel stays free)

Locked buttons show a small 🔒 and open the "Upgrade to Pro" sheet.

## How it will be built
1. **Payments: Razorpay Subscriptions** (UPI AutoPay, cards, net banking; works for Indian users).
   - Tarun: create Razorpay account, complete KYC (PAN, bank account, business details), create Plans in dashboard.
   - Vercel env vars: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_MONTHLY`, `RAZORPAY_PLAN_YEARLY`.
2. **Database: Supabase table `subscriptions`**
   - columns: `user_id` (auth.users id), `plan` (free/pro), `status` (active/cancelled/past_due), `current_period_end`, `razorpay_subscription_id`, `trial_used`.
   - Row Level Security: a user can only read their own row; only the server (service role) writes.
   - Vercel env var: `SUPABASE_SERVICE_ROLE_KEY` (server only, never in the page).
3. **New API routes**
   - `/api/subscribe` — creates a Razorpay subscription for the logged-in user and returns its id for Razorpay Checkout.
   - `/api/razorpay-webhook` — verifies the Razorpay signature, then updates the `subscriptions` row (activated, charged, cancelled, halted).
   - `/api/me` — returns the user's plan and expiry.
4. **Server-side checks (the real lock)**
   - `/api/ask`, `/api/tts` and the news summary verify the user's Supabase login token and check `subscriptions` before calling Anthropic or Google. A locked feature cannot be used just by editing the page.
   - Per-user daily AI counter (Supabase table `usage`).
5. **Website changes**
   - "Upgrade to Pro" sheet with plans, Razorpay Checkout, trial button.
   - Plan badge next to the account (Free / Pro · renews 16 Jan).
   - Manage plan: cancel anytime, invoices from Razorpay.
   - 🔒 on locked buttons, friendly upgrade prompts in Hindi and English.
6. **Legal pages (needed by Razorpay)**: Terms, Privacy, Refund/Cancellation policy, Contact, and a clear "not investment advice / educational analysis" disclaimer on every signal.

## Things to check before going live
- A lawyer's view on SEBI (Research Analyst rules) for paid trade ideas, especially Indian stocks.
- Exness, XM and Vantage are on the RBI Alert List — don't promote them in paid marketing.
- Raise plans when users grow: Vercel Pro, Supabase Pro, Anthropic spend limit.
- GST registration if revenue crosses the threshold (ask a CA).

## What Tarun needs ready on the day
- Razorpay account with KYC done (or started) and the API keys.
- Final prices for Monthly / Yearly / Trial.
- Supabase service role key (we'll add it in Vercel together; never share it in chat).
