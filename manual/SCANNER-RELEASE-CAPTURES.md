# Required real screenshots before publishing scanner guidance

The six-language manual extension is off unless `NEXT_PUBLIC_SCANNER_RELEASE_READY=true`.
The same flag includes scanner marketing/pricing, What's New and page tours. It is
a publication gate, never an authorization or feature-flag override. Do not set
it until all advertised scanner functions exist, role/plan tests pass, actual
captures and rendered PDFs have been reviewed, and the final release is authorized.

## Capture checklist (six locales: es, en, da, fr, pt, zh)

Use the actual integrated Next application in a **local isolated synthetic Supabase
environment**, with a synthetic owner on each required plan and synthetic catalog
linked via actual scanner RPCs. No production sign-in, user data or real purchases.
Preserve Naranja Brasa and existing minimal layout; use screen-scale appropriate
for text legibility. Trigger real controls; if a camera is unavailable, exercise
the manual/keyboard path through the actual scanner UI with synthetic valid codes.
No mockups, generated images or edited screenshots masquerading as actual UI.

| File under manual/shots/<language>/ | Actual screen/state to capture |
| --- | --- |
| scanner-catalog.jpg | Ingredients → Scan, resolved known product + package/unit or link flow. Show review before any catalog mutation. |
| scanner-inventory.jpg | Inventory → Count stock (scope selected) → Scan, resolved quantity/unit; show review/summary, not automatic stock increase. |
| scanner-receiving.jpg | Purchases → Receive order or independent receipt → Scan; show amount/quantity and expected vs actual if appropriate. |
| scanner-receipt-review.jpg | Advanced receiving, synthetic PDF/image multipage review with page count, real OCR or extracted text, discrepancy and confirm controls. |
| scanner-sales.jpg | Sales → Register → Scan sellable product; show item/quantity and review without recording sale. |
| scanner-pos.jpg | POS Express/professional existing order → Scan near menu search; show review without charging. |

Manually verify the same flow at 360/390px mobile and desktop; include actual
locale labels, scope, correct plan, no PII, no customer details, no hidden costs.
Add screenshot source SHA, synthetic fixture ID, page, locale, viewport and
result to release QA notes. Do not reuse a mocked scanner adapter as evidence
that the actual RPC worked.

## Existing capture and build pipeline

- `manual/scripts/landing-media.mjs`: captures rendered app (desktop/mobile)
  with synthetic restaurant fixture. Extend or use a dedicated Playwright
  flow in local integration for the scanner dialogs; the legacy capture tool
  defaults to a real tester email, so **do not use that default**. Prefer
  `e2e/local/setup-local.mjs` / local test fixtures with a disposable DB.
- `manual/scripts/take-screenshots.mjs`: old fallback capture entry point,
  not appropriate for production auth. Use isolated synthetic test users only.
- Save reviewed screenshots in `manual/shots/{es,en,da,fr,pt,zh}/`.
- After genuine UI captures exist, generate the index with
  `NEXT_PUBLIC_SCANNER_RELEASE_READY=true node manual/scripts/build-help-index.mjs`.
  Run `node scripts/build-help-shots.mjs` to derive compressed help images.
  Build all PDF manuals using `cd manual && NEXT_PUBLIC_SCANNER_RELEASE_READY=true node scripts/build.mjs`
  then run `node scripts/verify-manual-content.mjs` as documented in the manual.
- Render and inspect affected PDF pages and indices before release. If a
  required screenshot is absent, the staged manual extension aborts rather
  than silently inserting a placeholder. Keep the public copy gate off
  until any unverified capability, plan, hardware or translation is resolved.

## Release asset integrity gate

After the latest exact-source CI capture is downloaded and its artifact digest,
metadata, actual UI and final localized PDF/help content are independently
reviewed, create the release manifest using:

```
node manual/scripts/verify-scanner-release-assets.mjs --create <reviewed-capture-manifest> <workflow-run-id> sha256:<verified-artifact-digest>
node manual/scripts/verify-scanner-release-assets.mjs
```

This checks all 84 expected assets (36 original actual screenshots, 36 reduced
help images, six PDFs and six help indexes), capture metadata and hashes, and
the localized help sections. The exact manifest must accompany the final
release; changed or missing assets fail verification. This byte-level check
does not replace visual and semantic verification or production approval.

Candidate asset bundle: real isolated CI run 51683222226, source merge
`de3e9c5c2447fa6cf373dcb7523bb43622400c6b`, 36 screenshots in six languages,
artifact SHA-256 `06aca9f937255c149bce572822a69289300c489bd91b9d19f5a973a23f7cdb8c`.
Every JPEG's checksum, locale, source revision, synthetic fixture ID and
viewport metadata was verified; all six contact sheets were reviewed. All
six regenerated manuals (90 ES, 88 EN, 88 DA, 93 FR, 91 PT, 80 ZH pages)
and 148 help entries per language passed the exact localized text, help
search, synthetic authenticated route byte/header, fallback and unauthorized
access checks. The final scanner figures, including the tall receipt
review, were rendered and visually reviewed without cropping. The manifest
integrity check passes for all 84 assets. This describes the asset candidate,
not deployment or a claim that every possible interaction is bug-free.
