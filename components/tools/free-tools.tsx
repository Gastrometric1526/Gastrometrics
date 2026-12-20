"use client"

/** Las herramientas gratis de /herramientas/<slug> (docs/452). Cálculos en lib/free-tools.ts. */

import { useState } from "react"
import { Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { CurrencyField, NumberField, UnitField, toNumber, useToolCurrency } from "@/components/tools/tool-fields"
import { useLanguage } from "@/contexts/language-context"
import type { TranslationKey } from "@/lib/i18n/translations"
import {
  CONVERT_UNITS,
  SCALE_UNITS,
  WASTE_UNITS,
  cateringQuote,
  convertAmount,
  plainNumber,
  recipeSalePrice,
  scaleQuantity,
  wasteResult,
  type ToolKey,
} from "@/lib/free-tools"
import { unitAbbreviations } from "@/types/ingredient"

/** Campos a la izquierda y resultado al lado (debajo en el celular). */
function ToolLayout({ fields, result, formula }: { fields: React.ReactNode; result: React.ReactNode; formula: TranslationKey }) {
  const { t } = useLanguage()
  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <div className="space-y-4">{fields}</div>
      <div className="space-y-3 lg:sticky lg:top-6">
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-4" aria-live="polite" data-testid="tool-result">
          {result ?? <p className="text-sm text-muted-foreground">{t("tools_empty")}</p>}
        </div>
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{t("tools_how")}:</span> {t(formula)}
        </p>
      </div>
    </div>
  )
}

