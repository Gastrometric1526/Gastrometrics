import { describe, it, expect, beforeEach } from "vitest"
import { getFromStorage, saveToStorage, removeFromStorage, clearReadCache, clearBusinessData, setAccountStorageScope, STORAGE_KEYS } from "./core"

// Cubre el bug real corregido en esta sesión: datos de un negocio no-"main" se
// filtraban hacia/desde las llaves globales compartidas (gastrometrics_${key} / ${key}),
// haciendo que un negocio nuevo heredara por accidente el inventario (o cualquier otro
// dato) de "main" u otro negocio. Ver comentarios en lib/storage/core.ts.
describe("lib/storage/core: aislamiento de datos por negocio", () => {
  beforeEach(() => {
    localStorage.clear()
    clearReadCache()
  })

  it("un negocio que no es 'main' no ve los datos de 'main' cuando no tiene datos propios", () => {
    saveToStorage(STORAGE_KEYS.INVENTORY, [{ id: "1", name: "Harina" }], "main")

    const result = getFromStorage(STORAGE_KEYS.INVENTORY, "biz-nuevo")

    expect(result).toBeNull()
  })

  it("un negocio que no es 'main' lee sus propios datos, no los de otro negocio", () => {
    saveToStorage(STORAGE_KEYS.INVENTORY, [{ id: "1", name: "Harina" }], "main")
    saveToStorage(STORAGE_KEYS.INVENTORY, [{ id: "2", name: "Azucar" }], "biz-a")

    const resultA = getFromStorage<{ id: string; name: string }[]>(STORAGE_KEYS.INVENTORY, "biz-a")
    const resultMain = getFromStorage<{ id: string; name: string }[]>(STORAGE_KEYS.INVENTORY, "main")

    expect(resultA).toEqual([{ id: "2", name: "Azucar" }])
    expect(resultMain).toEqual([{ id: "1", name: "Harina" }])
  })

  it("dos negocios no 'main' no se pisan entre si", () => {
    saveToStorage(STORAGE_KEYS.INGREDIENTS, [{ id: "x" }], "biz-a")
    saveToStorage(STORAGE_KEYS.INGREDIENTS, [{ id: "y" }], "biz-b")

    expect(getFromStorage(STORAGE_KEYS.INGREDIENTS, "biz-a")).toEqual([{ id: "x" }])
    expect(getFromStorage(STORAGE_KEYS.INGREDIENTS, "biz-b")).toEqual([{ id: "y" }])
  })

  it("'main' y ausencia de businessId son equivalentes (workspace legado)", () => {
    saveToStorage(STORAGE_KEYS.RECIPES, [{ id: "r1" }])

    expect(getFromStorage(STORAGE_KEYS.RECIPES, "main")).toEqual([{ id: "r1" }])
    expect(getFromStorage(STORAGE_KEYS.RECIPES)).toEqual([{ id: "r1" }])
  })

  it("guardar para 'main' escribe en las 4 llaves globales/legado", () => {
    saveToStorage(STORAGE_KEYS.MENUS, [{ id: "m1" }], "main")

    expect(localStorage.getItem("menus_main")).not.toBeNull()
    expect(localStorage.getItem("business_main_menus")).not.toBeNull()
    expect(localStorage.getItem("gastrometrics_menus")).not.toBeNull()
    expect(localStorage.getItem("menus")).not.toBeNull()
  })

  it("guardar para un negocio real solo escribe en sus 2 llaves propias, nunca en las globales", () => {
    saveToStorage(STORAGE_KEYS.MENUS, [{ id: "m1" }], "biz-a")

    expect(localStorage.getItem("menus_biz-a")).not.toBeNull()
    expect(localStorage.getItem("business_biz-a_menus")).not.toBeNull()
    expect(localStorage.getItem("gastrometrics_menus")).toBeNull()
    expect(localStorage.getItem("menus")).toBeNull()
  })

  it("eliminar datos de un negocio no toca los datos de otro negocio ni de 'main'", () => {
    saveToStorage(STORAGE_KEYS.PURCHASE_ORDERS, [{ id: "po-main" }], "main")
    saveToStorage(STORAGE_KEYS.PURCHASE_ORDERS, [{ id: "po-a" }], "biz-a")

    removeFromStorage(STORAGE_KEYS.PURCHASE_ORDERS, "biz-a")

    expect(getFromStorage(STORAGE_KEYS.PURCHASE_ORDERS, "biz-a")).toBeNull()
    expect(getFromStorage(STORAGE_KEYS.PURCHASE_ORDERS, "main")).toEqual([{ id: "po-main" }])
  })

  it("eliminar datos de 'main' no dispara la limpieza de otro negocio", () => {
    saveToStorage(STORAGE_KEYS.PURCHASE_ORDERS, [{ id: "po-main" }], "main")
    saveToStorage(STORAGE_KEYS.PURCHASE_ORDERS, [{ id: "po-a" }], "biz-a")

    removeFromStorage(STORAGE_KEYS.PURCHASE_ORDERS, "main")

    expect(getFromStorage(STORAGE_KEYS.PURCHASE_ORDERS, "main")).toBeNull()
    expect(getFromStorage(STORAGE_KEYS.PURCHASE_ORDERS, "biz-a")).toEqual([{ id: "po-a" }])
  })

  it("un arreglo vacio guardado se trata como 'sin datos propios' y no bloquea futuras escrituras", () => {
    saveToStorage(STORAGE_KEYS.INVENTORY, [], "biz-a")

    expect(getFromStorage(STORAGE_KEYS.INVENTORY, "biz-a")).toBeNull()
  })
})


