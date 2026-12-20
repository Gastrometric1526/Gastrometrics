"use client"

import { orderSuppliers } from "@/lib/purchase-order-split"
import type React from "react"
import { getPackageContent } from "@/lib/beverage"
import { useState, useEffect, useMemo } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DateField } from "@/components/ui/date-field"
import { useFormDraft } from "@/hooks/use-form-draft"
import { DraftRestoredNotice } from "@/components/draft-restored-notice"
import { toIsoDate } from "@/lib/date-format"
import { NumericInput } from "@/components/ui/numeric-input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Trash2, Plus, Package } from "lucide-react"
import { formatCurrency } from "@/lib/currency"
import { useLanguage } from "@/contexts/language-context"
import { distinguishLabel, repeatedNames } from "@/lib/ingredient-match"
import { packageOf, presentationText } from "@/lib/presentation-label"
import { getCategoryLabel, getPresentationLabel, getUnitLabel, getUnitLabelFor, matchUnitLabel } from "@/lib/ingredient-labels"

export interface PurchaseOrderFormItem {
  id: string
  ingredientId: string
  ingredientName: string
  quantity: number
  unit: string
  unitPrice: number
  totalPrice: number
  supplier?: string
  category?: string
  // Presentación de compra (Saco, Caja, Botella...) — la orden debe pedirse así, no en
  // la unidad base de la receta. presentationQuantity es null cuando el ingrediente
  // todavía no tiene presentación configurada en su ficha; en ese caso se puede fijar
  // aquí mismo y se guarda de vuelta en la base de datos de ingredientes al enviar la
  // orden (ver handlePresentationChange más abajo y handleFormSubmit en purchase-order-page.tsx).
  presentation?: string | null
  presentationQuantity?: number | null
}

export interface PurchaseOrderFormData {
  id?: string
  orderNumber: string
  supplier: string
  orderDate: string
  expectedDeliveryDate: string
  status: "pending" | "approved" | "ordered" | "received" | "cancelled"
  items: PurchaseOrderFormItem[]
  subtotal: number
  tax: number
  total: number
  notes?: string
}

// BUG CORREGIDO: el formulario nunca volvía a este estado en blanco al pasar de
// editar/duplicar una orden a crear una nueva (o al cancelar y volver a abrir "Nueva
// Orden") — el useEffect de abajo solo actuaba cuando initialData tenía algo, así que
// sin esto el formulario seguía mostrando (y podía llegar a guardar) los items de la
// orden anterior, con el usuario creyendo que estaba armando una orden nueva y vacía.
function createEmptyPurchaseOrderFormData(): PurchaseOrderFormData {
  return {
    orderNumber: `PO-${Date.now()}`,
    supplier: "",
    orderDate: toIsoDate(new Date()), // día local (antes UTC: de noche salía el día siguiente)
    expectedDeliveryDate: "",
    status: "pending",
    items: [],
    subtotal: 0,
    tax: 0,
    total: 0,
    notes: "",
  }
}

interface PurchaseOrderFormProps {
  onSubmit: (data: PurchaseOrderFormData) => void
  /** Crear una orden por proveedor, en lote (docs/264). Solo al crear, no al editar. */
  onSubmitSplit?: (data: PurchaseOrderFormData) => void
  onCancel: () => void
  initialData?: PurchaseOrderFormData | null
  availableIngredients?: any[]
  // Se llama de inmediato (no solo al enviar la orden) cuando el usuario fija la
  // presentación de un ingrediente que todavía no la tenía, para que quede guardada en
  // la base de datos de ingredientes aunque la orden no se termine de crear.
  onPresentationChange?: (ingredientId: string, presentation: string) => void
  // La orden generada desde un menú (ver ?fromMenu= en purchase-order-page.tsx) ya trae
  // cada ingrediente con su propio proveedor real (mostrado por ítem, más abajo) — pedir
  // un único proveedor para TODA la orden no aplica ahí, el proveedor varía por
  // ingrediente. Oculta el campo y lo saca de la validación del formulario (al no estar
  // montado, el atributo required del input ya no bloquea el envío).
  hideSupplierField?: boolean
  /** Negocio de la orden, para el borrador automático (docs/171). */
  draftBusinessId?: string | null
}

