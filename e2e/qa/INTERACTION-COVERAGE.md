# System interaction verification before release

The audit is only run against disposable, local Supabase test data. No live
orders, payments, refund requests, deletion of real records, actual messages,
external sign-ins or third-party integrations are exercised in production.

- Two independent complete authenticated suites, each started with a fresh
  disposable database: stateful workflows, exact expected costs and quantities,
  tenant/team permissions, idempotency, backup/recovery, stock, POS, and PDF
  calculations. Public browser tests and the WebKit offline suite repeat twice.
- Every authenticated route in MODULES is navigated in all six languages on
  a 360px viewport; the existing desktop and mobile layout suite also runs.
- The dedicated interaction audit builds a census of rendered semantic buttons,
  links, fields, switches, menu choices and other interactive elements at 360
  and 1280px. Each enabled reachable target is checked twice with real
  Playwright actionability. Disabled and off-canvas controls are recorded
  separately. Radix tabs, disclosures, menus, search fields and designated
  safe draft forms are genuinely exercised twice; actual business writes are
  asserted in the domain scenarios rather than blindly clicking everything.
- The census includes additional tab panels, menus and the opened draft forms;
  current-plan route checks cover all five tier states, admin routes are tested
  with a synthetic owner on each viewport, and all public static marketing
  routes from the build are inspected anonymously.
- The resulting ledger distinguishes actionability, actual successful
  interaction, disabled/off-canvas and unresolved controls, and is attached
  to CI. Do not equate an enabled hit target with correct business behavior.
  Unobserved conditional states, real devices, printers, real camera optics,
  live payments/email and undocumented integrations are separate acceptance
  checks. Passing automation is not proof of the absence of every possible bug.
- Do not weaken existing assertions to obtain a green result. Check any
  unresolved entries and add a domain-specific scenario when an action
  cannot be inferred safely from its DOM type. Retain the actual test reports
  and exact revision, and do not release unverified claims.

## Domain test cross-reference

| Interaction group | Browser scenarios with actual outcome assertions |
| --- | --- |
| Ingredients, waste, reference protection, recipe creation and cost cascade | `01`, `06`, `18-ingredientes-reload`, `20-barcode-catalog` |
| Import workbooks, recipe bundles, onboarding and URL quota | `07-importar-libro-excel`, `07-recorrido-importando`, `08`, `10`, `16-url-quota` |
| Business creation, team cost permissions and staff schedule | `03`, `05`, `17-booking-production-privacy` |
| Inventory, station counts, package conversion, OCR count and QR menu manifests | `11`, `16-inventario-conteo-movil`, `19-inventory-menu-manifest`, `22` |
| MEP, 12-cover live service, quotations, bookings, deposits and POS | `12`, `14`, `19-live-service`, `18-pos-queue-scope`, `19-pos-sync-receipt`, `21` |
| Sale items, invoices, report layout, costs and margin | `06`, `13`, `15`, `16-reporte-personalizado`, `19-ventas-reportes`, `26` |
| Scanner camera/photo, draft discard, receipt and return, manual sale | `20`, `21`, `22`, `25`, `26`; camera uses synthetic media through the real Chromium camera interface |
| Offline snapshot isolation, entitlement changes and retained owner data | `20-offline-snapshot-privacy`, public offline Chromium/WebKit |

Additional controls are inventoried by the dedicated audit, including semantic
controls, keyboard-focusable targets and custom pointer/click roots. The exact
current-plan CTA and locked pages are asserted separately for every tier; the
admin test checks the actual named block and active indicator, not just its URL.
This cross-reference enumerates covered paths, not a claim that every optional
branch or every action on every data record has an outcome assertion.

### First dedicated audit run (CI 142)
The two authenticated domain runs each had 246 successes and one skipped test.
The camera correctly resolved the synthetic barcode and released the stream, but
the test expected Cancel to close immediately instead of opening the deliberate
discard warning. The updated test asserts both continue and explicit discard.
The initial control census had 16 successes, 27 failures and one retry-only
success. The reported failing labels were largely controls inside *closed*
native details (Chromium can return layout boxes), the logout **alertdialog**
rather than a dialog, constrained numeric and three-letter currency fields,
a calendar control that remounted, and the admin Today-only selector. These
are tracked as audit-method findings, not counted as passed. The updated audit
opens disclosures before enumerating, tests real constraints and exact active
plans/admin blocks, and preserves compact individual ledgers. Re-run before
drawing conclusions; a remaining real interaction failure must be investigated.

### Second dedicated audit run (CI 143)

