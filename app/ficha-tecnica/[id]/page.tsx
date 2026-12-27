"use client"

import { getYieldUnitLabelFor } from "@/lib/ingredient-labels"
import { compactRecipeQuantity } from "@/lib/recipe-quantity"
import { use, useState, useEffect, useRef, useCallback } from "react"
import { AuthGuard } from "@/components/auth-guard"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { ArrowLeft, FileDown, Pencil, ShoppingCart } from "lucide-react"
import { Sidebar } from "@/components/sidebar"
import { TechnicalSheet } from "@/components/technical-sheet"
import { RecipePDFExportDialog } from "@/components/recipe-pdf-export-dialog"
import { FichaTecnicaTour } from "@/components/page-tours"
import { useAuth } from "@/contexts/auth-context"
import { useFeatureAccess } from "@/lib/plan-access"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { useToast } from "@/hooks/use-toast"
import { useLanguage } from "@/contexts/language-context"
import { getIngredients, ensureIngredientsLoaded } from "@/lib/storage/ingredients"
import { getRecipes, getRecipeById, ensureRecipesLoaded } from "@/lib/storage/recipes"
import { getBusinessById, refreshBusinesses } from "@/lib/storage/businesses"
import type { Ingredient } from "@/types/ingredient"
import type { Recipe } from "@/types/recipe"
import type { Business } from "@/types/business"

