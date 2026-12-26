import type { LanguageCode } from "./translations"

/** Copy describes only the real, isolated CI screenshots, never a promise of
 * automatic inventory changes, global product lookup or automatic service actions. */
export type PublicCaptureKind = "catalog" | "inventory" | "receiving" | "pos" | "guide"
type Copy = {
  example: string
  guideTitle: string
  guideDescription: string
  alt: Record<PublicCaptureKind, string>
}
const copy: Record<LanguageCode, Copy> = {
  es: {
    example: "Captura de la aplicación con datos de demostración.",
    guideTitle: "Ayuda cuando la necesitas",
    guideDescription: "Abre desde Ayuda una guía de la tarea que quieres revisar, como la merma. Los consejos contextuales dependen de la actividad y los permisos; puedes abrir las guías por tu cuenta.",
    alt: { catalog: "Escaneo en el catálogo privado: revisión del ingrediente y su presentación antes de confirmar.", inventory: "Revisión de la cantidad y presentación de un artículo durante un conteo de existencias.", receiving: "Revisión del artículo y cantidad en el borrador de recepción de compras.", pos: "Revisión de un producto y su cantidad en el pedido de POS, antes de confirmar.", guide: "Guía contextual de merma abierta desde Ayuda, en la pantalla de ingredientes." },
  },
  en: {
    example: "Screenshot of the application with demo data.",
    guideTitle: "Help when you need it",
    guideDescription: "Open the guide for the task you want to review, such as waste, from Help. Contextual suggestions depend on activity and permissions; you can open guides yourself.",
    alt: { catalog: "Scanning the private catalogue: review the ingredient and its package before confirming.", inventory: "Reviewing an item's quantity and package during a stock count.", receiving: "Reviewing the item and quantity in a draft purchase delivery.", pos: "Reviewing a product and its quantity in a POS order before confirming.", guide: "Contextual waste guide opened from Help on the ingredients screen." },
  },
  da: {
    example: "Skærmbillede af appen med demodata.",
    guideTitle: "Hjælp, når du har brug for den",
    guideDescription: "Åbn vejledningen til den opgave, du vil se nærmere på, f.eks. svind, fra Hjælp. Forslag afhænger af aktivitet og tilladelser; du kan selv åbne vejledningerne.",
    alt: { catalog: "Scanning i det private katalog: gennemgang af ingrediens og emballage før bekræftelse.", inventory: "Gennemgang af en vares mængde og emballage under lageroptælling.", receiving: "Gennemgang af vare og mængde i en kladde til varemodtagelse.", pos: "Gennemgang af produkt og mængde i en POS-bestilling før bekræftelse.", guide: "Kontekstuel svindvejledning åbnet fra Hjælp på ingredienssiden." },
  },
  fr: {
    example: "Capture de l’application avec des données de démonstration.",
    guideTitle: "De l’aide au bon moment",
    guideDescription: "Dans Aide, ouvrez le guide de la tâche à vérifier, par exemple les pertes. Les suggestions contextuelles dépendent de l’activité et des autorisations ; vous pouvez ouvrir les guides vous-même.",
    alt: { catalog: "Scan dans le catalogue privé : vérification de l’ingrédient et du conditionnement avant confirmation.", inventory: "Vérification de la quantité et du conditionnement d’un article lors d’un inventaire.", receiving: "Vérification de l’article et de la quantité dans un brouillon de réception.", pos: "Vérification d’un produit et de sa quantité dans une commande POS avant confirmation.", guide: "Guide contextuel sur les pertes ouvert depuis Aide sur l’écran des ingrédients." },
  },
  pt: {
    example: "Captura do aplicativo com dados de demonstração.",
    guideTitle: "Ajuda quando você precisa",
    guideDescription: "Abra em Ajuda o guia da tarefa que deseja revisar, como as perdas. As sugestões contextuais dependem da atividade e das permissões; você pode abrir os guias por conta própria.",
    alt: { catalog: "Leitura no catálogo privado: revisão do ingrediente e da embalagem antes de confirmar.", inventory: "Revisão da quantidade e da embalagem de um item durante a contagem de estoque.", receiving: "Revisão do item e da quantidade no rascunho de recebimento de compras.", pos: "Revisão de um produto e da quantidade no pedido do PDV antes de confirmar.", guide: "Guia contextual de perdas aberto em Ajuda, na tela de ingredientes." },
  },
  zh: {
    example: "使用演示数据的应用程序截图。",
    guideTitle: "在需要时获得帮助",
    guideDescription: "在帮助中打开想要查看的任务指南，例如损耗。情境提示取决于操作和权限；您也可以自行打开指南。",
    alt: { catalog: "扫描私有目录：确认前核对食材及其包装规格。", inventory: "盘点时核对商品的数量和包装规格。", receiving: "在采购收货草稿中核对商品和数量。", pos: "确认前在 POS 订单中核对商品和数量。", guide: "在食材页面从帮助打开的损耗情境指南。" },
  },
}
export const publicCaptureCopy = (lang: LanguageCode) => copy[lang]
