# SpendLog Native — Tasks

Updated 2026-12-02. The app now talks to the **same Supabase project as
`../budget`** instead of the Laravel API. The web app's services are copied into
`src/backend/` and wrapped by adapters in `src/api/endpoints/*`, which keep the
shapes the screens already use (string money, `uuid`, `Paginated<T>`).

## Done — Supabase migration

- [x] `@supabase/supabase-js` client with AsyncStorage sessions (`src/backend/lib/supabase.ts`), `.env` / `.env.example` keys
- [x] Shared services from `budget` in `src/backend/services`, RN shims for `localStorage` and i18n
- [x] Error layer: PostgREST / Auth errors read as 401 / 403 / 404 / 409 / 422 (`src/api/client.ts`)
- [x] Auth: email-or-username sign-in, register → six-digit confirm screen, forgot / reset by code, sign-out, session restore
- [x] Expenses, categories, budgets, dashboard, reports, income + sources, recurring, savings, borrowings, activity, profile + avatar, preferences, branding
- [x] Admin: users (role, status, photo, **per-user permissions**), FAQs, spending, branding, colours
- [x] Client-side KHR → USD at the admin's rate (the server used to do this)
- [x] Report export as CSV built on the device (no server for PDF / XLSX)
- [x] Typecheck, lint (0 errors), 32 jest tests, web + Android bundles export

## Done — audit carry-over

- [x] Permission-aware UI using `budget`'s permission model (`src/store/permissions.ts`)
- [x] Tabs without view permission show a lock; dashboard redirects to the first openable tab (AUDIT #6, #7)
- [x] Inline "new category" follows `categories.create` (AUDIT #2)
- [x] Budget sheet hides Save / Remove per permission
- [x] Previous-period comparison steps from the normalised month start (AUDIT #5)

## Done — budgets flow

- [x] Over-budget alert card, status labels (On track / Near limit / Over budget), category filter

## Before first run — needs you

- [ ] Supabase **Reset password** email template must include `{{ .Token }}` for the code screen
- [ ] Sign in on a device / Expo web against the real project and walk each screen (not yet done live)

## API ready, screen still to build

- [ ] Savings goals screen (`listSavingsGoals`, `createSavingsGoal`, `contributeToGoal` …)
- [ ] Lender types manager (`listLenderTypes`, `createLenderType`, `updateLenderType`, `deleteLenderType`)
- [ ] Receipt photo on the expense form and row (`uploadReceipt`, `receipt_url`)
- [ ] Net worth / financial health card on the dashboard (`dashboard.financial_health`)
- [ ] Dashboard breakdown period selector (`breakdown_period`)
- [ ] Budget export button (`exportBudgetRange` + `shareCsv`)

## Not started

- [ ] Hide / show amounts toggle on the dashboard
- [ ] Quick entry ("coffee 2.5" → item + price)
- [ ] Date filter presets on expenses
- [ ] Notes + note types, habits + check-ins, AI chat, Telegram, login history (services exist in `src/backend/services`)
- [ ] Safe areas / keyboard on a real phone; JDK or EAS build; icons, splash, release