export default function FichaTecnicaEditPage({
  params: paramsPromise,
  searchParams: searchParamsPromise,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ business?: string; mode?: string }>
}) {
  // Next 15 (docs/385): params y searchParams llegan como promesa; en cliente se leen con use().
  const params = use(paramsPromise)
  const searchParams = use(searchParamsPromise)
  const router = useRouter()
  const businessId = searchParams.business || "main"
  const mode = (searchParams.mode as "view" | "edit") || "view"
  const recipeId = params.id
  const { isLoggedIn, authChecked } = useAuth()
  const { toast } = useToast()
  const { t, language } = useLanguage()
  // El efecto de carga lee el idioma ya listo, no el de su primer render (docs/311).
  const tRef = useRef(t)
  tRef.current = t
  const canAccessRecipes = useFeatureAccess("recipes")
  // «Generar orden de compra» lleva a Órdenes: solo con ese módulo (docs/388).
  // Los dos hooks se llaman siempre (un || cortaría el segundo y cambiaría el orden de los hooks).
  const canManualOrders = useFeatureAccess("purchase_orders_manual")
  const canAutoOrders = useFeatureAccess("purchase_orders_auto")
  const canAccessPurchaseOrders = canManualOrders || canAutoOrders

  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [business, setBusiness] = useState<Business | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [showPDFExport, setShowPDFExport] = useState(false)
  // Versión escalada por PAX vigente dentro de <TechnicalSheet> (null si el PAX no
  // está activo) — permite exportar el PDF ya escalado sin tener que guardar primero.
  // Ver el comentario de onScaledPreviewChange en components/technical-sheet/index.tsx.
  const [scaledPreview, setScaledPreview] = useState<{ recipe: Recipe; baseYield: number } | null>(null)
  const setPreviewRecipe = useCallback((recipe: Recipe | null, baseYield?: number) => {
    setScaledPreview(recipe && baseYield && Number.isFinite(baseYield) && baseYield > 0 ? { recipe, baseYield } : null)
  }, [])
  const previewRecipe = scaledPreview?.recipe ?? null
  const packScale = scaledPreview ? scaledPreview.recipe.yieldAmount / scaledPreview.baseYield : 1

  useEffect(() => {
    const loadData = async () => {
      try {
        setIsLoading(true)

        await Promise.all([
          ensureIngredientsLoaded(businessId),
          ensureRecipesLoaded(businessId),
          refreshBusinesses(),
        ])

        const savedIngredients = getIngredients(businessId)
        const savedRecipes = getRecipes(businessId)
        const targetRecipe = getRecipeById(recipeId, businessId)

        setIngredients(savedIngredients)
        setRecipes(savedRecipes)
        setRecipe(targetRecipe)
        setBusiness(getBusinessById(businessId))

        // docs/311: sin aviso aparte cuando la receta no existe. La tarjeta de abajo ya lo dice,
        // traducida; el aviso salía en español porque se armaba antes de cargar el idioma.
      } catch (error) {
        console.error("Error loading data:", error)
        toast({
          title: tRef.current("ficha_tecnica_toast_load_error_title"),
          description: tRef.current("ficha_tecnica_toast_load_error_desc"),
          variant: "destructive",
        })
      } finally {
        setIsLoading(false)
      }
    }

    loadData()
  }, [businessId, recipeId, mode, toast])

  useEffect(() => {
    const handleIngredientsUpdate = (event: CustomEvent) => {
      if (event.detail.businessId === businessId) {
        const updatedIngredients = getIngredients(businessId)
        setIngredients(updatedIngredients)
      }
    }

    if (typeof window !== "undefined") {
      window.addEventListener("ingredientsUpdated", handleIngredientsUpdate as EventListener)
      return () => window.removeEventListener("ingredientsUpdated", handleIngredientsUpdate as EventListener)
    }
  }, [businessId])

  if (!authChecked) {
    return null
  }

  // Sin sesión: igual que el resto de la app, AuthGuard manda a /login.
  if (!isLoggedIn) return <AuthGuard>{null}</AuthGuard>

  if (canAccessRecipes === null) {
    return null
  }

  if (!canAccessRecipes) {
    return <AdminRestrictedPage sectionName={t("nav_ficha_tecnica")} />
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen bg-background">
        <Sidebar />
        <div className="flex-1 min-w-0 p-4 md:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            <div className="flex items-center justify-center py-16">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!recipe) {
    return (
      <div className="flex min-h-screen bg-background">
        <Sidebar />
        <div className="flex-1 min-w-0 p-4 md:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            <Card className="max-w-md mx-auto mt-16">
              <CardContent className="p-6 text-center">
                <h2 className="text-xl font-semibold text-foreground mb-2">{t("ficha_tecnica_recipe_not_found_title")}</h2>
                <p className="text-sm md:text-base text-muted-foreground mb-4">
                  {t("ficha_tecnica_recipe_not_found_card_desc")}
                </p>
                <Button
                  onClick={() => router.push(`/mis-recetas${businessId !== "main" ? `?business=${businessId}` : ""}`)}
                >
                  {t("ficha_tecnica_back_to_my_recipes")}
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="flex-1 min-w-0 p-4 md:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto">
          <div className="mb-4 flex min-w-0 flex-col gap-3 xl:flex-row xl:items-start xl:justify-between" data-tour="ficha-header">
            <div className="flex min-w-0 items-start gap-2 sm:items-center sm:gap-4">
              <Link href={`/mis-recetas${businessId !== "main" ? `?business=${businessId}` : ""}`}>
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-2 hover:bg-accent hover:text-accent-foreground transition-all duration-200"
                >
                  <ArrowLeft className="h-4 w-4" />
                  {t("common_back")}
                </Button>
              </Link>
              <div className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight text-foreground [overflow-wrap:anywhere] md:text-3xl">
                  {mode === "view" ? t("ficha_tecnica_view_recipe_title") : t("ficha_tecnica_edit_recipe_title")}: {recipe.name}
                </h1>
                <p className="text-sm text-muted-foreground">{t("nav_ficha_tecnica")}</p>
              </div>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2 xl:justify-end">
              {mode === "view" && (
                <Button
                  onClick={() => router.push(`/ficha-tecnica/${recipeId}?business=${businessId}&mode=edit`)}
                  variant="outline"
                  className="h-auto min-h-11 max-w-full gap-2 whitespace-normal py-2 text-left [overflow-wrap:anywhere]"
                >
                  <Pencil className="h-4 w-4" />
                  {t("common_edit")}
                </Button>
              )}
              <Button onClick={() => setShowPDFExport(true)} variant="outline" className="h-auto min-h-11 max-w-full gap-2 whitespace-normal py-2 text-left [overflow-wrap:anywhere]">
                <FileDown className="h-4 w-4" />
                {t("ficha_tecnica_export_pdf")}
                {previewRecipe && (
                  <span className="ml-1 rounded-md bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-deep">
                    {t("ficha_tecnica_export_pax_badge").replace("{yield}", `${compactRecipeQuantity(previewRecipe.yieldAmount)} ${getYieldUnitLabelFor(previewRecipe.yieldUnit, language, previewRecipe.yieldAmount)}`).replace("{factor}", compactRecipeQuantity(packScale))}
                  </span>
                )}
              </Button>
              {canAccessPurchaseOrders && (
              <Button
                onClick={() => {
                  const compax = previewRecipe && recipe.yieldAmount > 0 ? previewRecipe.yieldAmount / recipe.yieldAmount : null
                  const compaxParam = compax && compax !== 1 ? `&compax=${compax}` : ""
                  router.push(`/business/${businessId}/ordenes-compra?fromRecipe=${recipeId}${compaxParam}`)
                }}
                variant="outline"
                className="h-auto min-h-11 max-w-full gap-2 whitespace-normal py-2 text-left [overflow-wrap:anywhere]"
              >
                <ShoppingCart className="h-4 w-4" />
                {t("ficha_tecnica_generate_purchase_order")}
                {previewRecipe && (
                  <span className="ml-1 rounded-md bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-deep">
                    {t("ficha_tecnica_export_pax_badge").replace("{yield}", `${compactRecipeQuantity(previewRecipe.yieldAmount)} ${getYieldUnitLabelFor(previewRecipe.yieldUnit, language, previewRecipe.yieldAmount)}`).replace("{factor}", compactRecipeQuantity(packScale))}
                  </span>
                )}
              </Button>
              )}
              <Button
                variant="outline"
                className="h-auto min-h-11 max-w-full whitespace-normal py-2 [overflow-wrap:anywhere]"
                data-tour="ficha-ingredientes-btn"
                onClick={() => router.push(`/ingredientes${businessId !== "main" ? `?business=${businessId}` : ""}`)}
              >
                {t("nav_ingredientes")}
              </Button>
            </div>
          </div>

          <TechnicalSheet
            mode={mode}
            businessId={businessId}
            recipeId={recipeId}
            onScaledPreviewChange={setPreviewRecipe}
          />
          <FichaTecnicaTour hasIngredients={ingredients.length > 0} />
        </div>
      </div>

      <RecipePDFExportDialog
        recipe={previewRecipe ?? recipe}
        open={showPDFExport}
        onOpenChange={setShowPDFExport}
        businessName={business?.name || t("ficha_tecnica_default_business_name")}
        businessLogo={business?.logo}
        isScaledPreview={!!previewRecipe}
        previewBaseYield={scaledPreview?.baseYield}
      />
    </div>
  )
}
