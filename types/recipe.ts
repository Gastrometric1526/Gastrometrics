export const classifications = [
  "Línea caliente (Cuisine chaude)",
  "Línea fría (Garde-manger / Cuisine froide)",
  "Salsas y fondos (Saucier)",
  "Pescados (Poissonnier)",
  "Carnes y asados (Rôtisseur)",
  "Parrilla (Grillardin)",
  "Frituras (Friturier)",
  "Vegetales y guarniciones (Entremetier)",
  "Panadería (Boulangerie)",
  "Bollería (Viennoiserie)",
  "Pastelería (Pâtisserie)",
  "Chocolatería/Confitería (Chocolaterie/Confiserie)",
  "Heladería (Glacerie)",
  "Charcutería y curados (Charcuterie/Salaison)",
  "Fermentación y conservas (Fermentation/Conserverie)",
  // Estaciones de barra (docs/136): separan beverage cost de food cost en reportes.
  "Barra - Cócteles (Bar)",
  "Barra - Vinos (Sommellerie)",
  "Barra - Cervezas (Bar)",
  "Barra - Sin alcohol (Bar)",
  "Barra - Café y té (Caféterie)",
  "Sub Receta / produccion (Mise en place)",
  "I+D (R&D)",
] as const

export type Classification = (typeof classifications)[number]

export const SUBRECIPE_CLASSIFICATION = "Sub Receta / produccion (Mise en place)"

export const recipeSteps = [
  "Bienvenida",
  "Amuse-bouche",
  "Pan y mantequilla",
  "Entrada",
  "Entrada fría",
  "Entrada caliente",
  "Sopa",
  "Consomé",
  "Intermedio vegetal",
  "Pasta",
  "Arroz",
  "Plato intermedio",
  "Pescado",
  "Mariscos",
  "Carne blanca",
  "Carne roja",
  "Vegetariano",
  "Vegano",
  "Limpieza de paladar",
  "Plato fuerte",
  "Plato compartido",
  "Quesos",
  "Prepostre",
  "Postre",
  "Postre de chocolate",
  "Petit fours",
  "Café",
  "Té",
  "Infusión",
  "Digestivo",
  "Maridaje de cierre",
  "Cócteles",
  "Vinos",
  "Cervezas",
  "Bebidas sin alcohol",
  "Pan dulce",
  "Degustación especial",
  "Menú infantil",
  "Cierre de experiencia",
] as const

export type RecipeStep = (typeof recipeSteps)[number]

export const plateTypes = ["INDIVIDUAL", "FAMILIAR", "BUFFET", "CATERING", "DEGUSTACIÓN", "OTROS"] as const

export type PlateType = (typeof plateTypes)[number]

// Unidad del Rendimiento de una receta — independiente de types/ingredient.ts#units
// (esas son unidades de INGREDIENTE, medibles/pesables; una receta también puede
// rendir en "porciones", que no tiene sentido como unidad de ingrediente). El valor
// canónico se guarda ya abreviado ("g", no "gramos") porque así quedó toda receta
// existente antes de que este selector existiera (yieldUnit arrancaba fijo en "g",
// sin ningún control en el formulario — ver docs/114) — mantener ese mismo formato
// evita tener que migrar datos ya guardados. "porciones" es la única opción que sí
// necesita traducción de etiqueta (ver lib/ingredient-labels.ts#getYieldUnitLabel);
// el resto son símbolos ya neutros en cualquier idioma.
export const yieldUnits = ["porciones", "g", "kg", "ml", "L", "oz", "lb", "un"] as const

export type YieldUnit = (typeof yieldUnits)[number]

export interface PricingConfig {
  publicServices: number // %
  marketing: number // %
  operationalCosts: number // %
  laborCosts: number // %
  netProfit: number // %
  isv: number // %
  isDefault?: boolean // Whether this is saved as default
}

// Default pricing configuration
export const defaultPricingConfig: PricingConfig = {
  publicServices: 10,
  marketing: 10,
  operationalCosts: 30,
  laborCosts: 25,
  netProfit: 30,
  isv: 0,
  isDefault: true,
}

export interface RecipeIngredient {
  id: string
  ingredientId: string | null
  name: string
  category: string
  quantity: number
  unit: string
  measure: string
  cost: number
  unitCost: number
  costPerMeasure: number
  extension?: number
  originalIndex?: number
  notes?: string
}

