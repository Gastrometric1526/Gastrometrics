"use client"

/**
 * «Productos» en Ventas (docs/438): lo que se vende sin receta. Producto comprado (toma costo e
 * inventario de un ingrediente), servicio (costo opcional) y paquete (suma lo que lleva). Se
 * venden en el POS, el registro manual y las facturas. Tocar uno abre su panel.
 */

import { useMemo, useState } from "react"
import { Check, ChevronsUpDown, Pencil, Plus, Store, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NumericInput } from "@/components/ui/numeric-input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CalcHelp } from "@/components/calc-help"
import { useConfirmDialog } from "@/components/confirm-dialog"
import { ChannelPricesDialog } from "@/components/channel-prices-dialog"
import { DetailPanel, openOnActivate } from "@/components/detail-panel"
import { InfoHint } from "@/components/info-hint"
import { useCanSeeCosts } from "@/components/cost-gate"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { formatCurrency } from "@/lib/currency"
import { toIsoDate } from "@/lib/date-format"
import { distinguishLabel, repeatedNames } from "@/lib/ingredient-match"
import { getUnitLabel } from "@/lib/ingredient-labels"
import { productProblems, productRef, productUnitCost, withProducts, type ProductProblem } from "@/lib/products"
import { unitCostPercent, unitMarginPercent } from "@/lib/recipe-pricing"
import { deleteProduct, productsAvailable, saveProduct, useProducts } from "@/lib/storage/products"
import { useIngredients } from "@/lib/storage/ingredients"
import { useRecipes } from "@/lib/storage/recipes"
import { useTaxProfile } from "@/lib/storage/tax-profile"
import { newRecipeTax, percentAt } from "@/lib/tax"
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"
import type { Product, ProductContent, ProductKind } from "@/types/product"
import { cn } from "@/lib/utils"

const KINDS: ProductKind[] = ["purchased", "service", "package"]

