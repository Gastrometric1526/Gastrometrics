# Synthetic recovery and refund migration smoke checks
Run from the repository root, against a temporary PGlite package installation:
```
npm install --prefix /tmp/gm-recovery-test --no-audit --no-fund @electric-sql/pglite
NODE_PATH=/tmp/gm-recovery-test/node_modules node scripts/recovery-smoke/workspace.cjs
NODE_PATH=/tmp/gm-recovery-test/node_modules node scripts/recovery-smoke/refund.cjs
```
Both use only in-memory PostgreSQL with synthetic records; no network to Supabase or Stripe.
These are reduced-schema checks, not a production database audit or independent disaster recovery backup.
0064 provides a 14-day transactional same-database recovery point, with a round-trip check
and a global 24 MB cap. It fails instead of deleting if the schema contains an unknown FK,
the database is busy, the account exceeds the cap or restoration cannot be verified.
Restore refuses a changed workspace/team and does not overwrite new content.
0065 claims one action per invoice and uses a stable Stripe idempotency key before
external mutation; after 23h it only reconciles existing matching external objects.
No subscription cancellation is performed automatically; that remains a separate reviewed action.
Apply migrations in staging, validate actual schema/trigger/permissions and using Stripe test mode
only; verify scheduled prune, privacy and operational implications before enabling
VERIFIED_WORKSPACE_RECOVERY or VERIFIED_REFUND_RESOLUTION. Keep existing WAF gates
until reviewed deployment. Never test live customer deletion or money movement.

For the integrated release (all migration branches merged), run both cross-workstream
checks from the repository root:
```
NODE_PATH=/tmp/gm-recovery-test/node_modules node scripts/recovery-smoke/integrated.cjs
NODE_PATH=/tmp/gm-recovery-test/node_modules node scripts/recovery-smoke/full-schema.cjs
```
The second applies all actual migration files in order in embedded PostgreSQL with
a synthetic Supabase auth stub, lists the FK dependency coverage and executes the
real table validators during workspace roundtrip. No production service is accessed.
