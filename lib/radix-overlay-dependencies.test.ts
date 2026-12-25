import { createRequire } from "node:module"
import { describe, expect, it } from "vitest"

// Dialog, Popover, Select, Menu and AlertDialog must share the same focus stack
// and dismissable-layer context. A semver bump can duplicate these internals
// and block real pointer interactions in nested modals.
describe("Radix overlay dependency coherence", () => {
  const require = createRequire(import.meta.url)
  const overlays = ["@radix-ui/react-dialog", "@radix-ui/react-alert-dialog", "@radix-ui/react-popover", "@radix-ui/react-select", "@radix-ui/react-menu"]
  for (const shared of ["@radix-ui/react-dismissable-layer", "@radix-ui/react-focus-scope"]) {
    it(`resolves one shared ${shared} runtime`, () => {
      const resolved = overlays.map(name => createRequire(require.resolve(name)).resolve(shared))
      expect(new Set(resolved).size).toBe(1)
    })
  }
})