Both independent authenticated suites: 249 passed, 1 intentionally skipped.
The detailed audit: 36 passed, 5 failed, 3 retry-only successes. Its verified
compact ledger contains 12,876 twice-actionable observations, 118 actual
twice-opened disclosures, 39 twice-selected tabs, 64 restored draft field
observations, 8 restored checkbox observations, and 9 repeatedly restored
search observations, including retry records (not unique controls). It also
contains 314 unresolved observations, largely repeated calendar children.
No failed or flaky result is counted as a complete audit.

Two actual defects reproduced with the application's unchanged Dialog,
DateField and InfoHint in Chromium: the lockfile had separate Radix dialog
and popover focus/dismissal runtimes (pointer-events none on the nested
calendar), and the calendar's absolute arrows overlapped date cells.
The compatible Dialog version now shares the same installed focus and
dismissal modules as Popover, Select, Menu and AlertDialog; a dependency
test prevents recurrence. DayPicker navigation is placed around the month
caption, not over date cells. Selecting the already-selected date confirms
it and closes the picker; clearing the optional text field remains possible.
After the changes the isolated real-component Chromium harness successfully
navigated forward/back, picked/reselected a date and opened/closed the
nested help twice at 1280 and 360px, including standalone navigation.
The new authenticated suite 27 asserts the actual wizard and team modal
outcomes; it must pass in both complete CI runs.

Intermittent React #418 hydration errors occurred in a few route/plan runs.
They remain unresolved until an exact clean repeated run and, if recurring,
root-cause analysis; error reporting now includes the route and stack.
The audit's read-only/reversible module cases can run with three isolated
browser workers, while changing synthetic tiers remains strictly sequential.

Additional repeat-actuation scenarios cover the exact annual/monthly amounts
for all paid plans in six languages, the five owner settings tabs (without
saving), reversible inventory filters and desktop recipe layout switching.
The price toggle scenarios assert that no checkout or plan change is requested.

### Third dedicated audit run (CI 144)

The public/type/unit/security revision passed. The two-size module census
passed after the real calendar and nested-dialog fixes. The first authenticated
run had 252 passes and one failure: a booking quote advanced to preparation
correctly, but the test attempted to click Kitchen while the detail panel
remained open after one Escape. The downloaded trace and screenshot showed
the correct saved booking status, not a failed booking transaction.

A real-component Chromium harness reproduced the reason on both viewport
sizes: with the now coherent Radix stack, the newest notification is the
first Escape-dismissable layer; once the notification is dismissed, the
second Escape closes the sheet. The sheet's visible close button works even
with the notification present. The booking test now asserts the persisted
preparation status, closes the panel by its visible button, reopens the
exact booking, closes the newly topmost panel by Escape and asserts that
Kitchen displays the same booking. No product behavior or business assertion
was disabled. The corrected test still requires an authenticated CI rerun.

Final CI 144 ledger: across the 44 scenarios plus retry records there were
11,612 observations actionability-checked twice, 112 repeated disclosures,
39 repeated tabs, 44 draft field edits/restores, eight repeated searches,
eight restored checkboxes, 436 disabled and 1,143 off-canvas observations.
**Zero unresolved controls**. Two first attempts reported React hydration
error #418 (module /mi-plan and Foodie /inventario); each passed on retry.
Because that intermittent error still needs an explanation, the audit now
fails on flakes, records structural document mutations around #418 without
private content, and runs an independent real synthetic-account development
browser diagnostic on both viewport widths, repeated across four routes
using non-minified React. No hydration mismatch is ignored. The capture job
can produce independently verified synthetic screenshots even if an unrelated
domain case fails, but a failed or flaky verification still blocks release.

