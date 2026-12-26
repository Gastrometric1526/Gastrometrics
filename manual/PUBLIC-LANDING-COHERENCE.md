# Public landing / verified workflow captures — 26 Dec 2026

## Review scope and evidence

Published source 6f263733d927b1c6f190c389139ccbe45cbad0b3; tree
8af6cb234a1bd823b28cdf59eb21303f39a252bc. Exact CI run 51866458277
checkout is the merge commit 610b7e16b526fc1e928c2c5557a2c02bd568eb70:
`git rev-parse FETCH_HEAD^{tree}` confirmed the identical tree.

Reviewed public entry points `/`, `/about`, `/planes`,
`/caracteristicas/*` (11 modules), `/para/*` (8 industry pages),
`/software/*`, resources/articles and authentication carousel asset
references; checked source of plan gates `lib/plans.ts`,
`lib/plan-access.ts` and scanner-specific public publication copy. Important
current five-plan distinctions remain unchanged: Foodie free recipe/ingredient
core; Home Cook manual sales and purchase receipts; Chef de Partie inventory,
menus/MEP, Express; Sous Chef professional POS and financial reporting;
Chef Ejecutivo wider authorized scope. No allergen entitlement changed, no
global catalogue or complete offline/fiscal promise added.

The legacy public image set has 43 WebP files per language (14 desktop,
14 phone, 14 phone navigation, 1 PDF). The Spanish contact sheet showed
`phone-horario` displaying the POS instead of Horario and `phone-importar`
the ingredient list rather than the import dialog. These mobile series are
currently only referenced by unused legacy StepPhone helpers, not displayed
in the current home/feature layouts. Existing desktop images still show the
older layout; no current authentic same-state replacements were available
for the whole baseline. Do not silently substitute scanner modal captures
for normal module screenshots. Re-capture the full baseline (including
ordinary POS, import dialog, ingredient list, menu, MEP, reports, finance,
recipes, and current Settings/dashboard after the merged candidate) in a
disposable integrated CI fixture before claiming all legacy media current.

## New actual captures

Downloaded exact CI artifacts; checked ZIP digests against GitHub metadata:
- scanner-manual-ui-captures, artifact 17880438808, SHA256
  9c5e9166bfbf7b97fc606f89b96840c672ceacdbff97eb8bb5ebc6f55168cddc
- contextual-guidance-ui-captures, artifact 17880286887, SHA256
  4e943ab75567b37ae4f3f76c8692c5b5c2be7972206beb0523cbda103c00d8b9
- quick-onboarding-ui-captures, artifact 17879663606, SHA256
  1e1c5b062ecab200d3d4e224519a8c89b2249d891853987b91340ccfd345bf5c.

Viewed all 36 scanner screenshots, all 12 localized desktop/mobile
contextual guide screenshots and all 12 quick onboarding screenshots by
contact sheets. The scanner artifact's embedded manifest verifies the
source SHA, fixture, language, route, viewport and hash. Selected the real
catalog, inventory, receiving and POS review states (24 desktop images)
plus the actual manual waste help guide (6 desktop + 6 mobile). Compressed
only to WebP quality 86, no cropping, editing, stitching, fabricated UI or
personal/customer data. All 36 output checksums and source provenance are
in `public-landing-capture-manifest.json`. Total added media: 1,658,308 B,
lazy loaded; the guide chooses the real mobile screenshot at <640px.

Do not advertise the quick onboarding images: their test mocks the public
product-hint provider to exercise real dialog controls, and the external
lookup is not enabled/approved in production. The manual guidance guide
image shows the real help interface; the test uses seeded disposable
ingredients and a synthetic support response/reservation (no automated-tip
claim); thus it is described as a guide manually opened from Help. Scanner
captures use actual scoped API/RPC with disposable synthetic labelled
products, no decoder/API interception. None attests to physical camera
performance; current scanner release flag remains the marketing gate.

## Public placements and maintenance

- Home: existing scanner release card, validated catalogue review image
  with text/alt/explicit demo caption; no additional big module.
