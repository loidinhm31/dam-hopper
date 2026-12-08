# Merge risk (cycle 3): system monitor quick-check tray

## Scope
Working tree vs merge base `064f201a` (origin/main; HEAD same). 4 modified + 8 untracked source/test files. No server diff.

## Visual
```mermaid
flowchart LR
  In[metrics + snapshot + pinned mount] --> R[resolveHostQuickCheckMetrics]
  R --> Meter[HostQuickCheckMeter]
  Meter --> Tray[MonitorTray: TEMP/DISK from 1024px unless alerting]
  Meter --> Strip[HostQuickCheckStrip]
  Stale[isHostEntryStale] --> Tray
  Stale --> Strip
```

## Card
**Merge risk: medium**

**Alignment:** good ✅
- Plan decisions met; cycle-2 fixes verified (reviewer T11, 9.5/10, 0 critical).

**Impact:** medium 👀
- Query staleness counts as host stale (`packages/ui/src/lib/host-quick-check-metrics.ts:45`); 10s staleTime (`apps/web/src/main.tsx:66`) vs 15s REST refetch (`packages/ui/src/hooks/use-multi-host-resources.ts:206`) can dim values ~5s per cycle on REST-polled hosts. Code-derived, not observed live.

**Verification:** poor ⚠️
- No before/after screenshot set; container E2E not run.
- Have (T10): unit 411 files / 4123 tests, browser 421 pass / 4 skipped, tsc, web build, lint 0 errors.

**Rollback cost:** low ✅
- Frontend only, no stored format change (`git diff --stat`).

**Error detection:** decent 👀
- Config fetch error shows default disk silently (user-accepted).

## Evidence
| Item | Source |
|---|---|
| Tests/build | T10 tester |
| Findings | T11 reviewer |
| Stale timing | coordinator code read |

## Unresolved questions
- Should query staleness count as host stale?
- App status banner and strip can disagree on stale (`packages/ui/src/os/apps/SystemMonitorApp.tsx:304`).
