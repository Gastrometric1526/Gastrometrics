/**
 * Avisos de actividad para los aparatos de /admin (docs/248). Puro: decide qué acciones
 * avisan, cuántas veces y arma el texto.
 *
 * Desde docs/295 avisa de casi todo lo que hace una persona: «tiene que ser la mayor cantidad
 * de notificaciones para que así yo pueda estar pendiente de cuando un usuario hace algo.
 * Importaciones, exportaciones, todo». Para que el celular no se llene, cada tipo tiene su
 * tope por persona (`pushLimit`).
 *
 * Negocio nuevo, invitación a un equipo y cuenta nueva no están aquí porque ya avisan por su
 * cuenta (notify-owner.ts, notify-signup.ts), y tampoco las invitaciones a volver a un módulo
 * (`nudge_*`), que son de la app y no de la persona.
 */

// Solo acciones, nunca entrar (pedido del dueño, docs/327): «las notificaciones que envía admin
// no deben ser de cuando entro a un módulo sino de acciones como crear menú, exportar PDF o
// importar». Reemplaza docs/319, que avisaba «Entró a …» una vez al día. Entrar a un módulo sigue
// en el registro de actividad (cuenta para el uso de módulos y las invitaciones a volver), pero
// no llega al celular.
const TITLES: Record<string, string> = {

  // Recetas
  "recetas:created": "Receta creada",
  "recetas:updated": "Receta editada",
  "recetas:deleted": "Receta borrada",
  "recetas:imported": "Recetas importadas",
  "recetas:migrated": "Receta migrada a otro negocio",

  // Ingredientes
  "ingredientes:created": "Ingrediente creado",
  "ingredientes:updated": "Ingrediente editado",
  "ingredientes:deleted": "Ingrediente borrado",
  "ingredientes:imported": "Ingredientes importados",
  "ingredientes:exported": "Ingredientes exportados (CSV)",
  "ingredientes:template": "Descargó la plantilla de ingredientes",

  // Inventario
  "inventario:created": "Inventario registrado",
  "inventario:updated": "Inventario editado",
  "inventario:deleted": "Inventario borrado",
  "inventario:imported": "Inventario importado",

  // Menús y compras
  "menus:created": "Menú creado",
  "menus:updated": "Menú editado",
  "menus:deleted": "Menú borrado",
  "ordenes_compra:created": "Orden de compra creada",
  "ordenes_compra:updated": "Orden de compra editada",
  "ordenes_compra:received": "Recibió una orden de compra",
  "ordenes_compra:returned": "Devolvió productos al proveedor",
  "ordenes_compra:imported": "Órdenes de compra importadas",
  "ordenes_compra:deleted": "Orden de compra borrada",
  "facturas:deleted": "Factura borrada",

  // Ventas y estadísticas
  "estadisticas:imported": "Ventas importadas",
  "estadisticas:updated": "Ventas corregidas",
  "estadisticas:deleted": "Ventas borradas",
  "salon:charged": "Cobró una cuenta en el salón",

  // Negocios y equipo (crear negocio e invitar ya avisan por su cuenta)
  "negocios:updated": "Negocio editado",
  "negocios:deleted": "Negocio borrado",
  "equipo:removed": "Quitó a alguien del equipo",
  "equipo:access_updated": "Cambió permisos del equipo",

  // Merma
  "merma:activated": "Activó el control de merma",
  "merma:deactivated": "Desactivó el control de merma",

  // OCR, exportaciones y descargas
  "ocr:read": "Leyó una foto con OCR",
  "pdf:exported": "Exportó un PDF",
  "respaldo:downloaded": "Descargó un respaldo de su cuenta",
  "manual:downloaded": "Descargó el manual",

  // Cuenta
  "cuenta:wiped": "Borró todo el contenido de su cuenta",
  "cuenta:delete_requested": "Pidió borrar su cuenta",
}

const OCR_KINDS: Record<string, string> = { recipe: "receta", receipt: "factura", inventory: "inventario" }

