import { defineConfig } from "vitest/config"
import path from "node:path"
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "../..") } },
  test: { environment: "node", include: ["scripts/stripe-sandbox/refund.sandbox.ts"], testTimeout: 180_000, hookTimeout: 30_000, fileParallelism: false },
})
