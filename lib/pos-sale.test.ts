import { describe, expect, it, vi } from "vitest"
import { isPaidOrder, kitchenTotals, nextOrderNumber, ordersAsTiles, paidPrepOrder, pendingByDish, primaryAction, stalePaidOrders, updateOrderItem } from "@/lib/pos-sale"
import { createOrderSaver, type SaveResult } from "@/lib/pos-saver"
import { addOrderItem, buildPosSale, kitchenQueue, orderTotal, serviceSummary } from "@/lib/pos"
import type { PosOrder, PosOrderItem } from "@/types/pos"

const NOW = new Date("2026-12-20T12:00:00")
let n = 0
const item = (over: Partial<PosOrderItem> = {}): PosOrderItem => ({
  id: `i${++n}`, sourceType: "recipe", refId: "pollo", name: "Pollo", seat: null, quantity: 1, unitPrice: 200, unitCost: 70,
  extras: [], note: null, status: "new", sentAt: null, readyAt: null, ...over,
})
const order = (over: Partial<PosOrder> = {}): PosOrder => ({
  id: "o1", tableId: null, tableLabel: "Para llevar 1", areaName: null, channel: "takeaway", guests: null, waiter: null,
  openedAt: NOW.toISOString(), status: "open", items: [], updatedAt: NOW.toISOString(), ...over,
})
const queso = { extraId: "q", name: "Queso", price: 20, recipeId: null, quantity: 1 }

describe("editar una línea anotada", () => {
  it("cambia cantidad, extras, nota y silla: 2 × (200 + 20) = 440", () => {
    const i = item()
    const out = updateOrderItem(order({ items: [i] }), i.id, { quantity: 2, extras: [queso], note: "sin sal", seat: 3 })
    expect(out.items[0]).toMatchObject({ quantity: 2, note: "sin sal", seat: 3 })
    expect(orderTotal(out)).toBe(440)
  })
  it("no toca lo que ya está en cocina", () => {
    const i = item({ status: "sent" })
    expect(updateOrderItem(order({ items: [i] }), i.id, { quantity: 5, extras: [], note: null, seat: null }).items[0].quantity).toBe(1)
  })
})

describe("acción principal de la cuenta", () => {
  const base = { items: 2, pending: 1, noTable: false, canOrder: true, canCharge: true }
  it("con mesa: primero cocina, después cobrar", () => {
    expect(primaryAction(base)).toBe("send")
    expect(primaryAction({ ...base, pending: 0 })).toBe("checkout")
  })
  it("sin mesa se puede cobrar primero", () => expect(primaryAction({ ...base, noTable: true })).toBe("checkout"))
  it("sin permiso de cobrar, sin mesa, manda a cocina", () => expect(primaryAction({ ...base, noTable: true, canCharge: false })).toBe("send"))
  it("quien solo cobra, cobra; sin platos, nada", () => {
    expect(primaryAction({ ...base, canOrder: false })).toBe("checkout")
    expect(primaryAction({ ...base, items: 0, pending: 0 })).toBe(null)
  })
})

describe("número del siguiente pedido", () => {
  it("no repite el 2 cuando el 1 ya se cerró", () => {
    expect(nextOrderNumber([order({ tableLabel: "Para llevar 2" })], "takeaway")).toBe(3)
  })
  it("empieza en 1 y no mezcla canales", () => expect(nextOrderNumber([order({ channel: "delivery", tableLabel: "Domicilio 7" })], "takeaway")).toBe(1))
})

describe("cobrado antes de prepararse", () => {
  const sent = item({ status: "sent", sentAt: NOW.toISOString(), extras: [queso] })
  it("cocina lo sigue viendo y no suma dinero otra vez", () => {
    const o = order({ items: [sent] })
    const prep = paidPrepOrder(o, o.items, "prep", false, NOW)!
    expect(isPaidOrder(prep)).toBe(true)
    expect(kitchenQueue([prep])).toHaveLength(1)
    expect(orderTotal(prep)).toBe(0)
    expect(serviceSummary([], new Map(), [prep]).openTotal).toBe(0)
    expect(buildPosSale(prep, { seats: null, payment: "cash", discount: 0, tip: 0 }, [], NOW.toISOString(), "x").lines.reduce((s, l) => s + l.revenue, 0)).toBe(0)
  })
  it("lo anotado pasa a cocina solo si se pide", () => {
    const o = order({ items: [item()] })
    expect(paidPrepOrder(o, o.items, "p", false, NOW)).toBeNull()
    expect(paidPrepOrder(o, o.items, "p", true, NOW)!.items[0]).toMatchObject({ status: "sent", sentAt: NOW.toISOString() })
  })
  it("una mesa no deja nada pendiente, ni lo ya servido", () => {
    expect(paidPrepOrder(order({ tableId: "t1" }), [sent], "p", true, NOW)).toBeNull()
    expect(paidPrepOrder(order(), [item({ status: "served" })], "p", true, NOW)).toBeNull()
  })
  it("solo se limpian los cobrados de otro día", () => {
    const old = order({ id: "a", paidAt: "2026-12-19T20:00:00" })
    const today = order({ id: "b", paidAt: "2026-12-20T08:00:00" })
    const open = order({ id: "c", openedAt: "2026-12-18T08:00:00" })
    expect(stalePaidOrders([old, today, open], "2026-12-20").map((o) => o.id)).toEqual(["a"])
  })
})

