// Qué incluye cada plan, como lista concreta de capacidades (docs/139). Se usa para decirle
// a la persona, cuando su plan cambia (Stripe, /admin o vencimiento), QUÉ GANA, QUÉ PIERDE y
// QUÉ TIENE AHORA — en el correo de cambio de plan y en el aviso del Dashboard.
//
// BUG CORREGIDO: antes se comparaban los textos de marketing de Plan.features, que son
// acumulativos ("Todo lo del plan Home Cook"…): al subir de Foodie a Chef de Partie no se
// mencionaban merma, facturas ni órdenes manuales, y al bajar aparecían frases como
// "Todo lo del plan Chef de Partie" en vez de las funciones concretas. Esto parte de los
// permisos reales (Plan.unlockedFeatures) y de los límites (negocios y usuarios).

import { getPlanBySlug, getBusinessCreationLimit, type FeatureKey, type Plan } from "@/lib/plans"

export type CapabilityLang = "es" | "en" | "da" | "fr" | "pt" | "zh"

// Orden = orden en que se muestran. "base" = incluido en todos los planes.
const CAPABILITY_ORDER = [
  "base_recipes",
  "base_kitchen_pdf",
  "merma",
  "merma_custom",
  "pdf_admin",
  "invoices",
  "price_import",
  "purchase_orders_manual",
  "inventory",
  "purchase_orders_auto",
  "menus",
  "stats_panorama",
  "manual_sales",
  "bookings",
  "pos",
  "stats_finance",
  "pos_pro",
  "team",
] as const

type CapabilityKey = (typeof CAPABILITY_ORDER)[number]

