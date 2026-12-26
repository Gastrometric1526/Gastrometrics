// Contenido de las páginas de detalle de cada característica (/caracteristicas/[slug]).
// Separado de app/page.tsx y app/about/page.tsx porque este contenido es más largo y
// tiene su propia estructura (pasos + capturas), no encaja en las tarjetas cortas de
// esas dos páginas. El texto describe únicamente funciones que existen de verdad en la
// app — nada aspiracional (regla del proyecto, ver docs/22).
//
// Guarda claves de traducción (TranslationKey), no texto literal — el texto real se
// resuelve con t() dentro del componente cliente que consume esto (mismo patrón que
// app/about/page.tsx), ya que t() requiere estar dentro de un componente.

import type { TranslationKey } from "@/lib/i18n/translations"

export interface FeatureStepDef {
  titleKey: TranslationKey
  descKey: TranslationKey
}

/**
 * Captura REAL de la app en el idioma de la página (docs/196): `screen` = pantalla de
 * public/landing/{idioma}/desk-{screen}.webp, o "pdf" para el PDF real de la Ficha Técnica
 * (pdf-ficha.webp). Las genera manual/playwright-landing.config.cts con un restaurante de ejemplo.
 */
export interface FeatureScreenshotDef {
  screen: string
  /** Ruta que se muestra en la barra del navegador del marco. */
  route: string
  focus?: [number, number]
  altKey: TranslationKey
  captionKey: TranslationKey
}

export interface FeaturePageDef {
  slug: string
  titleKey: TranslationKey
  taglineKey: TranslationKey
  introKey: TranslationKey
  steps: FeatureStepDef[]
  highlightKeys: TranslationKey[]
  screenshots: FeatureScreenshotDef[]
}

