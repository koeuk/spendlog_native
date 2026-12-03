# SpendLog Native

The React Native (Expo) client for the SpendLog API in `../spendlog`.

Uses Expo SDK 58, React 19.3, and React Native 0.88. Node.js 22.13+ on
the Node 22 release line (or a supported newer even-numbered release) is required.

- `DEVELOPMENT_PLAN.md` — the phased plan, what is done, and the API rules the client follows.
- `src/app` — Expo Router routes: `(auth)` for the signed-out screens, `(app)` for the five-tab shell.
- `src/api` — the axios client, environment resolution and one file per resource.
- `src/hooks` — React Query hooks; `keys.ts` says what each write invalidates.
- `src/components`, `src/sheets` — the design system and the bottom-sheet forms.
- `src/i18n/km.json` — English key, Khmer value.

```bash
npm install
npx expo start          # Expo Go on a phone, or press a / w for Android / web
npm run typecheck && npm run lint && npm test
```

After upgrading SDK versions, restart Metro with `npx expo start --clear`.
Use an Expo Go version compatible with SDK 58, or rebuild your development client.

The API host is derived from the Metro bundler (your PC on the LAN, `10.0.2.2`
on the Android emulator). Set `EXPO_PUBLIC_API_URL` in `.env` for a deployed
server, and `EXPO_PUBLIC_API_PORT` when `php artisan serve` is not on 8000.

## App notifications

Open the Home bell, then Settings. The inbox and its preferences are stored per
account on this device, independently of Telegram. Budget warnings start at 80%;
a separate alert appears when spending exceeds the budget. Habit check-ins and
new expenses can also create alerts (expense alerts are off by default and support
a minimum USD amount).

Enable **Phone notifications** to request iOS/Android permission. Rebuild an
existing development client after installing `expo-notifications`; its config
plugin is registered in `app.json`. Web supports the inbox only.

The app schedules up to 50 reminders for the next seven days: habits use their
reminder time and scheduled weekdays; unpaid borrowings are reminded at 9 AM on
the due date and daily while overdue. Opening the app refreshes these reminders;
completing/archiving a habit, repaying/deleting a borrowing, changing preferences,
and signing out update or cancel pending reminders. Budget checks refresh while
the app is active and after successful mutations.

These are local notifications. Changes made on another device are picked up when
the app next fetches data; remote delivery while this app is closed requires a
server-side push sender and device registration, which are not part of this client.
