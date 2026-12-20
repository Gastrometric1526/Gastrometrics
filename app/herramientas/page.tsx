import type { Metadata } from "next"
import { ToolsIndex } from "@/components/tools/tool-page"

export const metadata: Metadata = {
  title: "Herramientas gratis para cocinas y negocios de comida — Gastrometrics",
  description: "Food cost, precio de venta, escalar recetas, convertir unidades, merma y catering. Gratis y sin registro.",
  alternates: { canonical: "/herramientas" },
}

export default function ToolsPage() {
  return <ToolsIndex />
}
