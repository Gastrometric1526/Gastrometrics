"use client"

import { priorPosFacts } from "@/lib/contextual-guidance/pos-proof"
import {toIsoDate} from "@/lib/date-format"
import { AdviceSignal,hasGuidanceFact } from "@/lib/contextual-guidance/client"
import { useEffect, useState,useMemo } from "react"
import Link from "next/link"
import { Armchair, UploadCloud } from "lucide-react"
import { InfoHint } from "@/components/info-hint"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { ManualSalesTab } from "@/components/manual-sales-tab"
import { POSSalesImportDialog } from "@/components/pos-sales-import-dialog"
import { SalesHistoryBreakdown } from "@/components/sales-history-breakdown"
import { useLanguage } from "@/contexts/language-context"
import { ensureSellablesLoaded, useProductsLoaded, useSellableRecipes } from "@/lib/storage/products"
import { useIngredientsLoaded } from "@/lib/storage/ingredients"
import { useRecipesLoaded } from "@/lib/storage/recipes"
import { useMenus, useMenusLoaded, ensureMenusLoaded } from "@/lib/menus"
import { useSalesImports, useSalesImportsLoaded, ensureSalesImportsLoaded } from "@/lib/storage/sales-imports"

interface Props {
  businessId: string
  guidanceUserId?:string
  canAccessPos: boolean
  canImport: boolean
  canRecord: boolean
  canSeeHistory: boolean
  canCashUp: boolean
}

/** Mounted only on the authorized registration tab. Loading state follows the
 * accepted scoped cache, not the completion of a superseded/failed first read. */
export function SalesRegistration(props: Props) {
  if (!props.canImport && !props.canRecord && !props.canSeeHistory) return null
  return <ScopedRegistration key={props.businessId} {...props} />
}

function ScopedRegistration({ businessId,guidanceUserId, canAccessPos, canImport, canRecord, canSeeHistory, canCashUp }: Props) {
  const { t } = useLanguage()
  const recipes = useSellableRecipes(businessId)
  const menus = useMenus(businessId)
  const salesImports = useSalesImports(businessId)
  const recipesReady = useRecipesLoaded(businessId)
  const productsReady = useProductsLoaded(businessId)
  const ingredientsReady = useIngredientsLoaded(businessId)
  const menusReady = useMenusLoaded(businessId)
  const salesReady = useSalesImportsLoaded(businessId)
  const ready = recipesReady && productsReady && ingredientsReady && menusReady && salesReady
  const channelCount=useMemo(()=>{
   const values=new Set<string>()
   if(ready)for(const imp of salesImports.filter(i=>i.source==="manual")){
    const paidTickets=new Set((imp.lines??[]).filter(l=>l.quantity>0&&l.revenue>0&&l.ticketId).map(l=>l.ticketId))
    for(const ticket of imp.tickets??[])if(ticket.channel&&paidTickets.has(ticket.id))values.add(ticket.channel)
   }
   return values.size
  },[salesImports,ready])
  const posFacts=useMemo(()=>ready&&canAccessPos?priorPosFacts(salesImports,toIsoDate(new Date())):{count:0,paid:false,kitchenUsed:false},[ready,canAccessPos,salesImports])
  const [isImportOpen, setIsImportOpen] = useState(false)
  const [timedOut, setTimedOut] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    setTimedOut(false)
    if (ready) return
    setIsImportOpen(false)
    const timer = setTimeout(() => setTimedOut(true), 15_000)
    return () => clearTimeout(timer)
  }, [ready, attempt])
  useEffect(() => { if (!canImport) setIsImportOpen(false) }, [canImport])

  const retry = () => {
    setAttempt(n => n + 1)
    void Promise.all([ensureSellablesLoaded(businessId), ensureMenusLoaded(businessId), ensureSalesImportsLoaded(businessId)]).catch(() => setTimedOut(true))
  }

  return <>
    {(canAccessPos || canImport) && (
      <div className="divide-y divide-border rounded-lg border border-border">
        {canAccessPos && <section className="flex min-w-0 flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <h2 className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">{t("ventas_pos_own_title")} {" "}<InfoHint about={t("ventas_pos_own_title")}>{t("ventas_pos_own_desc")}</InfoHint></h2>
          <Link href={businessId !== "main" ? `/salon?business=${encodeURIComponent(businessId)}` : "/salon"} className="self-start sm:shrink-0">
            <Button data-tour="ventas-open-pos" variant="outline" className="h-auto min-h-11 max-w-full gap-2 whitespace-normal py-2 text-left"><Armchair className="h-4 w-4" />{t("ventas_pos_own_open")}</Button>
          </Link>
        </section>}
        {canImport && <section className="flex min-w-0 flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <h2 className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">{t("ventas_pos_section_title")} {" "}<InfoHint about={t("ventas_pos_section_title")}>{t("ventas_pos_section_desc")}</InfoHint></h2>
          <Button variant="outline" disabled={!ready} onClick={() => setIsImportOpen(true)} className="h-auto min-h-11 max-w-full gap-2 self-start whitespace-normal py-2 text-left sm:shrink-0">
            <UploadCloud className="h-4 w-4" />{t("finanzas_import_button")}
          </Button>
        </section>}
      </div>
    )}
    {!ready ? (
      <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-center" role={timedOut ? "alert" : "status"}>
        {timedOut ? <>
          <h3 className="font-semibold">{t("estadisticas_toast_load_error_title")}</h3>
          <p className="text-sm text-muted-foreground">{t("estadisticas_toast_load_error_desc")}</p>
          <Button variant="outline" onClick={retry}>{t("admin_ui_retry")}</Button>
        </> : <>
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" aria-hidden />
          <p className="text-sm text-muted-foreground">{t("common_loading")}</p>
        </>}
      </CardContent></Card>
    ) : <>
      {guidanceUserId&&<AdviceSignal id="ventas-08" when={canRecord&&canSeeHistory&&channelCount>=2&&!hasGuidanceFact(guidanceUserId,businessId,"sales-history-filter-used")} selector='[data-tour="ventas-tables-card"]'/>}
      {guidanceUserId&&canAccessPos&&<><AdviceSignal id="salon-05" when={posFacts.count===1} selector='[data-tour="ventas-open-pos"]'/>
      <AdviceSignal id="salon-06" when={posFacts.count===1&&!posFacts.kitchenUsed&&!hasGuidanceFact(guidanceUserId,businessId,"pos-kitchen-used")} selector='[data-tour="ventas-open-pos"]'/>
      <AdviceSignal id="salon-12" when={posFacts.count===1&&posFacts.paid&&!hasGuidanceFact(guidanceUserId,businessId,"pos-receipt-generated")} selector='[data-tour="ventas-open-pos"]'/>
      <AdviceSignal id="salon-15" when={posFacts.count>0&&!hasGuidanceFact(guidanceUserId,businessId,"service-card-generated")} selector='[data-tour="ventas-open-pos"]'/></>}
      {canRecord && <ManualSalesTab businessId={businessId} salesImports={salesImports} recipes={recipes} menus={menus} showInsights={canSeeHistory} canCashUp={canCashUp} />}
      {canSeeHistory && <SalesHistoryBreakdown salesImports={salesImports} recipes={recipes} menus={menus} businessId={businessId} guidanceUserId={guidanceUserId} />}
      {canImport && <POSSalesImportDialog open={isImportOpen} onOpenChange={setIsImportOpen} businessId={businessId} recipes={recipes} onImported={() => setIsImportOpen(false)} />}
    </>}
  </>
}