export interface RecipeImportOrigin {
  method: string
  importedAt: string
  source?: "archivo" | "pegado" | "foto" | "enlace"
  newIngredients?: number
  url?: string
  author?: string
  file?: string
}

export interface RecipeMetadata {
  createdAt: string
  updatedAt: string
  version: number
  copiedFrom?: string
  migratedFrom?: string
  migratedAt?: string
  /**
   * De dónde vino una receta importada (docs/398): método («enlace», «archivo», «foto»…),
   * fecha y, si vino de una página, su dirección y su autor. Solo se muestra en los detalles.
   */
  importedFrom?: RecipeImportOrigin
  /**
   * Copia migrada que se mantiene igual a su original (docs/264): al guardar la original, esta
   * se actualiza sola. `ingredientMap` recuerda a qué ingrediente del destino se unió cada uno.
   */
  syncedFrom?: { businessId: string; recipeId: string; ingredientMap: Record<string, string>; syncedAt: string }
  exportedAt?: string // Added for PDF export tracking
  lastExportType?: string // Track last export type
}

/**
 * Cómo se vende una bebida (docs/272):
 * - prepared: receta con varios ingredientes (cóctel, limonada, café preparado, jarabe);
 * - measure: un servicio sacado de un envase más grande (copa de vino, shot, vaso de 250 ml
 *   de una gaseosa de 1.5 L, pinta de barril);
 * - package: el envase tal como se compra (lata, botella de cerveza, agua).
 */
export type BeverageMode = "prepared" | "measure" | "package"

export interface RecipeBeverage {
  mode: BeverageMode
  /** measure/package: ingrediente del que sale el servicio. */
  sourceIngredientId?: string | null
  /** measure: ml de cada servicio (null = el envase entero, que es `package`). */
  servingMl?: number | null
  /** Servicio (todas): vaso o copa, hielo, decoración y método. Texto libre. */
  glass?: string
  ice?: string
  garnish?: string
  method?: string
}

export interface RecipeOriginalCosts {
  totalCost: number
  costPerServing: number
  ingredientsCost: number
  timestamp: string | number
}

export type RecipeTaxMode = "included" | "added"

export interface Recipe {
  // Basic Info
  id: string
  name: string
  classification: string
  plate: string
  step?: string // Added step field for course/step in menu

  // Yield/Servings
  servings: number
  yieldAmount: number
  yieldUnit: string
  yieldByWeight?: number // Calculated from total ingredient quantities (rendimiento en peso)
  yieldPerGram?: number // Deprecated, use yieldByWeight

  // Ingredients & Procedure
  ingredients: RecipeIngredient[]
  procedure: string[]
  observations?: string[]

  // Costs
  totalCost: number
  costPerServing: number
  ingredientsCost?: number
  originalCosts?: RecipeOriginalCosts

  // Pricing (optional)
  unitPrice?: number
  totalPrice?: number
  netProfit?: number
  contributionMargin?: number
  customUnitProfit?: number
  // El precio de venta calculado es siempre una sugerencia — si el usuario lo edita
  // directamente, ese valor manda y se guarda aquí; si nunca lo toca, se guarda el
  // sugerido tal cual (ver components/technical-sheet/index.tsx).
  customUnitPrice?: number
  // Solo sub-recetas con precio de venta escrito a mano (docs/164): qué hacer con ese
  // precio cuando la cascada sube su costo. "ask" (por defecto, o sin definir) = preguntar
  // en una ventana; "always" = subirlo solo (el precio solo sube); "never" = dejarlo y
  // actualizar solo el costo. Se elige en la Ficha Técnica o con «Recordar mi elección».
  subRecipePriceUpdate?: "ask" | "always" | "never"
  /**
   * Lo que la persona confirma del plato (docs/324): vegano, vegetariano, sin gluten, sin
   * alérgenos y trazas. Solo vale si los ingredientes no dicen lo contrario (lib/diet.ts).
   */
  dietClaims?: import("@/lib/diet").DietClaims

  /** Precio propio en cada canal de venta (docs/446, lib/sales-channels.ts). */
  channelPrices?: import("@/lib/sales-channels").ChannelPrices

