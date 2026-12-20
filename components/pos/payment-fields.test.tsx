import { act, useState } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"
import { PaymentFields } from "./payment-fields"
import { ONE_PAYMENT, type PaymentChoice } from "@/lib/ticket-payments"

vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (k: string) => k, language: "es" }) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// docs/446: el campo se completa con lo que falta y queda seleccionado; antes, escribir 233 daba 233233.
it("al tocar un pago vacío pone lo que falta y lo deja seleccionado", async () => {
  let last: PaymentChoice = ONE_PAYMENT
  function Host() {
    const [value, setValue] = useState<PaymentChoice>({ ...ONE_PAYMENT, split: true, amounts: { cash: 100 } })
    last = value
    return <PaymentFields value={value} onChange={setValue} total={333} />
  }
  const el = document.body.appendChild(document.createElement("div"))
  await act(async () => createRoot(el).render(<Host />))
  const card = el.querySelectorAll("input")[1]
  // Desde el primer instante, sin esperar (docs/451): escribir rápido pegaba las cifras.
  card.focus()
  expect([card.value, card.selectionStart, card.selectionEnd]).toEqual(["233", 0, 3])
  await act(async () => {
    await new Promise((r) => setTimeout(r, 40))
  })
  expect(last.amounts.card).toBe(233)
  expect([card.value, card.selectionStart, card.selectionEnd]).toEqual(["233", 0, 3])
})
