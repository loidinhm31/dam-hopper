---
title: System Monitor quick check: tray + summary strip
description: TopBar mini-bar tray and System Monitor summary strip for CPU, MEM, TEMP, DISK, battery (frontend only)
status: done
priority: P2
effort: not recorded
branch: feat/system-monitor-quick-check-tray
tags: [frontend, ui, system-monitor, tray, host-resources]
created: 2026-12-07
---

# System Monitor quick check: tray + summary strip

Branch: `feat/system-monitor-quick-check-tray` (base `main` @ 064f201a). Frontend only.
Status: DONE 2026-12-08 07:06 +07 (user approved with noted issues; changes not yet committed)

## Decisions (user)
- Scope: top-bar tray + summary strip in System Monitor window.
- Style: mini bars (value + thin level bar). Order C, M, T, D, B.
- One pinned storage: reuse `ui.hostResourcePinnedMount`.

## Subtasks
Sequential: writers share one checkout and T2/T3 consume T1's uncommitted files.

| ID | Work | Actor | Owns (under `packages/ui/src`) | Status |
|----|------|-------|--------------------------------|--------|
| T1 | Metric view model + meter component | evc-fullstack-developer | `lib/host-quick-check-metrics.ts[.test]`, `components/molecules/HostQuickCheckMeter.tsx` | Done |
| T2 | Tray redesign | evc-ui-ux-designer | `os/MonitorTray.tsx`, `os/MonitorTray.test.tsx`, `api/queries.ts` (`useGlobalConfig` enabled flag) | Done |
| T3 | Summary strip | evc-fullstack-developer | `components/organisms/HostQuickCheckStrip.tsx[.test]`, `os/apps/SystemMonitorApp.tsx` | Done |
| T4 | Validation | evc-tester | read-only | Done |
| T4b | Close test gaps found by T4, format new files | evc-fullstack-developer | new tests only | Done |
| T5 | Review | evc-code-reviewer | read-only | Done: 8.5/10 |
| T6 | Fix review warnings and suggestions (cycle 2) | evc-fullstack-developer | files from T1-T3 + narrow-width browser test | Done |
| T7 | Retest after fixes + browser baseline on main | evc-tester | read-only | Done |
| T8 | Review cycle 2 | evc-code-reviewer | read-only | Done: 9/10 |
| T9 | Fix cycle-2 findings (TEMP/DISK from 1024px when normal) | evc-fullstack-developer | files from T6 + stale helper | Done |
| T10 | Final retest | evc-tester | read-only | Done |
| T11 | Review cycle 3 (final) | evc-code-reviewer | read-only | Done: 9.5/10 |
| T12 | Fix stale warnings (fix round 3) | evc-fullstack-developer | stale helper, tray, app | Done |
| T13 | Retest after stale fix | evc-tester | read-only | Done: all pass |
| T14 | Final review | evc-code-reviewer | read-only | Done: 9.6/10 |
| T15 | Plan status and roadmap finalization | evc-project-manager | `plan.md`, `docs/project-roadmap.md` | Done |

## Thresholds
CPU >85 danger. MEM >85 warning. BAT <20 danger, <30 warning (all existing).
New: TEMP (hottest sensor) >60 warning (server alert constant), >=80 danger. DISK >85 warning, >=95 danger.

## Acceptance
- No server change. Profile scoping kept: pin read from the shown host only.
- Cognito mode leaks no values or mount paths.
- Missing sensors / battery hidden in tray; missing pinned mount shows `—`, not another disk's value.
- Pre-change baseline: `os/MonitorTray.test.tsx` 17/17 pass.
- Final (2026-12-08): unit 4128/4128, browser 421 pass / 4 skipped, UI `tsc`, e2e typecheck, web build pass, lint 0 errors. Review 9.6/10.
- Screenshots (after only, no before set; taken before normal TEMP/DISK were hidden below 1024px, so 375/320 are outdated): `screenshots/monitor-tray-1280.png`, `monitor-tray-375.png`, `monitor-tray-320.png`.

## Noted issues (accepted)
- Metrics query error with a fresh snapshot leaves CPU/TEMP/DISK unmarked in tray and strip.
- `HostResourceGlance` below the strip still uses query staleness and can disagree with the strip.
- Stale + incomplete snapshot: tray says Offline but still shows values (pre-existing).
- TEMP/DISK alerting at ~891-943px may push the lock button off screen (untested). TopBar overflow below ~890px is pre-existing.
- No before/after screenshot set; container E2E not run.
