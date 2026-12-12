import type { Metadata } from "next"
import { NotFoundContent } from "@/components/not-found-content"

export const metadata: Metadata = {
  title: "Página no encontrada — Gastrometrics",
  robots: { index: false },
}

export default function NotFound() {
  return <NotFoundContent />
}
