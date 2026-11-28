import { describe, it, expect } from "vitest"
import { REFERENCE_MAX_BYTES, downloadName, lastDocFromFileName, sanitizeMeta } from "./reference-doc"

describe("documento de referencia en /admin (docs/364)", () => {
  it("saca el último documento del nombre del archivo", () => {
    expect(lastDocFromFileName("GastroMetrics-referencia-2026-11-28-hasta-364.pdf")).toBe(364)
    expect(lastDocFromFileName("referencia hasta docs-353.pdf")).toBe(353)
    expect(lastDocFromFileName("referencia.pdf")).toBeNull()
  })

  it("acepta solo un PDF de tamaño válido y limpia el nombre", () => {
    const now = new Date("2026-11-28T12:00:00Z")
    const ok = sanitizeMeta({ fileName: "GastroMetrics-referencia-hasta-364.pdf", sizeBytes: 15_000_000 }, "dueno@x.com", now)
    expect(ok).toEqual({ fileName: "GastroMetrics-referencia-hasta-364.pdf", sizeBytes: 15_000_000, uploadedAt: now.toISOString(), lastDoc: 364, uploadedBy: "dueno@x.com" })
    expect(sanitizeMeta({ fileName: "virus.exe", sizeBytes: 10 }, null, now)).toBeNull()
    expect(sanitizeMeta({ fileName: "a.pdf", sizeBytes: REFERENCE_MAX_BYTES + 1 }, null, now)).toBeNull()
    expect(sanitizeMeta({ fileName: "a.pdf", sizeBytes: 0 }, null, now)).toBeNull()
    expect(sanitizeMeta({ fileName: "<script>.pdf", sizeBytes: 10 }, null, now)?.fileName).toBe("script.pdf")
  })

  it("se descarga con su nombre o uno por defecto", () => {
    expect(downloadName(null)).toBe("GastroMetrics-referencia-completa.pdf")
  })
})