- Ingredients/inventory detail: actual scanner count review and help guide.
- Purchase order detail: actual receiving review.
- Sales/POS detail: actual POS order review, no checkout or charge claim.
- All six languages: Spanish, English, Danish, French, Portuguese and
  Chinese copy, no fallback English UI labels; existing scanner text and
  entitlement note retained rather than duplicated.
- No new information about Settings offline or admin recovery until that
  candidate has been independently verified and integrated.
- `manual/scripts/landing-media.mjs`: legacy capture script now refuses
  anything except explicit disposable local HTTP fixture mode and blocks
  the app's non-loopback requests. Removed the real account default and
  external PDF renderer, uses local installed pdf.js. This is a preparatory
  safety hardening; historical demo capture script has not been rerun with
  a live fixture in this environment.

## Tests

`components/verified-public-capture.test.tsx` validates all 36 checksums,
locale asset and alt/caption rendering. Browser test
`e2e/verified-public-capture.spec.ts` checks six locales across actual
public pages, required decoded images and no horizontal overflow.
Full candidate CI and preview still required before publication.

## Full normal-state refresh pipeline (prepared, not yet executed)

Dedicated workflow `.github/workflows/public-landing-captures.yml` runs on a
PR changing this pipeline or manual dispatch, not every ordinary revision.
It starts a fresh local Supabase with migrations, builds its exact source
tree, and runs `manual/playwright-landing.config.ts` with six independent
locale tests (2 workers, max 35min job). Each creates its own synthetic
@gastrometrics.test account and inserts the exact curated landing restaurant
fixture from `landing-demo-data.mjs` into real scoped tables; IDs remap per
account, legacy extra inventory column and fake team identities excluded;
persisted order costs stripped. Cleanup deletes only that purpose-created
account in the disposable DB. Browser network allows only the configured
local app and backend with service workers blocked; no mail/payment keys.
It does not load a mocked app or inject fabricated UI.

Each language returns 43 originals: 14 desktop (1280×900), 14 phone
(390×844) genuine viewport shots, 14 exact native mobile-nav element
captures, and the actual downloaded first-recipe administrative PDF.
Screens include dashboard, ingredients, recipes, recipe view, pricing card,
inventory, reports, menus, purchases, MEP, salon, staff schedule, finance,
and the actual ingredient import dialog. Horario asserts staff tab selected
and the actual schedule board and sample staff; Importar clicks the real
button and asserts the exact localized dialog heading and its bounds.
Every route waits for its real marker/fixture, correct locale, no overlay,
decoded visible image, no horizontal overflow. Nav screenshot is recorded
before opening the import dialog; the full viewport shot shows the real
dialog instead of the ingredient catalogue.

CI artifact `public-landing-baseline-captures` contains originals and one
manifest per locale with source revision/tree, synthetic fixture ID,
verified page/marker/tab, viewport, exact file digest and size (and nav
region). No asset is automatically copied over existing public files.
Review all originals visually, verify every manifest digest/tree, then
convert originals once to WebP (same native dimensions, no crop except
the genuine nav element screenshot) and render PDF page 1 locally. Replace
the corresponding 258 baseline images as a separate reviewable commit.
Because the new native mobile viewport captures include their own bottom
nav, when integrating those assets remove the legacy StepPhone overlay
`navSrc` reference to avoid doubling navigation. It is not currently
rendered on any public page, but maintain consistency for future reuse.
Verify desktop/mobile responsive routes in six locales after replacement.
Do not rotate stale/incorrect placeholders into production: if a required
state fails, fix the fixture/interaction, then rerun the dedicated capture
workflow against the combined candidate with the new Settings layout.

Stage the successful artifact using
`python manual/scripts/stage-landing-baseline.py <verified-zip> <new-staging-dir>
--artifact-sha256 <GitHub-digest> --source-sha <actual-CI-merge-SHA>
--source-tree <exact-CI-tree>`. It validates the complete set of 258 source
files and all six manifests before writing; WebP outputs and 18 review
contact sheets are staged without overwriting existing public media. The
tool is intentionally separate from CI publication; inspect each contact
sheet and individual screenshot before committing only authentic replacements.
