import { test, expect } from "@playwright/test"

// These are the exact anonymous pages where the old bundled renderer was
// observed replaying a claimed host node with an incorrect hydration cursor.
// Direct document navigation, not a client-side link transition, is essential.
test("public document hydration remains stable across repeated loads", async ({ page }) => {
  test.setTimeout(120_000)
  const errors: string[]=[]
  page.on("pageerror",error=>errors.push(`${new URL(page.url()).pathname}: ${error.message}`))
  for(let turn=0;turn<12;turn++){
    for(const route of ["/aviso-de-responsabilidad","/recursos/como-hacer-ficha-tecnica-de-cocina"]){
      const response=await page.goto(route,{waitUntil:"networkidle"})
      expect(response?.status()).toBe(200)
      await expect(page.locator(".gm-landing-root > header")).toBeVisible()
      await expect(page.locator(".gm-landing-root > main").getByRole("heading",{level:1})).toBeVisible()
      expect(errors).toEqual([])
    }
  }
})
