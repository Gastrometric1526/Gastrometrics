Synthetic fixtures only, generated locally (no merchant/customer images, no
registry lookup). `generate.py` reproduces the 63 retail images (7 codes x9
variations) and 10 negative images. The committed manifest is `manifest.json`;
the generator's output `fixtures.json` contains the same labels. Run
`npx vitest run lib/barcode/reader.test.ts`; the test executes the exact
pinned reader and independently verifies decoded GTINs. Additional synthetic
UPC-E, ITF-14, Code128, GS1-128/DataMatrix and multicode images are generated
during the test with the local writer (not part of the production bundle).
This is a deterministic synthetic corpus, not evidence of field camera
performance. Use actual package labels and supported devices in staging.
