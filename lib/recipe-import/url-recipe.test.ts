import { describe, expect, it } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { extractRecipeFromHtml, extractRecipesFromHtml, MAX_RECIPE_LINES, recipeToText, webRecipeText } from "./url-recipe"
import { parseRecipeText } from "./parse-recipe"

/** Receta desde un enlace (docs/393): páginas de ejemplo en __fixtures__/web. */
const page = (name: string) => readFileSync(join(__dirname, "__fixtures__", "web", name), "utf8")

describe("leer la receta de una página web", () => {
  it("JSON-LD dentro de @graph, con @type en lista, secciones de pasos y entidades", () => {
    const result = extractRecipeFromHtml(page("jsonld-graph.html"))
    expect(result?.source).toBe("jsonld")
    if (result?.source !== "jsonld") return
    expect(result.recipe.name).toBe("Arroz con pollo & verduras")
    expect(result.recipe.yield).toBe("4 porciones") // de ["4", "4 porciones"], el que dice más
    expect(result.recipe.ingredients).toEqual(["500 g de arroz", "1 kg de pollo", "2 tazas de caldo", "1 cebolla", "Sal al gusto"])
    expect(result.recipe.steps).toEqual(["Dorar el pollo en una olla.", "Agregar el arroz y el caldo.", "Cocinar 20 minutos a fuego bajo."])
    expect(result.recipe.image).toBe("https://blog.example/arroz.jpg")
  })

  it("JSON-LD en una lista y pasos en un solo texto", () => {
    const result = extractRecipeFromHtml(page("jsonld-array.html"))
    expect(result?.source).toBe("jsonld")
    if (result?.source !== "jsonld") return
    expect(result.recipe.name).toBe("Pancakes")
    expect(result.recipe.ingredients).toHaveLength(3)
    expect(result.recipe.steps).toEqual(["Mix everything.", "Cook in a hot pan."])
    expect(result.recipe.image).toBe("https://site.example/p.jpg")
  })

  it("microdata: nombre, rendimiento en meta, ingredientes con etiquetas dentro y pasos en lista", () => {
    const result = extractRecipeFromHtml(page("microdata.html"))
    expect(result?.source).toBe("microdata")
    if (result?.source !== "microdata") return
    expect(result.recipe.name).toBe("Guacamole")
    expect(result.recipe.yield).toBe("6 porciones")
    expect(result.recipe.ingredients).toEqual(["3 aguacates", "1 tomate", "2 cucharadas de jugo de limón"])
    expect(result.recipe.steps).toEqual(["Machacar los aguacates.", "Mezclar con el resto."])
    expect(result.recipe.image).toBe("https://cocina.example/guaca.jpg")
  })

  it("sin datos estructurados: el texto del artículo, sin menú, pie ni scripts", () => {
    const result = extractRecipeFromHtml(page("text-only.html"))
    expect(result?.source).toBe("text")
    if (result?.source !== "text") return
    expect(result.text).not.toContain("Inicio")
    expect(result.text).not.toContain("var x")
    expect(result.text).not.toContain("© Blog")
    const parsed = parseRecipeText(result.text)
    expect(parsed.name).toBe("Sopa de frijoles")
    expect(parsed.servings).toBe(6)
    expect(parsed.ingredients.map((i) => i.name)).toContain("frijoles rojos")
    expect(parsed.procedure).toHaveLength(2)
  })

  it("una página sin receta no devuelve nada", () => {
    expect(extractRecipeFromHtml(page("no-recipe.html"))).toBeNull()
    expect(extractRecipeFromHtml("<html><body><p>Hola</p></body></html>")).toBeNull()
  })

  it("un JSON-LD roto no rompe la lectura: se usa el siguiente", () => {
    const html = `<script type="application/ld+json">{roto</script><script type="application/ld+json">{"@type":"Recipe","name":"Té","recipeIngredient":["1 l de agua"]}</script>`
    const result = extractRecipeFromHtml(html)
    expect(result?.source === "jsonld" && result.recipe.name).toBe("Té")
  })
})

