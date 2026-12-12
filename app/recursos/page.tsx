import type { Metadata } from "next"
import { RecursosContent } from "@/components/recursos-content"

// Mismo patrón de cascarón-servidor que app/page.tsx — ver docs/72.
export const metadata: Metadata = {
  title: "Recursos — Gastrometrics",
  description: "Guías prácticas de costeo, rentabilidad, fichas técnicas e inventario para restaurantes y negocios de comida.",
  alternates: { canonical: "/recursos" },
  openGraph: {
    title: "Recursos — Gastrometrics",
    description: "Guías prácticas de costeo, rentabilidad, fichas técnicas e inventario para restaurantes y negocios de comida.",
  },
}

export default function RecursosPage() {
  return <RecursosContent />
}