## Hydration investigation (not a confirmed fix)
A local production-built Chromium run with a synthetic mock backend reproduced
one #418 before the document load completed. A repeat with 48 production
loads (two browser groups with/without the audit's constructed stylesheet)
and 16 development loads did not reproduce it; some mocked requests were
incomplete, so these are diagnostic observations rather than authenticated
business-flow results. A locally streamed HTML proxy comparison on five
pages per script-delivery mode also did not reproduce it. Similar upstream
reports exist for streaming hydration and replay cursor errors:
https://github.com/react/react/issues/37321 and
https://github.com/vercel/next.js/discussions/99971. They are hypotheses,
not established root causes for GastroMetrics. Do not mask React errors or
ship an internal renderer patch based on these alone.

CI145 development diagnostic initially stopped at the authenticated-shell
assertion (the screen still showed “Verificando autenticación…”), not a
captured React mismatch. The diagnostic now waits for the real signed-in
shell after the initial development compilation and records route, errors,
and failed local requests if a later load fails. A diagnostic run must not
be reported as an authenticated success unless it actually completes.

CI145: both independent authenticated runs passed 258 scenarios (one deliberate
skip in each); all 35 module census cases passed at first attempt. The 44
ledger records (including one retry) report 12,730 actionability observations
twice, 108 repeated disclosures, 39 repeated tabs, 44 draft field restorations,
eight repeated searches, eight restored checkboxes, 294 disabled and 1,044
off-canvas observations; zero unresolved controls. The 360px anonymous public
route census did report one React #418 on its first attempt, and passed the
retry; strict flake detection correctly failed the job. The manually created
anonymous context bypassed the authenticated diagnostic fixture; it now enables
the same structural observer and route/stack error collector explicitly. This
is an instrumentation correction only, not a confirmed product fix. The
reviewed six-language asset candidate is verified locally but must undergo the
full publication-enabled CI including the strict repeated audit.

## Isolated framework comparison, 25 December (candidate only)
The Next 15.5.31 App Router actually bundles React DOM
`19.2.0-canary-0bdb9206-20250818`, not the root npm React 19.3.1. Chromium
captured two real production-built #418 exceptions on anonymous synthetic-local
pages, with a debugger breakpoint at the actual renderer throw (no DOM changes).
A 256-load uninstrumented comparison (64 public routes, two widths, two rounds)
was clean; a second 256-load comparison with a structural breakpoint reproduced
one error on `/aviso-de-responsabilidad`. A third independent 256-load run with
an additional non-pausing conditional replay log reproduced it on
`/recursos/como-hacer-ficha-tecnica-de-cocina` at 360px. Immediately before
that mismatch the renderer replayed the already-claimed app content DIV
(`hydrationParentFiber === unitOfWork`, cursor and own instance both DIV).
The later expected marketing wrapper was identical to the already-claimed
`gm-landing-root` DIV, but its hydration cursor incorrectly pointed to its
HEADER child (followed by MAIN). This is concrete replay/cursor evidence, not
an inferred server/client string mismatch or a disabled control.

The linked upstream React fix [#35494](https://github.com/react/react/pull/35494)
and reproduction [#37584](https://github.com/react/react/issues/37584) describe
this mechanism. The actual bundled Next 15 renderer's HostComponent replay
case does not restore the cursor before retrying. The isolated stable Next
16.5.3 package (npm latest verified 25 December) bundles React DOM
`19.3.0-canary-89d7b2b4-20261123`; its corresponding branch restores the host
parent and saved node. No renderer internals are patched or warnings ignored.
The candidate retains webpack for the audited ExcelJS exclusion, does not
enable Cache Components or other optional migrations, and keeps the existing
middleware behavior while supported. Production remains unchanged. This
framework change requires complete fresh integration verification, not only
an apparently clean retry of the original flaky case.

CI146 development sign-in also attempted a native `GET /login?` while the
initial JS was still compiling; neither attempt reached the authenticated
shell. The form now disables the credential controls and submit until React's
first committed effect, preventing input/submit before its handlers are ready.
A browser regression deliberately holds initial JS, verifies that the form is
non-interactive, releases it and exercises editing/clearing twice without
submitting credentials. Production authentication still needs full synthetic
integration tests; the developer-only failure is not counted as a pass.

The old login behavior was independently reproduced in production-built
Chromium with JavaScript blocked at 360 and 1280 pixels: credential controls
and the submit button were enabled, and clicking initiated a native GET to
`/login?` without credentials in the query. The updated delayed-JS test verifies
that the controls stay disabled until React supplies the handler instead.
The stable framework candidate completed a fresh exact-lock install, npm audit
with zero reported vulnerabilities, generated route types, pre/postbuild tsc,
and optimized webpack build. Its public static-route inventory retains all 64
previous public paths; no previously prerendered route was removed. The two
exact failing public pages passed 96 additional direct loads across widths
and two independent repetitions. These are local results; publication and
full authenticated CI remain pending. The unused `next lint` command was
removed because Next 16 removed it and this project has no ESLint configuration;
`npm run check` now generates route types before typechecking and unit tests.

Additional completed local verification of the stable-version candidate:

- 2,594/2,594 unit tests (384 files); final generated-route TypeScript check,
  npm audit (0 vulnerabilities), and optimized production build passed.
- 512 direct public document loads (64 routes × 2 widths × 4 rounds) completed
  without any React error, with the debugger breakpoints resolved. The new
  app run did not observe a host replay, so this alone is not proof of the fix.
- A separate deterministic synthetic host-replay harness using the **actual
  compiled React/ReactDOM packages bundled with each Next version** forces a
  pending lazy node to settle during hydration. Old Next 15: 20/20 errors and
  20/20 server DOM replacements. Stable Next 16: 0/20 errors and 0/20 replacements.
  The added `e2e/qa/verify-renderer-replay.mjs` verifies the same invariant
  against the installed framework in CI, without application/backend accounts.
  It is a regression test, not a renderer patch or warning suppression.
- All 52 public scanner/billing/form scenario observations ultimately passed;
  the first concurrent local command reported 49 passes and three Playwright
  trace-file ENOENT errors at browser teardown (the independent targeted
  command reused its output directory). All six affected browser variants
  passed on isolated-output repeat, including the three failed teardowns.
  No product assertion failed; CI will run the final exact candidate again.
- All four targeted repeated public tests passed (96 direct loads). Seven
  security headers were byte-equivalent between the two framework builds on
  11 relevant routes; scanner camera permissions remained route-limited and
  anonymous manual responses remained HTTP 401. All 84 reviewed assets and
  six localized manual/help routes (530 pages, 148 entries per language) passed
  local semantic and integrity verification with synthetic accounts.

These results confirm the deterministic renderer regression is addressed by
the upstream stable bundled version and demonstrate the observed app routes
were clean in the specified sample. They do not prove the absence of all
possible future errors; exact authenticated CI, WebKit and release approval
remain mandatory before deployment.

CI147: the authenticated production build and fresh screenshot step reached
completion before the strict final audit. Its 36 actual UI shots match the
reviewed manual images byte-for-byte for 24; the remaining 12 differ only in
synthetic sales/POS item identifiers (checked visually and by difference
bounds in six languages). The exact screenshot source is the CI147 merge
`c63cca967ec77adc4f7dadd9e0fbf472a55a23ba`, not a mock.

The development-only login diagnostic failed separately: webpack repeatedly
rebuilt app/layout with a chunk timeout and invalid JS token. An isolated
actual local development login reproduced the invalid JS token twice (forms
stayed correctly disabled); the static generated chunk itself parsed in Node.
The dev compiler invalidation probe showed Tailwind's nonexistent `src` and
`pages` directories registered as removed during the initial compile, and
creating a root test config invalidated the entire project root and re-emitted
the layout CSS hash. Narrowed Tailwind scanning to the actual `app` and
`components` trees, and explicitly preserved the formerly discovered `ring`
utility. Direct Tailwind CLI output before/after is byte-identical (SHA256
`5a1f4178fb48e330219a8d3cc1a4a77dab1d1a255636811024859aff3f10001b`). A local
browser login (no real backend) became enabled and tolerated 30 synthetic
report-file writes with zero browser errors and no file-driven compiler
invalidation. Two Fast Refresh messages accompanied on-demand `/api/track`
compilation, not report writes. Development's Vercel Analytics SDK also
attempted a remote debug script blocked by the existing CSP; mount only in
production, retaining the deployed analytics behavior and CSP. Full real
synthetic authenticated development CI is still required; no tests skipped,
timeouts increased, or errors filtered to claim success.

### Vercel Preview packaging regression (CI148 candidate)

Authenticated deployment details for `b506eadeb6cb23beed92b27d417a95ee0ab129c9`
reported that compilation completed, but deployment rejected `opengraph-image`:
the Edge function was 1.1 MB, above the account's 1 MB limit. No plan or
security settings were changed. The social card is fixed content, so Next 16
can generate it at build time using the Node runtime and the same local logo.
The artwork, dimensions, text, alt and public endpoint are retained.

Local exact-lock installation, asset manifest (84/84), TypeScript and optimized
production build passed. The prerender manifest identifies `/opengraph-image`
as static and the Edge-function manifest contains no such function. Twice
requesting the metadata image from a local production build returned HTTP 200,
image/png, 1200×630, 52,436 bytes and identical SHA256
`3825b826279bce8f5601be855d6970030d12ffc43214b914aed15433fcb810f8`.
Root OG URL/alt/width/height and actual rendered artwork were inspected. The
new repeated desktop/mobile public browser regression checks these properties
and both PNG responses; local browser launch was blocked by the missing
Chromium binary and the official download endpoint was unavailable. The new
browser regression and full CI must pass on GitHub, and the exact Vercel
Preview must deploy successfully before production changes.
