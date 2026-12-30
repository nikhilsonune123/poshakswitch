# Stage 7B — Targeted backend remediation

> Historical report. Its 163-test result and deferred findings describe this checkpoint.
> For the later **Stage 7C** baseline (164 passing across 15 files), use the
> [backend verification guide](../backend/README.md#checks-and-tests).
> For current test instructions, use that guide rather than the historical reproductions below.

**14 December 2026 · Result: all 13 approved application findings resolved.**
Both P0 blockers are closed. Final regression: **163/163 passing** on 15 files.
The most consequential change is that an exact BMI of 30 now triggers review
and withholds all recommendations for new calculations. Previously recorded
results remain as recorded, including any that may have been affected.

| Priority | Findings | Status |
|---|---|---|
| P0 | A01 (critical), A03 (high) | Resolved and verified |
| P1 | A02 (high), A04–A07, A09, A10 (medium), A13 (low) | Resolved and verified |
| P2 | A08 (medium), A11, A12 (low) | Resolved and verified |
| Separate approvals | A14 (low), advisories D01–D03, historical correction | Deferred |

## Baseline

Before edits, `master` at `7e9ad43` plus the existing two-line `backend/src/app.ts`
change and 48 untracked files matched the Stage 7A fingerprints (115 files).
Node 24.22.2, PostgreSQL 19.0, Prisma 7.10.1, Express 5.3.0 and TypeScript 6.0.3.
The backend typecheck and build passed; compiled startup connected to PostgreSQL
and `GET /api/health` returned 200. Both database test flags were enabled:
13 test files, 138 passed, zero failed, cancelled or skipped.

The development database was fingerprinted in a read-only transaction: four
completed migrations with matching checksums, 22 assessment and 22 result CHECKs
validated, no Prisma schema drift. Preservation checks cover the full contents of
the four application tables, user ID sequence state, migration history, column,
constraint and index definitions. Test runs use separate, empty, loopback-only
PostgreSQL clusters with random ports and credentials, verified data directories,
and only the existing four migrations. The legacy HealthProfile fixture requires
the database name `poshakswitch_dev` even in an isolated cluster.

## P0

### A01 — Exact measurement decisions

- **A01:** Squaring a binary approximation of height in metres put some exact
  cutoffs just below the intended boundary. New calculations (`1.0.1-draft`)
  use exact integer operands before the final BMI division for two-decimal
  measurements. Policy and questionnaire versions stay the same. All 105
  exact pairs in the Stage 7A sweep now land on their cutoffs (previously 25
  misses). QUICK and DETAILED at 160 cm / 76.80 kg now produce obesity class 1,
  review warnings and all 14 recommendation fields null. Actual BMI just below
  30 still classifies below 30 even when it displays as 30. Existing stored
  snapshots are never recalculated on read. A synthetic legacy fixture verifies
  its category, version and result survive reads and rejected recalculation.

For measurements that round-trip exactly through hundredths, the implementation
evaluates the same kg/m² formula as `(weightHundredths × 1,000,000) /
heightHundredths²`. Both products are safe integers in the database range.
One division preserves exact integer and half-integer boundaries. This gives all
callers the same unrounded value without a tolerance or a second policy
implementation. Higher-precision or out-of-range inputs retain the unquantized
calculation. The public functions that classify a supplied BMI still distinguish
adjacent binary values. This uses an exact-operand ratio rather than separate
cross-product comparisons at every call site.

**Reproduction:** synthetic age 28, MALE, height 160 cm, weight 76.80 kg,
LIGHTLY_ACTIVE, WEIGHT_LOSS, target 62 kg, seven `NO` answers, revision 2.

| Observation | Stage 7A | Stage 7B |
|---|---|---|
| Engine BMI / stored BMI | `29.999999999999993` / `30` | `30` / `30` |
| International category | `OVERWEIGHT` | `OBESITY_CLASS_1` |
| Eligibility | `ELIGIBLE` | `REVIEW_REQUIRED` |
| Warnings | None | `OBESITY_REVIEW_REQUIRED`, `REFERENCE_WEIGHT_REVIEW_REQUIRED` |
| Target calories | `2278.035` | `null`, with all other recommendation fields null |
| Finalization | Allowed | Allowed; detail, latest and history show the review status |

The HTTP matrix covers **42 cases**: two questionnaire types × seven cutoffs
(18.5, 23, 25, 27.5, 30, 35, 40) × exact and ±0.01 kg at 160 cm.
For each, it checks calculate, finalize and the PostgreSQL row. Asian points
remain opt-in in the engine; the API has no opt-in and returns null. Additional
checks cover positive opt-in on both sides of 23 and 27.5, goal weights
47.35/47.36/47.37 kg, and 160.23 cm / 77.02 kg (BMI ≈29.99962658,
displayed as 30, correctly `OVERWEIGHT`). At 160 cm / 47.36 kg, BMI 18.5 is
`NORMAL_WEIGHT`; a separate `GENERAL_HEALTH` probe still produced the existing
macro-distribution review, while the weight-loss fixture passed. The BMI
correction does not bypass other screening rules.

### A03 — Draft/result revision integrity

- **A03:** PATCH previously let revision 2 advance into an inconsistent result
  already labeled 3, making it appear current. PATCH and result persistence
  now share the no-future-result write predicate. Such edits return 409 and
  preserve both rows and the stale response. Ordinary edits with older results
  remain supported. No repair of externally inconsistent records is attempted.
- With a synthetic result relabeled from 2 to 3, a `takesMedication: "YES"`
  edit previously published a target of `2157.8906`. PATCH, calculate and
  finalize now all conflict; the parent stays at 2 with `NO`, the stored result
  stays at 3, detail withholds the result and history omits BMI and eligibility.
  A separate test advances a normal draft twice past an older result, then
  computes the correct revision 4.
- New regression assertions reproduced both defects before the changes.
  Afterward: 74/74 targeted, 142/142 full, zero skipped; backend typecheck
  and build passed.

## P1

- **A02:** A user PATCH did not recheck active status, and the earlier profile
  and assessment relation checks could race the INSERT. PATCH now requires
  the authenticated UUID, `ACTIVE` and `deletedAt: null`. Health writes lock
  the active owner first (`FOR SHARE`, `READ COMMITTED`); assessment creation
  reads its profile in the same transaction. A started INSERT blocks closure
  for its own account only. Closure winning first prevents creation with 401.
  Queued profile edits return 401 and already-authenticated draft actions see
  a missing owned assessment (404); no child data changes. Later requests
  with the revoked token return 401. Concurrent profile creates still yield
  201/409 and one profile.
- **A10:** Conditional updates matching no active user were treated as generic
  failures. The service now handles both PATCH and self-deletion: Prisma
  `P2025` → 401, `P2034` → 409. Competing deletes went from 201/500 to 201/401.
  Cancelled SQL writes to users still return sanitized 500s, with no mutation.
- **A04:** ADMIN lookup shared registration's unfiltered query. Deleted email
  now matches an unknown address (201 with `data: null`), consistent with
  UUID 404 and list omission. A separate ID-only registration query keeps
  deleted addresses reserved (409); login and old tokens are denied.
- **A05:** `POST /users` relied on a static type. Runtime validation after
  authentication now requires exactly one valid email, trimmed, lowercased
  and bounded to 255 characters. Malformed and extra fields now yield 400
  instead of Prisma failures or silent misses. ADMIN and CLIENT self-lookup
  return 201; CLIENT lookup of other accounts remains 403.
- **A06:** Expected parser and path errors reached the generic 500 handler.
  The default JSON parser now translates its own client errors to 400
  (syntax and corrupt compression), 413 (oversize) or 415 (unsupported charset
  or encoding). Malformed URL parameters return a safe 400. The assessment
  parser retains its 32 KiB/400 contract.
- **A07:** Success-only or route-specific cache headers missed errors and PII.
  `Cache-Control: no-store` is now set on `/api/v1` before CORS, parsing and
  authentication. Tests cover sensitive successes and 400/401/403/404/409/
  413/415/500 responses.
- **A09:** Name and profile validation allowed NUL or malformed UTF-16 to
  fail at persistence or be silently replaced. The shared database-text
  validator rejects both with 400, preserving valid Unicode pairs, multilingual
  strings, trimming, lengths and nullable clears.
- **A13:** Raw Zod unrecognized-key messages reflected user-provided names.
  They now return `Unexpected field` with the usual 400 envelope and field
  paths. A synthetic marker is absent from raw error responses.
- The initial regressions exposed all eight P1 findings. An additional corrupt
  gzip case exposed a parser failure without a type tag. Final P1 verification:
  33/33 targeted, 156/156 full, zero skipped; backend typecheck, strict test
  compilation and build passed.

## P2

- **A08:** The Express 5 listen callback also ran on asynchronous bind errors,
  causing a false readiness log. Startup now awaits the server's `listening`
  event; a bind error rejects the wait, produces an allowlisted diagnostic,
  disconnects Prisma and exits unsuccessfully. On a reserved port the source
  and compiled servers both exited **1**, reported `EADDRINUSE`, logged no
  readiness and left the sentinel serving HTTP 418. A successful bind reports
  the actual port, including for port 0, and served `GET /api/health` → 200.
- **A11:** Two schemas hardcoded “15” in messages for enforced bounds of 6–20.
  Both now use one schema with messages derived from the bounds. Registration
  and login reject 5 and 21 with the correct field-specific message; 6 and 20
  work end to end with real Argon2id authentication, then fail after deletion.
  Password handling and accepted lengths are unchanged.
- **A12:** The global parser and PATCH validator ran before authentication.
  User routes now own body parsing. PATCH authenticates before either parsing
  or validation. Anonymous, invalid-token and revoked-token requests receive
  401 for valid, invalid, malformed and oversized bodies. Authenticated invalid
  edits return 400 and valid edits still return 201. The protected email lookup
  and DELETE also parse after authentication; registration stays public.
- The new cases reproduced the false readiness, incorrect messages and 400/401
  discrepancy before the fixes. Targeted P2 tests passed 12/12.

## Regression evidence

The runs below used Node's test runner and `tsx` with both DB flags enabled.
Each row is a separate pass, not an additive test total. Counts include parent
and nested test entries. Every passing run had zero failures, cancellations,
skips and todos.

| Checkpoint | Targeted | Full suite | Files in full suite |
|---|---:|---:|---:|
| Before edits | — | 138/138 | 13 |
| After P0 | 74/74 | 142/142 | 13 |
| After P1 | 33/33 | 156/156 | 14 |
| P2 and final Stage 7B | 12/12; 34/34 expanded assessment checks | **163/163** | **15** |

The final suite contained 116 top-level and 47 nested entries, **25 more**
than baseline. The final assessment checks added explicit older-result edits
and opted-in Asian point cases and expanded the persisted boundary matrix.
No existing test was removed or skipped. Two assertions now require the new
calculation version, the user predicate assertion also requires active status,
and the legacy profile test routes the new transaction through its existing
rollback fixture. Independent connections exercise the actual commit paths.

### Behavior verified beyond the TAP totals

- The compiled boundary probe compared PostgreSQL's numeric BMI, API results,
  warnings, all 14 withheld fields, stored recommendation metadata, history
  and latest for both questionnaire types. All three non-eligible statuses
  withheld recommendations. The reference case matched 14 SQL/HTTP numeric
  fields, including stored BMI `23.846`, REE `1546.875`, TDEE `2397.6563`,
  target `2157.8906`, signed adjustment `-239.7656`, protein `78`, fat
  `71.9297` and carbohydrate `299.6309`. The independent arithmetic sweep
  matched 60 combinations (51 eligible, 9 withheld); maximum observed
  persisted-scale energy discrepancy was about 0.0006 kcal/day.
- PostgreSQL gates observed actual blocked statements using independent
  connections. Competing edits and finalizations had one winner. Two calculations
  of one revision returned 200/200 and one matching result row. During a held
  final status update, readers saw only the prior committed draft/stale view
  and the previous latest final. After commit they saw the new current review
  result. A forced reverse-order conflict returned 409 and preserved the old
  result. Cancelled result and final-status writes rolled back. A queued
  finalization holding the owner lock completed before deletion; subsequent
  access returned 401.
- The compiled access probe rejected 16 invalid credential/session scenarios,
  verified database role reload, denied foreign health data for CLIENT and
  ADMIN identically to missing IDs, and checked post-deletion denial. Input
  probes rejected 53 assessment bodies and eight history queries. Sampled
  sensitive replies carried `no-store`; no test marker or credential secret
  appeared in the captured application logs.
- The backend workspace typecheck and build passed at baseline and after
  each priority. All 15 final test entry points and imports passed a separate
  strict, no-emit TypeScript compile with the Express declaration included.
  `git diff --check HEAD --` passed. The build produced ignored `backend/dist`
  artifacts. No source suppressions, dependency installs or tooling fixes
  were needed.

### Database integrity, preservation and cleanup

- Fixture-only negative writes under savepoints triggered **all 44 distinct
  CHECKs** (22 assessment, 22 result). The 86 CHECK failures included NaN
  rejection for all 32 numeric columns and all 42 combinations of 14 target
  fields × three non-eligible statuses. Three orphan FK writes and two
  one-to-one uniqueness violations also failed as expected.
- Read-only development comparisons matched the baseline structure, all four
  table-content digests and `users_user_id_seq` (`last_value`, `is_called`,
  `log_cnt`). All four applied migration checksums matched. All CHECKs remained
  validated. Prisma's before/after schema diff returned `No difference detected.`
  No historical data was searched for affected individuals, corrected or
  recalculated. The legacy result and anomalous revision tests used synthetic
  records only.
- The final suite had zero outstanding test databases, extra client sessions
  or base-database fixture users before cluster removal. Supplementary synthetic
  accounts were removed with their private clusters. No matching test database
  or session was present on development. All private clusters, data directories,
  servers and sentinel listeners were stopped and removed. Only verification
  scripts and baseline digests were retained in the local temporary evidence
  directory. The Stage 7A evidence was preserved separately.

## Files changed from the working-tree baseline

**31 existing files edited, four added** (marked **new**). This comparison
includes work already untracked before Stage 7B. Paths are repository-relative.

| Area | Files |
|---|---|
| BMI / version | `backend/src/calculations/nutrition/bmi.ts`, `backend/src/policies/nutrition/nutrition-policy.constants.ts` |
| Repositories | `backend/src/repository/assessment-result.repository.ts`, `backend/src/repository/nutrition-assessment.repository.ts`, `backend/src/repository/health-profile.repository.ts`, `backend/src/repository/user.repository.ts` |
| Services | `backend/src/services/nutrition-assessment.service.ts`, `backend/src/services/health-profile.service.ts`, `backend/src/services/user.service.ts` |
| Controllers | `backend/src/controllers/auth.controller.ts`, `backend/src/controllers/user.controller.ts` |
| Application / startup | `backend/src/app.ts`, `backend/src/server.ts` |
| Middleware | `backend/src/middlewares/error.middleware.ts`, `backend/src/middlewares/validation.middleware.ts` |
| Routes | `backend/src/routes/user.route.ts`, `backend/src/routes/health-profile.route.ts`, `backend/src/routes/nutrition-assessment.route.ts` |
| Validators | `backend/src/validations/shared.validation.ts` **new**, `backend/src/validations/assessment-questionnaire.validation.ts`, `backend/src/validations/auth.validation.ts`, `backend/src/validations/health-profile.validation.ts`, `backend/src/validations/user.validation.ts` |
| Engine / API tests | `backend/tests/nutrition.screening.test.ts`, `backend/tests/nutrition.assessment.test.ts`, `backend/tests/assessment.http.test.ts`, `backend/tests/assessment-http.fixture.ts` |
| Concurrency / account tests | `backend/tests/assessment.concurrency.test.ts`, `backend/tests/health-profile.http.test.ts`, `backend/tests/user.service.test.ts`, `backend/tests/account.http.test.ts` **new** |
| Startup tests | `backend/tests/server.startup.test.ts` **new** |
| Documentation | `docs/nutrition-assessment-api.md`, `docs/nutrition-calculation-methodology.md`, `docs/stage-7b-remediation.md` **new** |

No baseline files were deleted. The existing assessment import and route mount
in `app.ts` were preserved. No changes to Prisma schema, migration SQL, frontend,
workspace scripts, dependency manifests or lockfile. The questionnaire remains
`1.0.0`; policy versions remain `1.0.0-draft`, activity policy `POSHAK_PAL_V1`.
The scientific equations, thresholds, clinical policy and energy/macro
parameters were preserved. Only the calculation identifier advanced.

### Reproduction notes

Use Node 24 from the repository root. The local verification harness under
`%LOCALAPPDATA%\Temp\opencode\ps7b-733f` creates its own PostgreSQL 19
cluster, supplies synthetic configuration, enables `RUN_ASSESSMENT_DB_TESTS=1`
and `RUN_HEALTH_PROFILE_DB_TESTS=1`, and removes the cluster on exit. It is
outside the project; the regression tests themselves are in `backend/tests`.

```powershell
npm run typecheck -w backend
npm run build -w backend
$files = Get-ChildItem 'backend/tests/*.test.ts' | ForEach-Object { $_.FullName }
node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --strict --target ES2022 --module NodeNext --moduleResolution NodeNext --skipLibCheck --types node backend/src/types/express.d.ts $files
$b = Join-Path $env:LOCALAPPDATA 'Temp\opencode\ps7b-733f'
node "$b\isolate.mjs" full
node "$b\isolate.mjs" policy integrity
node "$b\isolate.mjs" access inputs
node "$b\isolate.mjs" races
```

The npm workspace scripts were run through the installed `npm-cli.js` on this
Windows shell. The equivalent test command inside the disposable environment
is `node --import tsx --test --test-reporter=tap $files`. The separate
read-only preservation check is `node --env-file=backend/.env "$b\snapshot.mjs" after`.

## Scope limits and residual risks

- **A14 still open:** the root aggregate typecheck depends on a missing
  frontend script and the shell's npm resolution. Workspace tooling was
  excluded; the passing checks above are backend-specific.
- **D01–D03 deferred:** Stage 7A reported `cross-spawn@7.0.6` (critical),
  `effect@3.20.0` via Prisma config (high) and frontend `minimatch@11.0.9`
  (low). No dependency remediation was authorized. These are package-level
  advisories; HTTP exploitability was not established.
- **History:** `1.0.0-draft` results can still show the earlier behavior.
  A displayed BMI of 30 alone does not identify affected records. A separate
  approval is required for a historical review or correction plan. Draft
  revision anomalies fail closed; privileged external SQL can still bypass
  application lifecycle rules. No cross-table invariant was added.
- **Operations:** owner locks add one read to health writes and may delay a
  same-account change until commit. Long lock waits and transaction budgets
  remain an operational risk. No broad retries were introduced. The tests
  establish the observed interleavings, not sustained-load behavior.
- **Release:** draft energy suitability remains `UNASSESSED`. Professional
  review of nutrition policy and suitability, privacy controls, authentication
  hardening and operational readiness remain release prerequisites. The tested
  working tree contains uncommitted Stage 4–7B files; HEAD alone does not
  represent the tested backend.

## Recommended Stage 7C verification — awaiting approval

1. Independently rerun the 15-file suite, strict compilation, compiled
   success/failure startup checks and exact-decimal decision matrix from the
   reviewed working tree.
2. Recheck all owner/closure orderings and transaction rollback under controlled
   contention, including long waits. Reconfirm foreign-versus-missing response
   parity, cache headers, sanitization and stale-result withholding.
3. Repeat schema drift, all 44 constraint probes, read-only preservation and
   cleanup checks. Reassess outstanding advisories and tooling separately.

Stage 7B stops here. Stage 7C was not initiated. No commit, push or deployment
was performed.
