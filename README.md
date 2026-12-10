# Habitivity

Habitivity is a mobile-first habit tracker for one person to use across a phone and computer. Use the local preview to try the app on one browser, or configure Supabase and Google to enable private cross-device sync.

Start with the [device setup instructions](SETUP.md) or the [project handoff](HANDOFF.md).

## What v1 delivers

- Create custom habits or start from a template. Track check-offs, counts, durations, or a custom unit such as pages or kilometers.
- Set a **Build**, **Limit**, or **Quit** goal. Choose every day, weekdays, weekends, your own combination of days, a weekly total, or a specific calendar date.
- Check in from a daily list, correct past entries, review a progress calendar, and archive habits while keeping their history.
- Play a daily check-in challenge, build a challenge streak, and open your next check-in directly from Arcade. The challenge counts up to three distinct scheduled check-ins per day, including explicit zeroes.
- Pick one habit and a target number of logging days for a personal weekly quest. Earn a Trail Stamp when you reach the target. Quest choices are saved per account in the current browser, and stamps reflect eligible check-ins.
- Use a stopwatch or countdown in today's check-in for a Build or Limit habit measured in minutes. Review the elapsed value before saving. Closing the check-in discards the timer.
- Sign in with your Google account. After an initial online sign-in and data load, log offline and sync when the app reconnects.
- Install the web app from a supported browser. Closed-app notifications, health integrations, sharing, and native app-store releases are deferred.

## Usage

1. Open the app and choose **Continue with Google**. Use the Google account configured as the owner.
2. In **Habits**, choose **New habit**. Pick a template or enter a name, measurement, goal, schedule, and start date.

   Every habit offers the same measurement options, including check-off, count, time, distance, steps, elevation, volume, and custom units. Choose **Specific date** under **Schedule**, then pick a calendar date. From **Habits**, select its date to jump directly to that day's check-in.
3. In **Today**, use the week strip to select a date. Tap to check off a simple habit, enter a measured amount, or confirm zero for a limit or quit habit. A weekly goal shows the total so far, while each date retains its own entry.
4. In **Progress**, view check-ins, active days, goals reached, and habits logged over 7 or 30 days. Choose one habit to see its calendar and correct entries. Use **Habits** to edit the next goal or archive the habit.
5. When offline, look for **Pending sync** beside saved entries. Reopen the app online to sync. If both devices edit the same date, compare the two saved values and choose which to keep. If the server rejects an individual check-in, review it under **Check-ins that could not sync**. Other dates continue syncing.
6. In **Habits**, choose **Export activity** to download a JSON copy of your habits, goals, and check-ins, including local changes still waiting to sync. The export works offline.

On phones, use bottom navigation. On wider screens, use the sidebar. The main views are **Today**, **Habits**, **Progress**, **Arcade**, and **Settings**. Calendar cells use a label or symbol alongside color. Forms use visible labels, keyboard-accessible controls, and clear focus indicators.

In **Settings**, choose a display name and avatar for your Today greeting, and control whether Today shows a shortcut to your daily challenge. These preferences are saved per account in the current browser. Settings also shows the app version, build, tracking time zone, and sync status. Export your activity there or from Habits. In a Supabase workspace, use **Sync now** to retry syncing and **Sign out** to end the session. On shared devices, **Remove data from this device** signs out and clears locally stored records, including unsynced changes.

## Goal and history rules

| Goal | Rule | Example |
| --- | --- | --- |
| Build | Total meets or exceeds the target | Read at least 20 pages a day |
| Limit | Total stays at or below the target | Scroll for at most 30 minutes on weekdays |
| Quit | Total is zero and the period has an explicit check-in | Record zero cigarettes today |

- A daily goal is evaluated only on scheduled dates. A weekly goal sums dated entries Monday through Sunday. A one-time goal is evaluated only on its chosen date. The account tracks dates in the time zone initialized from the first device.
- A blank period remains unlogged. A recorded zero is a real check-in. Open periods display progress and flag exceeded limits immediately. Final results are scored after the period closes. The completion rate uses successful closed periods divided by eligible closed periods, with unlogged periods shown separately in history.
- A target or schedule change starts at the next period boundary. When switching between daily and weekly, use the next Monday. Backfill uses the goal version effective on that date. An archive preserves entries and ends scheduling after the current goal period.

## System structure and tech stack

| Layer | Choice | Responsibility |
| --- | --- | --- |
| Web app | React, TypeScript, Vite | Views, forms, routing, and responsive layout |
| Habit rules | TypeScript domain functions | Dates, schedules, aggregation, and progress |
| Offline | Service worker and IndexedDB | Cache the app shell and persist account-scoped data and pending writes |
| Sign-in | Supabase Auth with Google OAuth | Identify the single owner |
| Database | Supabase Postgres | Owner profile, habits, goal versions, logs, conflict records, and operation receipts |
| Hosting | Static HTTPS hosting | Serve the Vite `dist/` build with an SPA fallback |

