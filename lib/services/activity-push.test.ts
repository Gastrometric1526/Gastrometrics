import { describe, expect, it } from "vitest"
import { ingredientCreationSource, activityPushText, isOwnerEmail, isPushActivity, pushLimit } from "./activity-push"

describe("avisos de actividad", () => {
  it("solo avisa las acciones de la lista", () => {
    expect(isPushActivity("recetas", "created")).toBe(true)
    expect(isPushActivity("ingredientes", "imported")).toBe(true)
    // Desde docs/295 casi todo avisa: crear, editar, borrar, importar, exportar, OCR.
    for (const [m, a] of [["ingredientes", "created"], ["recetas", "updated"], ["recetas", "deleted"], ["recetas", "migrated"], ["ocr", "read"], ["pdf", "exported"], ["ingredientes", "exported"], ["respaldo", "downloaded"], ["cuenta", "wiped"], ["menus", "deleted"], ["salon", "charged"], ["inventario", "created"], ["ordenes_compra", "created"]])
      expect(isPushActivity(m, a)).toBe(true)
    // docs/327 (pedido del dueño): entrar a un módulo o a la app nunca avisa; solo las acciones.
    for (const [m, a] of [["recetas", "entered"], ["mep", "entered"], ["salon", "entered"], ["dashboard", "entered"], ["menus", "entered"]])
      expect(isPushActivity(m, a)).toBe(false)
    for (const [m, a] of [["menus", "created"], ["pdf", "exported"], ["recetas", "imported"], ["ingredientes", "imported"], ["estadisticas", "imported"]])
      expect(isPushActivity(m, a)).toBe(true)
    expect(isPushActivity("app", "opened")).toBe(false)
    // Lo que no es de la persona, o ya avisa por su cuenta, no.
    expect(isPushActivity("recetas", "nudge_shown")).toBe(false)
    expect(isPushActivity("negocios", "created")).toBe(false)
    expect(isPushActivity("equipo", "invited")).toBe(false)
    expect(isPushActivity("constructor", "x")).toBe(false)
    expect(isPushActivity("constructor", "entered")).toBe(false)
  })

  it("dice si pasó en un negocio o en el dashboard personal", () => {
    const base = { module: "recetas", action: "created", who: "Ana" }
    expect(activityPushText({ ...base, businessName: "La Terraza" }).body).toBe("Ana · La Terraza")
    expect(activityPushText(base).body).toBe("Ana · Dashboard personal")
  })

  it("incluye la cantidad de una importación", () => {
    const text = activityPushText({ module: "ingredientes", action: "imported", who: "Ana", count: 120 })
    expect(text).toEqual({ title: "Ingredientes importados", body: "Ana · Dashboard personal · 120 elementos" })
  })

  it("el cuadre de caja y el cobro en el salón dicen lo que pasó", () => {
    expect(activityPushText({ module: "estadisticas", action: "updated", who: "Ana", kind: "cash_up" }).title).toBe("Hizo el cuadre de caja")
    expect(activityPushText({ module: "estadisticas", action: "deleted", who: "Ana", kind: "cash_up" }).title).toBe("Quitó un cuadre de caja")
    expect(activityPushText({ module: "estadisticas", action: "updated", who: "Ana" }).title).toBe("Ventas corregidas")
    expect(activityPushText({ module: "salon", action: "charged", who: "Ana", label: "$24.50", businessName: "La Terraza" })).toEqual({ title: "Cobró una cuenta en el salón", body: "Ana · $24.50 · La Terraza" })
  })

  it("reconoce al dueño sin importar mayúsculas", () => {
    expect(isOwnerEmail("Dueno@Correo.com", "otro@correo.com, dueno@correo.com")).toBe(true)
    expect(isOwnerEmail("ana@correo.com", "dueno@correo.com")).toBe(false)
    expect(isOwnerEmail("ana@correo.com", undefined)).toBe(false)
  })

  it("dice qué fue: nombre, tipo de OCR y de PDF", () => {
    expect(activityPushText({ module: "recetas", action: "created", who: "Ana", label: "Lomo saltado", businessName: "La Terraza" })).toEqual({ title: "Receta creada", body: "Ana · Lomo saltado · La Terraza" })
    expect(activityPushText({ module: "ocr", action: "read", who: "Ana", kind: "receipt" })).toEqual({ title: "Leyó una factura con OCR", body: "Ana" })
    expect(activityPushText({ module: "pdf", action: "exported", who: "Ana", kind: "menu", label: "Carta de verano" }).title).toBe("Exportó un PDF: Menú")
    expect(activityPushText({ module: "pdf", action: "exported", who: "Ana", kind: "schedule" }).title).toBe("Exportó un PDF: Horario del personal")
  })

  it("lo que se repite tiene un tope más bajo que lo importante", () => {
    expect(pushLimit("recetas", "updated").max).toBeLessThan(pushLimit("recetas", "imported").max)
    expect(pushLimit("cuenta", "wiped").max).toBeGreaterThanOrEqual(5)
  })
})

