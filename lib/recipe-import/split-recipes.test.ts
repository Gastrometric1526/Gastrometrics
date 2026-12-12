import { describe, it, expect } from "vitest"
import { splitRecipeText, collectRecipes } from "./split-recipes"
import { parseRecipeText } from "./parse-recipe"

// Un documento con tres recetas, como sale de un .docx pegado, un .txt o un PDF de texto.
const THREE = `Recetario de la casa

Pan de ajo
Rinde: 4 porciones
Ingredientes:
- 500 g de harina
- 10 g de sal
- 3 dientes de ajo
Preparación:
1. Mezclar la harina con la sal.
2. Hornear 20 minutos

Brownies
Porciones: 12
Ingredientes
200 g de chocolate
150 g de mantequilla
3 huevos
Preparación
1. Derretir el chocolate con la mantequilla.
2. Hornear 25 minutos

Salsa de tomate
Ingredientes:
1 kg de tomate
50 ml de aceite
5 g de sal
Preparación:
Cocinar todo a fuego lento.
`

describe("varias recetas en un documento (docs/415)", () => {
  it("separa un texto con 3 recetas, cada una con su nombre, ingredientes y pasos", () => {
    const recipes = collectRecipes([THREE]).map(parseRecipeText)
    expect(recipes.map((r) => r.name)).toEqual(["Pan de ajo", "Brownies", "Salsa de tomate"])
    expect(recipes.map((r) => r.ingredients.length)).toEqual([3, 3, 3])
    expect(recipes[0].servings).toBe(4)
    expect(recipes[1].servings).toBe(12)
    expect(recipes[0].procedure).toHaveLength(2)
    expect(recipes[2].procedure).toEqual(["Cocinar todo a fuego lento."])
    // Los pasos de una receta no se cuelan en la siguiente
    expect(recipes[1].procedure.join(" ")).not.toMatch(/harina/)
  })

  it("una receta sola queda en una (sigue el camino de siempre)", () => {
    const one = THREE.split("Brownies")[0]
    expect(collectRecipes([one])).toHaveLength(1)
  })

  it("las sub-secciones de una misma receta no la parten", () => {
    const text = `Empanadas
Ingredientes de la masa:
500 g de harina
200 ml de agua
Ingredientes del relleno:
300 g de carne
1 cebolla
Preparación:
Armar y hornear.`
    expect(splitRecipeText(text)).toHaveLength(1)
    expect(collectRecipes([text])).toHaveLength(1)
  })

  it("PDF por páginas: la portada se descarta y una receta que sigue en la página siguiente no se pierde", () => {
    const pages = [
      "Mi recetario\nCocina de casa",
      "Pan de ajo\nIngredientes:\n500 g de harina\n10 g de sal\nPreparación:\n1. Mezclar la harina con la sal.",
      "2. Hornear 20 minutos hasta dorar.\n\nBrownies\nIngredientes:\n200 g de chocolate\n150 g de mantequilla\nPreparación:\n1. Derretir todo.",
      "Salsa de tomate\nIngredientes:\n1 kg de tomate\n50 ml de aceite\nPreparación:\nCocinar todo a fuego lento.",
    ]
    const recipes = collectRecipes(pages).map(parseRecipeText)
    expect(recipes.map((r) => r.name)).toEqual(["Pan de ajo", "Brownies", "Salsa de tomate"])
    expect(recipes[0].procedure).toHaveLength(2)
    expect(recipes[0].procedure[1]).toMatch(/Hornear/)
  })

  it("acepta el nombre con «Receta:» y encabezados en inglés", () => {
    const text = `Recipe: Pancakes
Ingredients
2 cups flour
2 eggs
Method
Mix and cook.

Recipe: Lemonade
Ingredients
1 l water
3 lemons
Method
Stir.`
    expect(collectRecipes([text]).map((t) => parseRecipeText(t).name)).toEqual(["Pancakes", "Lemonade"])
  })
})
