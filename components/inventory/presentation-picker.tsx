"use client"

/**
 * Presentación desde Inventario (pedido del dueño, docs/426): si un producto no tiene presentación,
 * se elige aquí con la misma lista de Ingredientes y se guarda en los dos lados: el ingrediente
 * (misma id, docs/190) y el producto del inventario. Como en Ingredientes, una vez elegida se
 * cambia desde la edición del ingrediente.
 */

import { useState } from "react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useLanguage } from "@/contexts/language-context"
import { getPresentationLabel } from "@/lib/ingredient-labels"
import { getIngredientById, updateIngredient } from "@/lib/storage/ingredients"
import { getInventory, saveInventory } from "@/lib/storage/inventory"
import { useToast } from "@/hooks/use-toast"
import { presentations, type Presentation } from "@/types/ingredient"
import type { InventoryItem } from "@/types/inventory"
import { cn } from "@/lib/utils"

/** Guarda la presentación en el ingrediente y en el producto del inventario. */
export async function assignPresentation(
  item: InventoryItem,
  presentation: Presentation,
  businessId?: string | null,
): Promise<InventoryItem> {
  if (getIngredientById(item.id, businessId)) {
    const saved = await updateIngredient(item.id, { presentation }, businessId)
    if (!saved) throw new Error("ingredient")
  }
  const updated: InventoryItem = { ...item, presentation }
  await saveInventory(
    getInventory(businessId).map((i) => (i.id === item.id ? { ...i, presentation } : i)),
    businessId,
  )
  return updated
}

export function PresentationPicker({
  item,
  businessId,
  onSaved,
  className,
}: {
  item: InventoryItem
  businessId?: string | null
  onSaved: (updated: InventoryItem) => void
  className?: string
}) {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const [saving, setSaving] = useState(false)

  return (
    <Select
      value=""
      disabled={saving}
      onValueChange={async (value) => {
        setSaving(true)
        try {
          const updated = await assignPresentation(item, value as Presentation, businessId)
          onSaved(updated)
          toast({
            title: t("inventario_toast_presentation_updated_title"),
            description: t("inventario_presentation_saved_desc").replace("{name}", item.name),
          })
        } catch {
          toast({ title: t("inventario_presentation_save_error"), variant: "destructive" })
        } finally {
          setSaving(false)
        }
      }}
    >
      <SelectTrigger
        className={cn("h-9 min-w-[140px] whitespace-nowrap", className)}
        aria-label={t("inventario_table_presentation")}
        data-testid="inventory-presentation-picker"
      >
        <SelectValue placeholder={t("inventario_presentation_pick")} />
      </SelectTrigger>
      <SelectContent>
        {presentations.map((p) => (
          <SelectItem key={p} value={p}>
            {getPresentationLabel(p, language)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