describe("subreceta o no en el aviso (docs/336)", () => {
  it("dice cuando es subreceta, y dónde aparece al crearla", () => {
    expect(activityPushText({ module: "recetas", action: "created", who: "Ana", label: "Salsa base", kind: "subrecipe" })).toEqual({
      title: "Subreceta creada",
      body: "Ana · Salsa base · Dashboard personal · aparece en Ingredientes",
    })
    expect(activityPushText({ module: "recetas", action: "updated", who: "Ana", kind: "subrecipe" }).title).toBe("Subreceta editada")
    expect(activityPushText({ module: "recetas", action: "deleted", who: "Ana", kind: "subrecipe" }).title).toBe("Subreceta borrada")
    expect(activityPushText({ module: "recetas", action: "migrated", who: "Ana", kind: "subrecipe" }).title).toBe("Subreceta migrada a otro negocio")
  })
  it("cuando no lo es, el título de siempre (docs/338)", () => {
    expect(activityPushText({ module: "recetas", action: "created", who: "Ana", kind: "dish" }).title).toBe("Receta creada")
    expect(activityPushText({ module: "recetas", action: "updated", who: "Ana", kind: "dish" }).title).toBe("Receta editada")
    expect(activityPushText({ module: "ingredientes", action: "created", who: "Ana" }).title).toBe("Ingrediente creado")
  })
})


describe("origen de ingredientes en avisos de administración", () => {
  const base = { module: "ingredientes", action: "created", who: "Ana", label: "Harina" }
  it.each([
    [null, "Ingrediente creado manualmente"],
    [{ method: "camera" } as const, "Ingrediente creado por escáner (cámara)"],
    [{ method: "photo" } as const, "Ingrediente creado por escáner (foto)"],
    [{ method: "manual" } as const, "Ingrediente creado por código de barras escrito"],
    [{}, "Ingrediente creado desde el escáner"],
  ])("describes only the actual creation method", (pending, title) => {
    expect(activityPushText({ ...base, source: ingredientCreationSource(pending) }).title).toBe(title)
  })
  it("does not assert an origin for old clients or unexpected client strings", () => {
    for (const source of [undefined, "constructor", "price:1234", "unknown"]) {
      expect(activityPushText({ ...base, source }).title).toBe("Ingrediente creado")
    }
    expect(activityPushText({ ...base, source: "barcode_camera", action: "updated" }).title).toBe("Ingrediente editado")
  })
  it("distinguishes an actual batch of new ingredients from a ticket that only changes prices", () => {
    expect(activityPushText({ ...base, action: "imported", label: null, source: "archivo", format: "excel", count: 2 })).toEqual({ title: "Ingredientes importados: Excel", body: "Ana · Dashboard personal · 2 ingredientes nuevos" })
    expect(activityPushText({ ...base, action: "imported", label: null, source: "ticket", format: "foto", count: 0, updated: 3 })).toEqual({ title: "Precios de ingredientes actualizados: ticket · foto (OCR)", body: "Ana · Dashboard personal · 3 precios actualizados" })
    expect(activityPushText({ ...base, action: "imported", label: null, source: "pegado", format: "texto", count: 1, updated: 1 })).toEqual({ title: "Ingredientes importados: texto pegado", body: "Ana · Dashboard personal · 1 ingrediente nuevo · 1 precio actualizado" })
  })
  it("shows new ingredients resulting from a recipe import without a second event", () => {
    expect(activityPushText({ ...base, module: "recetas", action: "imported", label: "Pan", count: 1, newIngredients: 2, format: "pdf" })).toEqual({ title: "Receta importada: PDF", body: "Ana · Pan · Dashboard personal · 2 ingredientes nuevos al importar" })
  })
})

it("recipe origin is visible even with no new ingredients and never applies to edits",()=>{
  const base={module:"recetas",action:"imported",who:"Ana",count:1}
  expect(activityPushText({...base,source:"foto",format:"foto"}).title).toBe("Receta importada: foto (OCR)")
  expect(activityPushText({...base,source:"archivo",format:"word"}).title).toBe("Receta importada: Word")
  expect(activityPushText({...base,source:"pegado",format:"texto"}).title).toBe("Receta importada: texto pegado")
  expect(activityPushText({...base,source:"enlace",format:"enlace"}).title).toBe("Receta importada: enlace web")
  expect(activityPushText({...base,action:"created",source:"copia"}).title).toBe("Receta creada por copia")
  expect(activityPushText({...base,action:"updated",source:"foto",format:"foto"}).title).toBe("Receta editada")
})