// Borrador de orden NUEVA (docs/171): vale la pena si ya tiene proveedor, productos o notas.
type PurchaseOrderDraft = { formData: PurchaseOrderFormData; taxPercent: number }
function isPurchaseOrderDraftMeaningful(d: PurchaseOrderDraft): boolean {
  return d.formData.items.length > 0 || d.formData.supplier.trim() !== "" || (d.formData.notes || "").trim() !== ""
}

const validUnits = ["g", "kg", "ml", "L", "oz", "fl oz", "unidad", "docena"]
const validPresentations = [
  "Lata",
  "Botella",
  "Frasco",
  "Caja",
  "Bolsa",
  "Bote",
  "Paquete",
  "Envase plástico",
  "Saco",
  "Tarrina",
  "Tetra Pak",
  "Ampolla",
  "Sobre",
  "Granel",
]

// BUG CORREGIDO: colores fijos sin variante dark:, a diferencia de los badges de
// estado en history-view.tsx (que usan variant="outline"/"secondary"y sí se adaptan).
const orderStatusDefs = [
  {
    value: "pending",
    labelKey: "pof_status_pending",
    color: "bg-yellow-100 text-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-300",
  },
  { value: "approved", labelKey: "pof_status_approved", color: "bg-info-soft text-info" },
  {
    value: "ordered",
    labelKey: "pof_status_ordered",
    color: "bg-primary-soft text-primary",
  },
  { value: "received", labelKey: "pof_status_received", color: "bg-success-soft text-success" },
  { value: "cancelled", labelKey: "pof_status_cancelled", color: "bg-danger-soft text-destructive" },
] as const

