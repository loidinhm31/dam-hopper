# Merge risk (final): system monitor quick-check tray

## Scope
Working tree vs merge base `064f201a`. 4 modified + 8 untracked source/test files. Frontend only.

## Visual
```
metrics + snapshot + pinned mount -> resolveHostQuickCheckMetrics -> HostQuickCheckMeter
                                                                     |- MonitorTray
                                                                     |- HostQuickCheckStrip
status.mode -> isHostEntryStale -> tray, strip, status dot
```

## Card
**Merge risk: medium**

**Alignment:** good ✅
- Plan scope met; T14 review 9.6/10, 0 critical, both prior warnings fixed.

**Impact:** medium 👀
- Always-visible top bar changed; with TEMP/DISK alerting at ~891-943px the lock button may be pushed off (`packages/ui/src/os/MonitorTray.tsx`, inferred from earlier measurement; untested).

**Verification:** poor ⚠️
- No before/after screenshot set; container E2E not run.
- Have (T13): unit 4128/4128, browser 421 pass / 4 skipped, tsc, e2e typecheck, web build, lint 0 errors.

**Rollback cost:** low ✅
- Frontend only, no stored format change (`git diff --stat`).

**Error detection:** decent 👀
- Metrics query error with fresh snapshot leaves CPU/TEMP/DISK unmarked in tray and strip (T14).
- Config fetch error shows default disk silently (user-accepted).

## Evidence
| Item | Source |
|---|---|
| Tests/build | T13 tester |
| Findings | T14 reviewer |

## Unresolved questions
- Should a metrics query error count as stale in tray and strip?
