/**
 * Capturas del panel de ayuda (docs/368): copia reducida de las capturas del manual
 * (manual/shots/<idioma>/*.jpg) a public/help/shots/<idioma>/, a 720 px de ancho y JPEG de
 * calidad media, para que el panel las muestre sin pesar. Se vuelve a correr cuando se
 * regeneran las capturas del manual (manual/scripts/take-screenshots.mjs):
 *
 *   node scripts/build-help-shots.mjs
 *
 * Usa el Chromium de Playwright (ya está en devDependencies) para escalar las imágenes.
 */

import fs from "node:fs"
import path from "node:path"
import { chromium } from "@playwright/test"

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..")
const SRC = path.join(ROOT, "manual", "shots")
const OUT = path.join(ROOT, "public", "help", "shots")
const PREFIX = process.env.HELP_SHOTS_PREFIX || ""
const WIDTH = 720
const QUALITY = 0.72

const localBrowser=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
const browser = await chromium.launch(localBrowser?{executablePath:localBrowser,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})
const page = await browser.newPage()
let count = 0
for (const lang of fs.readdirSync(SRC)) {
  const dir = path.join(SRC, lang)
  if (!fs.statSync(dir).isDirectory()) continue
  fs.mkdirSync(path.join(OUT, lang), { recursive: true })
  for (const file of fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f) && f.startsWith(PREFIX))) {
    const src = `data:image/jpeg;base64,${fs.readFileSync(path.join(dir, file)).toString("base64")}`
    const out = await page.evaluate(
      async ({ src, width, quality }) => {
        const img = new Image()
        img.src = src
        await img.decode()
        const scale = Math.min(1, width / img.naturalWidth)
        const canvas = document.createElement("canvas")
        canvas.width = Math.round(img.naturalWidth * scale)
        canvas.height = Math.round(img.naturalHeight * scale)
        const ctx = canvas.getContext("2d")
        ctx.imageSmoothingQuality = "high"
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        return canvas.toDataURL("image/jpeg", quality)
      },
      { src, width: WIDTH, quality: QUALITY },
    )
    fs.writeFileSync(path.join(OUT, lang, file), Buffer.from(out.split(",")[1], "base64"))
    count++
  }
}
await browser.close()
console.log(`[help-shots] ${count} capturas en public/help/shots`)
