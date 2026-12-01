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

## Done — feature parity with `budget`

- [x] Savings goals (savings screen: list, add / edit, put money towards, delete)
- [x] Lender types manager (menu → Lender types; rename / hide built-ins, add custom, colour + icon)
- [x] Receipt photo on the expense form (upload to storage) and a paperclip on rows that have one
- [x] AI quick entry on new expenses (`expense-draft` function), with an on-device fallback ("coffee 2.5", "lunch 15000r")
- [x] Dashboard: net worth / financial health card, week / month / year / all category breakdown, hide-amounts toggle
- [x] Expense filter date presets (today, this week, this month, last month, this year)
- [x] Budget CSV export (Budgets tab → download icon)
- [x] Notes + note types (menu → Notes; search, type filter, date + time)
- [x] Habits (menu → Habits; daily tick, streaks, weekly progress, 16-week heatmap, measurable goals, reminders, archive)
- [x] Ask AI chat (`ai-chat` function, optional spending context)
- [x] Telegram alerts settings (bot token, find chat, test, alert types, daily summary)
- [x] Sign-in history (records the phone model on each sign-in)
- [x] Switching language reloads data so category / FAQ / note-type names follow it

## Needs you or a device

- [ ] Supabase **Reset password** email template must include `{{ .Token }}`
- [ ] Sign in against the real project and walk every screen (not done live yet)
- [ ] Khmer translations for the strings added in this round (they show in English until added to `src/i18n/km.json`)
- [ ] Safe areas / keyboard on a real phone; JDK or EAS build; final icons, splash, release APK / AAB
