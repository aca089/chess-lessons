---
id: T041
title: First-class sync button with visible status
phase: 8
status: in-progress
owner: implementer/sonnet/2026-07-07
depends_on: [T040]
---

## Goal
Make "sync new games" an obvious, always-available action with visible feedback — not a hidden menu item or an invisible on-mount side effect.

## Context
Owner feedback 2026-07-06: "should have a sync button to sync new games." The plumbing exists — `syncUser` (T018), sync-on-mount + status on the report screen, and a fire-and-forget "Re-sync" in the profile menu (T035) whose lack of feedback is exactly the problem (its own completion notes flagged this follow-up). This task unifies sync into one shared state consumed everywhere.

## Acceptance criteria
- [ ] One sync state slice (Zustand) owning: in-flight flag, lastSyncAt, last result (N new games / error), with an in-flight guard so button-click and report-mount syncs can't run concurrently
- [ ] Visible sync control in the app shell: desktop sidebar and mobile top bar — icon button with spinner while syncing, "Last synced X ago" nearby (or in the profile block), result feedback ("3 new games — analyzing" linking to /analyze, or "You're up to date"), errors human-readable with retry
- [ ] Report screen's sync status (T018) consumes the same slice — one source of truth, no duplicated banners; profile-menu "Re-sync" replaced by/pointing to the same action
- [ ] New games auto-queue for analysis (existing pipeline behavior, verify the link works from the button path)
- [ ] Tests: slice logic incl. in-flight guard and error state; hook-level test that mount-sync and manual sync share state; `npm run check` green

## Files
`src/app/**` (sync control, store slice, ProfileMenu touch-up), `src/features/report/**` (consume shared slice; retire local duplication), `src/lib/sync.ts` (only if a guard hook is needed).

## Out of scope
Background/periodic sync (ADR-0001 boundary); pull-to-refresh gestures.
