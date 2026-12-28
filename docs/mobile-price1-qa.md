# Mobile, pricing and service smoke handoff

Apply numbered migrations 0011–0013 before starting the updated app. Migration
0011 publishes Starter/Growth/Pro at 100/75/50 paise. Lab overrides,
historical invoices and ledger amounts are preserved; manually replaying it
republishes those default rates. The normal migration journal prevents automatic
reapplication. 0012 adds an optional lab slug. 0013 grants a guarded smoke-history
cleanup function without granting ledger/audit DELETE to the app role. It refuses
normal labs, paid/reseller activity, real accounts and changed fixture identities.

`DATABASE_URL` must use the normal RLS-enforcing app database role. Run:

```sh
npx tsx scripts/smoke-dummy.ts
npx tsx scripts/smoke-dummy.ts --keep
```

Use the app's configured `DATA_DIR`, `APP_URL` and PDF renderer environment.
Run from a source checkout with its locked dependencies installed, in the app's
database/network/storage context; a bare standalone build does not include the
TypeScript service sources needed by this maintenance command.
The runner calls services directly, sends no messages and performs no browser
navigation or login. The application's PDF service internally launches headless
Chromium, so its normal Chromium dependency is still required. No alternative PDF
implementation or fake renderer is used. The runner verifies public-token service
resolution; HTTP routing/live-host verification remains Claude's deployment check.
It also calls the public PDF route handler directly and verifies its 200/PDF
response. It prints PASS/FAIL checks without tokens, passwords or connection details.
`--keep` leaves the dummy IDs for review, including on failure. Default cleanup
runs even after a failed flow and reports cleanup failure without hiding it.

The two brief paths referenced by the resume message were absent in this worktree.
Implementation follows the complete original chat brief and the revised internal
navigation/crawl requirements supplied in the resume message.

Run browser jobs with one worker and the shared heavy lock. App tests and matrix
use the default isolated app host (`/marketing` exposes public content). Run
`public-site.spec.ts` and the marketing-menu interaction check with
`E2E_MARKETING_HOSTS=127.0.0.1` to exercise public-host rewrites and navigation.
`mobile-matrix.spec.ts` writes `qa/mobile-matrix-report.json` and representative
failure screenshots only (one per affected browser/role/page, referenced by rows).
It checks all supplied device sizes in Chromium, WebKit and Firefox, light/dark,
and CSS zoom 100/125/150%. This is automated layout and interaction verification,
not a claim of physical-device testing or native browser-toolbar zoom coverage.
`MOBILE_MATRIX_BROWSERS=chromium,webkit` runs those engines again and replaces
their prior scenarios in the JSON while retaining run-history counts. Completed
engines can also be retained when a later engine could not start. Partial engines
must be rerun; every retained engine must have its full page/device/theme/zoom
count. Rerun every engine affected by a change. `FIREFOX_EXECUTABLE_PATH` supports
a locally provisioned Firefox runtime without changing the shared browser cache.
In the managed Windows environment, the temporary Firefox test process also
requires `MOZ_DISABLE_CONTENT_SANDBOX=1` to launch tab subprocesses. This is a
[Mozilla debugging override](https://wiki.mozilla.org/Security/Sandbox), applied
only to isolated local QA, with no changes to the user's browser or production
settings. The report records this runtime condition. Report snapshots are archived
under `.cache/mobile-matrix-checkpoints` before replacement, and failed engine
retries preserve completed checkpoints.
The `tsx` CLI itself hits an `os.userInfo`/`ENOMEM` account-lookup limitation in
the Windows sandbox before executing this file; the smoke integration test invokes
the same exported flow and real PDF service through Vitest. Claude should execute
the CLI in the deployment environment after migrations are applied.

Final verification: TypeScript passed; 308 Vitest tests across 42 files passed.
The fresh full matrix passed 22,032 scenarios with zero failures. The separate
app and public-host suites each passed 18 tests with one intentional host-only
skip. A subsequent targeted app test passed after adding the printable settings
preview exception to the link crawl, checking it in all three engines.
Production build and standalone package verification also passed.