  pricingConfig?: PricingConfig
  publicServices?: number
  marketing?: number
  operationalCosts?: number
  laborCosts?: number
  isv?: number
  /** El impuesto va sobre el precio (docs/437): dentro («included») o aparte («added»). Sin él, la regla de antes (lib/recipe-tax.ts). */
  taxMode?: RecipeTaxMode
  /** Categoría de impuesto elegida para esta receta; sin ella, la de su clasificación. */
  taxCategoryId?: string
  // Método de costeo elegido para esta receta puntual — si no está definido, se usa el
  // método por defecto del negocio (Business.pricingMethod). Ver types/business.ts.
  pricingMethod?: "gastrometrics" | "food_cost"
  targetFoodCostPercent?: number
  // Comisión que se queda la app de delivery o la tarjeta, en % del PRECIO de venta
  // (docs/137). El precio sugerido se divide entre (1 − comisión) para cubrirla.
  salesCommissionPercent?: number

  // Business & Metadata
  businessId: string
  metadata: RecipeMetadata

  // Additional fields
  image?: string
  notes?: string
  isSubRecipe?: boolean
  /** Producto sin receta presentado como receta para vender (lib/products.ts, docs/438). Nunca se guarda en `recipes`. */
  product?: { kind: "purchased" | "service" | "package"; noCost: boolean }
  /** Lo que lleva un paquete: porciones de recetas u otros productos. */
  productContents?: { recipeId: string; quantity: number }[]
  subRecipeId?: string
  presentation?: string // Added presentation field for subrecipes

  // Legacy support
  createdAt?: string | number
  updatedAt?: string | number
  migratedAt?: string | number
  originalBusinessId?: string

  // Sub-recipes
  subRecipes?: any[]

  // Ficha Técnica de Bebidas (docs/272). Si existe, la receta es una bebida (también una
  // subreceta de barra, como un jarabe). Sin este campo, una receta con clasificación de
  // barra se trata igual como bebida «preparada» (recetas de antes de docs/272).
  beverage?: RecipeBeverage

  // Rendimiento e ingredientes tal como estaban ANTES de guardar la receta con un
  // Modificador de PAX activo — permite el botón "Restaurar receta original" en
  // Ficha Técnica. Se guarda una sola vez (la primera vez que se persiste una
  // versión escalada) y no se vuelve a sobreescribir en guardados posteriores,
  // para que siempre apunte al original real, no a un estado intermedio ya escalado.
  originalSnapshot?: {
    yieldAmount: number
    /** Optional provenance of new copies; older snapshots remain readable. */
    yieldUnit?: string
    sourceName?: string
    ingredients: RecipeIngredient[]
  }
}

export interface RecipeData {
  basicInfo: {
    name: string
    classification: string
    plate: string
    step?: string // Added step
    yieldAmount: number
    yieldUnit: string
    lastRevision: string
    contributionMargin?: number
    customUnitProfit?: number
    image?: string
    presentation?: string // For subrecipes
  }
  ingredients: RecipeIngredient[]
  procedures: string[]
  paxModifier: number | null
  originalIngredients: RecipeIngredient[]
  pricingConfig?: PricingConfig // Added pricing config
}

export type PDFExportType = "administrative" | "employee"

export interface PDFExportOptions {
  /** Base of an active, transient scale preview; never stored as recipe data. */
  previewBaseYield?: number
  type: PDFExportType
  includeImage?: boolean
  includeCosts?: boolean
  includePricing?: boolean
  includeNotes?: boolean
  businessName?: string
  businessLogo?: string
  // Alérgenos de la receta ya traducidos (lib/allergens.ts, docs/137) — los calcula quien
  // exporta, desde los ingredientes vigentes, para que el PDF nunca muestre datos viejos.
  allergens?: string[]
  // Etiquetas del plato (docs/324, lib/dish-tags.ts) y cómo mostrarlas; si vienen, reemplazan la
  // línea de alérgenos. `dishIcons`: PNG de los íconos propios en el color del negocio.
  dishTags?: import("@/lib/dish-tags").DishTag[]
  dishLabelMode?: import("@/lib/dish-tags").DishLabelMode
  dishIcons?: import("@/lib/pdf/dish-tags-pdf").IconPngs
  // Para abrir subrecetas, mostrar merma y proveedor, y el costo fijo del negocio (docs/430).
  source?: { ingredients: import("@/types/ingredient").Ingredient[]; recipes: Recipe[]; fixedCostPerPlate: number }
}