export function PurchaseOrderForm({
  onSubmit,
  onSubmitSplit,
  onCancel,
  initialData,
  availableIngredients = [],
  onPresentationChange,
  hideSupplierField = false,
  draftBusinessId,
}: PurchaseOrderFormProps) {
  const { t, language } = useLanguage()
  const orderStatuses = orderStatusDefs.map((s) => ({ ...s, label: t(s.labelKey) }))
  const repeatedIngredientNames = useMemo(() => repeatedNames(availableIngredients), [availableIngredients])

  const [formData, setFormData] = useState<PurchaseOrderFormData>(createEmptyPurchaseOrderFormData)

  const [newItem, setNewItem] = useState<Partial<PurchaseOrderFormItem>>({
    ingredientId: "",
    ingredientName: "",
    quantity: 1,
    unit: "kg",
    unitPrice: 0,
    totalPrice: 0,
  })

  // BUG CORREGIDO: aqui se sumaba un 15% de impuesto fijo, incondicional y sin
  // ningun control en la UI para cambiarlo o quitarlo — contradice la regla del
  // proyecto (CLAUDE.md):"ISV/impuesto: 0 por defecto, opcional, sin logica de
  // pais especifica". Ademas pisaba en silencio el tax:0 que ya armaban
  // correctamente handleAutoSuggestOrder y la generacion desde menu en
  // purchase-order-page.tsx. Ahora es 0 por defecto y editable (mismo patron que
  // el campo ISV opcional de Ficha Tecnica).
  const [taxPercent, setTaxPercent] = useState<number>(0)

  useEffect(() => {
    if (initialData) {
      setFormData(initialData)
      setTaxPercent(initialData.subtotal > 0 ? (initialData.tax / initialData.subtotal) * 100 : 0)
    } else {
      setFormData(createEmptyPurchaseOrderFormData())
      setTaxPercent(0)
    }
  }, [initialData])

  // Borrador automático (docs/171): solo una orden nueva en blanco (no al editar ni cuando
  // viene armada desde un menú o una receta). Dura 3 días desde el último cambio.
  const draftValue = useMemo<PurchaseOrderDraft>(() => ({ formData, taxPercent }), [formData, taxPercent])
  const orderDraft = useFormDraft<PurchaseOrderDraft>({
    kind: "purchaseOrder",
    businessId: draftBusinessId,
    active: !initialData,
    value: draftValue,
    isMeaningful: isPurchaseOrderDraftMeaningful,
    onRestore: (d) => {
      setFormData(d.formData)
      setTaxPercent(d.taxPercent || 0)
    },
  })

  // Calcular totales cuando cambien los items o el % de impuesto
  useEffect(() => {
    const subtotal = formData.items.reduce((sum, item) => sum + item.totalPrice, 0)
    const tax = subtotal * (taxPercent / 100)
    const total = subtotal + tax

    setFormData((prev) => ({
      ...prev,
      subtotal,
      tax,
      total,
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.items, taxPercent])

  const handleInputChange = (field: keyof PurchaseOrderFormData, value: any) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }))
  }

  const handleNewItemChange = (field: keyof PurchaseOrderFormItem, value: any) => {
    setNewItem((prev) => {
      const updated = { ...prev, [field]: value }

      // Calcular precio total cuando cambien cantidad o precio unitario
      if (field === "quantity" || field === "unitPrice") {
        const quantity = field === "quantity" ? value : prev.quantity || 0
        const unitPrice = field === "unitPrice" ? value : prev.unitPrice || 0
        updated.totalPrice = quantity * unitPrice
      }

      return updated
    })
  }

  const handleIngredientSelect = (ingredientId: string) => {
    const ingredient = availableIngredients.find((ing) => ing.id === ingredientId)
    if (ingredient) {
      const content = getPackageContent(ingredient)
      const unitPrice = content > 0 && (ingredient.pricing?.purchasePrice || 0) > 0 ? ingredient.pricing.purchasePrice / content : ingredient.pricing?.pricePerUnit || 0
      setNewItem((prev) => ({
        ...prev,
        ingredientId,
        ingredientName: ingredient.name,
        unit: ingredient.unit || "kg",
        // Precio de compra por unidad (envase ÷ contenido físico), sin la merma: en una orden
        // se compra la cantidad física (docs/187).
        unitPrice,
        supplier: ingredient.supplier,
        totalPrice: (prev.quantity || 1) * unitPrice,
      }))
    }
  }

  const addItem = () => {
    if (!newItem.ingredientId || !newItem.ingredientName || !newItem.quantity || !newItem.unitPrice) {
      return
    }

    const item: PurchaseOrderFormItem = {
      id: Date.now().toString(),
      ingredientId: newItem.ingredientId!,
      ingredientName: newItem.ingredientName!,
      quantity: newItem.quantity!,
      unit: newItem.unit || "kg",
      unitPrice: newItem.unitPrice!,
      totalPrice: newItem.totalPrice || 0,
      supplier: newItem.supplier,
    }

    setFormData((prev) => ({
      ...prev,
      items: [...prev.items, item],
    }))

    // Reset new item form
    setNewItem({
      ingredientId: "",
      ingredientName: "",
      quantity: 1,
      unit: "kg",
      unitPrice: 0,
      totalPrice: 0,
    })
  }

  // Fija la presentación de un ítem que todavía no la tenía (o la cambia). Recalcula
  // presentationQuantity con el contenido neto de la ficha del ingrediente, igual que
  // lib/utils/presentation-quantity.ts, y avisa al padre para que quede guardada en la
  // base de datos de ingredientes, no solo en esta orden.
  const handleItemPresentationChange = (itemId: string, presentation: string) => {
    setFormData((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item.id !== itemId) return item
        const ingredient = availableIngredients.find((ing) => ing.id === item.ingredientId)
        // Contenido FÍSICO del envase (docs/187, docs/323): con merma, pricing.netContent es lo aprovechable.
        const netContent = ingredient?.originalNetContent || ingredient?.pricing?.netContent
        const presentationQuantity =
          netContent && netContent > 0 ? Math.ceil(item.quantity / netContent) : (item.presentationQuantity ?? null)
        return { ...item, presentation, presentationQuantity }
      }),
    }))
    const item = formData.items.find((i) => i.id === itemId)
    if (item?.ingredientId) {
      onPresentationChange?.(item.ingredientId, presentation)
    }
  }

  const removeItem = (itemId: string) => {
    setFormData((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== itemId),
    }))
  }

  const splitCount = orderSuppliers(formData).length

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!initialData) orderDraft.clear()
    onSubmit(formData)
  }

  const getStatusBadge = (status: string) => {
    const statusConfig = orderStatuses.find((s) => s.value === status)
    return statusConfig ? <Badge className={statusConfig.color}>{statusConfig.label}</Badge> : null
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl mx-auto">
      {/* Header Information */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {initialData?.id ? t("pof_title_edit") : t("pof_title_new")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!initialData && (
            <DraftRestoredNotice
              kind="purchaseOrder"
              restoredAt={orderDraft.restoredAt}
              onDiscard={() => {
                orderDraft.discard()
                setFormData(createEmptyPurchaseOrderFormData())
                setTaxPercent(0)
              }}
              onDismiss={orderDraft.dismissNotice}
            />
          )}
          <div className={`grid grid-cols-1 gap-4 ${hideSupplierField ? "md:grid-cols-2" : "md:grid-cols-3"}`}>
            <div className="space-y-2">
              <Label htmlFor="orderNumber">{t("pof_order_number_label")}</Label>
              <Input
                id="orderNumber"
                value={formData.orderNumber}
                onChange={(e) => handleInputChange("orderNumber", e.target.value)}
                required
              />
            </div>
            {!hideSupplierField && (
              <div className="space-y-2">
                <Label htmlFor="supplier">{t("pof_supplier_label")}</Label>
                <Input
                  id="supplier"
                  value={formData.supplier}
                  onChange={(e) => handleInputChange("supplier", e.target.value)}
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="status">{t("pof_status_label")}</Label>
              <Select value={formData.status} onValueChange={(value) => handleInputChange("status", value)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {orderStatuses.map((status) => (
                    <SelectItem key={status.value} value={status.value}>
                      {status.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="orderDate">{t("pof_order_date_label")}</Label>
              <DateField
                id="orderDate"
                value={formData.orderDate}
                onChange={(v) => handleInputChange("orderDate", v)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="expectedDeliveryDate">{t("pof_expected_delivery_label")}</Label>
              <DateField
                id="expectedDeliveryDate"
                value={formData.expectedDeliveryDate}
                onChange={(v) => handleInputChange("expectedDeliveryDate", v)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Add New Item */}
      <Card>
        <CardHeader>
          <CardTitle>{t("pof_add_ingredient_title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(9.5rem,1.4fr)_minmax(0,1fr)_auto]">
            <div className="space-y-2">
              <Label>{t("pof_ingredient_label")}</Label>
              <Select value={newItem.ingredientId || ""} onValueChange={handleIngredientSelect}>
                <SelectTrigger>
                  <SelectValue placeholder={t("pof_ingredient_placeholder")} />
                </SelectTrigger>
                <SelectContent>
                  {availableIngredients.map((ingredient) => (
                    <SelectItem key={ingredient.id} value={ingredient.id}>
                      {[ingredient.name, getCategoryLabel(ingredient.category, language), distinguishLabel(ingredient, repeatedIngredientNames)].filter(Boolean).join(" · ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("pof_quantity_label")}</Label>
              {/* BUG REAL corregido en la misma sesión que app/ingredientes/page.tsx: min="0.01" en
                  un <input type="number"> nativo no bloquea escribir un negativo con el teclado —
                  solo afecta las flechitas del spinner y la validación de <form>. NumericInput sí
                  bloquea el guion al teclear (ver components/ui/numeric-input.tsx). */}
              <NumericInput min={0.01} decimalPlaces={2} value={newItem.quantity || 0} onChange={(value) => handleNewItemChange("quantity", value)} />
            </div>
            <div className="space-y-2">
              <Label>{t("pof_unit_label")}</Label>
              <Select value={newItem.unit || ""} onValueChange={(value) => handleNewItemChange("unit", value)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {validUnits.map((unit) => {
                    const canonicalUnit = matchUnitLabel(unit)
                    const unitLabel = canonicalUnit ? getUnitLabel(canonicalUnit, language) : unit
                    return (
                      <SelectItem key={unit} value={unit}>
                        {unitLabel}
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("pof_unit_price_label")}</Label>
              <NumericInput min={0} decimalPlaces={4} value={newItem.unitPrice || 0} onChange={(value) => handleNewItemChange("unitPrice", value)} />
            </div>
            <Button
              type="button"
              onClick={addItem}
              disabled={!newItem.ingredientId || !newItem.quantity || !newItem.unitPrice}
              className="h-10"
            >
              <Plus className="h-4 w-4 mr-2" />
              {t("pof_add_button")}
            </Button>
          </div>

          {/* Ingrediente sin precio en la base (docs/190): el botón queda deshabilitado y antes no decía por qué. */}
          {newItem.ingredientId && !newItem.unitPrice && (
            <p className="mt-2 text-xs text-muted-foreground">{t("pof_price_needed_hint")}</p>
          )}

          {(newItem.totalPrice ?? 0) > 0 && (
            <div className="mt-4 p-3 bg-muted rounded-lg">
              <p className="text-sm">
                {t("pof_item_total_prefix")}{" "}
                <span className="font-semibold">{formatCurrency(newItem.totalPrice ?? 0)}</span>
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Items List */}
      <Card>
        <CardHeader>
          <CardTitle>
            {t("pof_items_title")} ({formData.items.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {formData.items.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Package className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>{t("pof_no_items")}</p>
              <p className="text-sm">{t("pof_no_items_hint")}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {formData.items.map((item, index) => (
                <div key={item.id} className="flex items-center justify-between p-4 border rounded-lg gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-4">
                      <span className="text-sm text-muted-foreground shrink-0">#{index + 1}</span>
                      <div className="min-w-0">
                        <p className="font-medium truncate">{item.ingredientName}</p>
                        {item.presentation && item.presentationQuantity ? (
                          <p className="text-sm text-muted-foreground">
                            {presentationText(item.presentationQuantity, item.presentation, packageOf(item, availableIngredients), language)} ({item.quantity}{" "}
                            {getUnitLabel(item.unit, language)}) ×{""}
                            {formatCurrency(item.unitPrice)}
                          </p>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            {item.quantity} {getUnitLabelFor(item.unit, language, item.quantity)} × {formatCurrency(item.unitPrice)}
                          </p>
                        )}
                        {hideSupplierField && item.category ? (
                          <p className="text-xs text-muted-foreground">{getCategoryLabel(item.category, language)}</p>
                        ) : (
                          item.supplier && (
                            <p className="text-xs text-muted-foreground">
                              {t("pof_supplier_prefix")} {item.supplier}
                            </p>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {!item.presentation && (
                      <div className="w-36">
                        <Select value="" onValueChange={(value) => handleItemPresentationChange(item.id, value)}>
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder={t("pof_presentation_placeholder")} />
                          </SelectTrigger>
                          <SelectContent>
                            {validPresentations.map((p) => (
                              <SelectItem key={p} value={p}>
                                {getPresentationLabel(p, language)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    <div className="text-right">
                      <p className="font-semibold whitespace-nowrap">{formatCurrency(item.totalPrice)}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeItem(item.id)}
                      className="text-destructive hover:text-destructive hover:bg-danger-soft"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Totals */}
      {formData.items.length > 0 && (
        <Card>
          <CardContent className="pt-6">
            <div className="space-y-2">
              <div className="flex justify-between">
                <span>{t("pof_subtotal_label")}</span>
                <span>{formatCurrency(formData.subtotal)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span>{t("pof_tax_label")}</span>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={0.01}
                    value={taxPercent}
                    onChange={(e) => setTaxPercent(Number.parseFloat(e.target.value) || 0)}
                    className="h-7 w-16 text-right"
                  />
                  <span className="text-muted-foreground">%</span>
                </div>
                <span>{formatCurrency(formData.tax)}</span>
              </div>
              <div className="flex justify-between text-lg font-semibold border-t pt-2">
                <span>{t("pof_total_label")}</span>
                <span>{formatCurrency(formData.total)}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Notes */}
      <Card>
        <CardHeader>
          <CardTitle>{t("pof_notes_title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Label htmlFor="order-notes" className="sr-only">
            {t("pof_notes_title")}
          </Label>
          <Textarea
            id="order-notes"
            value={formData.notes || ""}
            onChange={(e) => handleInputChange("notes", e.target.value)}
            placeholder={t("pof_notes_placeholder")}
            rows={3}
          />
        </CardContent>
      </Card>

      {/* Actions */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end sm:gap-4">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("pof_cancel_button")}
        </Button>
        {!initialData?.id && onSubmitSplit && splitCount > 1 && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              orderDraft.clear()
              onSubmitSplit(formData)
            }}
          >
            {t("pof_split_button").replace("{count}", String(splitCount))}
          </Button>
        )}
        <Button type="submit" disabled={formData.items.length === 0} className="min-w-[120px]">
          {initialData?.id ? t("pof_update_button") : t("pof_create_button")}
        </Button>
      </div>
    </form>
  )
}
