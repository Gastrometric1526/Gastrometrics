"use client"

// Error en la estructura general de la app (app/layout.tsx): reemplaza el documento entero.
import { ErrorScreen } from "@/components/error-screen"

export default function GlobalError({ error }: { error: Error }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, background: "#fbf8f1", color: "#231c18" }}>
        <ErrorScreen error={error} />
      </body>
    </html>
  )
}