```text
src/
  main.tsx       Today, Habits, Progress, account state, and conflict review
  domain.ts      Goal and calendar rules
  data.ts        Supabase, IndexedDB, and sync
  style.css      Responsive layout and accessibility styles
public/          Web manifest, icons, and service worker
supabase/
  migrations/    Tables, access policies, and transactional sync functions
tests/           Rule, sync, and browser acceptance checks
```

### Data and sync

- The owner profile stores the Auth user ID and tracking time zone. Habits have stable IDs and archive dates. Goal versions hold the effective date, measurement, comparison rule, target, and schedule. A daily log is keyed by habit and calendar date and carries a revision.
- Save each offline mutation to IndexedDB before showing it as pending. Submit its operation ID, habit, date, desired value, and base revision when online. The server checks ownership, schedule eligibility, value validity, and revision in one transaction. It returns the saved revision, the existing result for a duplicate operation ID, or a conflict with both values.
- Changes to different daily logs sync independently. A conflict resolution compares against the latest revision so another edit cannot be overwritten silently. Keep retries and cached records under the originating Auth user ID. After sign-out, hide the account cache and resume its queue only after the same user signs in again.
- Disable direct client writes to sync-managed records and expose authenticated transactional functions. Enforce the configured owner in database policies and in every privileged entry point. Restrict authentication to the owner's verified Google email using a server-side Auth hook. Keep the OAuth client secret and any service-role key server-side. [Supabase Google OAuth setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Setup and deployment

1. Install Node.js 24 and npm, then run `npm ci`. Run `npm run dev` to use the local preview without credentials. Preview records stay in that browser and are separate from the Google workspace. Run `npm test` for rule and database checks and `npm run build` to produce `dist/`. Run `npm run test:browser` after building the local preview. The test starts its own server and uses Edge by default. Set `HABIT_BROWSER_PATH` to use a different Chromium executable.
2. Create a Supabase project and run the migration in `supabase/migrations`. Use the Supabase SQL Editor to set the owner email, replacing the example in the following statement. In **Authentication → Hooks**, enable **Before User Created** and select `public.daymark_allow_owner`. Enable Google as the sole provider and disable email and anonymous sign-in.

   ```sql
   insert into daymark.owner (email) values ('your-google-email@example.com');
   ```

   The hook restricts new accounts. Each data request independently checks the session's verified Google identity against the configured owner. [Supabase Auth hook setup](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook)
3. Create a Google OAuth web client. Register the Supabase Auth callback shown in Supabase, then enter the Google client credentials in the Supabase provider settings. Add the local and staging app return URLs to the Supabase redirect allowlist.
4. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. For GitHub Pages, add these as repository variables under **Settings → Secrets and variables → Actions → Variables**, then run **Publish Habitivity to GitHub Pages**. Vite includes these public settings in the browser bundle. Use an `sb_publishable_` key and keep the Google client secret, Supabase secret or service-role key, and database password out of the frontend and repository. See [SETUP.md](SETUP.md) for redirect and export instructions.
5. Deploy the production build to staging over HTTPS. Configure SPA fallback, register the staging URL in Auth, and check the installed app and offline reload from the production build. Use the same account and staging origin on both devices for the sync pilot.

## Build order and acceptance

| Milestone | Verify before moving on |
| --- | --- |
| Habit engine and UI | A simple check-off, weekday duration, three weekly workouts, a scrolling limit, and a quit goal work. Blank and zero differ. Past edits preserve historical targets. Week rollover, rest days, midnight, and archives behave as documented. |
| Account and database | The owner can sign in and load their data. Anyone else is denied. Habit settings and entries persist across devices. |
| Offline and conflicts | Reload offline after warming the app cache. Reconnect and verify each operation is applied once. Different dates merge and competing edits to one date retain both versions until resolved. Switching accounts exposes neither cached records nor pending writes. |
| Staging pilot | Install and open the production build on a phone and computer. Verify responsive layout, keyboard navigation, screen-reader labels, visible focus, and progress indicators that work without color. |

The browser test suite uses separate phone and desktop browser profiles and a local PostgreSQL database to exercise the real sync functions. It simulates the Auth session. After configuring Supabase and Google, verify sign-in with the owner and a different Google account on the HTTPS staging URL before relying on live sync.

## Design references

The layout will use an original design. Reference patterns include Habitify's daily check-in, Loop's flexible schedules, Streaks' timed and negative tasks, and TickTick's progress history. [Habitify](https://habitify.me/onboarding-instruction/log-check-in) · [Loop](https://play.google.com/store/apps/details?id=org.isoron.uhabits) · [Streaks](https://streaks.app/support/) · [TickTick](https://help.ticktick.com/articles/7055792921664028672)