const LABELS: Record<CapabilityLang, Record<CapabilityKey, string> & { businesses: string; businessesOne: string; users: string; usersOne: string }> = {
  es: {
    base_recipes: "Fichas técnicas ilimitadas, base de ingredientes e importación desde Excel",
    base_kitchen_pdf: "PDF de cocina (sin costos)",
    merma: "Merma por categoría, con recálculo de recetas",
    merma_custom: "Merma personalizada por ingrediente (% o cantidad)",
    pdf_admin: "PDF administrativo (con costos y rentabilidad)",
    invoices: "Facturación a clientes",
    purchase_orders_manual: "Órdenes de compra manuales",
    inventory: "Inventario: stock, alertas, conteo por menú y hojas QR",
    purchase_orders_auto: "Órdenes de compra automáticas (desde menús y stock bajo)",
    menus: "Menús con escalado por PAX",
    stats_panorama: "Reportes · Panorama del negocio",
    manual_sales: "Registro manual de ventas",
    stats_finance: "Finanzas: P&L, importación del POS, Menu Engineering y cocina vs. barra",
    pos: "POS Express: venta directa, cobro, tickets, caja y descuento de inventario",
    pos_pro: "POS profesional: mesas, comandas por partida, servicio digital, cuentas divididas y horario",
    bookings: "Encargos y cotizaciones con PDF",
    team: "Equipo: invitar personas con permisos por función",
    price_import: "Actualizar precios desde un ticket o una lista, con recálculo de recetas",
    businesses: "Creación de hasta {n} negocios",
    businessesOne: "Creación de 1 negocio",
    users: "{n} usuarios (tú y {m} más)",
    usersOne: "1 usuario (solo tú)",
  },
  en: {
    base_recipes: "Unlimited recipe sheets, ingredient database and Excel import",
    base_kitchen_pdf: "Kitchen PDF (no costs)",
    merma: "Waste by category, with recipes recalculated",
    merma_custom: "Custom waste per ingredient (% or amount)",
    pdf_admin: "Administrative PDF (with costs and profitability)",
    invoices: "Customer invoicing",
    purchase_orders_manual: "Manual purchase orders",
    inventory: "Inventory: stock, alerts, menu counts and QR sheets",
    purchase_orders_auto: "Automatic purchase orders (from menus and low stock)",
    menus: "Menus with PAX scaling",
    stats_panorama: "Reports · Business overview",
    manual_sales: "Manual sales logging",
    stats_finance: "Finance: P&L, POS import, Menu Engineering and kitchen vs. bar",
    pos: "POS Express: direct sales, checkout, receipts, cash drawer and inventory deduction",
    pos_pro: "Professional POS: tables, station tickets, digital service, split bills and schedule",
    bookings: "Pre-orders and quotes with a PDF",
    team: "Team: invite people with per-role permissions",
    price_import: "Update prices from a receipt or a list, with recipe recalculation",
    businesses: "Create up to {n} businesses",
    businessesOne: "Create 1 business",
    users: "{n} users (you and {m} more)",
    usersOne: "1 user (just you)",
  },
  da: {
    base_recipes: "Ubegrænsede opskriftsark, ingrediensdatabase og import fra Excel",
    base_kitchen_pdf: "Køkken-PDF (uden priser)",
    merma: "Svind pr. kategori, med genberegning af opskrifter",
    merma_custom: "Tilpasset svind pr. ingrediens (% eller mængde)",
    pdf_admin: "Administrativ PDF (med omkostninger og rentabilitet)",
    invoices: "Fakturering til kunder",
    purchase_orders_manual: "Manuelle indkøbsordrer",
    inventory: "Lager: beholdning, advarsler, menuoptælling og QR-ark",
    purchase_orders_auto: "Automatiske indkøbsordrer (fra menuer og lav beholdning)",
    menus: "Menuer med PAX-skalering",
    stats_panorama: "Rapporter · Overblik over virksomheden",
    manual_sales: "Manuel registrering af salg",
    stats_finance: "Økonomi: resultatopgørelse, POS-import, Menu Engineering og køkken vs. bar",
    pos: "POS Express: direkte salg, betaling, kvitteringer, kasse og lagerfradrag",
    pos_pro: "Professionelt POS: borde, stationsbonner, digital servering, delte regninger og vagtplan",
    bookings: "Forudbestillinger og tilbud med PDF",
    team: "Team: inviter personer med rollebaserede tilladelser",
    price_import: "Opdater priser fra en kvittering eller en liste med genberegning af opskrifter",
    businesses: "Opret op til {n} virksomheder",
    businessesOne: "Opret 1 virksomhed",
    users: "{n} brugere (dig og {m} mere)",
    usersOne: "1 bruger (kun dig)",
  },
  fr: {
    base_recipes: "Fiches techniques illimitées, base d'ingrédients et import depuis Excel",
    base_kitchen_pdf: "PDF cuisine (sans coûts)",
    merma: "Pertes par catégorie, avec recalcul des recettes",
    merma_custom: "Pertes personnalisées par ingrédient (% ou quantité)",
    pdf_admin: "PDF administratif (avec coûts et rentabilité)",
    invoices: "Facturation clients",
    purchase_orders_manual: "Commandes d'achat manuelles",
    inventory: "Inventaire : stock, alertes, comptage par menu et feuilles QR",
    purchase_orders_auto: "Commandes d'achat automatiques (depuis les menus et le stock bas)",
    menus: "Menus avec mise à l'échelle par PAX",
    stats_panorama: "Rapports · Vue d'ensemble de l'établissement",
    manual_sales: "Saisie manuelle des ventes",
    stats_finance: "Finances : compte de résultat, import POS, Menu Engineering et cuisine vs bar",
    pos: "POS Express : vente directe, encaissement, tickets, caisse et sortie de stock",
    pos_pro: "POS professionnel : tables, bons par poste, service numérique, additions partagées et planning",
    bookings: "Commandes à l'avance et devis en PDF",
    team: "Équipe : inviter des personnes avec des autorisations par fonction",
    price_import: "Mettre à jour les prix depuis un ticket ou une liste, avec recalcul des recettes",
    businesses: "Créer jusqu'à {n} établissements",
    businessesOne: "Créer 1 établissement",
    users: "{n} utilisateurs (vous et {m} de plus)",
    usersOne: "1 utilisateur (vous seul)",
  },
  pt: {
    base_recipes: "Fichas técnicas ilimitadas, base de ingredientes e importação do Excel",
    base_kitchen_pdf: "PDF de cozinha (sem custos)",
    merma: "Perdas por categoria, com recálculo das receitas",
    merma_custom: "Perdas personalizadas por ingrediente (% ou quantidade)",
    pdf_admin: "PDF administrativo (com custos e rentabilidade)",
    invoices: "Faturamento para clientes",
    purchase_orders_manual: "Pedidos de compra manuais",
    inventory: "Estoque: saldo, alertas, contagem por menu e folhas QR",
    purchase_orders_auto: "Pedidos de compra automáticos (a partir de cardápios e estoque baixo)",
    menus: "Cardápios com escalonamento por PAX",
    stats_panorama: "Relatórios · Panorama do negócio",
    manual_sales: "Registro manual de vendas",
    stats_finance: "Finanças: DRE, importação do POS, Menu Engineering e cozinha vs. bar",
    pos: "POS Express: venda direta, cobrança, recibos, caixa e baixa de estoque",
    pos_pro: "POS profissional: mesas, comandas por estação, serviço digital, contas divididas e escala",
    bookings: "Encomendas e orçamentos em PDF",
    team: "Equipe: convidar pessoas com permissões por função",
    price_import: "Atualizar preços a partir de um cupom ou uma lista, com recálculo das receitas",
    businesses: "Criar até {n} negócios",
    businessesOne: "Criar 1 negócio",
    users: "{n} usuários (você e mais {m})",
    usersOne: "1 usuário (só você)",
  },
  zh: {
    base_recipes: "无限技术配方表、食材数据库和 Excel 导入",
    base_kitchen_pdf: "厨房版 PDF（不含成本）",
    merma: "按类别计算损耗，并重新计算配方",
    merma_custom: "按食材自定义损耗（百分比或数量）",
    pdf_admin: "管理版 PDF（含成本与盈利）",
    invoices: "客户开票",
    purchase_orders_manual: "手动采购订单",
    inventory: "库存：存量、提醒、按菜单盘点和二维码表格",
    purchase_orders_auto: "自动采购订单（根据菜单和低库存）",
    menus: "菜单及按人数缩放",
    stats_panorama: "报表 · 经营概览",
    manual_sales: "手动录入销售",
    stats_finance: "财务：损益表、POS 导入、菜单工程及厨房与酒吧对比",
    pos: "POS Express：直接销售、结账、小票、收银和扣减库存",
    pos_pro: "专业 POS：桌位、工位厨房单、数字化服务、分单结账和排班",
    bookings: "预订单和报价单（PDF）",
    team: "团队：邀请成员并按职能分配权限",
    price_import: "通过小票或价目表更新价格，并重新计算配方",
    businesses: "最多创建 {n} 个商户",
    businessesOne: "创建 1 个商户",
    users: "{n} 个用户（你和另外 {m} 人）",
    usersOne: "1 个用户（仅你自己）",
  },
}