describe("la receta entra al mismo lector que el texto pegado", () => {
  const recipe = { name: "Arroz", yield: "4 porciones", ingredients: ["500 g de arroz", "1 l de caldo"], steps: ["Lavar", "Cocinar"], image: "" }

  it.each(["es", "en", "da", "fr", "pt", "zh"])("encabezados en %s que parseRecipeText reconoce", (lang) => {
    const parsed = parseRecipeText(recipeToText(recipe, lang))
    expect(parsed.name).toBe("Arroz")
    expect(parsed.servings).toBe(4)
    expect(parsed.ingredients).toHaveLength(2)
    expect(parsed.ingredients[0].quantity).toBe(500)
    expect(parsed.procedure).toEqual(["Lavar", "Cocinar"])
  })

  it("de punta a punta: la página con @graph da la receta lista para emparejar", () => {
    const result = extractRecipeFromHtml(page("jsonld-graph.html"))!
    const parsed = parseRecipeText(webRecipeText(result, "es"))
    expect(parsed.name).toBe("Arroz con pollo & verduras")
    expect(parsed.servings).toBe(4)
    expect(parsed.ingredients.map((i) => i.name)).toEqual(expect.arrayContaining(["arroz", "pollo"]))
    expect(parsed.procedure).toHaveLength(3)
  })

  it("un rendimiento sin número no se escribe", () => {
    expect(recipeToText({ ...recipe, yield: "una bandeja" })).not.toContain("Rinde")
  })
})

describe("varias recetas en una página y tope de líneas (docs/398)", () => {
  const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`
  const recipe = (name: string, n = 2, author?: unknown) => ({ "@type": "Recipe", name, author, recipeIngredient: Array.from({ length: n }, (_, i) => `${i + 1} g de sal`), recipeInstructions: ["Mezclar"] })

  it("devuelve todas las recetas de la página: en @graph, en lista y en bloques separados, sin repetir", () => {
    const html = ld({ "@graph": [recipe("Arroz"), { "@type": "WebPage" }, recipe("Frijoles")] }) + ld([recipe("Tortillas")]) + ld(recipe("Arroz"))
    const result = extractRecipesFromHtml(html)
    expect(result?.source).toBe("jsonld")
    if (result?.source !== "jsonld") return
    expect(result.recipes.map((r) => r.name)).toEqual(["Arroz", "Frijoles", "Tortillas"])
  })

  it("lee el autor (texto, persona u organización)", () => {
    const html = ld([recipe("A", 2, { "@type": "Person", name: "Ana López" }), recipe("B", 2, [{ name: "Cocina Sur" }]), recipe("C", 2, "Luis")])
    const result = extractRecipesFromHtml(html)
    if (result?.source !== "jsonld") throw new Error("sin jsonld")
    expect(result.recipes.map((r) => r.author)).toEqual(["Ana López", "Cocina Sur", "Luis"])
  })

  it("varias recetas en microdata", () => {
    const md = (name: string) => `<div itemscope itemtype="https://schema.org/Recipe"><h2 itemprop="name">${name}</h2><li itemprop="recipeIngredient">1 taza de agua</li></div>`
    const result = extractRecipesFromHtml(md("Café") + md("Té"))
    expect(result?.source).toBe("microdata")
    if (result?.source !== "microdata") return
    expect(result.recipes.map((r) => r.name)).toEqual(["Café", "Té"])
  })

  it(`una receta con más de ${MAX_RECIPE_LINES} ingredientes o pasos no se lee`, () => {
    expect(MAX_RECIPE_LINES).toBe(200)
    const big = extractRecipesFromHtml(ld([recipe("Enorme", 201), recipe("Normal")]))
    if (big?.source !== "jsonld") throw new Error("sin jsonld")
    expect(big.recipes.map((r) => r.name)).toEqual(["Normal"])
    expect(extractRecipesFromHtml(ld(recipe("Enorme", 201)))).toEqual({ source: "too_many_lines" })
    const steps = { ...recipe("Pasos"), recipeInstructions: Array.from({ length: 201 }, (_, i) => `Paso ${i}`) }
    expect(extractRecipesFromHtml(ld(steps))).toEqual({ source: "too_many_lines" })
  })

  it("extractRecipeFromHtml sigue dando la primera", () => {
    const result = extractRecipeFromHtml(ld([recipe("Uno"), recipe("Dos")]))
    expect(result?.source === "jsonld" && result.recipe.name).toBe("Uno")
  })
})
