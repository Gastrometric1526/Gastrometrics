import { describe, it, expect } from "vitest"
import { createAuthBootstrapGate } from "./auth-bootstrap"
describe("auth startup gate", () => {
  it("does not hydrate twice from INITIAL_SESSION and explicit bootstrap read", () => {
    const gate = createAuthBootstrapGate<string | null>()
    expect(gate.observe("INITIAL_SESSION", "old-before-hash")).toBe(false)
    const mark = gate.beginRead()
    expect(gate.finishRead("after-hash", mark)).toBe("after-hash")
    expect(gate.observe("INITIAL_SESSION", "old-before-hash")).toBe(false)
    expect(gate.observe("TOKEN_REFRESHED", "refresh")).toBe(true)
  })
  it("newer account switch or sign-out wins over a delayed getSession result", () => {
    const gate = createAuthBootstrapGate<string | null>()
    const mark = gate.beginRead()
    expect(gate.observe("SIGNED_IN", "b")).toBe(false)
    expect(gate.observe("SIGNED_OUT", null)).toBe(false)
    expect(gate.finishRead("a", mark)).toBeNull()
    expect(gate.observe("SIGNED_IN", "c")).toBe(true)
  })
})
