# SpendLog Native — Gap tasks vs `../budget`

Compared on 2026-12-02: `../budget` (Vue 3 + Supabase, the newest client) against
this app (Expo, talks to the Laravel API in `../spendlog`). `budget/AUDIT.md`
fixes were checked for matching behaviour here too.

Legend: **[API]** = the Laravel API in `../spendlog/routes/api.php` has no route
for this yet, so the backend task comes first. Unmarked = the API already
supports it, native just doesn't use it.

---

## 1. Audit carry-over (from `budget/AUDIT.md`)

- [ ] **Permission-aware UI (AUDIT #2, #6, #7).** Native gates everything on
      `is_admin` only — `permissions` is never read (`src/store/session.ts`,
      `src/types/api.ts`). Budget/web hide every action and tab by permission
      (`budgets.create/update/delete`, `reports.view`, `dashboard.view`, …).
  - [ ] Add `permissions: string[]` to the `User` type and a `can(perm)` helper
  - [ ] Filter tabs in `(app)/_layout.tsx` / `TabBar` by view permissions
  - [ ] Hide create / edit / delete buttons per resource (budgets, expenses,
        income, recurring, savings, borrowings, categories)
  - [ ] Inline "new category" on the expense form: gate on `categories.create`,
        not `is_admin` (AUDIT #2 — non-admins may now add inline)
  - [ ] Home route fallback: if `dashboard.view` is revoked, land on the first
        tab the user may open instead of a 403 screen (AUDIT #7)
- [ ] **Budget for a deleted category (AUDIT #1).** Make `BudgetSheet` surface
      the server's 422 on `category_uuid` instead of a generic toast; add a test.
- [ ] **Report stats (AUDIT #4, #5).** Server-side fixes — add a check in the
      reports screen test that `daily_average` and the previous-period label are
      shown as returned (no client-side recompute).
- [ ] **Branding refresh (AUDIT #8, #9).** Ensure `useBranding` refetches on app
      foreground and auth screens use theme tokens, not hardcoded white/dark.

## 2. Budgets flow

- [ ] Over-budget banner across the app shell when `overall.status === 'over'`,
      dismissible for the session (budget: `useOverBudget`, Budgets/Index.vue:441)
- [ ] Overall "over" alert card on the Budgets tab: "spent X of Y — Z over"
- [ ] Status labels: none → "No budget", ok → "On track", warning → "Near limit",
      over → "Over budget" (check km.json)
- [ ] Category filter on the Budgets tab
- [ ] Export budgets for a range (CSV/XLSX: category, budget, spent, remaining,
      status) — **[API]** no budgets export route

## 3. Dashboard

- [ ] Hide/show amounts toggle (eye icon, persisted) — `useAmountVisibility`
- [ ] Net worth + financial health badge (cash + savings − debt; Building /
      Debt Free / Healthy / Moderate / Attention Needed) — **[API]** or compute
      only from API totals (never sum rows client-side)
- [ ] Opening balance dialog (amount + start date, "from this month" / "from now")
      and period balance — **[API]**
- [ ] Breakdown period selector week / month / year / all (native is month only)
- [ ] Habit heatmap card (depends on §6)

## 4. Expenses

- [ ] Receipt photo: upload on the form, thumbnail/preview on the row — **[API]**
      (`receipt_url` column + multipart upload)
- [ ] CSV import (`ExpenseImportModal`, `lib/csvImport.js`) — **[API]** bulk create
- [ ] Quick entry: parse "coffee 2.5" into item + price (`expenseDraft.parse`)
- [ ] Date filter presets (today / this week / this month / custom) like `DateFilter.vue`
- [ ] Export the filtered list (CSV/XLSX) — **[API]** reports export covers periods only

## 5. Income

- [ ] Income sources: confirm rename "also update past income" option is offered
- [ ] Borrowing receipts listed as income (`incomes.borrowing_id`) — **[API]**
- [ ] Export income list — **[API]**

## 6. Features missing entirely — all **[API]**

- [ ] **Notes** + note types (list, form, type picker, details sheet)
- [ ] **Habits** (list, form, detail, daily check-in, reminder time, heatmap)
- [ ] **Savings goals** (create/edit/delete goal, contribute to goal)
- [ ] **Lender types** management (custom types, rename/delete defaults,
      colour + icon) — native has the fixed five
- [ ] **AI chat** screen (`services/aiChat.js`)
- [ ] **Telegram**: login, notification settings, test alert, daily summary
- [ ] **Google sign-in** (listed out of scope in DEVELOPMENT_PLAN — revisit)
- [ ] **Security / sessions**: login history, device list (`sessionService`)
- [ ] **CMS pages** (`/p/:slug`) and admin page editor
- [ ] **Admin user permissions** editor (per-user overrides) + user detail /
      deactivate status (`UserPermissions.vue`, `UserStatusDialog.vue`)
- [ ] **Category detail** screen (expenses in a category, `Categories/Show.vue`)
- [ ] **Delete account** (`DeleteUserForm.vue`)

## 7. Release (carried from DEVELOPMENT_PLAN Phase 9–10)

- [ ] Safe areas / keyboard check on a real phone
- [ ] JDK or EAS build, icons + splash, release APK/AAB

---

### Suggested order
1. §1 permissions (correctness, no API work)
2. §2 budget banner/labels/filter, §3 amount toggle + breakdown period, §4 quick entry + date presets
3. Backend routes, then §4 receipts/import, §6 savings goals & lender types
4. Notes, habits, chat, telegram