describe("resúmenes", () => {
  it("cocina: 2 + 3 pollos pendientes = 5; lo listo no cuenta", () => {
    expect(kitchenTotals([order({ items: [item({ status: "sent", quantity: 2 }), item({ status: "ready", quantity: 9 })] }), order({ items: [item({ status: "sent", quantity: 3 })] })])).toEqual([{ name: "Pollo", quantity: 5 }])
  })
  it("carta: cuenta solo lo anotado", () => {
    expect(pendingByDish([item({ quantity: 2 }), item(), item({ status: "sent" })]).get("recipe:pollo")).toBe(3)
  })
})

describe("guardado en orden", () => {
  it("tres toques seguidos: dos guardados, sin choque y con las tres unidades", async () => {
    const i = item()
    const a = order({ items: [i], rev: 1 })
    const b = addOrderItem(a, item({ id: "otro" }))
    const c = addOrderItem(b, item({ id: "otro2" }))
    let rev = 0
    let release: () => void = () => {}
    const write = vi.fn(async (_base: PosOrder | null, mine: PosOrder): Promise<SaveResult> => {
      if (write.mock.calls.length === 1) await new Promise<void>((r) => (release = r))
      return { saved: { ...mine, rev: ++rev }, merged: false }
    })
    const saver = createOrderSaver(write)
    const first = saver.save(null, a)
    const second = saver.save(a, b)
    const third = saver.save(b, c)
    release()
    const results = await Promise.all([first, second, third])
    expect(write).toHaveBeenCalledTimes(2)
    expect(write.mock.calls[1][0]?.rev).toBe(1)
    expect(results[2].saved!.items[0].quantity).toBe(3)
    expect(results.some((r) => r.merged)).toBe(false)
  })
  it("conserva lo que otro aparato agregó mientras se guardaba", async () => {
    const a = order({ items: [item({ id: "mio" })] })
    const b = addOrderItem(a, item({ id: "mio2", refId: "pizza", name: "Pizza" }))
    const ajeno = item({ id: "ajeno", refId: "agua", name: "Agua" })
    const write = vi.fn(async (_b: PosOrder | null, mine: PosOrder): Promise<SaveResult> =>
      write.mock.calls.length === 1 ? { saved: { ...mine, items: [...mine.items, ajeno], rev: 4 }, merged: true } : { saved: { ...mine, rev: 5 }, merged: false })
    const saver = createOrderSaver(write)
    const p = saver.save(null, a)
    void saver.save(a, b)
    const r = await p
    expect(r.saved!.items.map((i) => i.id).sort()).toEqual(["ajeno", "mio", "mio2"])
    expect(r.merged).toBe(true)
  })
  it("si falla, el siguiente guardado vuelve a intentar", async () => {
    const write = vi.fn().mockRejectedValueOnce(new Error("Failed to fetch")).mockResolvedValue({ saved: order(), merged: false })
    const saver = createOrderSaver(write)
    await expect(saver.save(null, order())).rejects.toMatchObject({ base: null, mine: { id: "o1" } })
    expect(await saver.settle("o1")).toBeNull()
    await expect(saver.save(null, order())).resolves.toMatchObject({ merged: false })
  })
})

describe("cuentas en tarjetas", () => {
  const llevar = order({ id: "llevar" })
  const mesa = order({ id: "mesa", tableId: "m1", channel: "dine_in" })
  it("con la mesa en el plano, solo las que no tienen mesa", () => {
    expect(ordersAsTiles([llevar, mesa], true, ["m1"]).map((o) => o.id)).toEqual(["llevar"])
  })
  it("sin mesas, o si la mesa ya no está en el plano, la cuenta abierta se sigue viendo", () => {
    expect(ordersAsTiles([llevar, mesa], false, ["m1"]).map((o) => o.id)).toEqual(["llevar", "mesa"])
    expect(ordersAsTiles([llevar, mesa], true, ["m2"]).map((o) => o.id)).toEqual(["llevar", "mesa"])
  })
})
