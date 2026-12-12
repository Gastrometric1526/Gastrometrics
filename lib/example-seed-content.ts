/**
 * Textos del ingrediente y la receta de ejemplo (los creaba «Ver un ejemplo primero», quitado en docs/407; se siguen usando para no contarlos como datos propios), aparte
 * para que el servidor también los lea: /admin reconoce los datos de ejemplo por estos nombres
 * y no los cuenta como creados por la persona (lib/example-seed.ts, docs/379). Si cambia un
 * nombre aquí, los ejemplos ya sembrados con el nombre viejo vuelven a contar: hay que
 * sumar el viejo a la lista de lib/example-seed.ts.
 */

import type { LanguageCode } from "@/lib/i18n/translations"

export interface SeedContent {
  chickenName: string
  oilName: string
  supplier: string
  recipeName: string
  steps: string[]
}

export const SEED_CONTENT: Record<LanguageCode, SeedContent> = {
  es: {
    chickenName: "Pechuga de pollo (ejemplo)",
    oilName: "Aceite vegetal (ejemplo)",
    supplier: "Proveedor de ejemplo",
    recipeName: "Ejemplo: Pollo a la plancha",
    steps: [
      "Sazonar la pechuga de pollo con sal y pimienta.",
      "Cocinar a la plancha 6-7 minutos por lado hasta dorar.",
    ],
  },
  en: {
    chickenName: "Chicken breast (example)",
    oilName: "Vegetable oil (example)",
    supplier: "Example supplier",
    recipeName: "Example: Grilled chicken breast",
    steps: ["Season the chicken breast with salt and pepper.", "Grill 6-7 minutes per side until golden."],
  },
  da: {
    chickenName: "Kyllingebryst (eksempel)",
    oilName: "Vegetabilsk olie (eksempel)",
    supplier: "Eksempel-leverandør",
    recipeName: "Eksempel: Grillet kyllingebryst",
    steps: [
      "Krydr kyllingebrystet med salt og peber.",
      "Steg på panden 6-7 minutter på hver side, til det er gyldent.",
    ],
  },
  fr: {
    chickenName: "Blanc de poulet (exemple)",
    oilName: "Huile végétale (exemple)",
    supplier: "Fournisseur d'exemple",
    recipeName: "Exemple : poulet grillé",
    steps: [
      "Assaisonner le blanc de poulet avec sel et poivre.",
      "Cuire à la poêle 6-7 minutes de chaque côté jusqu'à coloration dorée.",
    ],
  },
  pt: {
    chickenName: "Peito de frango (exemplo)",
    oilName: "Óleo vegetal (exemplo)",
    supplier: "Fornecedor de exemplo",
    recipeName: "Exemplo: frango grelhado",
    steps: ["Tempere o peito de frango com sal e pimenta.", "Grelhe por 6-7 minutos de cada lado até dourar."],
  },
  zh: {
    chickenName: "鸡胸肉（示例）",
    oilName: "植物油（示例）",
    supplier: "示例供应商",
    recipeName: "示例：煎鸡胸肉",
    steps: ["用盐和胡椒给鸡胸肉调味。", "每面煎 6-7 分钟至金黄色。"],
  },
}