const PDF_KINDS: Record<string, string> = {
  recipe: "Receta",
  menu: "Menú",
  mep: "MEP",
  cash_up: "Cierre de caja",
  inventory: "Inventario",
  invoice: "Factura",
  purchase_order: "Orden de compra",
  sales_history: "Historial de ventas",
  schedule: "Horario del personal",
  reports: "Reporte personalizado",
  service_card: "Ficha de servicio",
}

function titleOf(module: string, action: string): string | undefined {
  // Entrar a un módulo nunca avisa (docs/327). Object.hasOwn: «constructor» o «toString» no son
  // acciones aunque existan en todo objeto.
  if (action === "entered") return undefined
  const key = `${module}:${action}`
  return Object.hasOwn(TITLES, key) ? TITLES[key] : undefined
}

export function isPushActivity(module: string, action: string): boolean {
  return titleOf(module, action) !== undefined
}

/**
 * Cuántos avisos de cada tipo por persona (y por módulo) como máximo. Lo importante sale
 * siempre; lo que se repite mucho (editar) se junta.
 */
export function pushLimit(module: string, action: string): { max: number; minutes: number } {
  if (module === "cuenta" || module === "respaldo" || module === "manual" || action === "imported" || action === "migrated") return { max: 10, minutes: 10 }
  if (action === "updated") return { max: 3, minutes: 30 }
  return { max: 5, minutes: 10 }
}

/** Origin of a newly confirmed ingredient, not the method used to edit or link an existing one. */
export function ingredientCreationSource(pending?: { method?: "camera" | "photo" | "manual" } | null): "manual" | "barcode_camera" | "barcode_photo" | "barcode_manual" | "barcode" {
  if (!pending) return "manual"
  if (pending.method === "camera") return "barcode_camera"
  if (pending.method === "photo") return "barcode_photo"
  if (pending.method === "manual") return "barcode_manual"
  return "barcode"
}

const INGREDIENT_CREATION_LABELS: Record<string, string> = {
  manual: "manualmente",
  barcode_camera: "por escáner (cámara)",
  barcode_photo: "por escáner (foto)",
  barcode_manual: "por código de barras escrito",
  barcode: "desde el escáner",
}
const RECIPE_CREATION_LABELS: Record<string, string> = { manual: "manualmente", copia: "por copia", escalada: "por escalado" }
const RECIPE_EXTRA_FORMATS: Record<string, string> = { tsv: "TSV", ods: "OpenDocument", numbers: "Numbers", word: "Word", odt: "OpenDocument", rtf: "RTF", html: "HTML", txt: "TXT", json: "JSON", xml: "XML", markdown: "Markdown", archivo: "archivo" }
const IMPORT_FORMAT_LABELS: Record<string, string> = {
  excel: "Excel", csv: "CSV", pdf: "PDF", foto: "foto (OCR)", texto: "texto", enlace: "enlace web",
}
function knownLabel(labels: Record<string, string>, value: string | null | undefined): string | null {
  return value && Object.hasOwn(labels, value) ? labels[value] : null
}
function ingredientImportOrigin(source?: string | null, format?: string | null): string | null {
  const method = knownLabel(IMPORT_FORMAT_LABELS, format)
  if (source === "ticket") return method ? `ticket · ${method}` : "ticket"
  if (source === "pegado") return "texto pegado"
  if (source === "archivo") return method ?? "archivo"
  return method
}
const positiveInteger = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0
const ingredientCount = (n: number) => `${n} ingrediente${n === 1 ? " nuevo" : "s nuevos"}`