function Result({ label, value, rest = [] }: { label: string; value: string; rest?: { label: string; value: string }[] }) {
  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-3xl font-semibold tabular-nums text-foreground break-words">{value}</p>
      </div>
      {rest.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {rest.map((r) => (
            <div key={r.label}>
              <dt className="text-muted-foreground">{r.label}</dt>
              <dd className="font-semibold tabular-nums">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

function PriceTool() {
  const { t } = useLanguage()
  const { currency, setCurrency, money } = useToolCurrency()
  const [cost, setCost] = useState("")
  const [portions, setPortions] = useState("")
  const [target, setTarget] = useState("30")
  const r = recipeSalePrice({ recipeCost: toNumber(cost), portions: toNumber(portions), targetPercent: toNumber(target), currencyCode: currency })
  return (
    <ToolLayout
      formula="tool_price_formula"
      fields={
        <>
          <NumberField id="price-cost" label={t("tool_price_cost")} value={cost} onChange={setCost} />
          <NumberField id="price-portions" label={t("tool_price_portions")} value={portions} onChange={setPortions} />
          <NumberField id="price-target" label={t("tool_price_target")} value={target} onChange={setTarget} />
          <CurrencyField value={currency} onChange={setCurrency} />
        </>
      }
      result={
        r && (
          <Result
            label={t("tool_price_result")}
            value={money(r.price)}
            rest={[
              { label: t("tool_price_unit"), value: money(r.unitCost) },
              { label: t("tool_price_left"), value: money(r.left) },
            ]}
          />
        )
      }
    />
  )
}

const MAX_LINES = 15
type Line = { id: number; name: string; quantity: string; unit: string }

function ScaleTool() {
  const { t } = useLanguage()
  const [from, setFrom] = useState("4")
  const [to, setTo] = useState("10")
  const [lines, setLines] = useState<Line[]>([
    { id: 1, name: "", quantity: "500", unit: "gramos" },
    { id: 2, name: "", quantity: "3", unit: "unidad" },
  ])
  const change = (id: number, patch: Partial<Line>) => setLines((all) => all.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4">
        <NumberField id="scale-from" label={t("tool_scale_from")} value={from} onChange={setFrom} />
        <NumberField id="scale-to" label={t("tool_scale_to")} value={to} onChange={setTo} />
      </div>
      <ul className="space-y-3">
        {lines.map((l) => {
          const q = scaleQuantity(toNumber(l.quantity), l.unit, toNumber(from), toNumber(to))
          return (
            <li key={l.id} className="grid grid-cols-2 items-end gap-3 rounded-lg border border-hairline p-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_92px_minmax(0,1fr)_44px]">
              <Input
                className="col-span-2 sm:col-span-1"
                aria-label={t("tool_scale_ingredient")}
                placeholder={t("tool_scale_ingredient")}
                value={l.name}
                maxLength={80}
                onChange={(e) => change(l.id, { name: e.target.value })}
              />
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                aria-label={t("tool_scale_qty")}
                placeholder={t("tool_scale_qty")}
                value={l.quantity}
                onChange={(e) => change(l.id, { quantity: e.target.value })}
              />
              <UnitField hideLabel label={t("tool_scale_unit")} value={l.unit} units={SCALE_UNITS} onChange={(unit) => change(l.id, { unit })} />
              <p className="self-center text-sm" aria-live="polite">
                <span className="block text-xs text-muted-foreground">{t("tool_scale_new")}</span>
                <span className="text-lg font-semibold tabular-nums text-foreground" data-testid="scaled">
                  {q === null ? "—" : `${plainNumber(q)} ${unitAbbreviations[l.unit]}`}
                </span>
              </p>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-11 w-11 justify-self-end"
                aria-label={t("tool_scale_remove")}
                disabled={lines.length === 1}
                onClick={() => setLines((all) => all.filter((x) => x.id !== l.id))}
              >
                <X className="h-4 w-4" />
              </Button>
            </li>
          )
        })}
      </ul>
      {lines.length < MAX_LINES && (
        <Button type="button" variant="outline" className="h-11" onClick={() => setLines((all) => [...all, { id: Math.max(...all.map((x) => x.id)) + 1, name: "", quantity: "", unit: "gramos" }])}>
          <Plus className="mr-1.5 h-4 w-4" /> {t("tool_scale_add")}
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{t("tools_how")}:</span> {t("tool_scale_formula")}
      </p>
    </div>
  )
}

function ConvertTool() {
  const { t } = useLanguage()
  const [amount, setAmount] = useState("1")
  const [from, setFrom] = useState<string>("libras")
  const [to, setTo] = useState<string>("kilogramos")
  const r = convertAmount(toNumber(amount), from, to)
  return (
    <ToolLayout
      formula="tool_convert_formula"
      fields={
        <>
          <NumberField id="convert-amount" label={t("tool_convert_amount")} value={amount} onChange={setAmount} />
          <div className="grid grid-cols-2 gap-4">
            <UnitField label={t("tool_convert_from")} value={from} units={CONVERT_UNITS} onChange={setFrom} />
            <UnitField label={t("tool_convert_to")} value={to} units={CONVERT_UNITS} onChange={setTo} />
          </div>
        </>
      }
      result={r !== null && <Result label={t("tool_convert_result")} value={`${plainNumber(r, 4)} ${unitAbbreviations[to]}`} />}
    />
  )
}

function WasteTool() {
  const { t } = useLanguage()
  const { currency, setCurrency, money } = useToolCurrency()
  const [bought, setBought] = useState("")
  const [usable, setUsable] = useState("")
  const [paid, setPaid] = useState("")
  const [unit, setUnit] = useState<string>("kilogramos")
  const r = wasteResult({ bought: toNumber(bought), usable: toNumber(usable), paid: toNumber(paid) })
  const per = (n: number) => `${money(n)} / ${unitAbbreviations[unit]}`
  return (
    <ToolLayout
      formula="tool_waste_formula"
      fields={
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_92px] items-end gap-4">
            <NumberField id="waste-bought" label={t("tool_waste_bought")} value={bought} onChange={setBought} />
            <UnitField label={t("tool_scale_unit")} value={unit} units={WASTE_UNITS} onChange={setUnit} />
          </div>
          <NumberField id="waste-usable" label={t("tool_waste_usable")} value={usable} onChange={setUsable} />
          <NumberField id="waste-paid" label={t("tool_waste_paid")} value={paid} onChange={setPaid} />
          <CurrencyField value={currency} onChange={setCurrency} />
        </>
      }
      result={
        r &&
        (r.error !== null ? (
          <p className="text-sm text-destructive" role="alert">
            {t("tool_waste_error")}
          </p>
        ) : (
          <Result
            label={t("tool_waste_real")}
            value={per(r.realCost)}
            rest={[
              { label: t("tool_waste_percent"), value: `${r.percent.toFixed(1)} %` },
              { label: t("tool_waste_before"), value: per(r.apparentCost) },
            ]}
          />
        ))
      }
    />
  )
}

function CateringTool() {
  const { t } = useLanguage()
  const { currency, setCurrency, money } = useToolCurrency()
  const [people, setPeople] = useState("50")
  const [food, setFood] = useState("")
  const [staff, setStaff] = useState("")
  const [other, setOther] = useState("")
  const [margin, setMargin] = useState("30")
  const r = cateringQuote({ people: toNumber(people), foodPerPerson: toNumber(food), staff: toNumber(staff), other: toNumber(other), marginPercent: toNumber(margin), currencyCode: currency })
  return (
    <ToolLayout
      formula="tool_catering_formula"
      fields={
        <>
          <NumberField id="catering-people" label={t("tool_catering_people")} value={people} onChange={setPeople} />
          <NumberField id="catering-food" label={t("tool_catering_food")} value={food} onChange={setFood} />
          <NumberField id="catering-staff" label={t("tool_catering_staff")} value={staff} onChange={setStaff} />
          <NumberField id="catering-other" label={t("tool_catering_other")} value={other} onChange={setOther} />
          <NumberField id="catering-margin" label={t("tool_catering_margin")} value={margin} onChange={setMargin} />
          <CurrencyField value={currency} onChange={setCurrency} />
        </>
      }
      result={
        r && (
          <Result
            label={t("tool_catering_per_person")}
            value={money(r.perPerson)}
            rest={[
              { label: t("tool_catering_total"), value: money(r.total) },
              { label: t("tool_catering_cost"), value: money(r.cost) },
              { label: t("tool_catering_profit"), value: `${money(r.profit)} (${r.profitPercent.toFixed(1)} %)` },
            ]}
          />
        )
      }
    />
  )
}

export const TOOL_COMPONENTS: Record<Exclude<ToolKey, "foodcost">, () => React.ReactNode> = {
  price: PriceTool,
  scale: ScaleTool,
  convert: ConvertTool,
  waste: WasteTool,
  catering: CateringTool,
}
