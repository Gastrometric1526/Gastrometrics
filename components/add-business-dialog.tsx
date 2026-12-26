"use client"

import { useState } from "react"
import { BusinessWelcomeDialog } from "@/components/business/business-welcome"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import {
  Calculator,
  Percent,
  Lock,
  ArrowRight,
  Lightbulb,
} from "lucide-react"
import type { Business, PricingMethod } from "@/types/business"
import { DEFAULT_PRICING_METHOD, DEFAULT_TARGET_FOOD_COST_PERCENT } from "@/types/business"
import { cn } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { getMaxBusinesses, getCurrentPlan, useCurrentPlanSlug } from "@/lib/plan-access"
import { getCurrentCurrencyOption } from "@/lib/currency"
import { useAllBusinesses, addBusiness } from "@/lib/storage/businesses"
import { useAuth } from "@/contexts/auth-context"
import Link from "next/link"
import { useLanguage } from "@/contexts/language-context"
import { compressLogoToDataUrl } from "@/lib/utils/logo-compress"
import { Image as ImageIcon, X } from "lucide-react"

interface AddBusinessDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onBusinessAdded: (business: Business) => void
}

const TOTAL_STEPS = 3

export function AddBusinessDialog({ open, onOpenChange, onBusinessAdded }: AddBusinessDialogProps) {
  const [step, setStep] = useState(1)
  // Bienvenida del negocio recién creado (docs/284): explica que empieza vacío y ofrece
  // traer lo del dashboard principal. Vive fuera del Dialog del formulario para seguir
  // abierta aunque quien usa este componente lo cierre al crear el negocio.
  const [welcomeBusiness, setWelcomeBusiness] = useState<Business | null>(null)
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    type: "",
    rent: "",
    utilities: "",
    operationalCosts: "",
    marketing: "",
    laborCosts: "",
    otherExpenses: "",
  })
  const [pricingMethod, setPricingMethod] = useState<PricingMethod>(DEFAULT_PRICING_METHOD)
  const [targetFoodCostPercent, setTargetFoodCostPercent] = useState(DEFAULT_TARGET_FOOD_COST_PERCENT)
  // Pedido explícito del dueño del proyecto: "lo de agregar logo de negocio... puede
  // estar en el cuestionario al crear un negocio" — antes solo se podía agregar
  // DESPUÉS, desde el menú de /business/[id] (ver ese archivo, openLogoDialog). Mismo
  // helper de compresión (lib/utils/logo-compress.ts) y mismas claves de traducción
  // que ese diálogo, para que sea una sola conversación de "logo" en toda la app.
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [isCompressingLogo, setIsCompressingLogo] = useState(false)
  const [loading, setLoading] = useState(false)
  const { toast } = useToast()
  const { t } = useLanguage()

  // Limite de negocios por plan (ver docs, tabla de precios confirmada por el dueño
  // del proyecto): se revisa al abrir el dialogo, no en cada tecla, para no leer
  // localStorage de mas.
  const { user } = useAuth()
  useCurrentPlanSlug() // React to a plan change even while the dialog is open.
  const businesses = useAllBusinesses(open)
  const existingBusinessCount = businesses.filter(b => b.ownerId === user?.id).length
  const maxBusinesses = getMaxBusinesses()
  const currentPlan = getCurrentPlan()
  const limitReached = open && existingBusinessCount >= maxBusinesses
  // BUG CORREGIDO: estos campos mostraban "$" fijo sin importar la moneda elegida en
  // Configuración — el resto de la app (formatCurrency) sí respeta esa elección.
  const currencySymbol = open ? getCurrentCurrencyOption().symbol : "$"

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const handleLogoFileChange = async (file: File | undefined) => {
    if (!file) return
    setIsCompressingLogo(true)
    try {
      const dataUrl = await compressLogoToDataUrl(file)
      setLogoPreview(dataUrl)
    } catch (error) {
      console.error("Error compressing logo:", error)
      toast({
        title: t("business_toast_logo_process_error_title"),
        description: t("business_toast_logo_process_error_desc"),
        variant: "destructive",
      })
    } finally {
      setIsCompressingLogo(false)
    }
  }

  const handleNext = () => {
    if (step === 1) {
      if (!formData.name.trim()) {
        toast({
          title: t("addbiz_toast_error_title"),
          description: t("addbiz_toast_name_required_desc"),
          variant: "destructive",
        })
        return
      }
      setStep(2)
    } else if (step === 2) {
      setStep(3)
    }
  }

  const handleBack = () => {
    if (step > 1) {
      setStep(step - 1)
    }
  }

  const handleSubmit = async () => {
    if (limitReached || loading) return
    setLoading(true)

    try {
      const hasFinancialData = !!(
        formData.rent ||
        formData.utilities ||
        formData.operationalCosts ||
        formData.marketing ||
        formData.laborCosts ||
        formData.otherExpenses
      )

      // BUG CORREGIDO: los inputs son type="number" con min="0", pero eso no bloquea
      // escribir un negativo a mano — sin este guard, un gasto negativo se colaba en
      // cada cálculo de food cost/margen que suma business.expenses.
      const expenses = {
        rent: Math.max(0, Number(formData.rent) || 0),
        utilities: Math.max(0, Number(formData.utilities) || 0),
        operationalCosts: Math.max(0, Number(formData.operationalCosts) || 0),
        marketing: Math.max(0, Number(formData.marketing) || 0),
        laborCosts: Math.max(0, Number(formData.laborCosts) || 0),
        otherExpenses: Math.max(0, Number(formData.otherExpenses) || 0),
      }

      const newBusiness: Business = {
        id: `business_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name: formData.name.trim(),
        description: formData.description.trim() || undefined,
        type: formData.type || "Restaurante",
        createdAt: new Date().toISOString(),
        hasFinancialData,
        expenses: hasFinancialData ? expenses : undefined,
        hasCustomizedCosts: hasFinancialData,
        netProfitPercentage: 35, // Default value instead of user input
        isActive: true,
        pricingMethod,
        targetFoodCostPercent: pricingMethod === "food_cost" ? targetFoodCostPercent : undefined,
        logo: logoPreview || undefined,
      }

      const created = await addBusiness(newBusiness)

      onBusinessAdded(created)

      // Reset form and close
      setFormData({
        name: "",
        description: "",
        type: "",
        rent: "",
        utilities: "",
        operationalCosts: "",
        marketing: "",
        laborCosts: "",
        otherExpenses: "",
      })
      setPricingMethod(DEFAULT_PRICING_METHOD)
      setTargetFoodCostPercent(DEFAULT_TARGET_FOOD_COST_PERCENT)
      setLogoPreview(null)
      setStep(1)
      onOpenChange(false)
      // En vez del aviso corto, la bienvenida con «Traer de mi espacio principal» (docs/284).
      setWelcomeBusiness(created)
    } catch (error) {
      console.error("Error creating business:", error)
      toast({
        title: t("addbiz_toast_error_title"),
        description: t((error as { message?: string })?.message === "gm_business_creation_plan_required" ? "addbiz_paid_required_desc" : (error as { message?: string })?.message === "gm_business_creation_limit_reached" ? "addbiz_limit_refresh_desc" : "addbiz_toast_create_error_desc"),
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  // Los VALORES canónicos se mantienen en español (lo que se guarda en el negocio);
  // solo la etiqueta que ve el usuario se traduce, siguiendo el mismo patrón que
  // lib/classification-labels.ts y lib/ingredient-labels.ts.
  const businessTypes = [
    "Restaurante",
    "Cafetería",
    "Panadería",
    "Pastelería",
    "Food Truck",
    "Catering",
    "Bar",
    "Pizzería",
    "Comida Rápida",
    "Otro",
  ]

  const getBusinessTypeLabel = (type: string): string => {
    switch (type) {
      case "Restaurante":
        return t("addbiz_type_restaurante")
      case "Cafetería":
        return t("addbiz_type_cafeteria")
      case "Panadería":
        return t("addbiz_type_panaderia")
      case "Pastelería":
        return t("addbiz_type_pasteleria")
      case "Food Truck":
        return t("addbiz_type_food_truck")
      case "Catering":
        return t("addbiz_type_catering")
      case "Bar":
        return t("addbiz_type_bar")
      case "Pizzería":
        return t("addbiz_type_pizzeria")
      case "Comida Rápida":
        return t("addbiz_type_comida_rapida")
      case "Otro":
        return t("addbiz_type_otro")
      default:
        return type
    }
  }

  if (limitReached) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {t(maxBusinesses === 0 ? "addbiz_paid_required_title" : "addbiz_limit_reached_title")}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center text-center gap-4 py-4">
            <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
              <Lock className="h-6 w-6 text-primary" />
            </div>
            <p className="text-sm text-muted-foreground">
              {maxBusinesses === 0 ? t("addbiz_paid_required_desc") : <>
                {t("addbiz_limit_reached_plan_prefix")}{" "}
                <span className="font-semibold text-foreground">{currentPlan.name}</span>{" "}
                {t("addbiz_limit_reached_allows")
                  .replace("{max}", String(maxBusinesses))
                  .replace("{count}", String(existingBusinessCount))}
              </>}
            </p>
            <Link href="/planes">
              <Button className="gap-2">
                {t("addbiz_view_plans")}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  // Si se cierra el dialogo desde afuera (click fuera, Escape, la X) a medio llenar,
  // no debe reabrir la próxima vez a medio camino.
  const handleDialogOpenChange = (next: boolean) => {
    if (!next) {
      setStep(1)
      setLogoPreview(null)
    }
    onOpenChange(next)
  }

  return (
    <>
    <BusinessWelcomeDialog business={welcomeBusiness} onClose={() => setWelcomeBusiness(null)} />
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {t("addbiz_dialog_title")}
          </DialogTitle>
          <DialogDescription>
            {step === 1 && t("addbiz_step1_desc")}
            {step === 2 && t("addbiz_step2_desc")}
            {step === 3 && t("addbiz_step3_desc")}
          </DialogDescription>
        </DialogHeader>

        {/* Indicador de paso — mismo patrón que app/signup/page.tsx, antes ausente aquí
            aunque es el mismo tipo de flujo de varios pasos (ver feedback del dueño). */}
        <div className="space-y-1.5 shrink-0">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>
              {t("addbiz_step_indicator").replace("{step}", String(step)).replace("{total}", String(TOTAL_STEPS))}
            </span>
            <span>{Math.round((step / TOTAL_STEPS) * 100)}%</span>
          </div>
          <Progress value={(step / TOTAL_STEPS) * 100} className="h-1.5" />
        </div>

        <div className="flex-1 overflow-y-auto pr-2">
          {step === 1 && (
            <div className="space-y-4">
              {/* Pedido del dueño (docs/362): decirlo desde antes de crear, no solo después. */}
              <div data-testid="addbiz-bring-note" className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <p className="text-foreground">{t("addbiz_bring_note")}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="name">{t("addbiz_field_name_label")}</Label>
                <Input
                  id="name"
                  placeholder={t("addbiz_field_name_placeholder")}
                  value={formData.name}
                  onChange={(e) => handleInputChange("name", e.target.value)}
                  className="w-full"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">{t("addbiz_field_description_label")}</Label>
                <Textarea
                  id="description"
                  placeholder={t("addbiz_field_description_placeholder")}
                  value={formData.description}
                  onChange={(e) => handleInputChange("description", e.target.value)}
                  className="w-full min-h-[80px]"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="type">{t("addbiz_field_type_label")}</Label>
                <Select value={formData.type} onValueChange={(value) => handleInputChange("type", value)}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("addbiz_field_type_placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {businessTypes.map((type) => (
                      <SelectItem key={type} value={type}>
                        {getBusinessTypeLabel(type)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{t("business_logo_dialog_title")}</Label>
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-lg border border-border bg-muted/30 flex items-center justify-center overflow-hidden shrink-0">
                    {logoPreview ? (
                      <img src={logoPreview} alt={t("business_logo_preview_alt")} className="w-full h-full object-contain" />
                    ) : (
                      <ImageIcon className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                  <Label htmlFor="business-logo-input-wizard" className="flex-1">
                    <div className="cursor-pointer border border-input rounded-md px-3 py-2 text-sm text-center hover:bg-accent transition-colors">
                      {isCompressingLogo ? t("business_logo_processing_label") : t("business_logo_choose_button")}
                    </div>
                    <input
                      id="business-logo-input-wizard"
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={isCompressingLogo}
                      onChange={(e) => handleLogoFileChange(e.target.files?.[0])}
                    />
                  </Label>
                  {logoPreview && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setLogoPreview(null)}
                      title={t("business_logo_remove_title")}
                      className="shrink-0 text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <Card className="border border-border bg-card">
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg flex items-center gap-2">
                    {t("addbiz_expenses_card_title")}
                  </CardTitle>
                  <CardDescription>{t("addbiz_expenses_card_desc")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="rent">
                        {t("addbiz_field_rent_label")} ({currencySymbol})
                      </Label>
                      <Input
                        id="rent"
                        type="number"
                        step="0.01"
                        placeholder={t("addbiz_field_rent_placeholder")}
                        value={formData.rent}
                        onChange={(e) => handleInputChange("rent", e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="utilities">
                        {t("addbiz_field_utilities_label")} ({currencySymbol})
                      </Label>
                      <Input
                        id="utilities"
                        type="number"
                        step="0.01"
                        placeholder={t("addbiz_field_utilities_placeholder")}
                        value={formData.utilities}
                        onChange={(e) => handleInputChange("utilities", e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="operationalCosts">
                        {t("addbiz_field_operational_costs_label")} ({currencySymbol})
                      </Label>
                      <Input
                        id="operationalCosts"
                        type="number"
                        step="0.01"
                        placeholder={t("addbiz_field_operational_costs_placeholder")}
                        value={formData.operationalCosts}
                        onChange={(e) => handleInputChange("operationalCosts", e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="marketing">
                        {t("addbiz_field_marketing_label")} ({currencySymbol})
                      </Label>
                      <Input
                        id="marketing"
                        type="number"
                        step="0.01"
                        placeholder={t("addbiz_field_marketing_placeholder")}
                        value={formData.marketing}
                        onChange={(e) => handleInputChange("marketing", e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="laborCosts">
                        {t("addbiz_field_labor_costs_label")} ({currencySymbol})
                      </Label>
                      <Input
                        id="laborCosts"
                        type="number"
                        step="0.01"
                        placeholder={t("addbiz_field_labor_costs_placeholder")}
                        value={formData.laborCosts}
                        onChange={(e) => handleInputChange("laborCosts", e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="otherExpenses">
                        {t("addbiz_field_other_expenses_label")} ({currencySymbol})
                      </Label>
                      <Input
                        id="otherExpenses"
                        type="number"
                        step="0.01"
                        placeholder={t("addbiz_field_other_expenses_placeholder")}
                        value={formData.otherExpenses}
                        onChange={(e) => handleInputChange("otherExpenses", e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="mt-4 p-3 bg-primary/5 border border-primary/20 rounded-lg flex items-start gap-2">
                    <Lightbulb className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <p className="text-sm text-foreground">
                      <strong>{t("addbiz_tip_label")}</strong> {t("addbiz_tip_text")}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3">
                <button
                  type="button"
                  onClick={() => setPricingMethod("gastrometrics")}
                  className={cn(
                    "text-left rounded-lg border-2 p-4 transition-colors",
                    pricingMethod === "gastrometrics" ? "border-primary bg-primary/5" : "border-muted hover:bg-accent",
                  )}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Calculator className="h-5 w-5 text-primary" />
                    <span className="font-semibold">{t("addbiz_pricing_gastrometrics_title")}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">{t("addbiz_pricing_gastrometrics_desc")}</p>
                </button>

                <button
                  type="button"
                  onClick={() => setPricingMethod("food_cost")}
                  className={cn(
                    "text-left rounded-lg border-2 p-4 transition-colors",
                    pricingMethod === "food_cost" ? "border-primary bg-primary/5" : "border-muted hover:bg-accent",
                  )}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Percent className="h-5 w-5 text-primary" />
                    <span className="font-semibold">{t("addbiz_pricing_food_cost_title")}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">{t("addbiz_pricing_food_cost_desc")}</p>
                </button>
              </div>

              {pricingMethod === "food_cost" && (
                <div className="space-y-2">
                  <Label htmlFor="targetFoodCostPercent">{t("addbiz_field_target_food_cost_label")}</Label>
                  <Input
                    id="targetFoodCostPercent"
                    type="number"
                    step="0.1"
                    min={1}
                    max={99}
                    value={targetFoodCostPercent}
                    onChange={(e) => setTargetFoodCostPercent(Number(e.target.value) || DEFAULT_TARGET_FOOD_COST_PERCENT)}
                  />
                </div>
              )}

              <p className="text-xs text-muted-foreground">{t("addbiz_pricing_footnote")}</p>
            </div>
          )}
        </div>

        <DialogFooter className="border-t pt-4 shrink-0">
          {step > 1 && (
            <Button variant="outline" onClick={handleBack} className="w-full sm:w-auto">
              {t("mw_back_button")}
            </Button>
          )}

          {step < 3 ? (
            <Button onClick={handleNext} className="w-full sm:w-auto">
              {t("mw_next_button")}
            </Button>
          ) : (
            <Button onClick={handleSubmit} disabled={loading} className="w-full sm:w-auto">
              {loading ? t("addbiz_creating") : t("addbiz_create_button")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  )
}