export function activityPushText(input: {
  module: string
  action: string
  who: string
  /** Nombre del negocio; sin negocio es el dashboard personal. */
  businessName?: string | null
  count?: number | null
  /** Qué fue: nombre de la receta, del ingrediente, del PDF… */
  label?: string | null
  /** Tipo de lectura OCR o de PDF. */
  kind?: string | null
  /** Fixed origin/format codes, not user-supplied descriptions. */
  source?: string | null
  format?: string | null
  updated?: number | null
  newIngredients?: number | null
}): { title: string; body: string } {
  let title = titleOf(input.module, input.action) ?? "Actividad"
  if (input.module === "ocr" && input.kind && OCR_KINDS[input.kind]) title = `Leyó una ${OCR_KINDS[input.kind]} con OCR`
  if (input.module === "pdf" && input.kind && PDF_KINDS[input.kind]) title = `Exportó un PDF: ${PDF_KINDS[input.kind]}`
  // Solo se dice cuando SÍ es subreceta (pedido del dueño, docs/336 y docs/338): la Ficha manda
  // kind «subrecipe» o «dish»; un plato queda con el título de siempre.
  if (input.module === "recetas" && input.kind === "subrecipe") title = title.replace(/^Recetas?/, (m) => (m === "Recetas" ? "Subrecetas" : "Subreceta"))
  // El cuadre de caja se guarda como una edición de las ventas del día (docs/319).
  if (input.module === "estadisticas" && input.kind === "cash_up") title = input.action === "deleted" ? "Quitó un cuadre de caja" : "Hizo el cuadre de caja"
  if (input.module === "ingredientes" && input.action === "created") {
    const origin = knownLabel(INGREDIENT_CREATION_LABELS, input.source)
    if (input.kind === "subrecipe") title = "Ingrediente de subreceta creado"
    if (origin) title += ` ${origin}`
  }
  const importOrigin = input.module === "ingredientes" && input.action === "imported"
    ? ingredientImportOrigin(input.source, input.format) : null
  if (importOrigin) {
    if (input.count === 0 && positiveInteger(input.updated)) title = "Precios de ingredientes actualizados"
    title += `: ${importOrigin}`
  }
  if (input.module === "recetas" && input.action === "created") {
    const method = knownLabel(RECIPE_CREATION_LABELS, input.source)
    if (method) title += ` ${method}`
  }
  if (input.module === "recetas" && input.action === "imported") {
    if (input.count === 1) title = title.replace("Recetas importadas", "Receta importada").replace("Subrecetas importadas", "Subreceta importada")
    const method = input.source === "pegado" ? "texto pegado" : knownLabel(IMPORT_FORMAT_LABELS, input.format) ?? knownLabel(RECIPE_EXTRA_FORMATS, input.format) ?? (input.source === "archivo" ? "archivo" : null)
    if (method) title += `: ${method}`
  }
  // Sin negocio: la app, la cuenta, el OCR y las descargas no son de un negocio.
  const accountWide = ["cuenta", "respaldo", "manual", "ocr"].includes(input.module)
  const place = accountWide ? null : input.businessName || "Dashboard personal"
  const amount = importOrigin && positiveInteger(input.count) ? ingredientCount(input.count)
    : input.count && input.count > 1 ? `${input.count} elementos` : null
  const prices = input.module === "ingredientes" && input.action === "imported" && positiveInteger(input.updated)
    ? `${input.updated} precio${input.updated === 1 ? " actualizado" : "s actualizados"}` : null
  const recipeIngredients = input.module === "recetas" && input.action === "imported" && positiveInteger(input.newIngredients)
    ? `${ingredientCount(input.newIngredients)} al importar` : null
  const label = input.label?.trim() ? input.label.trim().slice(0, 80) : null
  // Una subreceta nueva queda también como ingrediente: se dice dónde aparece.
  const where = input.module === "recetas" && input.kind === "subrecipe" && input.action === "created" ? "aparece en Ingredientes" : null
  return { title, body: [input.who, label, place, amount, prices, recipeIngredients, where].filter(Boolean).join(" · ") }
}

/** Las cuentas del dueño del proyecto no avisan: serían sus propias pruebas. */
export function isOwnerEmail(email: string | null | undefined, ownerList: string | undefined): boolean {
  if (!email || !ownerList) return false
  return ownerList
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .includes(email.toLowerCase())
}
