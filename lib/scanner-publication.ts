/**
 * Publication control, NOT a scanner authorization/entitlement check.
 * Leave off until all advertised scanner workflows, actual screenshots and
 * six-language manuals have been verified in the integrated release.
 * This must be specified at build time for Next.js to inline on client and server.
 */
export const scannerPublicationEnabled = (value: string | undefined) => value === "true"
export const SCANNER_RELEASE_READY = scannerPublicationEnabled(process.env.NEXT_PUBLIC_SCANNER_RELEASE_READY)
export const SCANNER_RELEASE_VERSION = "2026-12-31e"