export function normalizeCapabilityLang(language: string | null | undefined): CapabilityLang {
  const l = (language || "es").slice(0, 2).toLowerCase()
  return (["es", "en", "da", "fr", "pt", "zh"] as const).includes(l as CapabilityLang) ? (l as CapabilityLang) : "es"
}

interface CapabilityItem {
  /** Clave estable para comparar entre planes (los límites llevan su valor). */
  id: string
  label: string
  /** Solo en los límites: el número, para saber si subió o bajó. */
  limit?: { kind: "businesses" | "users"; value: number }
}

function capabilityItems(plan: Plan, lang: CapabilityLang): CapabilityItem[] {
  const L = LABELS[lang]
  const unlocked = new Set<FeatureKey>(plan.unlockedFeatures)
  const items: CapabilityItem[] = []
  for (const key of CAPABILITY_ORDER) {
    if (key.startsWith("base_") || unlocked.has(key as FeatureKey)) items.push({ id: key, label: L[key] })
  }
  const businessLimit = getBusinessCreationLimit(plan)
  if (businessLimit > 0) items.push({
    id: `businesses:${businessLimit}`,
    limit: { kind: "businesses", value: businessLimit },
    label: businessLimit === 1 ? L.businessesOne : L.businesses.replace("{n}", String(businessLimit)),
  })
  items.push({
    id: `users:${plan.maxUsers}`,
    limit: { kind: "users", value: plan.maxUsers },
    label:
      plan.maxUsers <= 1
        ? L.usersOne
        : L.users.replace("{n}", String(plan.maxUsers)).replace("{m}", String(plan.maxUsers - 1)),
  })
  return items
}

export interface PlanCapabilityDiff {
  gained: string[]
  lost: string[]
  /** Todo lo que incluye el plan nuevo. */
  now: string[]
}

/**
 * Compara dos planes. Las funciones se comparan por clave; los límites (negocios, usuarios)
 * por valor y solo en la dirección que importa: al subir, el límite nuevo aparece como
 * ganado ("Hasta 2 negocios"); al bajar, el anterior aparece como perdido — nunca "Creación de 1 negocio"
 * como algo ganado en una bajada.
 */
export function diffPlanCapabilities(fromSlug: string, toSlug: string, language: string | null | undefined): PlanCapabilityDiff {
  const lang = normalizeCapabilityLang(language)
  const from = capabilityItems(getPlanBySlug(fromSlug), lang)
  const to = capabilityItems(getPlanBySlug(toSlug), lang)
  const fromIds = new Set(from.map((i) => i.id))
  const toIds = new Set(to.map((i) => i.id))
  const limitOf = (items: CapabilityItem[], kind: string) => items.find((i) => i.limit?.kind === kind)?.limit?.value ?? 0
  return {
    gained: to
      .filter((i) => !fromIds.has(i.id) && (!i.limit || i.limit.value > limitOf(from, i.limit.kind)))
      .map((i) => i.label),
    lost: from
      .filter((i) => !toIds.has(i.id) && (!i.limit || i.limit.value > limitOf(to, i.limit.kind)))
      .map((i) => i.label),
    now: to.map((i) => i.label),
  }
}

export type GainedCapabilityKey = CapabilityKey | "businesses" | "users"

/**
 * Lo que se gana al pasar de un plan a otro, con su clave estable (no solo el texto) —
 * lo usa el tutorial de plan nuevo (components/plan-tour.tsx, docs/157) para saber a qué
 * módulo de la app llevar a la persona por cada cosa nueva. Mismo criterio que
 * diffPlanCapabilities: los límites solo cuentan si suben.
 */
export function gainedCapabilities(
  fromSlug: string,
  toSlug: string,
  language: string | null | undefined,
): { key: GainedCapabilityKey; label: string }[] {
  const lang = normalizeCapabilityLang(language)
  const from = capabilityItems(getPlanBySlug(fromSlug), lang)
  const to = capabilityItems(getPlanBySlug(toSlug), lang)
  const fromIds = new Set(from.map((i) => i.id))
  const limitOf = (items: CapabilityItem[], kind: string) => items.find((i) => i.limit?.kind === kind)?.limit?.value ?? 0
  return to
    .filter((i) => !fromIds.has(i.id) && (!i.limit || i.limit.value > limitOf(from, i.limit.kind)))
    .map((i) => ({ key: (i.limit ? i.limit.kind : i.id) as GainedCapabilityKey, label: i.label }))
}
