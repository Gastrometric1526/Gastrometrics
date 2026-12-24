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
