"use client"

import { NextStepCard } from "@/components/next-step-card"
import { useState, useEffect, useMemo, useLayoutEffect, useRef } from "react"
import { safeFilePart } from "@/lib/pdf/pdf-filename"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { InfoHint } from "@/components/info-hint"
import { StatStrip, StatStripItem } from "@/components/stat-strip"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Search,
  ArrowLeft,
  Plus,
  Edit,
  Copy,
  Trash,
  UtensilsCrossed,
  Clock,
  Eye,
  Store,
  Calendar,
  ListChecks,
  ClipboardList,
  Lock,
  ShoppingCart,
  CircleHelp,
} from "lucide-react"
import { GmMenus } from "@/components/icons/gm-icons" // ícono propio del módulo (docs/307)
import { DetailPanel, openOnActivate } from "@/components/detail-panel"
import { ActionHint } from "@/components/action-hint"
import { AdviceSignal,hasGuidanceFact,markGuidanceFact } from "@/lib/contextual-guidance/client"
import { isExampleRecipeName } from "@/lib/example-seed"
import { normalizeMepDoc, menuPlanOf } from "@/lib/mep-plan"
import { useActiveMembership } from "@/lib/plan-access"
import { ChannelPricesDialog } from "@/components/channel-prices-dialog"
import { useCanSeeCosts } from "@/components/cost-gate"
import { Input } from "@/components/ui/input"
import { DateField } from "@/components/ui/date-field"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Sidebar } from "@/components/sidebar"
import { GastrometricsLogo } from "@/components/gastrometrics-logo"
import { MenusTour } from "@/components/page-tours"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog"
import { getMenus, deleteMenu, duplicateMenu, updateMenu, ensureMenusLoaded } from "@/lib/menus"
import { getRecipes, ensureRecipesLoaded } from "@/lib/storage/recipes"
import { getBusinessById } from "@/lib/storage/businesses"
import type { MenuPDFOptions, MenuPDFType } from "@/lib/pdf/menu-pdf-generator"
import { allergenLabelKey, getRecipeAllergens } from "@/lib/allergens"
import { getMenuTypeLabel } from "@/lib/menu-type-labels"
import { getRecipeStepLabel } from "@/lib/recipe-step-labels"
import { getIngredients } from "@/lib/storage/ingredients"
import type { DishLabelMode } from "@/lib/dish-tags"
import { ServiceCardDialog } from "@/components/service-card-dialog"
import { MenuPdfExportDialog } from "@/components/menu-pdf-export-dialog"
import { FileDown } from "lucide-react"
import { MenuWizard } from "@/components/menu-wizard"
import { useContinueParam } from "@/hooks/use-continue-param"
import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"
import { AuthGuard } from "@/components/auth-guard"
import { formatCurrency, getCurrentCurrencyCode } from "@/lib/currency"
import { getMenuUnitPriceAndCost } from "@/lib/menu-cost"
import { hasFeatureAccess, useFeatureAccess } from "@/lib/plan-access"
import { hasPart, hasPdfAccess, usePdfAccess } from "@/lib/plan-access" // PDF por tipo (docs/303)
import { FeatureLockedPage } from "@/components/feature-locked"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { getAccessBlockReason } from "@/lib/plan-access"
import { formatDate } from "@/lib/date-format"
import { recordPdfExport } from "@/lib/pdf/track-export"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { isMenuExportScopeCurrent } from "@/lib/menu-export-scope"
import { consumeMenuEditParams } from "@/lib/mep-navigation"

export default function MenusPage() {
  const searchParams = useSearchParams()
  const businessId = searchParams.get("business")
  const { user } = useAuth()
  const userId = user?.id ?? null
  // Cambiar de negocio o cuenta remonta la pantalla: nunca conserva recetas,
  // menú seleccionado ni diálogo de exportación del ámbito anterior.
  return <MenusPageContent key={JSON.stringify([userId, businessId || "main"])} businessId={businessId} userId={userId} />
}