export const featurePages: FeaturePageDef[] = [
  {
    slug: "fichas-tecnicas",
    titleKey: "feat_fichas_title",
    taglineKey: "feat_fichas_tagline",
    introKey: "feat_fichas_intro",
    steps: [
      { titleKey: "feat_fichas_step1_title", descKey: "feat_fichas_step1_desc" },
      { titleKey: "feat_fichas_step2_title", descKey: "feat_fichas_step2_desc" },
      { titleKey: "feat_fichas_step3_title", descKey: "feat_fichas_step3_desc" },
      { titleKey: "feat_fichas_step4_title", descKey: "feat_fichas_step4_desc" },
    ],
    highlightKeys: [
      "feat_fichas_highlight1",
      "feat_fichas_highlight2",
      "feat_fichas_highlight3",
      "feat_fichas_highlight4",
    ],
    screenshots: [
      { screen: "ficha", route: "/ficha-tecnica", altKey: "feat_fichas_shot1_alt", captionKey: "feat_fichas_shot1_caption" },
      { screen: "pdf", route: "", altKey: "feat_fichas_shot2_alt", captionKey: "feat_fichas_shot2_caption" },
    ],
  },
  {
    slug: "costeo",
    titleKey: "feat_costeo_title",
    taglineKey: "feat_costeo_tagline",
    introKey: "feat_costeo_intro",
    steps: [
      { titleKey: "feat_costeo_step1_title", descKey: "feat_costeo_step1_desc" },
      { titleKey: "feat_costeo_step2_title", descKey: "feat_costeo_step2_desc" },
      { titleKey: "feat_costeo_step3_title", descKey: "feat_costeo_step3_desc" },
      { titleKey: "feat_costeo_step4_title", descKey: "feat_costeo_step4_desc" },
    ],
    highlightKeys: [
      "feat_costeo_highlight1",
      "feat_costeo_highlight2",
      "feat_costeo_highlight3",
      "feat_costeo_highlight4",
    ],
    screenshots: [
      { screen: "precio", route: "/ficha-tecnica", altKey: "feat_costeo_shot1_alt", captionKey: "feat_costeo_shot1_caption" },
    ],
  },
  {
    slug: "ingredientes-inventario",
    titleKey: "feat_ingredientes_title",
    taglineKey: "feat_ingredientes_tagline",
    introKey: "feat_ingredientes_intro",
    steps: [
      { titleKey: "feat_ingredientes_step1_title", descKey: "feat_ingredientes_step1_desc" },
      { titleKey: "feat_ingredientes_step2_title", descKey: "feat_ingredientes_step2_desc" },
      { titleKey: "feat_ingredientes_step3_title", descKey: "feat_ingredientes_step3_desc" },
      { titleKey: "public_release_usage_title", descKey: "public_release_usage_desc" },
      { titleKey: "public_release_count_title", descKey: "public_release_count_feature_desc" },
    ],
    highlightKeys: [
      "feat_ingredientes_highlight1",
      "feat_ingredientes_highlight2",
      "feat_ingredientes_highlight3",
      "feat_ingredientes_highlight4",
      "feat_ingredientes_highlight5",
      "public_release_count_feature_desc",
    ],
    screenshots: [
      { screen: "ingredientes", route: "/ingredientes", altKey: "feat_ingredientes_shot1_alt", captionKey: "feat_ingredientes_shot1_caption" },
      { screen: "inventario", route: "/inventario", altKey: "feat_ingredientes_shot2_alt", captionKey: "feat_ingredientes_shot2_caption" },
    ],
  },
  {
    slug: "menus",
    titleKey: "feat_menus_title",
    taglineKey: "feat_menus_tagline",
    introKey: "feat_menus_intro",
    steps: [
      { titleKey: "feat_menus_step1_title", descKey: "feat_menus_step1_desc" },
      { titleKey: "feat_menus_step2_title", descKey: "feat_menus_step2_desc" },
      { titleKey: "feat_menus_step3_title", descKey: "feat_menus_step3_desc" },
      { titleKey: "public_release_service_title", descKey: "public_release_service_feature_desc" },
    ],
    highlightKeys: [
      "feat_menus_highlight1",
      "feat_menus_highlight2",
      "feat_menus_highlight3",
      "feat_menus_highlight4",
    ],
    screenshots: [
      { screen: "menus", route: "/menus", altKey: "feat_menus_shot1_alt", captionKey: "feat_menus_shot1_caption" },
    ],
  },
  {
    // MEP — mise en place de cada menú (docs/202, docs/204).
    slug: "mep",
    titleKey: "feat_mep_title",
    taglineKey: "feat_mep_tagline",
    introKey: "feat_mep_intro",
    steps: [
      { titleKey: "feat_mep_step1_title", descKey: "feat_mep_step1_desc" },
      { titleKey: "feat_mep_step2_title", descKey: "feat_mep_step2_desc" },
      { titleKey: "feat_mep_step3_title", descKey: "feat_mep_step3_desc" },
      { titleKey: "feat_mep_step4_title", descKey: "feat_mep_step4_desc" },
    ],
    highlightKeys: ["feat_mep_highlight1", "feat_mep_highlight2", "feat_mep_highlight3", "feat_mep_highlight4"],
    screenshots: [{ screen: "mep", route: "/mep", altKey: "feat_mep_shot1_alt", captionKey: "feat_mep_shot1_caption" }],
  },
  {
    slug: "ordenes-compra",
    titleKey: "feat_ordenes_title",
    taglineKey: "feat_ordenes_tagline",
    introKey: "feat_ordenes_intro",
    steps: [
      { titleKey: "feat_ordenes_step1_title", descKey: "feat_ordenes_step1_desc" },
      { titleKey: "feat_ordenes_step2_title", descKey: "feat_ordenes_step2_desc" },
      { titleKey: "feat_ordenes_step3_title", descKey: "feat_ordenes_step3_desc" },
      // Enviar por WhatsApp o correo (docs/202).
      { titleKey: "feat_ordenes_step4_title", descKey: "feat_ordenes_step4_desc" },
      // Recibir revisando y devolver al proveedor (docs/322).
      { titleKey: "feat_ordenes_step5_title", descKey: "feat_ordenes_step5_desc" },
    ],
    highlightKeys: [
      "feat_ordenes_highlight1",
      "feat_ordenes_highlight2",
      "feat_ordenes_highlight3",
      "feat_ordenes_highlight4",
      "feat_ordenes_highlight5",
      "feat_ordenes_highlight6",
    ],
    screenshots: [
      { screen: "ordenes", route: "/ordenes-compra", altKey: "feat_ordenes_shot1_alt", captionKey: "feat_ordenes_shot1_caption" },
    ],
  },
  {
    slug: "estadisticas",
    titleKey: "feat_estadisticas_title",
    taglineKey: "feat_estadisticas_tagline",
    introKey: "feat_estadisticas_intro",
    steps: [
      { titleKey: "feat_estadisticas_step1_title", descKey: "feat_estadisticas_step1_desc" },
      { titleKey: "feat_estadisticas_step2_title", descKey: "feat_estadisticas_step2_desc" },
      { titleKey: "feat_estadisticas_step3_title", descKey: "feat_estadisticas_step3_desc" },
      // Proveedores y Merma (docs/202).
      { titleKey: "feat_estadisticas_step4_title", descKey: "feat_estadisticas_step4_desc" },
      // Planear y Personal (docs/322).
      { titleKey: "feat_estadisticas_step5_title", descKey: "feat_estadisticas_step5_desc" },
      { titleKey: "public_release_reports_title", descKey: "public_release_reports_feature_desc" },
    ],
    highlightKeys: [
      "feat_estadisticas_highlight1",
      "feat_estadisticas_highlight2",
      "feat_estadisticas_highlight3",
      "feat_estadisticas_highlight4",
      "feat_estadisticas_highlight5",
      "feat_estadisticas_highlight6",
      "public_release_reports_feature_desc",
    ],
    screenshots: [
      { screen: "reportes", route: "/estadisticas", altKey: "feat_estadisticas_shot1_alt", captionKey: "feat_estadisticas_shot1_caption" },
    ],
  },
  {
    // ventas-pos (docs/330): parte de la plataforma que no tenía su página.
    slug: "ventas-pos",
    titleKey: "feat_ventas_title",
    taglineKey: "feat_ventas_tagline",
    introKey: "feat_ventas_intro",
    steps: [
      { titleKey: "feat_ventas_step1_title", descKey: "feat_ventas_step1_desc" },
      { titleKey: "feat_ventas_step2_title", descKey: "feat_ventas_step2_desc" },
      { titleKey: "feat_ventas_step3_title", descKey: "feat_ventas_step3_desc" },
      { titleKey: "feat_ventas_step4_title", descKey: "feat_ventas_step4_desc" },
      { titleKey: "public_release_service_title", descKey: "public_release_service_feature_desc" },
    ],
    highlightKeys: ["feat_ventas_highlight1", "feat_ventas_highlight2", "feat_ventas_highlight3", "feat_ventas_highlight4", "feat_ventas_highlight5"],
    // Captura real del restaurante de ejemplo (docs/331).
    screenshots: [{ screen: "pos", route: "/salon", altKey: "feat_ventas_shot1_alt", captionKey: "feat_ventas_shot1_caption" }],
  },
  {
    // finanzas (docs/330): parte de la plataforma que no tenía su página.
    slug: "finanzas",
    titleKey: "feat_finanzas_title",
    taglineKey: "feat_finanzas_tagline",
    introKey: "feat_finanzas_intro",
    steps: [
      { titleKey: "feat_finanzas_step1_title", descKey: "feat_finanzas_step1_desc" },
      { titleKey: "feat_finanzas_step2_title", descKey: "feat_finanzas_step2_desc" },
      { titleKey: "feat_finanzas_step3_title", descKey: "feat_finanzas_step3_desc" },
      { titleKey: "feat_finanzas_step4_title", descKey: "feat_finanzas_step4_desc" },
    ],
    highlightKeys: ["feat_finanzas_highlight1", "feat_finanzas_highlight2", "feat_finanzas_highlight3", "feat_finanzas_highlight4"],
    // Captura real del restaurante de ejemplo (docs/331).
    screenshots: [{ screen: "finanzas", route: "/estadisticas", altKey: "feat_finanzas_shot1_alt", captionKey: "feat_finanzas_shot1_caption" }],
  },
  {
    // personal (docs/330): parte de la plataforma que no tenía su página.
    slug: "personal",
    titleKey: "feat_personal_title",
    taglineKey: "feat_personal_tagline",
    introKey: "feat_personal_intro",
    steps: [
      { titleKey: "feat_personal_step1_title", descKey: "feat_personal_step1_desc" },
      { titleKey: "feat_personal_step2_title", descKey: "feat_personal_step2_desc" },
      { titleKey: "feat_personal_step3_title", descKey: "feat_personal_step3_desc" },
      { titleKey: "feat_personal_step4_title", descKey: "feat_personal_step4_desc" },
    ],
    highlightKeys: ["feat_personal_highlight1", "feat_personal_highlight2", "feat_personal_highlight3", "feat_personal_highlight4"],
    // Captura real del restaurante de ejemplo (docs/331).
    screenshots: [{ screen: "horario", route: "/salon", altKey: "feat_personal_shot1_alt", captionKey: "feat_personal_shot1_caption" }],
  },
  {
    // importacion (docs/330): parte de la plataforma que no tenía su página.
    slug: "importacion",
    titleKey: "feat_importacion_title",
    taglineKey: "feat_importacion_tagline",
    introKey: "feat_importacion_intro",
    steps: [
      { titleKey: "feat_importacion_step1_title", descKey: "feat_importacion_step1_desc" },
      { titleKey: "feat_importacion_step2_title", descKey: "feat_importacion_step2_desc" },
      { titleKey: "feat_importacion_step3_title", descKey: "feat_importacion_step3_desc" },
      { titleKey: "feat_importacion_step4_title", descKey: "feat_importacion_step4_desc" },
    ],
    highlightKeys: ["feat_importacion_highlight1", "feat_importacion_highlight2", "feat_importacion_highlight3", "feat_importacion_highlight4"],
    // Captura real del restaurante de ejemplo (docs/331).
    screenshots: [{ screen: "importar", route: "/ingredientes", altKey: "feat_importacion_shot1_alt", captionKey: "feat_importacion_shot1_caption" }],
  },
]

export function getFeaturePage(slug: string): FeaturePageDef | null {
  return featurePages.find((f) => f.slug === slug) ?? null
}
