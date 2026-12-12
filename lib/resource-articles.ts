// Artículos educativos de /recursos/[slug] — pensados para búsquedas de "cómo hacer X"
// (distinto de /caracteristicas/[slug], que apunta a búsquedas de "software para X").
// Elegidos para no pisar las palabras clave que ya cubren esas 6 páginas — ver docs/72.
//
// Mismo patrón que lib/feature-pages.ts: guarda claves de traducción (TranslationKey),
// no texto literal — el texto real se resuelve con t() dentro del componente cliente
// que consume esto (components/resource-article-content.tsx), y con translate() del
// lado del servidor para generateMetadata (que solo puede estar en español, ver docs/72).

import type { TranslationKey } from "@/lib/i18n/translations"

export interface ResourceArticleSectionDef {
  headingKey: TranslationKey
  bodyKey: TranslationKey
}

export interface ResourceArticleDef {
  slug: string
  titleKey: TranslationKey
  taglineKey: TranslationKey
  metaDescriptionKey: TranslationKey
  introKey: TranslationKey
  sections: ResourceArticleSectionDef[]
  ctaHeadingKey: TranslationKey
  ctaBodyKey: TranslationKey
  // Link interno hacia la página de /caracteristicas correspondiente, si existe una.
  relatedFeatureSlug?: string
  /**
   * Captura propia del artículo (docs/419), en lugar de la primera de su página de
   * /caracteristicas: otra pantalla del restaurante de ejemplo u otro encuadre de la misma.
   * También es la imagen de su tarjeta en /recursos.
   */
  screen?: { screen: string; route: string; altKey: TranslationKey; captionKey: TranslationKey; focus?: [number, number] }
  /** Imagen de la tarjeta en /recursos, si es otra que la captura del artículo (docs/419). */
  card?: { screen: string; focus?: [number, number] }
  /** Figura propia que va justo después de la sección del ejemplo (docs/419). */
  figure?: "menu-engineering"
}

/** Índice de la sección que lleva el ejemplo calculado a mano (la figura va después). */
export const RESOURCE_FIGURE_AFTER_SECTION = 2

/** Artículo con las claves `resource_<clave>_*` de siempre: título, 4 secciones y cierre. */
function article(slug: string, key: string, extra: Partial<ResourceArticleDef> = {}): ResourceArticleDef {
  const k = (suffix: string) => `resource_${key}_${suffix}` as TranslationKey
  return {
    slug,
    titleKey: k("title"),
    taglineKey: k("tagline"),
    metaDescriptionKey: k("meta_description"),
    introKey: k("intro"),
    sections: [1, 2, 3, 4].map((n) => ({ headingKey: k(`section${n}_heading`), bodyKey: k(`section${n}_body`) })),
    ctaHeadingKey: k("cta_heading"),
    ctaBodyKey: k("cta_body"),
    ...extra,
  }
}

