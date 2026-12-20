import type { Metadata } from "next"
import { ComparePage } from "@/components/compare-page"

// docs/457 (pedido del dueño): la comparativa sale de la portada y vive aquí.
export const metadata: Metadata = {
  title: "GastroMetrics frente a Excel y otros sistemas — Gastrometrics",
  description: "Cómo se compara GastroMetrics con hojas de cálculo y otros sistemas: costeo, inventario, compras, ventas y finanzas conectados.",
  alternates: { canonical: "/comparativa" },
}

export default function ComparativaPage() {
  return <ComparePage />
}