/** Lista con buscador para elegir un ingrediente, una receta u otro producto. */
function SearchPicker({ value, options, placeholder, empty, label, onChange }: { value: string | null; options: { id: string; name: string }[]; placeholder: string; empty: string; label: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const chosen = options.find((o) => o.id === value)
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-expanded={open} aria-label={label} className="w-full justify-between font-normal">
          <span className={cn("truncate", !chosen && "text-muted-foreground")}>{chosen?.name ?? placeholder}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
        <Command>
          <CommandInput placeholder={placeholder} />
          <CommandList>
            <CommandEmpty>{empty}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.id}
                  value={`${o.name} ${o.id}`}
                  onSelect={() => {
                    onChange(o.id)
                    setOpen(false)
                  }}
                >
                  <Check className={cn("mr-2 h-4 w-4 shrink-0", o.id === value ? "opacity-100" : "opacity-0")} />
                  <span className="truncate">{o.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export function ProductsPanel({ businessId }: { businessId: string }) {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const [confirm, confirmDialog] = useConfirmDialog()
  const seeCosts = useCanSeeCosts()
  const products = useProducts(businessId)
  const ingredients = useIngredients(businessId)
  const recipes = useRecipes(businessId)
  const taxProfile = useTaxProfile(businessId)

  const [detail, setDetail] = useState<Product | null>(null)
  const [draft, setDraft] = useState<Product | null>(null)
  const [channelProduct, setChannelProduct] = useState<Product | null>(null)
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)

  const from = useMemo(() => ({ products, recipes, ingredients }), [products, recipes, ingredients])
  const sorted = useMemo(() => [...products].sort((a, b) => a.name.localeCompare(b.name)), [products])
  const costOf = (p: Product) => productUnitCost(p, { ...from, products: [...products.filter((x) => x.id !== p.id), p] })
  const kindLabel = (k: ProductKind) => t(`products_kind_${k}` as const)
  const costText = (cost: number | null) => (cost === null ? t("products_no_cost") : formatCurrency(cost))

  const ingredientOptions = useMemo(() => {
    const repeated = repeatedNames(ingredients)
    return ingredients
      .filter((i) => !i.recipeId && !i.recipeData?.originalRecipeId)
      .map((i) => {
        const extra = distinguishLabel(i, repeated)
        return { id: i.id, name: extra ? `${i.name} · ${extra}` : i.name }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [ingredients])
  const contentOptions = useMemo(
    () =>
      [
        ...recipes.filter((r) => !r.isSubRecipe && r.classification !== SUBRECIPE_CLASSIFICATION).map((r) => ({ id: `recipe:${r.id}`, name: r.name })),
        ...products.filter((p) => p.id !== draft?.id).map((p) => ({ id: `product:${p.id}`, name: p.name })),
      ].sort((a, b) => a.name.localeCompare(b.name)),
    [recipes, products, draft?.id],
  )

  const patch = (next: Partial<Product>) => setDraft((d) => (d ? { ...d, ...next } : d))
  const open = (product?: Product) => {
    const now = new Date().toISOString()
    setTried(false)
    setDraft(product ?? { id: crypto.randomUUID(), name: "", kind: "purchased", price: 0, createdAt: now, updatedAt: now, ...newRecipeTax(taxProfile, {}, toIsoDate(new Date())) })
  }
  const pickIngredient = (id: string) => {
    const i = ingredients.find((x) => x.id === id)
    // Lo normal es vender el envase entero: se propone su contenido.
    patch({ ingredientId: id, quantity: i?.pricing?.netContent || 1, ...(draft?.name.trim() ? {} : { name: i?.name ?? "" }) })
  }
  const contents = draft?.contents ?? []
  const setContent = (index: number, next: Partial<ProductContent>) => patch({ contents: contents.map((c, i) => (i === index ? { ...c, ...next } : c)) })

  const problems = draft ? productProblems(draft, [...products.filter((p) => p.id !== draft.id), draft]) : []
  const problem = (key: ProductProblem) => tried && problems.includes(key) && <p className="text-sm text-destructive">{t(`products_error_${key}` as const)}</p>
  const draftCost = draft ? costOf(draft) : null
  const ingredient = ingredients.find((i) => i.id === draft?.ingredientId)

  const save = async () => {
    if (!draft) return
    setTried(true)
    if (problems.length) return
    setSaving(true)
    const { ingredientId, quantity, cost, contents: inside, ...rest } = draft
    const category = taxProfile?.categories.find((c) => c.id === (draft.taxCategoryId ?? taxProfile.defaultCategoryId))
    try {
      await saveProduct(
        {
          ...rest,
          name: draft.name.trim(),
          // Solo lo de su tipo: cambiar de tipo no deja un costo viejo guardado.
          ...(draft.kind === "purchased" ? { ingredientId, quantity } : {}),
          ...(draft.kind === "service" ? { cost: cost && cost > 0 ? cost : null } : {}),
          ...(draft.kind === "package" ? { contents: (inside ?? []).filter((c) => c.refId && c.quantity > 0) } : {}),
          ...(draft.taxMode && category ? { isv: percentAt(category, toIsoDate(new Date())) } : {}),
          updatedAt: new Date().toISOString(),
        },
        businessId,
      )
      toast({ title: t("products_saved") })
      setDraft(null)
    } catch (error) {
      console.error("[products] No se pudo guardar:", error)
      toast({ title: t("products_save_error"), variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  const remove = async (product: Product) => {
    const used = products.some((p) => p.contents?.some((c) => c.refType === "product" && c.refId === product.id))
    const ok = await confirm(t(used ? "products_delete_used" : "products_delete_desc"), {
      title: t("products_delete_title").replace("{name}", product.name),
      confirmLabel: t("products_delete"),
    })
    if (!ok) return
    try {
      await deleteProduct(product.id, businessId)
    } catch {
      toast({ title: t("products_delete_error"), variant: "destructive" })
    }
  }

  const detailCost = detail ? costOf(detail) : null
  const detailRecipe = detail ? withProducts([], [detail], ingredients).find((r) => r.id === productRef(detail.id)) : undefined

  return (
    <>
      <Card data-tour="ventas-products">
        <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">
            {t("products_title")} <InfoHint about={t("products_title")}>{t("products_desc")}</InfoHint>
          </CardTitle>
          {productsAvailable() && (
            <Button onClick={() => open()} className="gap-2">
              <Plus className="h-4 w-4" />
              {t("products_new")}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {!productsAvailable() ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("products_unavailable")}</p>
          ) : sorted.length === 0 ? (
            <div className="space-y-1 py-8 text-center">
              <p className="font-medium">{t("products_empty_title")}</p>
              <p className="text-sm text-muted-foreground">{t("products_empty_desc")}</p>
            </div>
          ) : (
            <ul className="divide-y">
              {sorted.map((p) => (
                <li key={p.id} data-product-row className="flex cursor-pointer items-center justify-between gap-4 py-3 hover:bg-muted/50 sm:px-2" {...openOnActivate(() => setDetail(p))}>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {kindLabel(p.kind)}
                      {seeCosts && ` · ${costOf(p) === null ? t("products_no_cost") : `${t("products_cost")} ${costText(costOf(p))}`}`}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{formatCurrency(p.price)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {detail && (
        <DetailPanel
          open
          onOpenChange={(o) => !o && setDetail(null)}
          title={detail.name}
          badges={[{ label: kindLabel(detail.kind) }]}
          stats={[
            { label: t("products_price"), value: formatCurrency(detail.price) },
            ...(seeCosts ? [{ label: t("products_cost"), value: costText(detailCost) }] : []),
            ...(seeCosts && detailCost !== null && detailRecipe
              ? [
                  { label: t("ficha_tecnica_food_cost_percent_label"), value: `${unitCostPercent(detailRecipe, detail.price, detailCost).toFixed(1)} %` },
                  { label: t("ficha_tecnica_field_contribution_margin"), value: `${unitMarginPercent(detailRecipe, detail.price, detailCost).toFixed(1)} %` },
                ]
              : []),
          ]}
          actions={
            seeCosts
              ? [
                  { key: "edit", label: t("products_edit"), icon: Pencil, primary: true, onClick: () => open(detail) },
                  { key: "channels", label: t("chprice_action"), icon: Store, onClick: () => setChannelProduct(detail) },
                ]
              : []
          }
          danger={seeCosts ? { key: "delete", label: t("products_delete"), icon: Trash2, onClick: () => void remove(detail) } : undefined}
        >
          {detail.kind === "service" && detailCost === null && seeCosts && <p className="pb-4 text-sm text-muted-foreground">{t("products_no_cost_hint")}</p>}
        </DetailPanel>
      )}

      {channelProduct && (
        <ChannelPricesDialog
          target={{
            name: channelProduct.name,
            price: channelProduct.price,
            cost: costOf(channelProduct),
            channelPrices: channelProduct.channelPrices,
            recipe: withProducts([], [channelProduct], ingredients).find((r) => r.id === productRef(channelProduct.id)),
          }}
          businessId={businessId}
          recipes={recipes}
          seeCosts={seeCosts}
          onClose={() => setChannelProduct(null)}
          onSave={(channelPrices) => saveProduct({ ...channelProduct, channelPrices, updatedAt: new Date().toISOString() }, businessId)}
        />
      )}

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
          {draft && (
            <>
              <DialogHeader>
                <DialogTitle>{products.some((p) => p.id === draft.id) ? t("products_edit") : t("products_new")}</DialogTitle>
                <DialogDescription>{t(`products_kind_${draft.kind}_desc` as const)}</DialogDescription>
              </DialogHeader>
              <div className="space-y-5">
                <div role="radiogroup" aria-label={t("products_kind")} className="flex gap-1 rounded-md border p-1">
                  {KINDS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={draft.kind === k}
                      onClick={() => patch({ kind: k })}
                      className={cn("min-h-10 flex-1 rounded px-1 text-sm transition-colors", draft.kind === k ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted")}
                    >
                      {kindLabel(k)}
                    </button>
                  ))}
                </div>

                {draft.kind === "purchased" && (
                  <div className="space-y-2">
                    <Label>{t("products_ingredient")}</Label>
                    <SearchPicker value={draft.ingredientId ?? null} options={ingredientOptions} placeholder={t("products_ingredient_placeholder")} empty={t("products_search_empty")} label={t("products_ingredient")} onChange={pickIngredient} />
                    {problem("ingredient")}
                    {ingredient && (
                      <div className="space-y-2 pt-2">
                        <Label htmlFor="product-quantity">{t("products_quantity").replace("{unit}", getUnitLabel(ingredient.unit, language))}</Label>
                        <NumericInput id="product-quantity" value={draft.quantity ?? 0} min={0} onChange={(v) => patch({ quantity: v ?? 0 })} />
                        {problem("quantity")}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="product-name">{t("products_name")}</Label>
                  <Input id="product-name" value={draft.name} onChange={(e) => patch({ name: e.target.value })} />
                  {problem("name")}
                </div>

                {draft.kind === "package" && (
                  <div className="space-y-2">
                    <Label>{t("products_contents")}</Label>
                    {contents.map((c, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <NumericInput aria-label={t("products_contents_quantity")} className="w-20 shrink-0" value={c.quantity} min={0} onChange={(v) => setContent(i, { quantity: v ?? 0 })} />
                        <span className="min-w-0 flex-1 truncate text-sm">{contentOptions.find((o) => o.id === `${c.refType}:${c.refId}`)?.name ?? t("products_contents_missing")}</span>
                        <Button type="button" variant="ghost" size="icon" aria-label={t("products_contents_remove")} onClick={() => patch({ contents: contents.filter((_, x) => x !== i) })}>
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                    <SearchPicker
                      value={null}
                      options={contentOptions.filter((o) => !contents.some((c) => o.id === `${c.refType}:${c.refId}`))}
                      placeholder={t("products_contents_add")}
                      empty={t("products_search_empty")}
                      label={t("products_contents_add")}
                      onChange={(id) => patch({ contents: [...contents, { refType: id.startsWith("product:") ? "product" : "recipe", refId: id.slice(id.indexOf(":") + 1), quantity: 1 }] })}
                    />
                    {problem("contents")}
                    {problem("loop")}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="product-price">{t("products_price")}</Label>
                    <NumericInput id="product-price" value={draft.price || ""} min={0} onChange={(v) => patch({ price: v ?? 0 })} />
                    {draft.taxMode && <p className="text-xs text-muted-foreground">{t(draft.taxMode === "included" ? "ficha_tax_with" : "ficha_tax_without")}</p>}
                    {problem("price")}
                  </div>
                  {draft.kind === "service" ? (
                    <div className="space-y-2">
                      <Label htmlFor="product-cost">{t("products_cost_optional")}</Label>
                      <NumericInput id="product-cost" value={draft.cost || ""} min={0} onChange={(v) => patch({ cost: v ?? null })} />
                      {draftCost === null && <p className="text-xs text-muted-foreground">{t("products_no_cost_hint")}</p>}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1 text-sm font-medium">
                        {t("products_cost")}
                        {draftCost !== null && (
                          <CalcHelp
                            title={t("products_cost")}
                            steps={[
                              draft.kind === "purchased" && ingredient
                                ? { label: ingredient.name, formula: `${draft.quantity} ${getUnitLabel(ingredient.unit, language)} × ${formatCurrency(ingredient.pricing?.pricePerUnit ?? 0)} = ${formatCurrency(draftCost)}`, note: t("products_cost_help_purchased") }
                                : { label: t("products_contents"), formula: `= ${formatCurrency(draftCost)}`, note: t("products_cost_help_package") },
                            ]}
                          />
                        )}
                      </div>
                      <p className="flex h-10 items-center text-sm tabular-nums">{costText(draftCost)}</p>
                    </div>
                  )}
                </div>

                {taxProfile?.chargesTax && taxProfile.categories.length > 1 && (
                  <div className="space-y-2">
                    <Label htmlFor="product-tax">{t("ficha_tax_category")}</Label>
                    <Select value={draft.taxCategoryId ?? taxProfile.defaultCategoryId} onValueChange={(v) => patch({ taxCategoryId: v })}>
                      <SelectTrigger id="product-tax">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {taxProfile.categories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name} · {percentAt(c, toIsoDate(new Date()))} %
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
              <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
                <Button variant="outline" onClick={() => setDraft(null)}>
                  {t("products_cancel")}
                </Button>
                <Button onClick={() => void save()} disabled={saving}>
                  {t("products_save")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  )
}