export const resourceArticles: ResourceArticleDef[] = [
  {
    slug: "como-calcular-food-cost-restaurante",
    titleKey: "resource_foodcost_title",
    taglineKey: "resource_foodcost_tagline",
    metaDescriptionKey: "resource_foodcost_meta_description",
    introKey: "resource_foodcost_intro",
    sections: [
      { headingKey: "resource_foodcost_section1_heading", bodyKey: "resource_foodcost_section1_body" },
      { headingKey: "resource_foodcost_section2_heading", bodyKey: "resource_foodcost_section2_body" },
      { headingKey: "resource_foodcost_section3_heading", bodyKey: "resource_foodcost_section3_body" },
      { headingKey: "resource_foodcost_section4_heading", bodyKey: "resource_foodcost_section4_body" },
    ],
    ctaHeadingKey: "resource_foodcost_cta_heading",
    ctaBodyKey: "resource_foodcost_cta_body",
    relatedFeatureSlug: "costeo",
  },
  {
    slug: "como-hacer-ficha-tecnica-de-cocina",
    titleKey: "resource_fichaguia_title",
    taglineKey: "resource_fichaguia_tagline",
    metaDescriptionKey: "resource_fichaguia_meta_description",
    introKey: "resource_fichaguia_intro",
    sections: [
      { headingKey: "resource_fichaguia_section1_heading", bodyKey: "resource_fichaguia_section1_body" },
      { headingKey: "resource_fichaguia_section2_heading", bodyKey: "resource_fichaguia_section2_body" },
      { headingKey: "resource_fichaguia_section3_heading", bodyKey: "resource_fichaguia_section3_body" },
      { headingKey: "resource_fichaguia_section4_heading", bodyKey: "resource_fichaguia_section4_body" },
    ],
    ctaHeadingKey: "resource_fichaguia_cta_heading",
    ctaBodyKey: "resource_fichaguia_cta_body",
    relatedFeatureSlug: "fichas-tecnicas",
  },
  {
    slug: "como-controlar-inventario-restaurante-reducir-mermas",
    titleKey: "resource_inventario_title",
    taglineKey: "resource_inventario_tagline",
    metaDescriptionKey: "resource_inventario_meta_description",
    introKey: "resource_inventario_intro",
    sections: [
      { headingKey: "resource_inventario_section1_heading", bodyKey: "resource_inventario_section1_body" },
      { headingKey: "resource_inventario_section2_heading", bodyKey: "resource_inventario_section2_body" },
      { headingKey: "resource_inventario_section3_heading", bodyKey: "resource_inventario_section3_body" },
      { headingKey: "resource_inventario_section4_heading", bodyKey: "resource_inventario_section4_body" },
    ],
    ctaHeadingKey: "resource_inventario_cta_heading",
    ctaBodyKey: "resource_inventario_cta_body",
    relatedFeatureSlug: "ingredientes-inventario",
  },
  // Búsquedas del análisis de crecimiento (docs/259): costo de receta, precio de venta e importar.
  {
    slug: "como-calcular-costo-de-una-receta",
    titleKey: "resource_costoreceta_title",
    taglineKey: "resource_costoreceta_tagline",
    metaDescriptionKey: "resource_costoreceta_meta_description",
    introKey: "resource_costoreceta_intro",
    sections: [
      { headingKey: "resource_costoreceta_section1_heading", bodyKey: "resource_costoreceta_section1_body" },
      { headingKey: "resource_costoreceta_section2_heading", bodyKey: "resource_costoreceta_section2_body" },
      { headingKey: "resource_costoreceta_section3_heading", bodyKey: "resource_costoreceta_section3_body" },
      { headingKey: "resource_costoreceta_section4_heading", bodyKey: "resource_costoreceta_section4_body" },
    ],
    ctaHeadingKey: "resource_costoreceta_cta_heading",
    ctaBodyKey: "resource_costoreceta_cta_body",
  },
  {
    slug: "como-calcular-precio-de-venta-de-un-plato",
    titleKey: "resource_precioventa_title",
    taglineKey: "resource_precioventa_tagline",
    metaDescriptionKey: "resource_precioventa_meta_description",
    introKey: "resource_precioventa_intro",
    sections: [
      { headingKey: "resource_precioventa_section1_heading", bodyKey: "resource_precioventa_section1_body" },
      { headingKey: "resource_precioventa_section2_heading", bodyKey: "resource_precioventa_section2_body" },
      { headingKey: "resource_precioventa_section3_heading", bodyKey: "resource_precioventa_section3_body" },
      { headingKey: "resource_precioventa_section4_heading", bodyKey: "resource_precioventa_section4_body" },
    ],
    ctaHeadingKey: "resource_precioventa_cta_heading",
    ctaBodyKey: "resource_precioventa_cta_body",
  },
  {
    slug: "como-pasar-recetas-de-excel-a-un-sistema",
    titleKey: "resource_importar_title",
    taglineKey: "resource_importar_tagline",
    metaDescriptionKey: "resource_importar_meta_description",
    introKey: "resource_importar_intro",
    sections: [
      { headingKey: "resource_importar_section1_heading", bodyKey: "resource_importar_section1_body" },
      { headingKey: "resource_importar_section2_heading", bodyKey: "resource_importar_section2_body" },
      { headingKey: "resource_importar_section3_heading", bodyKey: "resource_importar_section3_body" },
      { headingKey: "resource_importar_section4_heading", bodyKey: "resource_importar_section4_body" },
    ],
    ctaHeadingKey: "resource_importar_cta_heading",
    ctaBodyKey: "resource_importar_cta_body",
  },
  // Rentabilidad (docs/419): para quien busca cómo ganar con su cocina, no «software». Cada
  // ejemplo está calculado a mano con las fórmulas de la app (buildSimplifiedPnL, computeCOGS,
  // classifyMenuEngineering, breakEven, foodCostBasePrice + coverCommission + roundSalePrice);
  // `lib/resource-articles.test.ts` rehace las cuentas con esas mismas funciones.
  article("como-hacer-rentable-un-restaurante", "rentable", { relatedFeatureSlug: "finanzas", card: { screen: "reportes", focus: [50, 30] } }),
  article("como-saber-que-platos-dejan-mas-ganancia", "platos", {
    relatedFeatureSlug: "finanzas",
    figure: "menu-engineering",
    card: { screen: "menus", focus: [50, 30] },
    screen: { screen: "finanzas", route: "/estadisticas", altKey: "feat_finanzas_shot1_alt", captionKey: "feat_finanzas_shot1_caption", focus: [50, 8] },
  }),
  article("como-calcular-punto-de-equilibrio-restaurante", "equilibrio", {
    relatedFeatureSlug: "finanzas",
    screen: { screen: "finanzas", route: "/estadisticas", altKey: "resource_equilibrio_shot_alt", captionKey: "resource_equilibrio_shot_caption", focus: [50, 38] },
  }),
  article("como-administrar-un-negocio-de-comida-desde-casa", "casa", { relatedFeatureSlug: "costeo" }),
  article("como-controlar-los-gastos-de-un-restaurante", "gastos", { relatedFeatureSlug: "ordenes-compra" }),
  article("como-calcular-el-costo-de-un-pastel", "pastel", {
    relatedFeatureSlug: "costeo",
    screen: { screen: "ficha", route: "/ficha-tecnica", altKey: "feat_fichas_shot1_alt", captionKey: "feat_fichas_shot1_caption", focus: [50, 20] },
  }),
]

export function getResourceArticle(slug: string): ResourceArticleDef | null {
  return resourceArticles.find((a) => a.slug === slug) ?? null
}