function MenusPageContent({ businessId, userId }: { businessId: string | null; userId: string | null }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const editQuery = consumeMenuEditParams(searchParams.toString())
  const scopeBusiness = businessId || "main"
  const mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const isActiveScope = () => mounted.current && scopeBusiness === (new URLSearchParams(window.location.search).get("business") || "main")
  const sessionAccountId = async () => {
    const { data, error } = await getSupabaseBrowserClient().auth.getSession()
    return error ? null : data.session?.user.id ?? null
  }
  const { t, language } = useLanguage()
  const canAccessMenus = useFeatureAccess("menus")
  const canAccessMep=useFeatureAccess("mep")
  const {active:guidanceMember}=useActiveMembership()
  const sellsByChannel = useFeatureAccess("manual_sales")
  const seeCosts = useCanSeeCosts()
  const [channelMenu, setChannelMenu] = useState<Menu | null>(null)
  const menuPriceAndCost = (menu: Menu) => {
    const { price, cost } = getMenuUnitPriceAndCost(menu, getRecipes(businessId || "main"))
    return { price, cost: cost > 0 ? cost : null }
  }
  const canExportAdminMenuPDF = usePdfAccess("menu", "admin")
  // Cualquier PDF requiere el nivel «Para compartir» o más en Equipo (docs/216).
  const canExportMenuPDF = usePdfAccess("menu", "export")
  const { toast } = useToast()

  const [menus, setMenus] = useState<Menu[]>([])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  // Una única ventana para elegir la copia de cliente o la copia interna.
  const [pdfAsk, setPdfAsk] = useState<Menu | null>(null)
  const [serviceAsk, setServiceAsk] = useState<Menu | null>(null)
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false)
  const [menuToDelete, setMenuToDelete] = useState<string | null>(null)
  const [showEditor, setShowEditor] = useState(false)
  const [editingMenu, setEditingMenu] = useState<Menu | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [previewMenu, setPreviewMenu] = useState<Menu | null>(null)
  const [datePickerMenuId, setDatePickerMenuId] = useState<string | null>(null)
  // Panel de acciones del menú (docs/219): reemplaza el menú de tres puntos.
  const [detailMenu, setDetailMenu] = useState<Menu | null>(null)
  const [mepNotUsed,setMepNotUsed]=useState(false)
  const [guidanceLoaded,setGuidanceLoaded]=useState(false)
  const [firstMenuSaved,setFirstMenuSaved]=useState<string|null>(null)
  const menusProofKey=menus.map(m=>m.id).join("|")
  useEffect(()=>{
    setMepNotUsed(false)
    if(!guidanceLoaded||!userId||guidanceMember||canAccessMep!==true||!menus.length)return
    let live=true
    const proof=async()=>{
      try{
       if(await sessionAccountId()!==userId||!isActiveScope())return
       const id=scopeBusiness==="main"?`main:${userId}::mep`:`${scopeBusiness}::mep`
       const {data,error}=await getSupabaseBrowserClient().from("pos_data").select("data").eq("id",id).maybeSingle()
       if(error||!live||await sessionAccountId()!==userId||!isActiveScope())return
       const doc=normalizeMepDoc(data?.data,new Date().toISOString().slice(0,10))
       // Do not announce a missing plan for accounts with a confirmed previous MEP plan.
       const historical=data?.data as {menus?:Record<string,unknown>;areas?:Record<string,unknown>}|null
       if(live)setMepNotUsed(menus.some(m=>m.items.some(i=>recipes.some(r=>r.id===i.recipeId&&!isExampleRecipeName(r.name))))&&!Object.keys(doc.menus).length&&!Object.keys(doc.areas).length&&!Object.keys(historical?.menus??{}).length&&!Object.keys(historical?.areas??{}).length)
      }catch{}
    }
    void proof();return()=>{live=false}
  },[userId,scopeBusiness,canAccessMep,guidanceMember,menusProofKey,guidanceLoaded])

  useEffect(() => {
    if (userId) void loadMenus()
  }, [businessId, userId])

  const loadMenus = async () => {
    setGuidanceLoaded(false)
    try {
      await Promise.all([ensureMenusLoaded(scopeBusiness), ensureRecipesLoaded(scopeBusiness)])
      if (!(await isMenuExportScopeCurrent(userId, scopeBusiness, scopeBusiness, isActiveScope, sessionAccountId))) return
      setMenus(getMenus(scopeBusiness))
      setRecipes(getRecipes(scopeBusiness))
      setGuidanceLoaded(true)
    } catch (error) {
      if (!isActiveScope()) return
      console.error("Error loading menus:", error)
      toast({
        title: t("menus_toast_load_error_title"),
        description: t("menus_toast_load_error_desc"),
        variant: "destructive",
      })
    } finally {
      if (isActiveScope()) setIsLoading(false)
    }
  }

  const filteredMenus = useMemo(() => {
    return menus
      .filter((menu) => menu.name.toLowerCase().includes(searchQuery.toLowerCase()))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
  }, [menus, searchQuery])

  // ?continuar=1 («Continúa donde lo dejaste», docs/407): menú nuevo con su borrador.
  useContinueParam(() => {
    setEditingMenu(null)
    setShowEditor(true)
  }, !!userId && !editQuery)

  // MEP → editar el menú exacto. No uses el primer menú ni un caché de otro ámbito.
  // El componente se remonta por cuenta/negocio y loadMenus solo publica datos del ámbito validado.
  const openedEditQuery = useRef<string | null>(null)
  useEffect(() => {
    if (!editQuery) {
      openedEditQuery.current = null
      return
    }
    const query = searchParams.toString()
    if (!userId || isLoading || canAccessMenus !== true || !isActiveScope() || openedEditQuery.current === query) return
    openedEditQuery.current = query
    const menu = menus.find((m) => m.id === editQuery.menuId)
    if (menu) {
      setEditingMenu(menu)
      setShowEditor(true)
    } else {
      toast({ title: t("menus_toast_edit_not_found"), variant: "destructive" })
    }
    router.replace(editQuery.remainingHref, { scroll: false })
  }, [searchParams, editQuery, userId, isLoading, canAccessMenus, menus, router, t, toast])

  const handleEditMenu = (menu: Menu) => {
    setEditingMenu(menu)
    setShowEditor(true)
  }

  const handlePreviewMenu = (menu: Menu) => {
    setPreviewMenu(menu)
    setShowPreview(true)
  }

  const handleDeleteMenu = async (menuId: string) => {
    try {
      await deleteMenu(businessId || "main", menuId)
      setMenus((prev) => prev.filter((menu) => menu.id !== menuId))
      toast({
        title: t("menus_toast_deleted_title"),
        description: t("menus_toast_deleted_desc"),
      })
    } catch (error) {
      console.error("Error deleting menu:", error)
      toast({
        title: t("menus_toast_delete_error_title"),
        description: t("menus_toast_delete_error_desc"),
        variant: "destructive",
      })
    }
  }

  const handleDuplicateMenu = async (menuId: string) => {
    try {
      const duplicatedMenu = await duplicateMenu(businessId || "main", menuId)
      setMenus((prev) => [...prev, duplicatedMenu])
      toast({
        title: t("menus_toast_duplicated_title"),
        description: t("menus_toast_duplicated_desc"),
      })
    } catch (error) {
      console.error("Error duplicating menu:", error)
      toast({
        title: t("menus_toast_duplicate_error_title"),
        description: t("menus_toast_duplicate_error_desc"),
        variant: "destructive",
      })
    }
  }

  const checkMenuPDFAccess = (type: MenuPDFType): boolean => {
    if (!hasPdfAccess("menu", "export")) {
      toast({ title: t("pdf_not_allowed_title"), description: t("pdf_not_allowed_desc"), variant: "destructive" })
      return false
    }
    // La copia interna contiene costos y márgenes: el permiso de PDF administrativo
    // no basta si el invitado no tiene acceso a los costos (docs/304).
    if (type === "interno" && (!hasPdfAccess("menu", "admin") || !hasPart("info.costs"))) {
      const blockedByPlan = getAccessBlockReason("pdf_admin") === "plan"
      toast({
        title: t(blockedByPlan ? "menus_toast_plan_locked_title" : "pdf_not_allowed_title"),
        description: t(blockedByPlan ? "menus_toast_plan_locked_desc" : "pdf_not_allowed_desc"),
        variant: "destructive",
      })
      return false
    }
    return true
  }

  const handleExportMenuPDF = async (menu: Menu, type: MenuPDFType, labelMode: DishLabelMode) => {
    if (!isActiveScope() || menu.businessId !== scopeBusiness || !userId || !checkMenuPDFAccess(type)) return
    // Se cancela una exportación en curso si cambia la moneda, la cuenta o el negocio.
    const currency = getCurrentCurrencyCode()
    const stillActive = () => isActiveScope() && getCurrentCurrencyCode() === currency
    const scopeStillCurrent = () => isMenuExportScopeCurrent(userId, scopeBusiness, menu.businessId, stillActive, sessionAccountId)
    try {
      const { generateMenuPDF } = await import("@/lib/pdf/menu-pdf-generator")
      const dishExport = type === "cliente" ? await import("@/lib/pdf/dish-tags-export") : null
      if (!(await scopeStillCurrent())) return
      const business = getBusinessById(scopeBusiness)
      let clientOptions: Partial<MenuPDFOptions> = {}
      if (dishExport) {
        // Solo la carta de cliente muestra alérgenos y etiquetas de plato (docs/324).
        const menuIngredients = getIngredients(scopeBusiness)
        const allergensByRecipeId = Object.fromEntries(
          menu.items.map((item) => {
            const recipe = recipes.find((r) => r.id === item.recipeId)
            const keys = recipe ? getRecipeAllergens(recipe, menuIngredients, recipes) : []
            return [item.recipeId, keys.map((key) => t(allergenLabelKey(key)))]
          }),
        )
        const menuRecipes = recipes.filter((r) => menu.items.some((it) => it.recipeId === r.id))
        const dish = await dishExport.pdfDishData(menuRecipes, menuIngredients, recipes, t, labelMode, scopeBusiness)
        clientOptions = {
          allergensByRecipeId,
          dishTagsByRecipeId: dish.tagsByRecipeId,
          dishLabelMode: labelMode,
          dishIcons: dish.icons,
          dishLegendTitle: t("dish_labels_legend"),
        }
      }
      // La sesión y los permisos pueden haber cambiado durante la carga asíncrona.
      if (!(await scopeStillCurrent()) || !checkMenuPDFAccess(type)) return
      const doc = generateMenuPDF(menu, recipes, {
        ...clientOptions,
        type,
        businessName: business?.name,
        businessLogo: business?.logo,
      })
      // Nombre del archivo en el idioma de la app (docs/209): antes «-cliente»/«-interno» siempre.
      const prefix = safeFilePart(t("menus_pdf_file_menu"), "menu")
      const suffix = safeFilePart(t(type === "interno" ? "menus_pdf_file_internal" : "menus_pdf_file_client"), type)
      doc.save(`${prefix}-${safeFilePart(menu.name.toLowerCase(), "menu")}-${suffix}.pdf`)
      if(userId)markGuidanceFact(userId,scopeBusiness,"menu-pdf-generated")
      recordPdfExport("menu", businessId, { name: menu.name, variant: type })
      toast({
        title: t("menus_toast_pdf_generated_title"),
        description: type === "interno" ? t("menus_toast_pdf_generated_internal_desc") : t("menus_toast_pdf_generated_client_desc"),
      })
    } catch (error) {
      if (!(await scopeStillCurrent())) return
      console.error("Error exporting menu PDF:", error)
      toast({
        title: t("menus_toast_pdf_export_error_title"),
        description: t("menus_toast_pdf_export_error_desc"),
        variant: "destructive",
      })
    }
  }

  const handleMenuSaved = (savedMenu: Menu) => {
    if(guidanceLoaded&&!editingMenu&&!menus.length&&savedMenu.businessId===scopeBusiness&&savedMenu.items.some(i=>i.enabled&&recipes.some(r=>r.id===i.recipeId&&!isExampleRecipeName(r.name)))) setFirstMenuSaved(savedMenu.id)
    setMenus((prev) => {
      const existing = prev.find((m) => m.id === savedMenu.id)
      if (existing) {
        return prev.map((m) => (m.id === savedMenu.id ? savedMenu : m))
      } else {
        return [...prev, savedMenu]
      }
    })
    setShowEditor(false)
    setEditingMenu(null)
  }

  const handleDateChange = async (menu: Menu, newDate: string) => {
    try {
      const updated = await updateMenu(businessId || "main", menu.id, { serviceDate: newDate || null })
      if (updated) {
        setMenus((prev) => prev.map((m) => (m.id === menu.id ? updated : m)))
      }
    } catch (error) {
      console.error("Error updating menu date:", error)
      toast({ title: t("menus_toast_load_error_title"), description: t("menus_toast_date_error_desc"), variant: "destructive" })
    }
  }

  const getTotalDishes = (menu: Menu) => menu.items.filter((item) => item.enabled).length

  const getOverridesCount = (menu: Menu) => {
    return menu.items.filter((item) => item.priceOverride !== null && item.priceOverride !== undefined).length
  }

  const getRecipePrice = (recipeId: string) => recipes.find((r) => r.id === recipeId)?.unitPrice || 0

  const getAveragePrice = (menu: Menu) => {
    const enabledItems = menu.items.filter((item) => item.enabled)
    if (enabledItems.length === 0) return 0

    const totalPrice = enabledItems.reduce((sum, item) => {
      const price = item.priceOverride ?? getRecipePrice(item.recipeId)
      return sum + price
    }, 0)

    return totalPrice / enabledItems.length
  }

  const formatTimeAgo = (dateString: string) => {
    const date = new Date(dateString)
    if (Number.isNaN(date.getTime())) return ""
    const now = new Date()
    const diffInHours = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60))

    if (diffInHours < 1) return t("menus_time_ago_less_than_hour")
    if (diffInHours < 24)
      return t(diffInHours > 1 ? "menus_time_ago_hours_plural" : "menus_time_ago_hours_singular").replace("{count}", String(diffInHours))

    const diffInDays = Math.floor(diffInHours / 24)
    if (diffInDays < 7)
      return t(diffInDays > 1 ? "menus_time_ago_days_plural" : "menus_time_ago_days_singular").replace("{count}", String(diffInDays))

    return formatDate(date)
  }

  const formatServiceDate = (dateString?: string | null) => {
    if (!dateString) return null
    const date = new Date(`${dateString}T00:00:00`)
    if (Number.isNaN(date.getTime())) return null
    return formatDate(date)
  }

  if (canAccessMenus === null) {
    return null
  }

  if (!canAccessMenus) {
    return getAccessBlockReason("menus") === "admin" ? (
      <AdminRestrictedPage sectionName={t("menus_page_title")} />
    ) : (
      <FeatureLockedPage feature="menus" title={t("menus_locked_title")} description={t("menus_locked_desc")} />
    )
  }

  return (
    <AuthGuard>
      <div className="flex min-h-screen bg-background">
        <Sidebar />
        <div className="flex-1 overflow-hidden">
          <div className="h-full overflow-y-auto">
            <div className="max-w-7xl mx-auto p-4 md:p-6 lg:p-8 space-y-6">
              <MenusTour />
              {/* Header Section */}
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex flex-col items-start sm:flex-row sm:items-center gap-2 md:gap-4">
                  <Link href={businessId ? `/business/${businessId}` : "/dashboard"}>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-2"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span className="hidden sm:inline">{t("mi_plan_back_to_dashboard")}</span>
                      <span className="sm:hidden">{t("common_back")}</span>
                    </Button>
                  </Link>
                  <div className="flex items-center gap-3" data-tour="menus-header">
                    <GmMenus className="h-8 w-8 shrink-0 text-primary" aria-hidden />
                    <div>
                      <div className="flex items-center gap-2">
                        <h1 className="text-2xl md:text-3xl font-bold text-foreground">{t("menus_page_title")}</h1>
                        <InfoHint about={t("menus_page_title")}>{t("menus_page_subtitle")}</InfoHint>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 md:gap-3">
                  <Button
                    data-tour="menus-new"
                    size="lg"
                    className="gap-2 px-6 py-3 font-semibold"
                    onClick={() => {
                      setEditingMenu(null)
                      setShowEditor(true)
                    }}
                  >
                    <Plus className="h-5 w-5" />
                    {t("menus_new_button")}
                  </Button>
                </div>
              </div>

              {/* Stats Overview */}
              {menus.length > 0 && (
                <StatStrip>
                  <StatStripItem value={menus.length} label={t("menus_stat_created")} />
                  <StatStripItem value={menus.reduce((sum, menu) => sum + getTotalDishes(menu), 0)} label={t("menus_stat_total_dishes")} />
                  <StatStripItem wide value={menus.reduce((sum, menu) => sum + getOverridesCount(menu), 0)} label={t("menus_stat_custom_prices")} />
                </StatStrip>
              )}

              <NextStepCard place="menus" businessId={businessId} />

              {/* Buscador sin caja (docs/371): un solo campo no necesita título ni tarjeta. */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder={t("menus_search_placeholder")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                  aria-label={t("menus_search_filters_title")}
                />
              </div>

              {/* Menus List */}
              {isLoading ? (
                <div className="flex items-center justify-center py-12">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
                </div>
              ) : filteredMenus.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="flex flex-col items-center justify-center py-16">
                    <GastrometricsLogo className="h-24 w-24 opacity-[0.08] mb-6" />
                    <h3 className="text-xl font-bold mb-3">
                      {searchQuery ? t("menus_empty_search_title") : t("menus_empty_title")}
                    </h3>
                    <p className="text-muted-foreground mb-6 text-center max-w-md">
                      {searchQuery ? t("menus_empty_search_desc") : t("menus_empty_desc")}
                    </p>
                    {!searchQuery && (
                      <Button
                        size="lg"
                        className="gap-2 px-8 py-3 font-semibold"
                        onClick={() => {
                          setEditingMenu(null)
                          setShowEditor(true)
                        }}
                      >
                        <Plus className="h-5 w-5" />
                        {t("menus_empty_cta")}
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                  {filteredMenus.map((menu) => {
                    const totalDishes = getTotalDishes(menu)
                    const overridesCount = getOverridesCount(menu)
                    const averagePrice = getAveragePrice(menu)
                    const serviceDateLabel = formatServiceDate(menu.serviceDate)

                    return (
                      <Card
                        key={menu.id}
                        data-menu-card={menu.id}
                        {...openOnActivate(() => setDetailMenu(menu))}
                        className="border-border transition-all duration-300 bg-card group cursor-pointer hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-2">
                                <UtensilsCrossed className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                                <CardTitle className="text-lg font-bold text-foreground truncate">
                                  {menu.name}
                                </CardTitle>
                              </div>
                              <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
                                <Clock className="h-3 w-3" />
                                <span>{formatTimeAgo(menu.updatedAt)}</span>
                                {menu.menuType && (
                                  <Badge variant="outline" className="text-xs font-normal">
                                    {getMenuTypeLabel(menu.menuType, language)}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="pt-0 space-y-4">
                          {/* Fecha de servicio, editable directo desde la tarjeta */}
                          <Popover
                            open={datePickerMenuId === menu.id}
                            onOpenChange={(open) => setDatePickerMenuId(open ? menu.id : null)}
                          >
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                className="w-full flex items-center gap-2 text-sm rounded-lg border border-dashed border-border px-3 py-2 hover:border-primary hover:bg-accent transition-colors text-left"
                              >
                                <Calendar className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                {serviceDateLabel ? (
                                  <span className="text-foreground font-medium">{serviceDateLabel}</span>
                                ) : (
                                  <span className="text-muted-foreground">{t("menus_add_service_date")}</span>
                                )}
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-64 space-y-2" align="start">
                              <Label htmlFor={`date-${menu.id}`} className="text-xs">
                                {t("menus_service_date_label")}
                              </Label>
                              <DateField
                                id={`date-${menu.id}`}
                                value={menu.serviceDate || ""}
                                onChange={(v) => handleDateChange(menu, v)}
                                autoFocus
                              />
                            </PopoverContent>
                          </Popover>

                          <div className="border-y border-border py-3">
                            <div className="flex items-center gap-2 text-sm">
                              <ListChecks className="h-4 w-4 text-muted-foreground shrink-0" />
                              <span className="font-semibold text-foreground">
                                {menu.steps.length} {t(menu.steps.length !== 1 ? "menus_step_plural" : "menus_step_singular")}
                              </span>
                              <span className="text-muted-foreground">·</span>
                              <span className="font-semibold text-foreground">
                                {totalDishes} {t(totalDishes !== 1 ? "menus_dish_plural" : "menus_dish_singular")}
                              </span>
                            </div>
                            {menu.steps.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-2">
                                {menu.steps.map((step) => (
                                  <Badge key={step.id} variant="outline" className="text-xs font-normal">
                                    {getRecipeStepLabel(step.name, language)}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>

                          {averagePrice > 0 && (
                            <div className="border-l-2 border-primary pl-3">
                              <div className="flex items-center justify-between">
                                <span className="text-sm font-medium text-foreground flex items-center gap-1.5">
                                  {t("menus_avg_price_label")}
                                  <Popover>
                                    <PopoverTrigger asChild>
                                      <button
                                        type="button"
                                        className="text-muted-foreground hover:text-foreground shrink-0"
                                      >
                                        <CircleHelp className="h-3.5 w-3.5" />
                                      </button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-72 space-y-2 text-xs" align="start">
                                      <p className="font-mono p-2 bg-muted/50 rounded border">
                                        {t("menus_avg_price_tooltip_formula")
                                          .replace(/\{count\}/g, String(getTotalDishes(menu)))
                                          .replace("{amount}", formatCurrency(averagePrice))}
                                      </p>
                                      <p className="text-muted-foreground">{t("menus_avg_price_tooltip_note")}</p>
                                    </PopoverContent>
                                  </Popover>
                                </span>
                                <span className="text-lg font-bold text-foreground">{formatCurrency(averagePrice)}</span>
                              </div>
                              {/* Menú completo (docs/237): lo que se cobra al vender el menú entero
                                  en Ventas; distinto del promedio y del precio de cada plato. */}
                              <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-1.5">{t("menus_full_price_label")}<InfoHint about={t("menus_full_price_label")}>{t("menus_full_price_note")}</InfoHint></span>
                                <span className="font-semibold tabular-nums text-foreground">{formatCurrency(averagePrice * getTotalDishes(menu))}</span>
                              </div>
                            </div>
                          )}

                          {overridesCount > 0 && (
                            <Badge variant="outline" className="text-xs font-semibold">
                              {overridesCount} {t(overridesCount !== 1 ? "menus_custom_price_plural" : "menus_custom_price_singular")}
                            </Badge>
                          )}

                          <div className="flex gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="flex-1 gap-2"
                              onClick={() => handlePreviewMenu(menu)}
                            >
                              <Eye className="h-4 w-4" />
                              {t("menus_view_button")}
                            </Button>
                            <Button variant="outline" size="sm" className="flex-1 gap-2" onClick={() => handleEditMenu(menu)}>
                              <Edit className="h-4 w-4" />
                              {t("menus_action_edit")}
                            </Button>
                          </div>
                          {/* MEP — lo que hay que producir para este menú (docs/202). */}
                          <Button
                            variant="outline"
                            size="sm"
                            data-tour="menus-mep"
                            className="w-full gap-2"
                            onClick={() => router.push(`/mep?menu=${menu.id}${businessId ? `&business=${businessId}` : ""}`)}
                          >
                            <ListChecks className="h-4 w-4" />
                            {t("menus_open_mep")}
                          </Button>
                        </CardContent>
                      </Card>
                    )
                  })}
                </div>
              )}

              {/* Panel de acciones del menú (docs/219), mismo diseño que el de una receta */}
              {detailMenu && (
                <DetailPanel
                  open={!!detailMenu}
                  onOpenChange={(open) => !open && setDetailMenu(null)}
                  title={detailMenu.name}
                  badges={[
                    ...(detailMenu.menuType ? [{ label: getMenuTypeLabel(detailMenu.menuType, language) }] : []),
                    ...(formatServiceDate(detailMenu.serviceDate) ? [{ label: formatServiceDate(detailMenu.serviceDate) as string }] : []),
                  ]}
                  stats={[
                    { label: t("panel_menu_dishes"), value: getTotalDishes(detailMenu) },
                    { label: t("panel_menu_avg_price"), value: formatCurrency(getAveragePrice(detailMenu)) },
                    { label: t("panel_menu_overrides"), value: getOverridesCount(detailMenu) },
                    { label: t("panel_updated"), value: formatTimeAgo(detailMenu.updatedAt) },
                  ]}
                  actions={[
                    { key: "preview", label: t("menus_action_preview"), icon: Eye, primary: true, onClick: () => handlePreviewMenu(detailMenu) },
                    { key: "edit", label: t("menus_action_edit"), icon: Edit, onClick: () => handleEditMenu(detailMenu) },
                    ...(seeCosts && sellsByChannel ? [{ key: "channels", label: t("chprice_action"), icon: Store, onClick: () => setChannelMenu(detailMenu) }] : []),
                    { key: "duplicate", label: t("menus_action_duplicate"), icon: Copy, onClick: () => handleDuplicateMenu(detailMenu.id) },
                    { key: "pdf", label: t("panel_export_pdf") + (canExportMenuPDF === false ? " · " + t("service_card_no_permission") : ""), icon: canExportMenuPDF === false ? Lock : FileDown, disabled: canExportMenuPDF !== true, onClick: () => setPdfAsk(detailMenu) },
                    { key: "service-card", label: t("service_card_title") + (canExportMenuPDF === false ? " · " + t("service_card_no_permission") : ""), icon: canExportMenuPDF === false ? Lock : ClipboardList, disabled: canExportMenuPDF !== true, onClick: () => setServiceAsk(detailMenu) },
                    { key: "mep", label: t("menus_open_mep"), icon: ListChecks, onClick: () => router.push(`/mep?menu=${detailMenu.id}${businessId ? `&business=${businessId}` : ""}`) },
                    { key: "order", label: t("menus_action_generate_order"), icon: ShoppingCart, onClick: () => router.push(`/business/${businessId || "main"}/ordenes-compra?fromMenu=${detailMenu.id}`) },
                  ]}
                  danger={{
                    key: "delete",
                    label: t("menus_action_delete"),
                    icon: Trash,
                    onClick: () => {
                      setMenuToDelete(detailMenu.id)
                      setShowDeleteConfirmation(true)
                    },
                  }}
                />
              )}
              {channelMenu && (
                <ChannelPricesDialog
                  target={{ name: channelMenu.name, ...menuPriceAndCost(channelMenu), channelPrices: channelMenu.channelPrices, menu: channelMenu }}
                  businessId={businessId || "main"}
                  recipes={getRecipes(businessId || "main")}
                  seeCosts={seeCosts}
                  onClose={() => setChannelMenu(null)}
                  onSave={async (channelPrices) => {
                    const saved = await updateMenu(businessId || "main", channelMenu.id, { channelPrices })
                    if (saved) setMenus((prev) => prev.map((m) => (m.id === saved.id ? saved : m)))
                  }}
                />
              )}
              <AdviceSignal id="pdfs-02" when={guidanceLoaded&&menus.length>0&&canExportMenuPDF===true&&hasGuidanceFact(userId,scopeBusiness,"menu-pdf-generated")} selector='[data-menu-card]'/>
              <AdviceSignal id="extra-07" when={guidanceLoaded&&menus.length>0&&canExportMenuPDF===true&&hasGuidanceFact(userId,scopeBusiness,"menu-pdf-generated")} selector='[data-menu-card]'/>
              <AdviceSignal id="menus-03" when={guidanceLoaded&&!!firstMenuSaved&&menus.some(m=>m.id===firstMenuSaved)&&canExportMenuPDF===true&&!hasGuidanceFact(userId,scopeBusiness,"menu-pdf-generated")} selector={firstMenuSaved?`[data-menu-card="${firstMenuSaved}"]`:null}/>
              <AdviceSignal id="menus-08" when={guidanceLoaded&&!!firstMenuSaved&&menus.some(m=>m.id===firstMenuSaved&&!!m.serviceDate)&&canExportMenuPDF===true&&!hasGuidanceFact(userId,scopeBusiness,"service-card-generated")} selector={firstMenuSaved?`[data-menu-card="${firstMenuSaved}"]`:null}/>
              <AdviceSignal id="menus-02" when={guidanceLoaded&&!menus.length&&recipes.filter(r=>!isExampleRecipeName(r.name)).length>=2&&canAccessMenus===true} selector='[data-tour="menus-new"]'/>
              <AdviceSignal id="menus-04" when={guidanceLoaded&&mepNotUsed&&canAccessMep===true&&!detailMenu&&!showEditor} selector='[data-tour="menus-mep"]'/>
              <ActionHint
                id="menus-first"
                when={false /* full menu-card explanation is available in the Help catalogue; MEP tip uses confirmed scoped proof */}
                title={t("hint_menus_first_title")}
                description={t("hint_menus_first_desc")}
                tip={t("hint_menus_first_tip")}
                selector="[data-menu-card]"
                delay={1200}
              />
              <ActionHint
                id="menus-panel"
                when={!!detailMenu}
                title={t("hint_menus_panel_title")}
                description={t("hint_menus_panel_desc")}
                selector='[data-tour="detail-panel-actions"]'
              />

              {/* Delete Confirmation Dialog */}
              <Dialog open={showDeleteConfirmation} onOpenChange={setShowDeleteConfirmation}>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{t("menus_delete_confirm_title")}</DialogTitle>
                    <DialogDescription>{t("menus_delete_confirm_desc")}</DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setShowDeleteConfirmation(false)}>
                      {t("common_cancel")}
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={() => {
                        if (menuToDelete) {
                          handleDeleteMenu(menuToDelete)
                        }
                        setShowDeleteConfirmation(false)
                        setMenuToDelete(null)
                      }}
                    >
                      {t("menus_action_delete")}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>

              {/* Menu Wizard Dialog */}
              <MenuWizard
                open={showEditor}
                onOpenChange={setShowEditor}
                menu={editingMenu}
                businessId={businessId || "main"}
                onMenuSaved={handleMenuSaved}
              />

              {/* Menu Preview Dialog */}
              <Dialog open={showPreview} onOpenChange={setShowPreview}>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                      {t("menus_preview_title_prefix")} {previewMenu?.name}
                    </DialogTitle>
                    <DialogDescription>{t("menus_preview_desc")}</DialogDescription>
                  </DialogHeader>
                  {previewMenu && (
                    <div className="space-y-6">
                      <div className="text-center border-b pb-4">
                        <h2 className="text-2xl font-bold text-foreground mb-2">{previewMenu.name}</h2>
                        <div className="flex items-center justify-center gap-3 text-muted-foreground flex-wrap">
                          {previewMenu.menuType && <Badge variant="outline">{getMenuTypeLabel(previewMenu.menuType, language)}</Badge>}
                          {formatServiceDate(previewMenu.serviceDate) && (
                            <span className="flex items-center gap-1.5 text-sm">
                              <Calendar className="h-3.5 w-3.5" />
                              {formatServiceDate(previewMenu.serviceDate)}
                            </span>
                          )}
                          <span className="text-sm">
                            {t("menus_preview_created_on")}{" "}
                            {formatDate(previewMenu.createdAt)}
                          </span>
                        </div>
                      </div>

                      {previewMenu.steps.map((step) => {
                        const stepItems = previewMenu.items.filter((item) => item.stepId === step.id && item.enabled)
                        if (stepItems.length === 0) return null

                        return (
                          <div key={step.id} className="space-y-3">
                            <h3 className="text-xl font-bold text-foreground border-b border-border pb-2">
                              {getRecipeStepLabel(step.name, language)}
                            </h3>
                            <div className="grid gap-3">
                              {stepItems.map((item) => {
                                const recipe = recipes.find((r) => r.id === item.recipeId)
                                const price = item.priceOverride ?? getRecipePrice(item.recipeId)
                                return (
                                  <div
                                    key={item.id}
                                    className="flex justify-between items-start p-3 bg-muted/20 rounded-lg"
                                  >
                                    <div className="flex-1">
                                      <h4 className="font-semibold text-foreground">
                                        {item.label || recipe?.name}
                                      </h4>
                                      {item.priceOverride !== null && item.priceOverride !== undefined && (
                                        <Badge variant="outline" className="mt-2 text-xs">
                                          {t("menus_preview_custom_price_badge")}
                                        </Badge>
                                      )}
                                    </div>
                                    <div className="text-right ml-4">
                                      <span className="text-lg font-bold text-foreground">{formatCurrency(price)}</span>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                  <DialogFooter className="sm:flex-wrap sm:gap-y-2">
                    <Button variant="outline" onClick={() => setShowPreview(false)}>
                      {t("menus_preview_close")}
                    </Button>
                    {previewMenu && (
                      <Button variant="outline" disabled={canExportMenuPDF !== true} className="whitespace-normal h-auto min-h-11" onClick={() => {
                        setShowPreview(false)
                        setPdfAsk(previewMenu)
                      }}>
                        {canExportMenuPDF === false ? <Lock className="mr-2 h-4 w-4" aria-hidden /> : <FileDown className="mr-2 h-4 w-4" aria-hidden />}
                        {t("panel_export_pdf")}{canExportMenuPDF === false && " · " + t("service_card_no_permission")}
                      </Button>
                    )}
                    {previewMenu && (
                      <Button variant="outline" disabled={canExportMenuPDF !== true} className="whitespace-normal h-auto min-h-11" onClick={() => { setShowPreview(false); setServiceAsk(previewMenu) }}>
                        {canExportMenuPDF === false ? <Lock className="h-4 w-4" aria-hidden /> : <ClipboardList className="h-4 w-4" aria-hidden />}
                        {t("service_card_title")}{canExportMenuPDF === false && " · " + t("service_card_no_permission")}
                      </Button>
                    )}
                    {previewMenu && (
                      <Button
                        onClick={() => {
                          setShowPreview(false)
                          handleEditMenu(previewMenu)
                        }}
                      >
                        {t("menus_preview_edit_menu")}
                      </Button>
                    )}
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              {serviceAsk && userId && <ServiceCardDialog key={serviceAsk.id} userId={userId} businessId={scopeBusiness} entry="menus" initialMenu={serviceAsk} recipes={recipes} onClose={() => setServiceAsk(null)} />}
              {pdfAsk && (
                <MenuPdfExportDialog
                  key={pdfAsk.id}
                  menuName={pdfAsk.name}
                  canExport={canExportMenuPDF === true}
                  canExportInternal={canExportAdminMenuPDF === true && seeCosts}
                  onClose={() => setPdfAsk(null)}
                  onExport={(type, labelMode) => handleExportMenuPDF(pdfAsk, type, labelMode)}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </AuthGuard>
  )
}
