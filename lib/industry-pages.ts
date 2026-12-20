/**
 * Páginas por tipo de negocio (docs/403, brief del dueño): /para/<slug>. Cada una dice qué le
 * resuelve GastroMetrics a ese negocio con 3 puntos, cada punto con la página de su función y,
 * si es de pago, el plan desde el que está (docs/257), revisado contra lib/plans.ts.
 * Textos: `ind_<key>_title|sub|p<N>_t|p<N>_d` en los 6 idiomas. Metadatos en español (los
 * buscadores ven el español, igual que en /caracteristicas).
 */
export interface IndustryPage {
  slug: string
  key: "pastry" | "restaurant" | "catering" | "bar" | "truck" | "chef" | "home" | "student"
  /** Captura real de public/landing/<idioma>/desk-<screen>.webp */
  screen: string
  screenUrl: string
  points: [string, string, string]
  metaTitle: string
  metaDescription: string
}

export const industryPages: IndustryPage[] = [
  // Chefs privados y cocina desde casa (docs/452, pedido del dueño).
  {
    slug: "cocina-desde-casa",
    key: "home",
    screen: "ficha",
    screenUrl: "gastrometrics.org/ficha-tecnica",
    points: ["/caracteristicas/fichas-tecnicas", "/caracteristicas/costeo", "/caracteristicas/importacion"],
    metaTitle: "Costeo para vender comida desde casa — Gastrometrics",
    metaDescription: "Cuánto te cuesta cada postre o plato por encargo, con empaque, gas y tu tiempo, y a cuánto venderlo. Gratis para empezar.",
  },
  {
    slug: "chefs-privados",
    key: "chef",
    screen: "precio",
    screenUrl: "gastrometrics.org/ficha-tecnica",
    points: ["/caracteristicas/costeo", "/caracteristicas/fichas-tecnicas", "/caracteristicas/menus"],
    metaTitle: "Costeo para chefs privados y cenas a domicilio — Gastrometrics",
    metaDescription: "Cotiza cada cena con su costo real por persona y escala tus recetas a tus invitados. Empieza gratis, sin tarjeta.",
  },
  {
    slug: "reposteria",
    key: "pastry",
    screen: "ficha",
    screenUrl: "gastrometrics.org/ficha-tecnica",
    points: ["/caracteristicas/costeo", "/caracteristicas/fichas-tecnicas", "/caracteristicas/importacion"],
    metaTitle: "Costeo para repostería y panadería — Gastrometrics",
    metaDescription: "Costea cada pieza con sus masas, cremas y rellenos como subrecetas, y fija precios que cubran lo que de verdad cuesta. Gratis para empezar.",
  },
  {
    slug: "restaurantes",
    key: "restaurant",
    screen: "inventario",
    screenUrl: "gastrometrics.org/inventario",
    points: ["/caracteristicas/costeo", "/caracteristicas/ingredientes-inventario", "/caracteristicas/ventas-pos"],
    metaTitle: "Software de gestión para restaurantes — Gastrometrics",
    metaDescription: "Fichas técnicas, menús, compras, inventario y ventas conectados para saber cuánto deja cada plato. Empieza gratis, sin tarjeta.",
  },
  {
    slug: "catering",
    key: "catering",
    screen: "menus",
    screenUrl: "gastrometrics.org/menus",
    points: ["/caracteristicas/fichas-tecnicas", "/caracteristicas/menus", "/caracteristicas/ordenes-compra"],
    metaTitle: "Costeo de eventos y catering — Gastrometrics",
    metaDescription: "Escala recetas a las porciones de cada evento y conoce el costo por persona antes de cotizar. Empieza gratis.",
  },
  {
    slug: "cafeterias-y-bares",
    key: "bar",
    screen: "precio",
    screenUrl: "gastrometrics.org/ficha-tecnica",
    points: ["/caracteristicas/fichas-tecnicas", "/caracteristicas/ingredientes-inventario", "/caracteristicas/ventas-pos"],
    metaTitle: "Costeo de bebidas para cafeterías y bares — Gastrometrics",
    metaDescription: "Bebidas preparadas, por copa o por botella, con su costo real y su margen, en la misma ficha técnica. Gratis para empezar.",
  },
  {
    slug: "food-trucks",
    key: "truck",
    screen: "mis-recetas",
    screenUrl: "gastrometrics.org/mis-recetas",
    points: ["/caracteristicas/fichas-tecnicas", "/caracteristicas/costeo", "/caracteristicas/importacion"],
    metaTitle: "Costeo para food trucks — Gastrometrics",
    metaDescription: "Una carta corta y bien medida: costo y precio de cada plato desde el celular, con el precio que cubre la comisión del delivery.",
  },
  {
    // Estudiantes (docs/453): todo en el plan gratis.
    slug: "estudiantes-de-cocina",
    key: "student",
    screen: "ficha",
    screenUrl: "gastrometrics.org/ficha-tecnica",
    points: ["/caracteristicas/fichas-tecnicas", "/caracteristicas/costeo", "/herramientas"],
    metaTitle: "Fichas técnicas y costeo para estudiantes de cocina — Gastrometrics",
    metaDescription: "Haz tus fichas técnicas, conversiones, merma y food cost para clase y tu portafolio. Gratis, sin tarjeta, en el celular.",
  },
]

export function getIndustryPage(slug: string): IndustryPage | null {
  return industryPages.find((p) => p.slug === slug) ?? null
}

/** Página de cada tarjeta de «Para quién» en la portada (LandingUses). */
export const industrySlugByKey: Record<IndustryPage["key"], string> = Object.fromEntries(
  industryPages.map((p) => [p.key, p.slug]),
) as Record<IndustryPage["key"], string>
