// Genera las imágenes de prueba del OCR (docs/374) en lib/recipe-import/__fixtures__/ocr:
// una receta, un ticket con dos columnas y un conteo con letra «a mano», con los defectos
// típicos de una foto de celular (torcida, poca luz desigual, papel térmico desvaído,
// perspectiva). Usa las fuentes de Windows (Arial, Consolas, Ink Free), así que se corre
// en Windows: `node scripts/ocr-fixtures.mjs`. Las imágenes ya generadas están en el
// repositorio; las pruebas (lib/recipe-import/ocr-images.test.ts) no necesitan las fuentes.

import { createCanvas, GlobalFonts } from "@napi-rs/canvas"
import { mkdirSync, writeFileSync } from "fs"
import { dirname, join } from "path"
import { fileURLToPath } from "url"

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "lib", "recipe-import", "__fixtures__", "ocr")
mkdirSync(out, { recursive: true })

GlobalFonts.registerFromPath("C:/Windows/Fonts/arial.ttf", "Arial")
GlobalFonts.registerFromPath("C:/Windows/Fonts/consola.ttf", "Consolas")
GlobalFonts.registerFromPath("C:/Windows/Fonts/Inkfree.ttf", "InkFree")

const DOCS = {
  receta: {
    font: "Arial", size: 34, gap: 1.45, color: "#222", width: 1100, layout: "page",
    text: `Arroz con pollo
Porciones: 8
Ingredientes
1.5 kg de arroz
800 g de pechuga de pollo
2 cebollas medianas
4 dientes de ajo
250 ml de caldo de pollo
1 cucharada de achiote
Sal y pimienta al gusto
Preparación
Sofreír la cebolla y el ajo durante 5 minutos.`,
  },
  ticket: {
    font: "Consolas", size: 24, gap: 1.3, color: "#333", width: 560, layout: "receipt",
    text: `SUPERMERCADO LA COLONIA
ARROZ PROGRESO 2LB      38.50
ACEITE MAZOLA 750ML     72.00
TOMATE 1.250KG X 18.00  22.50
POLLO ENTERO KG         95.75
CEBOLLA BLANCA          15.00
LECHE SULA 1L           29.90
SUBTOTAL               273.65
ISV 15%                 41.05
TOTAL                  314.70`,
  },
  conteo: {
    font: "InkFree", size: 40, gap: 1.6, color: "#1b2a6b", width: 800, layout: "receipt",
    text: `Harina 25 kg
Azúcar 12 kg
Aceite 8 L
Arroz 40 lb
Huevos 90 un
Mantequilla 3.5 kg`,
  },
}

const CASES = [
  ["receta", "limpia"], ["receta", "torcida-8"], ["receta", "torcida-15"], ["receta", "poca-luz"],
  ["ticket", "limpio"], ["ticket", "torcido-15"], ["ticket", "perspectiva"], ["ticket", "poca-luz"], ["ticket", "termico"],
  ["conteo", "limpio"], ["conteo", "torcido-15"], ["conteo", "poca-luz"],
]

// Ruido reproducible
let seed = 42
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)

function rotate(src, deg, fill) {
  const r = (deg * Math.PI) / 180
  const W = Math.ceil(Math.abs(src.width * Math.cos(r)) + Math.abs(src.height * Math.sin(r)))
  const H = Math.ceil(Math.abs(src.width * Math.sin(r)) + Math.abs(src.height * Math.cos(r)))
  const o = createCanvas(W, H)
  const x = o.getContext("2d")
  x.fillStyle = fill
  x.fillRect(0, 0, W, H)
  x.translate(W / 2, H / 2)
  x.rotate(r)
  x.drawImage(src, -src.width / 2, -src.height / 2)
  return o
}

function render(doc, defect) {
  const thermal = defect === "termico"
  const lines = doc.text.split("\n")
  const lh = doc.size * doc.gap
  const w = doc.width
  const h = Math.round(lines.length * lh + 120)
  const paper = thermal ? "#f4f1ea" : "#fbfaf7"
  const base = createCanvas(w, h)
  const c = base.getContext("2d")
  c.fillStyle = paper
  c.fillRect(0, 0, w, h)
  c.fillStyle = thermal ? "#9a9a9a" : doc.color
  c.font = `${doc.size}px ${doc.font}`
  c.textBaseline = "top"
  lines.forEach((l, i) => c.fillText(l, 50, 60 + i * lh))
  let img = base
  const angle = Number(defect.match(/torcid[ao]-(\d+)/)?.[1] ?? 0)
  if (angle) img = rotate(base, angle, paper)
  if (defect === "perspectiva") {
    const o = createCanvas(w + 300, h + 100)
    const x = o.getContext("2d")
    x.fillStyle = "#777"
    x.fillRect(0, 0, o.width, o.height)
    x.setTransform(1, 0.12, -0.18, 1, 120, 10)
    x.drawImage(base, 0, 0)
    img = o
  }
  if (defect === "poca-luz" || thermal) {
    const x = img.getContext("2d")
    const d = x.getImageData(0, 0, img.width, img.height)
    for (let y = 0; y < img.height; y++)
      for (let xx = 0; xx < img.width; xx++) {
        const i = (y * img.width + xx) * 4
        // luz desigual: de 35 % (esquina izquierda de arriba) a 95 %
        const f = thermal ? 1 : 0.35 + 0.6 * (xx / img.width) * (0.5 + (0.5 * y) / img.height)
        const noise = thermal ? (random() - 0.5) * 60 : 0
        for (let k = 0; k < 3; k++) d.data[i + k] = Math.max(0, Math.min(255, d.data[i + k] * f + noise))
      }
    x.putImageData(d, 0, 0)
  }
  return img
}

const manifest = {}
for (const [name, defect] of CASES) {
  const doc = DOCS[name]
  const file = `${name}-${defect}.jpg`
  writeFileSync(join(out, file), render(doc, defect).toBuffer("image/jpeg", 90))
  manifest[file] = { doc: name, layout: doc.layout }
}
writeFileSync(join(out, "textos.json"), JSON.stringify({ textos: Object.fromEntries(Object.entries(DOCS).map(([k, d]) => [k, d.text])), imagenes: manifest }, null, 2) + "\n")
console.log(`${CASES.length} imágenes en ${out}`)
