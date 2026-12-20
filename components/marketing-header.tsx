"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Menu } from "lucide-react"
import { PublicLanguageSelect } from "@/components/public-language-select"
import { GastrometricsLogo } from "@/components/gastrometrics-logo"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { useLanguage } from "@/contexts/language-context"
import { cn } from "@/lib/utils"

// Encabezado de las páginas públicas (antes de iniciar sesión). Desde docs/402 (brief del dueño):
// Producto · Precios · Recursos · Iniciar sesión · Comenzar gratis. En el celular cabe en una
// fila: logo, «Comenzar gratis» y un botón que abre el menú (antes bajaba a dos filas). Ayuda
// sigue en el pie. Siempre muestra «Iniciar sesión», aunque haya sesión abierta (pedido del
// dueño): entrar a la app pasa siempre por /login.
export function MarketingHeader() {
  const pathname = usePathname()
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)

  const navItems = [
    { href: "/about", label: t("marketing_nav_product"), match: (p: string) => p === "/about" || p.startsWith("/caracteristicas") },
    { href: "/planes", label: t("marketing_nav_pricing"), match: (p: string) => p === "/planes" },
    { href: "/recursos", label: t("marketing_nav_resources"), match: (p: string) => p.startsWith("/recursos") || p.startsWith("/herramientas") || p === "/calculadora-food-cost" },
  ]

  return (
    <header className="border-b border-hairline">
      <nav className="max-w-[1200px] mx-auto flex items-center justify-between gap-3 px-4 sm:px-6 md:px-10 h-16 md:h-[72px]">
        <Link href="/" className="flex items-center gap-2.5 shrink-0 min-h-11">
          <GastrometricsLogo className="h-9 w-9" variant="brand" />
          <span className="hidden min-[400px]:inline text-xl md:text-2xl font-semibold tracking-[-0.025em] text-foreground">Gastrometrics</span>
        </Link>

        <div className="hidden md:flex items-center gap-1">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.match(pathname) ? "page" : undefined}
              className={cn(
                "inline-flex items-center rounded-md px-4 h-11 text-sm font-medium text-text-3 hover:text-foreground hover:bg-accent",
                item.match(pathname) && "text-foreground bg-accent",
              )}
            >
              {item.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-1 sm:gap-2">
          <PublicLanguageSelect />
          <Link href="/login" className="hidden md:inline-flex">
            <Button variant="ghost" className="h-11">
              {t("marketing_login")}
            </Button>
          </Link>
          <Link href="/signup">
            <Button className="h-11 px-4">{t("marketing_nav_start")}</Button>
          </Link>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden h-11 w-11" aria-label={t("marketing_nav_menu")}>
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[280px] px-4 pt-12">
              <SheetTitle className="sr-only">{t("marketing_nav_menu")}</SheetTitle>
              <ul className="space-y-1">
                {[...navItems, { href: "/login", label: t("marketing_login"), match: (p: string) => p === "/login" }].map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "flex items-center rounded-md px-3 h-12 text-base font-medium text-foreground hover:bg-accent",
                        item.match(pathname) && "bg-accent",
                      )}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </header>
  )
}
