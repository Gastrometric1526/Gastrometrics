"use client"

/**
 * Bienvenida paso a paso antes del Dashboard (pedido del dueño, docs/404): entre crear la cuenta y
 * el Dashboard, en dos pasos se traen los ingredientes y las recetas que la persona ya tiene, para
 * que el Dashboard llegue con sus números. Importar se hace aquí mismo, con las mismas ventanas de
 * Ingredientes y de Mis Recetas (pedido del dueño, docs/412: antes se cambiaba de pantalla y la ventana
 * tardaba en aparecer); hacerlo a mano abre Ingredientes o la Ficha Técnica con una barra de avance
 * (`OnboardingBar`) que trae de vuelta aquí.
 * «Saltar» o terminar guarda la decisión versionada. La elegibilidad decide si existe una
 * segunda oportunidad histórica; nunca se reinician datos ni se mezclan espacios.
 */

import { Suspense, useEffect, useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { GastrometricsLogo } from "@/components/gastrometrics-logo"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { ensureIngredientsLoaded, useIngredients } from "@/lib/storage/ingredients"
import { ensureRecipesLoaded, isSubRecipe, useRecipes } from "@/lib/storage/recipes"
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"
import { isExampleIngredientName, isExampleRecipeName } from "@/lib/example-seed"
import dynamic from "next/dynamic"
import { usePageFileDrop } from "@/components/global-file-drop"
import { onboardingCheckedKey, saveOnboardingState, setOnboardingActive, trackWelcome, withWelcomeBusiness, type OnboardingStep } from "@/lib/onboarding"
import type { WelcomeTarget } from "@/lib/welcome-eligibility"
import { goalDestination } from "@/lib/first-goal"
import { hasFeatureAccess } from "@/lib/plan-access"
import { journeyAfterWelcome, readJourney, writeJourney } from "@/lib/journey"

// Las ventanas de importar se cargan al abrirlas: la bienvenida sigue liviana.
const IngredientImportDialog = dynamic(
  () => import("@/components/ingredients/ingredient-import-dialog").then((m) => m.IngredientImportDialog),
  { ssr: false },
)
const QuickFirstRecipe = dynamic(() => import("@/components/quick-first-recipe").then((m) => m.QuickFirstRecipe), { ssr: false })
const RecipeImportDialog = dynamic(() => import("@/components/recipe-import-dialog").then((m) => m.RecipeImportDialog), {
  ssr: false,
})

type Screen = "hello" | OnboardingStep | "quick" | "done"

function screenFrom(param: string | null): Screen {
  if (param === "1") return 1
  if (param === "2") return 2
  if (param === "receta") return "quick"
  if (param === "listo") return "done"
  return "hello"
}

function WelcomeContent() {
  const { user, userProfile, authChecked } = useAuth()
  const { t } = useLanguage()
  const router = useRouter()
  const searchParams = useSearchParams()
  const screen = screenFrom(searchParams.get("paso"))
  const requestedBusiness = searchParams.get("business")
  const [checkedFor, setCheckedFor] = useState<string | null>(null)
  const checked = !!user && checkedFor === user.id
  const [target, setTarget] = useState<WelcomeTarget>({ businessId: null, businessName: null, hasIngredients: false })
  const businessId = checked ? target.businessId : null
  const [leaving, setLeaving] = useState(false)
  // Importar aquí mismo (docs/412): qué ventana está abierta y, si el libro de ingredientes también
  // traía una receta, ese archivo para el paso 2.
  const [importing, setImporting] = useState<OnboardingStep | null>(null)
  const [recipeFile, setRecipeFile] = useState<File | null>(null)
  const [ingredientFile, setIngredientFile] = useState<File | null>(null)
  // Cuántos ingredientes se acaban de importar: el paso 2 lo confirma arriba (docs/413).
  const [justImported, setJustImported] = useState(0)
  const allIngredients = useIngredients(businessId)
  const allRecipes = useRecipes(businessId, checked)

  useEffect(() => {
    if (authChecked && !user) router.replace("/login")
  }, [authChecked, user, router])

  useEffect(() => {
    if (!user || !checked) return
    void ensureIngredientsLoaded(businessId).catch(() => null)
    void ensureRecipesLoaded(businessId).catch(() => null)
  }, [user, checked, businessId])

  // Tanto la entrada como una reanudación con negocio deben recibir alcance autorizado del servidor.
  useEffect(() => {
    if (!user || checked) return
    let cancelled = false
    const ask = (): Promise<{ due?: boolean; known?: boolean; target?: WelcomeTarget }> =>
      fetch("/api/account/onboarding", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { due: false }))
        .catch(() => ({ due: false }))
    void (async () => {
      // Si la sesión todavía no llegó al servidor, se reintenta unas veces (como WelcomeGate).
      let body = await ask()
      for (let attempt = 1; !body.known && attempt < 4 && !cancelled; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 700 * attempt))
        if (!cancelled) body = await ask()
      }
      if (cancelled) return
      if (body.due && (!requestedBusiness || body.target?.businessId === requestedBusiness)) {
        setTarget(body.target ?? { businessId: null, businessName: null, hasIngredients: false })
        setCheckedFor(user.id)
        trackWelcome("shown", user.id)
        trackWelcome("v2:shown", user.id)
      } else {
        // Evita un rebote Dashboard → bienvenida → Dashboard en caso de dos lecturas discrepantes.
        try { sessionStorage.setItem(onboardingCheckedKey(user.id), "1") } catch {}
        router.replace("/dashboard")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [user, screen, requestedBusiness, checked, router])

  const ingredients = useMemo(
    () => allIngredients.filter((i) => i.category !== SUBRECIPE_CLASSIFICATION && !isExampleIngredientName(i.name)).length,
    [allIngredients],
  )
  const recipes = useMemo(() => allRecipes.filter((r) => !isSubRecipe(r) && !isExampleRecipeName(r.name)).length, [allRecipes])

  const go = (next: Screen) => router.push(withWelcomeBusiness(next === "hello" ? "/bienvenida" : `/bienvenida?paso=${next === "done" ? "listo" : next === "quick" ? "receta" : next}`, businessId))
  const open = (step: OnboardingStep, href: string) => {
    setOnboardingActive(step, businessId, user?.id)
    trackWelcome(href.includes("import=1") ? (`import:${step}` as const) : (`manual:${step}` as const), user?.id)
    router.push(withWelcomeBusiness(href, businessId))
  }
  // La ventana del paso se carga mientras la persona lee: al tocar «Importar» abre al instante
  // (antes tardaba en aparecer, pedido del dueño, docs/412).
  useEffect(() => {
    if (screen === 1) void import("@/components/ingredients/ingredient-import-dialog")
    if (screen === 2) void import("@/components/recipe-import-dialog")
  }, [screen])
  const startImport = (step: OnboardingStep) => {
    // Si la receta termina en la Ficha Técnica, la barra de avance trae de vuelta aquí.
    setOnboardingActive(step, businessId, user?.id)
    trackWelcome(`import:${step}` as const, user?.id)
    setImporting(step)
  }
  // Soltar un archivo en el paso 1 o 2 abre ahí mismo la importación con ese archivo (docs/421).
  usePageFileDrop(
    (file) => {
      if (screen === 1) {
        setIngredientFile(file)
        startImport(1)
      } else if (screen === 2) {
        setRecipeFile(file)
        startImport(2)
      }
    },
    (screen === 1 || screen === 2) && importing === null,
  )
  const leave = async (status: "skipped" | "done", to = "/dashboard") => {
    setLeaving(true)
    setOnboardingActive(null)
    if (user) await saveOnboardingState(status, user.id, screen === 1 || screen === 2 ? screen : "hello")
    // Solo si terminó voluntariamente: explica los módulos sin pedirle crear (docs/427).
    // «Saltar» después de importar conserva los datos, pero no abre otro recorrido.
    const journey = journeyAfterWelcome(readJourney(), ingredients > 0 || recipes > 0, status)
    if (journey) writeJourney(journey)
    try {
      if (user) sessionStorage.setItem(onboardingCheckedKey(user.id), "1")
    } catch {}
    router.replace(to)
  }
  // Lo que dijo que quería resolver primero (docs/452): al terminar se le ofrece ir directo.
  const goal = goalDestination(user?.user_metadata?.first_goal, hasFeatureAccess)
  const goalHref = goal && (goal.href === "/recursos" ? goal.href : withWelcomeBusiness(goal.href, businessId))

  if (!user || !checked) return <div className="min-h-screen bg-background" aria-hidden="true" />

  const firstName = (userProfile?.fullName || (user.user_metadata?.full_name as string | undefined) || "").trim().split(/\s+/)[0]
  const stepIndex = screen === "hello" ? 0 : screen === "done" ? 3 : screen === "quick" ? 2 : screen

  return (
    <div className="min-h-screen bg-background">
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(60%_100%_at_50%_0%,hsl(var(--primary)/0.10),transparent_70%)]" />
      <main className="relative mx-auto flex min-h-screen w-full max-w-xl flex-col px-4 py-8 sm:py-12">
        <header className="mb-8 flex items-center justify-between gap-3">
          <GastrometricsLogo className="h-8 w-auto" />
          {screen !== "done" && (
            <Button variant="ghost" size="sm" onClick={() => void leave("skipped")} disabled={leaving}>
              {t("welcome_skip")}
            </Button>
          )}
        </header>

        {/* Avance: Paso 1 de 2 · Paso 2 de 2 */}
        <ol className="mb-6 grid grid-cols-2 gap-2" aria-label={t("welcome_progress_label")}>
          {([1, 2] as const).map((n) => (
            <li key={n} className="space-y-1.5">
              <span className={"block h-1.5 rounded-full " + (stepIndex >= n ? "bg-primary" : "bg-muted")} />
              <span className={"block text-xs " + (stepIndex === n ? "font-medium text-foreground" : "text-muted-foreground")}>
                {t(n === 1 ? "welcome_step1_short" : "welcome_step2_short")}
              </span>
            </li>
          ))}
        </ol>

        <Card className="border-border bg-card">
          <CardContent className="space-y-6 p-6 sm:p-8">
            {target.businessName && <p className="text-sm font-medium text-muted-foreground" data-testid="welcome-scope">{target.businessName}</p>}
            {screen === "hello" && (
              <>
                <div className="space-y-3">
                  <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                    {firstName ? t("welcome_hello_title_name").replace("{name}", firstName) : t("welcome_hello_title")}
                  </h1>
                  <p className="text-muted-foreground">{t("welcome_hello_desc")}</p>
                </div>
                <ul className="space-y-3">
                  {(["welcome_hello_point1", "welcome_hello_point2", "welcome_hello_point3"] as const).map((key) => (
                    <li key={key} className="flex items-start gap-3 text-sm text-foreground">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      {t(key)}
                    </li>
                  ))}
                </ul>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button variant="outline" onClick={() => void leave("skipped")} disabled={leaving}>
                    {t("welcome_skip")}
                  </Button>
                  <Button onClick={() => go(target.hasIngredients ? 2 : 1)}>{t("welcome_start")}</Button>
                </div>
              </>
            )}

            {screen === 1 && (
              <>
                <div className="space-y-3">
                  <p className="text-sm font-medium text-muted-foreground">{t("welcome_step_of").replace("{n}", "1")}</p>
                  <h1 className="text-2xl font-semibold tracking-tight text-foreground">{t("welcome_step1_title")}</h1>
                  <p className="text-muted-foreground">{t("welcome_step1_desc")}</p>
                  {ingredients > 0 && (
                    <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                      {t("welcome_have_ingredients").replace("{n}", String(ingredients))}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <Button onClick={() => startImport(1)}>{t("welcome_step1_import")}</Button>
                  <Button variant="outline" onClick={() => open(1, "/ingredientes")}>
                    {t("welcome_step1_manual")}
                  </Button>
                  <Button variant="ghost" onClick={() => go(2)}>
                    {ingredients > 0 ? t("welcome_next") : t("welcome_step1_none")}
                  </Button>
                </div>
              </>
            )}

            {screen === 2 && (
              <>
                <div className="space-y-3">
                  <p className="text-sm font-medium text-muted-foreground">{t("welcome_step_of").replace("{n}", "2")}</p>
                  {justImported > 0 && (
                    <p
                      role="status"
                      className="flex items-center gap-2 rounded-lg bg-success-soft px-3 py-2 text-sm font-medium text-success"
                      data-testid="welcome-imported"
                    >
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {t("welcome_imported_ingredients").replace("{n}", String(justImported))}
                    </p>
                  )}
                  <h1 className="text-2xl font-semibold tracking-tight text-foreground">{t("welcome_step2_title")}</h1>
                  <p className="text-muted-foreground">{t("welcome_step2_desc")}</p>
                  {recipes > 0 && (
                    <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                      {t("welcome_have_recipes").replace("{n}", String(recipes))}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <Button onClick={() => startImport(2)}>{t("welcome_step2_import")}</Button>
                  {/* Sin nada cargado, el formulario corto (docs/453); si no, la Ficha completa. */}
                  {ingredients + recipes === 0 && !target.hasIngredients ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        trackWelcome("manual:2", user.id)
                        go("quick")
                      }}
                    >
                      {t("quick_recipe_open")}
                    </Button>
                  ) : (
                    <Button variant="outline" onClick={() => open(2, "/ficha-tecnica")}>
                      {t("welcome_step2_manual")}
                    </Button>
                  )}
                  <Button variant="ghost" onClick={() => go("done")}>
                    {recipes > 0 ? t("welcome_next") : t("welcome_step2_none")}
                  </Button>
                </div>
                <button type="button" onClick={() => go(1)} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
                  {t("welcome_back")}
                </button>
              </>
            )}

            {screen === "quick" && <QuickFirstRecipe businessId={businessId} onSaved={() => go("done")} onBack={() => go(2)} />}

            {screen === "done" && (
              <>
                <div className="space-y-3">
                  <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{t("welcome_done_title")}</h1>
                  <p className="text-muted-foreground">
                    {ingredients + recipes > 0
                      ? t("welcome_done_desc").replace("{ingredients}", String(ingredients)).replace("{recipes}", String(recipes))
                      : t("welcome_done_empty")}
                  </p>
                </div>
                {goal && (
                  <Button variant="secondary" className="h-11 w-full" onClick={() => void leave("done", goalHref ?? goal.href)} disabled={leaving}>
                    {t(goal.label)}
                  </Button>
                )}
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button variant="outline" onClick={() => go(2)} disabled={leaving}>
                    {t("welcome_back")}
                  </Button>
                  <Button onClick={() => void leave("done")} disabled={leaving}>
                    {t("welcome_go_dashboard")}
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
        <p className="mt-4 text-center text-xs text-muted-foreground">{t("welcome_later_hint")}</p>
      </main>
      {/* Montadas siempre y abiertas con open (docs/421): quitarlas de golpe al cerrar dejaba la
          página sin responder a los toques. */}
      {(screen === 1 || importing === 1) && (
        <IngredientImportDialog
          open={importing === 1}
          onOpenChange={(o) => {
            if (o) return
            setImporting(null)
            setIngredientFile(null)
          }}
          initialFile={ingredientFile}
          businessId={businessId}
          onImported={(count, file) => {
            setRecipeFile(file)
            // Pedido del dueño (docs/413): al importar se pasa solo a las recetas; volver al mismo
            // paso parecía que algo había salido mal o que había que hacerlo otra vez.
            if (count > 0) {
              setJustImported(count)
              setImporting(null)
              go(2)
            }
          }}
        />
      )}
      {(screen === 2 || importing === 2) && (
        <RecipeImportDialog
          open={importing === 2}
          onOpenChange={(o) => {
            if (o) return
            setImporting(null)
            setRecipeFile(null)
          }}
          initialFile={recipeFile}
          businessId={businessId}
        />
      )}
    </div>
  )
}

export default function WelcomePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" aria-hidden="true" />}>
      <WelcomeContent />
    </Suspense>
  )
}
