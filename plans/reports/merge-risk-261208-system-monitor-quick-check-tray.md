# Merge risk (cycle 2): system monitor quick-check tray

## Scope
Working tree vs merge base `064f201a` (origin/main; HEAD same). 4 modified + 8 untracked source/test files. No server diff.

## Visual
```mermaid
flowchart LR
  In[metrics + snapshot + pinned mount] --> R[resolveHostQuickCheckMetrics]
  R --> Meter[HostQuickCheckMeter]
  Meter --> Tray[MonitorTray: top bar, 52px wider all-alert]
  Meter --> Strip[HostQuickCheckStrip: System Monitor]
```

## Card
**Merge risk: medium**

**Alignment:** good ✅
- Plan decisions met; cycle-1 items landed (reviewer T8, 9/10, 0 critical).
- Temperature `>60` matches `server/src/system/alerts.rs:631`.

**Impact:** medium 👀
- Between ~891 and ~943px (all-alert, real TopBar) the last top-bar button is now off screen; `packages/ui/src/os/TopBar.tsx:233`, `packages/ui/src/os/MonitorTray.tsx:233`.
- Below ~890px top bar already overflows on main (coordinator measurement).

**Verification:** poor ⚠️
- No retained before/after screenshots from `/evc-cmd-test-x-ui`; container E2E not run.
- Have: unit 411 files / 4118 tests, tsc, web build pass (T7); browser 420 pass, 4 skipped, 1 unhandled rejection also seen on main; after-only screenshots in `plans/261207-2325-system-monitor-quick-check-tray/screenshots/` (phone widths use stand-in header).
- After T7 only change: Prettier on `host-quick-check-metrics.ts`; its tests + tsc rerun.

**Rollback cost:** low ✅
- Frontend only, no stored format change (`git diff --stat`).

**Error detection:** decent 👀
- Config fetch error shows default disk silently; path only in tooltip/label (`packages/ui/src/os/MonitorTray.tsx:112`).

## Evidence
| Item | Source |
|---|---|
| Unit, browser, build, baseline | T7 tester |
| Width band | coordinator temporary browser measurement (files removed) |
| Findings | T8 reviewer |

## Unresolved questions
- Hide normal TEMP/DISK below 1024px?
- Fix TopBar overflow separately?
- Config error: default disk or `—`?
