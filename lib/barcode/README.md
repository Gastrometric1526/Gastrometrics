# Barcode core contract
The functions are deliberately independent of business mutations. A decoded
or normalized value is **not** authorization, stock, price or a sale. The
server must resolve exact owner/business, role, plan and target IDs before
confirming any operation.

- `identity.ts`: strict EAN-8, UPC-A, UPC-E (expanded), EAN-13, GTIN-14/ITF;
  leading zeroes preserved as GTIN14. Restricted circulation and variable
  quantities require explicit context/amount. Manual ambiguous eight-digit
  values must select actual format. GS1 Code128/DataMatrix parse only explicit
  AI 01, 10, 15, 17, 30, 37, 3100–3105 and 3200–3205 with valid lengths;
  unknown AIs, invalid checksums/dates, ordinary QR/URLs and GMCOUNT are
  rejected. YYMMDD stays raw (never infers century or changes stock); GS1
  weight/count are hints requiring confirmation.
- `catalog.ts`: exact scoped candidate matching, no name fallback; archived
  collisions are not silently resolved.
- `presentation.ts`: confirm physical content in a versioned presentation;
  same-dimension conversion via the existing app unit conversion, reject
  density/unit guessing, explicit base measure when no presentation.
  Frozen movement snapshot carries the factor at the time of confirmation.
- `decoder.ts` and worker: one in-flight bounded raster frame, local pinned
  ZXing-WASM 3.1.9 reader, SHA-256 integrity checked at build and runtime.
  The decoder never opens URLs or contacts an external library/product service.
  Contrast/median denoise is a fallback only for no-read; multiple different
  readings or invalid conflicting results are rejected, not chosen.
- `camera.ts`: call start only in explicit user action; two consistent
  independent frames, then automatically pause, next resumes only on explicit
  caller action. Denial, hidden tab, close, scope change and unmount must stop
  camera tracks/worker. No microphone or location request. Photo preflight
  supports bounded PNG/JPEG/WebP. Physically meaningful barcode quantity is
  never inferred by the scanner. `requiresQuantity` means use a confirmed
  actual base quantity, not an automatic package multiplication.

Primary standards: https://ref.gs1.org/standards/genspecs/ (GS1 general,
restricted circulation numbers, UPC-E expansion, checksum);
https://ref.gs1.org/ai/ (GS1 application identifier registry).
No GS1 registry lookup is performed. A valid checksum is not proof of a trade
item's registered identity or country of origin. Internal labels use opaque
cryptographically random GM-I/P/R/L tokens, not raw database IDs.

Ingredient catalog links are staged in the contextual scanner and confirmed as a single transaction through the scoped catalog RPC. Stock, prices and recipe costs are never updated by this operation. Existing physical pack content is an explicit choice, not a barcode guess. The owner can export/import exact-ID catalog metadata in a separate workbook without altering the ordinary ingredient spreadsheet.

An explicitly requested internal ingredient label uses the pinned ZXing-WASM 3.1.9 writer (same package license; SHA-256 verified at build and runtime). It produces a genuine Code128 symbol and a 100 × 43 mm PDF, not a retail GTIN or an externally registered product code. Rendering and preview run locally; no external registry or image upload occurs. Physical printer scaling and device-camera behavior require field validation.
