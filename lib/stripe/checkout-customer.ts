/**
 * Cliente de Stripe para un Checkout nuevo (docs/375). Antes cada pago usaba solo el correo y
 * Stripe creaba un cliente nuevo: el saldo a favor de referidos (abonado al cliente anterior)
 * no se usaba y el Portal mostraba solo parte del historial. Ahora se reutiliza el cliente
 * guardado en `account_plans.stripe_customer_id` si sigue existiendo en Stripe.
 */

interface CustomerReader {
  customers: { retrieve: (id: string) => Promise<{ id: string; deleted?: boolean | void }> }
}

export async function checkoutCustomerParams(
  stripe: CustomerReader,
  savedCustomerId: string | null | undefined,
  email: string | undefined,
): Promise<{ customer: string } | { customer_email: string | undefined }> {
  if (savedCustomerId) {
    try {
      const customer = await stripe.customers.retrieve(savedCustomerId)
      if (!customer.deleted) return { customer: customer.id }
    } catch {
      // No existe en esta cuenta de Stripe (borrado, o de modo prueba): se paga con el correo.
    }
  }
  return { customer_email: email }
}
