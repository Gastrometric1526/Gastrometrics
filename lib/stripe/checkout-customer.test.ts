import { describe, expect, it } from "vitest"
import { checkoutCustomerParams } from "./checkout-customer"

// docs/375: un pago nuevo reutiliza el cliente de Stripe de la cuenta (su saldo de referidos y
// su historial), en vez de crear otro con el mismo correo.
const stripeWith = (customers: Record<string, { deleted?: boolean }>) => ({
  customers: {
    retrieve: async (id: string) => {
      if (!customers[id]) throw Object.assign(new Error("No such customer"), { code: "resource_missing" })
      return { id, ...customers[id] }
    },
  },
})

describe("cliente de Stripe al pagar", () => {
  it("con un cliente guardado que existe, lo reutiliza", async () => {
    const params = await checkoutCustomerParams(stripeWith({ cus_1: {} }), "cus_1", "a@b.c")
    expect(params).toEqual({ customer: "cus_1" })
  })

  it("sin cliente guardado, usa el correo", async () => {
    expect(await checkoutCustomerParams(stripeWith({}), null, "a@b.c")).toEqual({ customer_email: "a@b.c" })
  })

  it("con un cliente borrado o que no existe (por ejemplo, de modo prueba), usa el correo", async () => {
    expect(await checkoutCustomerParams(stripeWith({ cus_1: { deleted: true } }), "cus_1", "a@b.c")).toEqual({ customer_email: "a@b.c" })
    expect(await checkoutCustomerParams(stripeWith({}), "cus_test", "a@b.c")).toEqual({ customer_email: "a@b.c" })
  })
})