describe("private local price history and calculation defaults", () => {
  beforeEach(() => { localStorage.clear(); setAccountStorageScope(null); clearReadCache() })
  it("quarantines ownerless history and preferences without deleting or adopting legacy bytes", () => {
    const bytes=JSON.stringify([{ ingredientName: "legacy private product", oldPrice: 15, newPrice: 20 }])
    const preference=JSON.stringify({ targetFoodCostPercent: 19 })
    localStorage.setItem("priceChangeNotifications_main", bytes)
    localStorage.setItem("business_shared_priceChangeNotifications", bytes)
    localStorage.setItem("pricingDefaults", preference)
    setAccountStorageScope("owner-a")
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"main")).toBeNull()
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"shared")).toBeNull()
    expect(getFromStorage(STORAGE_KEYS.PRICING_DEFAULTS,"main")).toBeNull()
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS,[{ingredientName:"new owner-a product"}],"main")
    saveToStorage(STORAGE_KEYS.PRICING_DEFAULTS,{targetFoodCostPercent:32},"main")
    expect(localStorage.getItem("priceChangeNotifications_main")).toBe(bytes)
    expect(localStorage.getItem("business_shared_priceChangeNotifications")).toBe(bytes)
    expect(localStorage.getItem("pricingDefaults")).toBe(preference)
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"main")).toEqual([{ingredientName:"new owner-a product"}])
  })
  it("isolates main aliases, a shared team business, sign-out and rapid account switching", () => {
    setAccountStorageScope("a")
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS,[{oldPrice:15}],"main")
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS,[{oldPrice:25}],"shared")
    saveToStorage(STORAGE_KEYS.PRICING_DEFAULTS,{targetFoodCostPercent:25},"shared")
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS)).toEqual([{oldPrice:15}])
    setAccountStorageScope(null)
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"main")).toBeNull()
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS,[{oldPrice:999}],"main")
    setAccountStorageScope("b")
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"main")).toBeNull()
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"shared")).toBeNull()
    expect(getFromStorage(STORAGE_KEYS.PRICING_DEFAULTS,"shared")).toBeNull()
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS,[{oldPrice:99}],"shared")
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"shared")).toEqual([{oldPrice:99}])
    // A previous user's confirmed-but-late callback cannot write to the new account.
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS,[{oldPrice:333}],"shared","a")
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"shared","a")).toBeNull()
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"shared")).toEqual([{oldPrice:99}])
    setAccountStorageScope("a")
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"shared")).toEqual([{oldPrice:25}])
    expect(getFromStorage(STORAGE_KEYS.PRICING_DEFAULTS,"shared")).toEqual({targetFoodCostPercent:25})
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"main")).toEqual([{oldPrice:15}])
    setAccountStorageScope(null)
  })
  it("scoped removal and business cleanup never delete another account or legacy bytes", () => {
    localStorage.setItem("business_shared_priceChangeNotifications","[{\"oldPrice\":7}]")
    setAccountStorageScope("a")
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS,[{oldPrice:1}],"shared")
    setAccountStorageScope("b")
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS,[{oldPrice:2}],"shared")
    clearBusinessData("shared")
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"shared")).toBeNull()
    setAccountStorageScope("a")
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"shared")).toEqual([{oldPrice:1}])
    removeFromStorage(STORAGE_KEYS.NOTIFICATIONS,"shared")
    expect(getFromStorage(STORAGE_KEYS.NOTIFICATIONS,"shared")).toBeNull()
    expect(localStorage.getItem("business_shared_priceChangeNotifications")).toBe('[{"oldPrice":7}]')
    setAccountStorageScope(null)
  })
})
