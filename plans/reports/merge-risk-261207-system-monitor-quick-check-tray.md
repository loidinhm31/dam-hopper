# Merge risk: system monitor quick-check tray

## Scope
Working tree vs merge base `064f201a` (origin/main; HEAD same). 4 modified + 7 untracked source/test files. No server diff.

## Visual
```mermaid
flowchart LR
  M[host metrics] --> R[resolveHostQuickCheckMetrics]
  S[resource snapshot] --> R
  C[useGlobalConfig: pinned mount] --> R
  R --> Meter[HostQuickCheckMeter]
  Meter --> Tray[MonitorTray: top bar]
  Meter --> Strip[HostQuickCheckStrip: System Monitor]
```

## Card
**Merge risk: medium**

**Alignment:** decent 👀
- Plan decisions met (reviewer T5, 8.5/10, 0 critical).
- Temperature warning is `>=60` (`packages/ui/src/lib/host-quick-check-metrics.ts:138`); server alert is `>60` (`server/src/system/alerts.rs:631`).

**Impact:** medium 👀
- Tray is always visible; pill below `sm` has max width but no overflow clip (`packages/ui/src/os/MonitorTray.tsx:221`).
- Shared hook change is additive, default unchanged (`packages/ui/src/api/queries.ts:1093`). No auth/data/dependency change.

**Verification:** poor ⚠️
- No before/after screenshots or container E2E for a UI change.
- `pnpm test` (packages/ui): 411 files, 4115 tests pass; `tsc --noEmit` exit 0. An earlier run had 15 failures in unrelated files under load.
- Browser tests (T4, before test-only edits): 416 pass, 4 skipped, 1 unhandled rejection not checked on main.

**Rollback cost:** low ✅
- Frontend only; reuses existing `hostResourcePinnedMount`; no stored format change (`git diff --stat`).

**Error detection:** decent 👀
- Config fetch error silently shows default disk (`packages/ui/src/os/apps/SystemMonitorApp.tsx:325`); mount name only in tooltip/detail.

## Evidence
| Item | Source |
|---|---|
| Unit + typecheck | coordinator run, final state |
| Build, e2e typecheck, lint, browser | T4 tester |
| Findings | T5 reviewer |

## Unresolved questions
- Does the tray fit at 320-375px with all meters in alert?
- Config fetch error: default disk or `—`?
- 60°C boundary: `>=` or `>`?
