# Habitivity handoff

Habitivity is a personal habit tracker with a browser-local mode and optional single-owner Google sign-in and sync.

## What’s in this release

- **Today** shows scheduled habits and quick check-ins. A green check means the goal is **Done**. A partial measured entry has an edit icon.
- **Habits** supports check-offs, measured targets, custom units, recurring schedules, weekdays, weekends, and a single calendar date. Common habit names receive matching icons.
- **Progress** shows 7- and 30-day activity totals and a per-habit calendar. **Arcade** offers a direct next check-in and a challenge streak.
- **Export activity** downloads a JSON copy of habits, goals, and recorded values.

## Start here

Open [SETUP.md](SETUP.md) for extraction and setup on another computer or phone. [README.md](README.md) covers daily use, architecture, testing, and optional cloud configuration.

| Area | Location |
| --- | --- |
| App screens and navigation | `src/main.tsx` |
| Rules, reporting, and sync | `src/domain.ts`, `src/activity.tsx`, `src/data.ts` |
| Arcade and habit icons | `src/arcade.tsx`, `src/habit-icon.tsx` |
| App branding and offline shell | `public/` |
| Cloud schema and sync functions | `supabase/migrations/` |
| Goal, database, offline, and browser checks | `tests/` |

The production build, automated domain/database tests, and browser tests cover local usage, offline reopening, one-time scheduling, and sync with two test profiles. Live Google OAuth requires a configured Supabase project. Existing cloud instances need the one-time schedules migration.

The archive contains source, tests, and documentation. Existing check-ins stay in the browser or cloud account where they were recorded. The JSON activity export is a readable copy and has no import workflow in this release.
