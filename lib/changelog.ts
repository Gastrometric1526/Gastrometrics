/**
 * Novedades del producto — una entrada por publicación, mostrada como pop-up al
 * entrar (components/whats-new-dialog.tsx) y opcionalmente por correo a quien
 * marcó la casilla de novedades (ver app/api/admin/product-update-email/route.ts).
 *
 * Cómo agregar una nueva entrada cuando se publique algo nuevo: agregar un objeto
 * arriba del array (más reciente primero), con una versión nueva (fecha ISO del día
 * basta como versión) y el mismo contenido traducido a los 6 idiomas. El pop-up se
 * vuelve a mostrar solo por el hecho de que `LATEST_CHANGELOG_VERSION` cambió. Desde
 * docs/359 hay que cambiar también lib/changelog-version.ts (la versión sola, para no cargar
 * todo el historial en cada pantalla); lib/changelog.test.ts falla si no coinciden.
 *
 * Ley (docs/167): cada entrada nueva lleva `tutorialHref` al tutorial de su sección,
 * actualizado con lo nuevo.
 */

import type { LanguageCode } from "@/lib/i18n/translations"
import { tourHref } from "@/lib/tour-links"
import { newerChangelogEntries } from "@/lib/changelog-visibility"
import { GUIDANCE_RELEASE_VERSION, KITCHEN_RELEASE_VERSION, PAX_LAYOUT_RELEASE_VERSION } from "@/lib/changelog-version"
import { SCANNER_RELEASE_READY, SCANNER_RELEASE_VERSION } from "@/lib/scanner-publication"
import { SCANNER_RELEASE_COPY } from "@/lib/i18n/scanner-release-copy"

export interface ChangelogEntry {
  /** Fecha ISO (YYYY-MM-DD) — también funciona como identificador único de versión. */
  version: string
  /**
   * LEY DEL PROYECTO (docs/167): toda novedad desde 2026-10-17 lleva el enlace al
   * tutorial de la sección que cambió, creado con `tourHref("<slug>")` de
   * lib/tour-links.ts, y ese tutorial se actualiza con lo nuevo. La ventana de Novedades
   * y el correo muestran el botón «Ver el tutorial». changelog.test.ts lo exige.
   */
  tutorialHref?: string
  content: Record<LanguageCode, { title: string; items: string[] }>
}

// Más reciente primero.
export const SCANNER_CHANGELOG_ENTRY: ChangelogEntry={
  version:SCANNER_RELEASE_VERSION,
  tutorialHref:tourHref("ingredientes"),
  content:Object.fromEntries(Object.entries(SCANNER_RELEASE_COPY).map(([lang,c])=>[lang,{title:c.newsTitle,items:c.news}])) as ChangelogEntry["content"],
}
export const CHANGELOG: ChangelogEntry[] = [
  {version:PAX_LAYOUT_RELEASE_VERSION,tutorialHref:tourHref("ficha-tecnica"),content:{
    es:{title:"Multiplicador por pax",items:["El multiplicador está junto al margen de contribución, con una explicación en el signo de interrogación. Escribe el rendimiento final: 10 → 12 equivale a ×1.2. Los PDF exportados durante la vista previa muestran el factor aplicado."]},
    en:{title:"Pax multiplier",items:["The multiplier sits beside contribution margin with a question-mark explanation. Enter final yield: 10 → 12 means ×1.2. PDFs exported during the preview show the applied factor."]},
    da:{title:"PAX-multiplikator",items:["Multiplikatoren står ved siden af dækningsgraden med en forklaring ved spørgsmålstegnet. Indtast slutudbyttet: 10 → 12 betyder ×1.2. PDF'er fra forhåndsvisningen viser den anvendte faktor."]},
    fr:{title:"Multiplicateur PAX",items:["Le multiplicateur se trouve près de la marge de contribution avec une explication au point d’interrogation. Indiquez le rendement final : 10 → 12 signifie ×1.2. Les PDF exportés pendant l’aperçu affichent le facteur appliqué."]},
    pt:{title:"Multiplicador por pax",items:["O multiplicador fica ao lado da margem de contribuição, com explicação na interrogação. Informe o rendimento final: 10 → 12 significa ×1.2. PDFs exportados durante a prévia exibem o fator aplicado."]},
    zh:{title:"PAX 倍数",items:["倍数位于贡献毛利旁，点击问号可查看说明。输入目标产量：10 → 12 表示 ×1.2。预览期间导出的 PDF 显示实际倍数。"]}
  }},
  {version:KITCHEN_RELEASE_VERSION,tutorialHref:tourHref("ficha-tecnica"),content:{
    es:{title:"Prepara la cantidad exacta",items:["En Ficha Técnica y preparaciones de barra, escribe cuánto quieres preparar. Las cantidades cambian en su sitio, con flechas; puedes restablecerlas y guardar una copia escalada sin sobrescribir la receta original.","En Ingredientes, elige un proveedor de tu catálogo en el escáner y revisa las trazas en una selección más clara.","Desde Sous Chef, Reportes incluye tiempos del servicio digital registrados y datos válidos según los permisos del negocio."]},
    en:{title:"Prepare the right amount",items:["In Recipe Sheet and bar preparations, enter how much you want to prepare. Quantities change in place with arrows; reset them and save a scaled copy without overwriting the original recipe.","In Ingredients, choose a supplier from your catalog in the scanner and review traces with a clearer picker.","From Sous Chef, Reports includes observed digital service times and valid data subject to business permissions."]},
    da:{title:"Tilbered den rette mængde",items:["Angiv ønsket mængde på opskriftsarket og i barpræparationer. Mængderne ændres direkte med pile; nulstil og gem en skaleret kopi uden at overskrive originalen.","Vælg en leverandør fra dit ingredienskatalog i scanneren, og gennemgå spor med et tydeligere valg.","Fra Sous Chef indeholder Rapporter registrerede digitale serveringstider under virksomhedens tilladelser."]},
    fr:{title:"Préparez la bonne quantité",items:["Dans la fiche technique et les préparations du bar, indiquez la quantité souhaitée. Les quantités changent en place avec des flèches ; réinitialisez-les et enregistrez une copie adaptée sans écraser l’original.","Dans Ingrédients, choisissez un fournisseur de votre catalogue via le scanner et révisez les traces avec une sélection plus claire.","Dès Sous Chef, Rapports inclut les temps relevés pendant le service numérique selon les droits de l’établissement."]},
    pt:{title:"Prepare a quantidade certa",items:["Na Ficha Técnica e nas preparações de bar, informe quanto quer preparar. As quantidades mudam no lugar com setas; restaure e salve uma cópia escalada sem sobrescrever a original.","Em Ingredientes, escolha um fornecedor do seu catálogo no leitor e revise traços com uma seleção mais clara.","A partir de Sous Chef, Relatórios inclui tempos registrados do serviço digital de acordo com as permissões do negócio."]},
    zh:{title:"准备所需的准确数量",items:["在技术配方表及吧台制作类配方中输入所需制作量。用量在原位置更新并显示箭头；可重置及保存缩放副本，而不覆盖原配方。","在食材扫描器中选择目录供应商，并使用更清晰的选择器复核痕量过敏原。","Sous Chef 起，报表包含已记录的数字化服务时长，遵循商家权限。"]}
  }},
  {version:GUIDANCE_RELEASE_VERSION,tutorialHref:tourHref("ayuda"),content:{
    es:{title:"Aprende GastroMetrics a tu ritmo",items:["El chat de ayuda reúne guías por función, ordenadas por tu tipo de negocio y permisos. Los consejos contextuales aparecen de forma discreta cuando el sistema tiene evidencia suficiente; puedes desactivarlos o verlos solo dentro de Ayuda. Un tutorial corto explica su sección sin reiniciar todo el recorrido."]},
    en:{title:"Learn GastroMetrics at your own pace",items:["Help includes feature guides tailored to business type and permissions. Discreet tips appear only when relevant evidence is available; disable them or keep them inside Help. Short tutorials focus on one section without restarting the entire journey."]},
    da:{title:"Lær GastroMetrics i dit eget tempo",items:["Hjælp samler funktionsvejledninger efter virksomhedstype og rettigheder. Diskrete tips vises kun ved et bekræftet behov; slå dem fra eller se dem kun i Hjælp. Korte vejledninger fokuserer på ét afsnit uden at starte hele forløbet igen."]},
    fr:{title:"Apprenez GastroMetrics à votre rythme",items:["L’aide réunit des guides par fonction, selon votre activité et vos permissions. Les conseils discrets sont proposés uniquement lorsque le besoin est confirmé ; désactivez-les ou gardez-les dans l’aide. Les tutoriels courts expliquent une seule section."]},
    pt:{title:"Aprenda o GastroMetrics no seu ritmo",items:["A ajuda reúne guias por função conforme seu negócio e permissões. Dicas discretas só aparecem com evidência relevante; desative-as ou mantenha-as na ajuda. Tutoriais curtos explicam apenas uma seção sem reiniciar o percurso."]},
    zh:{title:"按自己的节奏学习 GastroMetrics",items:["帮助中按经营类型和权限整理功能指南。仅在有充分依据时显示简短提示；可关闭或仅在帮助中查看。短教程只解释相关章节，不重启完整引导。"]}
  }},

  ...(SCANNER_RELEASE_READY?[SCANNER_CHANGELOG_ENTRY]:[]),
  {
    version: "2026-12-31d",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: {"title": "De la receta al servicio, sin duplicar trabajo", "items": ["Ingredientes: como dueño, sustituí un ingrediente compatible en las recetas que elijas y revisá los costos y las dietas afectadas.", "Chef de Partie: conteo por menú y hojas de inventario con QR. Revisá las cantidades antes de guardar; el stock global no se duplica.", "Sous Chef: servicio digital por silla, tiempo y partida en Salón, con pase y pantalla adicional de progreso. No crea una venta nueva; el cobro sigue en el POS.", "Desde Home Cook: Ventas y reportes comparten navegación (cada función conserva su plan y permisos). Exportación contable CSV de facturas comerciales para usuarios autorizados.", "Continuidad sin red: tras instalar la navegación sin conexión, abrí los módulos sin perder la ruta. Los pedidos POS no monetarios pendientes se sincronizan al reconectar. Los dueños pueden preparar una copia cifrada de recetas, inventario y menús sin precios por 24 horas. Cobros, otros datos privados y servicio en vivo requieren red.", "Tu plan y precio no cambian. Las funciones de otros planes muestran desde cuál están disponibles."]},
      en: {"title": "From recipe to service, without duplicate work", "items": ["Ingredients: as owner, replace a compatible ingredient in the recipes you choose and review affected costs and dietary declarations.", "Chef de Partie: count by menu and use QR inventory sheets. Review quantities before saving; overall stock is not duplicated.", "Sous Chef: digital service by seat, course and station in Service, with a pass and separate progress display. No new sale is created; checkout stays in the POS.", "From Home Cook: Sales and Reports share navigation (each feature keeps its plan and permissions). Commercial invoice accounting CSV export for authorized users.", "Continuity without a network: once offline navigation is installed, open modules without losing your route. Pending non-payment POS orders sync on reconnection. Owners may prepare a 24-hour encrypted read-only copy of recipes, inventory and menus without prices. Payments, other private records and live service require a connection.", "Your plan and price are unchanged. Other-plan features identify their starting plan."]},
      da: {"title": "Fra opskrift til servering uden dobbeltarbejde", "items": ["Ingredienser: som ejer kan du udskifte en kompatibel ingrediens i valgte opskrifter og gennemgå berørte omkostninger og kostdeklarationer.", "Chef de Partie: optæl pr. menu, og brug QR-optællingsark. Gennemgå mængder før gemning; det samlede lager fordobles ikke.", "Sous Chef: digital servering pr. plads, ret og station med passet og separat fremdriftsskærm. Der oprettes ikke et nyt salg; betaling foregår i POS.", "Fra Home Cook: Salg og Rapporter deler navigation (hver funktion beholder abonnement og rettigheder). Regnskabs-CSV for kommercielle fakturaer til autoriserede brugere.", "Kontinuitet uden net: efter installation af offline navigation kan du åbne moduler uden at miste ruten. Ventende ikke-monetære POS-ordrer synkroniseres ved forbindelse. Ejere kan forberede en krypteret skrivebeskyttet kopi af opskrifter, lager og menuer uden priser i 24 timer. Betaling, andre private data og live-servering kræver net.", "Dit abonnement og pris ændres ikke. Funktioner i andre abonnementer viser, hvor de starter."]},
      fr: {"title": "De la recette au service, sans travail en double", "items": ["Ingrédients : en tant que propriétaire, remplacez un ingrédient compatible dans les recettes de votre choix et vérifiez les coûts et déclarations alimentaires concernés.", "Chef de Partie : comptage par menu et feuilles d’inventaire QR. Vérifiez les quantités avant d’enregistrer ; le stock global n’est pas doublé.", "Sous Chef : service numérique par place, étape et poste, avec passe et écran de progression distinct. Aucune nouvelle vente n’est créée ; encaissement dans le POS.", "Dès Home Cook : Ventes et Rapports partagent la navigation (chaque fonction garde forfait et droits). Export comptable CSV des factures commerciales pour les utilisateurs autorisés.", "Continuité hors ligne : après installation de la navigation hors ligne, ouvrez les modules sans perdre votre route. Les commandes POS en attente hors paiement se synchronisent au retour du réseau. Les propriétaires peuvent préparer une copie chiffrée en lecture seule des recettes, stocks et menus sans prix pendant 24 heures. Paiements, autres données privées et service en direct nécessitent le réseau.", "Votre forfait et votre prix ne changent pas. Les fonctions des autres forfaits indiquent leur niveau de départ."]},
      pt: {"title": "Da receita ao serviço, sem trabalho duplicado", "items": ["Ingredientes: como dono, substitua um ingrediente compatível nas receitas escolhidas e revise custos e declarações alimentares afetadas.", "Chef de Partie: contagem por menu e folhas de estoque QR. Revise quantidades antes de salvar; o estoque global não é duplicado.", "Sous Chef: serviço digital por cadeira, etapa e estação no Salão, com passe e tela separada de progresso. Não cria nova venda; a cobrança continua no PDV.", "Desde Home Cook: Vendas e Relatórios compartilham navegação (cada função mantém plano e permissões). Exportação contábil CSV de faturas comerciais para usuários autorizados.", "Continuidade sem rede: após instalar a navegação offline, abra os módulos sem perder a rota. Pedidos do PDV pendentes sem pagamento sincronizam ao reconectar. Donos podem preparar uma cópia criptografada somente leitura de receitas, estoque e menus sem preços por 24 horas. Pagamentos, outros dados privados e serviço ao vivo exigem conexão.", "Seu plano e preço não mudam. Funções de outros planos mostram a partir de qual plano estão disponíveis."]},
      zh: {"title": "从配方到服务，无需重复工作", "items": ["食材：所有者可替换选定配方中的兼容食材，并复核受影响的成本和饮食声明。", "Chef de Partie：按菜单盘点，支持带二维码的库存盘点表。保存前核对数量，不重复计算全局库存。", "Sous Chef：按座位、菜序和工位的数字化服务，含出菜口及单独进度显示。不创建新销售，结账仍由 POS 处理。", "Home Cook 起：销售与报表共用导航（每项功能保留套餐及权限）。获授权用户可导出商业发票会计 CSV。", "断网连续性：安装离线导航后，可打开各模块并保留路径。待处理非支付 POS 订单联网后同步。所有者可预先保存 24 小时有效的配方、库存和菜单加密只读副本，不含价格。付款、其他私密记录及实时服务仍需联网。", "套餐与价格保持不变，其他套餐功能会显示起始套餐。"]},
    },
  },
  {
    version: "2026-12-31c",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Cocina conectada: novedades disponibles", items: ["Ingredientes: revisa las recetas que usan cada ingrediente antes de borrarlo. Disponible en tu acceso actual a Ingredientes y Recetas.", "Chef de Partie: exportación unificada de menús y fichas de servicio imprimibles, MEP con enlace al menú exacto, hojas de conteo, conteo móvil revisable y reportes completos o personalizados según tu acceso, con gráficos y tablas. Los permisos del equipo también se aplican.", "Sous Chef: reportes financieros y actividad del equipo para su dueño; personaliza tus PDF con la marca y logo de tu negocio (también Chef Ejecutivo).", "Apariencia: Claro usa fondo blanco y Sistema conserva el clásico cuando el dispositivo está en claro; ambos mantienen tu color elegido. Las novedades no cambian tu plan ni sus precios; en Mi Plan puedes ver qué incluye cada uno."] },
      en: { title: "Connected kitchen: what’s new", items: ["Ingredients: check recipes using each ingredient before deleting it. Available with your existing Ingredients and Recipes access.", "Chef de Partie: unified menu export and printable service cards, MEP links to the exact menu, count sheets, reviewable mobile counts and complete or custom reports for your access, with charts and tables. Team permissions still apply.", "Sous Chef: financial reports and owner-only team activity; customize PDFs with your business branding and logo (also Chef Ejecutivo).", "Appearance: Light uses a white background; System keeps the classic look when your device is light. Both retain your chosen accent. These updates do not change your plan or its price; see what each plan includes in My Plan."] },
      da: { title: "Det sammenhængende køkken: nyt", items: ["Ingredienser: se opskrifterne, der bruger en ingrediens, før du sletter den. Gælder med din nuværende adgang til Ingredienser og Opskrifter.", "Chef de Partie: samlet menueksport og servicekort til udskrift, MEP-link til den valgte menu, optællingsark, mobil optælling med kontrol og komplette eller tilpassede rapporter efter din adgang, med grafer og tabeller. Teamets tilladelser gælder stadig.", "Sous Chef: finansielle rapporter og teamaktivitet kun for ejeren; tilpas PDF’er med virksomhedens navn og logo (også Chef Ejecutivo).", "Udseende: Lys har hvid baggrund, og System beholder det klassiske udseende, når enheden er lys. Begge bevarer din valgte accentfarve. Nyhederne ændrer ikke dit abonnement eller prisen; se indholdet af hvert abonnement under Mit abonnement."] },
      fr: { title: "Cuisine connectée : nouveautés", items: ["Ingrédients : vérifiez les recettes qui utilisent chaque ingrédient avant de le supprimer. Disponible avec votre accès actuel aux ingrédients et recettes.", "Chef de Partie : export unifié des menus et fiches de service imprimables, accès MEP au menu exact, feuilles de comptage, comptage mobile avec vérification et rapports complets ou personnalisés selon vos droits, avec graphiques et tableaux. Les autorisations de l’équipe s’appliquent toujours.", "Sous Chef : rapports financiers et activité de l’équipe réservée au propriétaire ; personnalisez les PDF avec la marque et le logo de votre établissement (également Chef Ejecutivo).", "Apparence : Clair utilise un fond blanc, Système conserve le style classique lorsque l’appareil est en mode clair. Les deux gardent votre couleur choisie. Ces nouveautés ne changent ni votre forfait ni son prix ; consultez les forfaits dans Mon forfait."] },
      pt: { title: "Cozinha conectada: novidades", items: ["Ingredientes: veja as receitas que utilizam cada ingrediente antes de excluí-lo. Disponível com seu acesso atual a Ingredientes e Receitas.", "Chef de Partie: exportação unificada dos cardápios e fichas de serviço para impressão, link MEP para o cardápio exato, folhas de contagem, contagem móvel revisável e relatórios completos ou personalizados conforme seu acesso, com gráficos e tabelas. As permissões da equipe continuam valendo.", "Sous Chef: relatórios financeiros e atividade da equipe exclusiva para o proprietário; personalize PDFs com a marca e o logo do seu negócio (também Chef Ejecutivo).", "Aparência: Claro usa fundo branco e Sistema mantém o visual clássico quando o dispositivo está claro. Ambos preservam sua cor escolhida. As novidades não alteram seu plano nem o preço; veja o que cada plano inclui em Meu Plano."] },
      zh: { title: "连通厨房：新功能", items: ["食材：删除前可查看使用该食材的配方。需要现有的食材和配方访问权限。", "Chef de Partie：统一菜单导出和可打印的服务卡、MEP 链接到对应菜单、盘点表、可复核的移动盘点及按权限生成完整或自定义报表，包含图表和表格。仍须遵循团队权限。", "Sous Chef：财务报表及仅业主可见的团队活动；使用自己商家的品牌与标志自定义 PDF（Chef Ejecutivo 同样适用）。", "外观：浅色模式采用白色背景，系统模式在设备为浅色时保留经典外观。两者皆保留您选择的主题色。新功能不会改变您的套餐或价格；可在我的套餐中查看各档包含的功能。"] },
    },
  },
  {
    version: "2026-12-31b",
    tutorialHref: tourHref("ingredientes"),
    content: {
      es: { title: "Dónde se usa cada ingrediente", items: ["Toca un ingrediente para ver las recetas que lo utilizan, también a través de subrecetas. Si está en uso, primero corrige esas recetas para no dejar sus ingredientes faltantes."] },
      en: { title: "See where each ingredient is used", items: ["Tap an ingredient to see the recipes that use it, including through sub-recipes. If it is in use, correct those recipes first to avoid leaving them with missing ingredients."] },
      da: { title: "Se, hvor hver ingrediens bruges", items: ["Tryk på en ingrediens for at se de opskrifter, den indgår i, også via underopskrifter. Hvis ingrediensen er i brug, skal du først rette opskrifterne, så de ikke kommer til at mangle en ingrediens."] },
      fr: { title: "Où chaque ingrédient est utilisé", items: ["Touchez un ingrédient pour voir les recettes qui l’utilisent, même via des sous-recettes. S’il est utilisé, corrigez d’abord ces recettes pour éviter qu’un ingrédient leur manque."] },
      pt: { title: "Onde cada ingrediente é utilizado", items: ["Toque em um ingrediente para ver as receitas que o utilizam, inclusive por meio de sub-receitas. Se ele estiver em uso, corrija primeiro essas receitas para que não fiquem com ingredientes faltantes."] },
      zh: { title: "查看食材的用途", items: ["点击食材即可查看直接或通过子配方使用它的配方。如果食材正在使用，请先修改相关配方，避免配方缺少食材。"] },
    },
  },
  {
    version: "2026-12-31a",
    tutorialHref: tourHref("menus"),
    content: {
      es: { title: "Un solo lugar para exportar tu menú", items: ["En Exportar PDF, elige la carta para clientes o la versión interna con costos si tienes permiso, sin salir de la misma ventana."] },
      en: { title: "One place to export your menu", items: ["In Export PDF, choose the customer menu or the internal version with costs if you have permission, without leaving the same window."] },
      da: { title: "Ét sted til eksport af menuen", items: ["Vælg kundemenuen eller den interne version med omkostninger, hvis du har tilladelse, i det samme vindue under Eksportér PDF."] },
      fr: { title: "Un seul endroit pour exporter votre carte", items: ["Dans Exporter en PDF, choisissez la carte pour vos clients ou la version interne avec les coûts si vous y êtes autorisé, sans quitter la même fenêtre."] },
      pt: { title: "Um só lugar para exportar seu cardápio", items: ["Em Exportar PDF, escolha o cardápio para clientes ou a versão interna com custos, se tiver permissão, sem sair da mesma janela."] },
      zh: { title: "在同一窗口导出菜单", items: ["点击导出 PDF，在同一窗口选择客户菜单或在拥有权限时选择包含成本的内部版本。"] },
    },
  },
  {
    // Resumen de todo lo de docs/457 (docs/457).
    version: "2026-12-31",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: {
        title: "Todo lo nuevo de este mes, en un solo lugar",
        items: [
          "Más en cada plan, mismo precio: Home Cook suma el registro de ventas con cuadre de caja, y encargos y cotizaciones; Chef de Partie suma el POS Express.",
          "POS Express (Chef de Partie): vende sin mesas, cobra con varias formas de pago, imprime tickets y descuenta el inventario. El POS profesional (Sous Chef) suma mesas, cocina, cuentas divididas y horario.",
          "Paga anual y llévate 2 meses gratis. Antes de pagar ves cuánto equivale al mes y cuánto ahorras.",
          "Con tu primera receta con costo puedes probar 14 días gratis un plan de pago, sin tarjeta y sin cobros.",
          "Garantía de 14 días: si el plan no te sirve, pide en Mi Plan la devolución de tu primer pago y conservas todos tus datos.",
          "Todas las ventanas y menús se ven y se usan igual: mismo orden de botones, mismos espacios y, en el celular, el botón principal arriba.",
          "El manual de usuario y la ayuda del chat ya explican todo esto en los 6 idiomas.",
        ],
      },
      en: {
        title: "Everything new this month, in one place",
        items: [
          "More in every plan, same price: Home Cook adds the sales log with cash-up, plus orders and quotes; Chef de Partie adds POS Express.",
          "POS Express (Chef de Partie): sell without tables, take several payment methods, print receipts and deduct inventory. The professional POS (Sous Chef) adds tables, kitchen, split bills and schedule.",
          "Pay yearly and get 2 months free. Before paying you see the monthly equivalent and how much you save.",
          "With your first costed recipe you can try a paid plan free for 14 days, no card and no charges.",
          "14-day guarantee: if the plan doesn't work for you, ask in My Plan for a refund of your first payment and keep all your data.",
          "Every window and menu now looks and works the same: same button order, same spacing and, on your phone, the main button on top.",
          "The user manual and the chat help now explain all of this in the 6 languages.",
        ],
      },
      da: {
        title: "Alt nyt fra denne måned samlet ét sted",
        items: [
          "Mere i hvert abonnement til samme pris: Home Cook får salgsregistrering med kasseafstemning samt bestillinger og tilbud; Chef de Partie får POS Express.",
          "POS Express (Chef de Partie): sælg uden borde, tag imod flere betalingsformer, udskriv kvitteringer og træk fra lageret. Den professionelle POS (Sous Chef) tilføjer borde, køkken, delte regninger og vagtplan.",
          "Betal årligt, og få 2 måneder gratis. Før du betaler, ser du prisen pr. måned og hvor meget du sparer.",
          "Med din første opskrift med pris kan du prøve et betalt abonnement gratis i 14 dage, uden kort og uden betaling.",
          "14-dages garanti: passer abonnementet ikke, kan du under Mit abonnement bede om refusion af din første betaling og beholde alle dine data.",
          "Alle vinduer og menuer ser ens ud og virker ens: samme rækkefølge på knapperne, samme afstande og, på mobilen, hovedknappen øverst.",
          "Brugermanualen og chathjælpen forklarer nu alt dette på de 6 sprog.",
        ],
      },
      fr: {
        title: "Toutes les nouveautés du mois, au même endroit",
        items: [
          "Plus dans chaque forfait, même prix : Home Cook ajoute le registre des ventes avec clôture de caisse, et les commandes et devis ; Chef de Partie ajoute le POS Express.",
          "POS Express (Chef de Partie) : vendez sans tables, encaissez avec plusieurs moyens de paiement, imprimez des tickets et déduisez le stock. Le POS professionnel (Sous Chef) ajoute les tables, la cuisine, les additions partagées et le planning.",
          "Payez à l'année et profitez de 2 mois offerts. Avant de payer, vous voyez l'équivalent mensuel et votre économie.",
          "Avec votre première recette avec coût, vous pouvez essayer un forfait payant gratuitement pendant 14 jours, sans carte et sans prélèvement.",
          "Garantie de 14 jours : si le forfait ne vous convient pas, demandez dans Mon forfait le remboursement de votre premier paiement et gardez toutes vos données.",
          "Toutes les fenêtres et tous les menus se ressemblent et s'utilisent de la même façon : même ordre des boutons, mêmes espacements et, sur mobile, le bouton principal en haut.",
          "Le manuel d'utilisation et l'aide du chat expliquent désormais tout cela dans les 6 langues.",
        ],
      },
      pt: {
        title: "Tudo o que há de novo neste mês, em um só lugar",
        items: [
          "Mais em cada plano, mesmo preço: o Home Cook ganha o registro de vendas com fechamento de caixa, e encomendas e orçamentos; o Chef de Partie ganha o PDV Express.",
          "PDV Express (Chef de Partie): venda sem mesas, receba com várias formas de pagamento, imprima recibos e dê baixa no estoque. O PDV profissional (Sous Chef) soma mesas, cozinha, contas divididas e escala.",
          "Pague anual e ganhe 2 meses grátis. Antes de pagar, você vê quanto equivale por mês e quanto economiza.",
          "Com sua primeira receita com custo, você pode testar um plano pago grátis por 14 dias, sem cartão e sem cobranças.",
          "Garantia de 14 dias: se o plano não servir para você, peça em Meu plano o reembolso do seu primeiro pagamento e mantenha todos os seus dados.",
          "Todas as janelas e menus têm a mesma aparência e o mesmo uso: mesma ordem dos botões, mesmos espaços e, no celular, o botão principal em cima.",
          "O manual do usuário e a ajuda do chat agora explicam tudo isso nos 6 idiomas.",
        ],
      },
      zh: {
        title: "本月所有更新，一次看完",
        items: [
          "每个计划内容更多，价格不变：Home Cook 新增销售记录与收银对账，以及订单预订和报价；Chef de Partie 新增 POS Express。",
          "POS Express（Chef de Partie）：不用桌台也能销售，支持多种收款方式，打印小票并扣减库存。专业版 POS（Sous Chef）还提供桌台、厨房、分单结账和排班。",
          "按年付款送 2 个月。付款前可以看到折合每月多少、能省多少。",
          "保存第一个带成本的配方后，可免费试用付费计划 14 天，无需信用卡，不收任何费用。",
          "14 天保证：如果计划不适合你，可在“我的计划”申请退还首次付款，所有数据都会保留。",
          "所有窗口和菜单的外观与用法统一：按钮顺序一致、间距一致，在手机上主按钮位于最上方。",
          "用户手册和聊天帮助现已用 6 种语言说明以上全部内容。",
        ],
      },
    },
  },
  {
    // Cobro anual, prueba de 14 días y garantía (docs/457).
    version: "2026-12-30",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: {
        title: "Paga anual, prueba gratis y garantía de devolución",
        items: [
          "Paga anual y llévate 2 meses gratis: Home Cook $150, Chef de Partie $350, Sous Chef $700 y Chef Ejecutivo $1200 al año. El pago mensual sigue igual.",
          "Con tu primera receta con costo puedes probar 14 días gratis el plan que más te sirve, sin tarjeta y sin cobros automáticos.",
          "Garantía de 14 días: si el plan no se adapta, pide en Mi Plan la devolución de tu primer pago, mensual o anual, sin perder tus datos.",
        ],
      },
      en: {
        title: "Pay yearly, free trial and refund guarantee",
        items: [
          "Pay yearly and get 2 months free: Home Cook $150, Chef de Partie $350, Sous Chef $700 and Chef Ejecutivo $1200 a year. Monthly billing stays the same.",
          "With your first costed recipe you can try the plan that suits you best for 14 days free, no card and no automatic charges.",
          "14-day guarantee: if the plan doesn't fit, ask in My Plan for a refund of your first payment, monthly or yearly, without losing your data.",
        ],
      },
      da: {
        title: "Betal årligt, gratis prøve og refusionsgaranti",
        items: [
          "Betal årligt, og få 2 måneder gratis: Home Cook $150, Chef de Partie $350, Sous Chef $700 og Chef Ejecutivo $1200 om året. Månedlig betaling er uændret.",
          "Med din første opskrift med pris kan du prøve det abonnement, der passer bedst, gratis i 14 dage, uden kort og uden automatiske træk.",
          "14-dages garanti: passer abonnementet ikke, kan du under Mit abonnement bede om refusion af din første betaling, månedlig eller årlig, uden at miste dine data.",
        ],
      },
      fr: {
        title: "Paiement annuel, essai gratuit et garantie de remboursement",
        items: [
          "Payez à l'année et obtenez 2 mois offerts : Home Cook 150 $, Chef de Partie 350 $, Sous Chef 700 $ et Chef Ejecutivo 1200 $ par an. Le paiement mensuel reste inchangé.",
          "Avec votre première recette chiffrée, vous pouvez essayer gratuitement pendant 14 jours le forfait le plus adapté, sans carte ni prélèvement automatique.",
          "Garantie de 14 jours : si le forfait ne vous convient pas, demandez dans Mon forfait le remboursement de votre premier paiement, mensuel ou annuel, sans perdre vos données.",
        ],
      },
      pt: {
        title: "Pague anual, teste grátis e garantia de reembolso",
        items: [
          "Pague anual e ganhe 2 meses grátis: Home Cook $150, Chef de Partie $350, Sous Chef $700 e Chef Ejecutivo $1200 por ano. O pagamento mensal continua igual.",
          "Com sua primeira receita com custo, você pode experimentar por 14 dias grátis o plano que mais serve para você, sem cartão e sem cobranças automáticas.",
          "Garantia de 14 dias: se o plano não servir, peça em Meu Plano o reembolso do seu primeiro pagamento, mensal ou anual, sem perder seus dados.",
        ],
      },
      zh: {
        title: "按年付款、免费试用和退款保障",
        items: [
          "按年付款可免 2 个月：Home Cook 每年 $150，Chef de Partie $350，Sous Chef $700，Chef Ejecutivo $1200。按月付款不变。",
          "完成第一道带成本的配方后，可以免费试用最适合你的套餐 14 天，无需银行卡，不会自动扣费。",
          "14 天保障：如果套餐不适合，可在“我的套餐”中申请退还首次付款（按月或按年），数据不会丢失。",
        ],
      },
    },
  },
  {
    // Nueva distribución de planes y POS Express (docs/457).
    version: "2026-12-29",
    tutorialHref: tourHref("salon"),
    content: {
      es: {
        title: "Más en cada plan, mismo precio",
        items: [
          "Home Cook ahora incluye el registro de ventas, el cuadre de caja y los encargos con cotizaciones en PDF: del costo a la venta.",
          "Chef de Partie ahora incluye el POS Express: venta directa con cobro, tickets, caja y descuento de inventario.",
          "Sous Chef y Chef Ejecutivo siguen con el POS profesional: mesas, comandas a cocina, cuentas divididas y horario.",
        ],
      },
      en: {
        title: "More in every plan, same price",
        items: [
          "Home Cook now includes the sales log, cash-up, and pre-orders with PDF quotes: from cost to sale.",
          "Chef de Partie now includes POS Express: direct sales with checkout, receipts, cash drawer and inventory deduction.",
          "Sous Chef and Chef Ejecutivo keep the professional POS: tables, kitchen tickets, split bills and schedule.",
        ],
      },
      da: {
        title: "Mere i hvert abonnement, samme pris",
        items: [
          "Home Cook har nu salgsregistrering, kasseopgørelse og forudbestillinger med tilbud som PDF: fra pris til salg.",
          "Chef de Partie har nu POS Express: direkte salg med betaling, kvitteringer, kasse og lagerfradrag.",
          "Sous Chef og Chef Ejecutivo har fortsat det professionelle POS: borde, køkkenbonner, delte regninger og vagtplan.",
        ],
      },
      fr: {
        title: "Plus dans chaque forfait, même prix",
        items: [
          "Home Cook inclut désormais la saisie des ventes, la clôture de caisse et les commandes avec devis en PDF : du coût à la vente.",
          "Chef de Partie inclut désormais le POS Express : vente directe avec encaissement, tickets, caisse et sortie de stock.",
          "Sous Chef et Chef Ejecutivo gardent le POS professionnel : tables, bons de cuisine, additions partagées et planning.",
        ],
      },
      pt: {
        title: "Mais em cada plano, mesmo preço",
        items: [
          "O Home Cook agora inclui o registro de vendas, o fechamento de caixa e as encomendas com orçamentos em PDF: do custo à venda.",
          "O Chef de Partie agora inclui o POS Express: venda direta com cobrança, recibos, caixa e baixa de estoque.",
          "Sous Chef e Chef Ejecutivo continuam com o POS profissional: mesas, comandas para a cozinha, contas divididas e escala.",
        ],
      },
      zh: {
        title: "每个套餐更多功能，价格不变",
        items: [
          "Home Cook 现在包含销售登记、收银对账以及带PDF报价单的预订单：从成本到销售。",
          "Chef de Partie 现在包含 POS Express：直接销售，含结账、小票、收银和扣减库存。",
          "Sous Chef 和 Chef Ejecutivo 继续使用专业 POS：桌位、厨房单、分单结账和排班。",
        ],
      },
    },
  },
  {
    // Favoritos, recientes y agotados del POS (docs/456).
    version: "2026-12-28",
    tutorialHref: tourHref("salon"),
    content: {
      es: {
        title: "POS: favoritos, recientes y agotados",
        items: [
          "Marca tus platos favoritos desde sus opciones y encuéntralos arriba de la carta.",
          "«Recientes» muestra lo último que anotaste en ese aparato.",
          "Marca un plato como agotado hoy: nadie lo puede anotar y mañana vuelve solo.",
        ],
      },
      en: {
        title: "POS: favorites, recent and sold out",
        items: [
          "Mark your favorite dishes from their options and find them at the top of the menu.",
          "“Recent” shows the last items you added on that device.",
          "Mark a dish as sold out today: nobody can add it, and it comes back by itself tomorrow.",
        ],
      },
      da: {
        title: "POS: favoritter, seneste og udsolgt",
        items: [
          "Markér dine favoritretter fra deres valg, og find dem øverst i menuen.",
          "“Seneste” viser det, du sidst tilføjede på den enhed.",
          "Markér en ret som udsolgt i dag: ingen kan tilføje den, og den kommer selv tilbage i morgen.",
        ],
      },
      fr: {
        title: "POS : favoris, récents et épuisés",
        items: [
          "Marquez vos plats favoris depuis leurs options et retrouvez-les en haut de la carte.",
          "« Récents » affiche les derniers plats ajoutés sur cet appareil.",
          "Marquez un plat épuisé aujourd'hui : personne ne peut l'ajouter, et il revient tout seul demain.",
        ],
      },
      pt: {
        title: "POS: favoritos, recentes e esgotados",
        items: [
          "Marque seus pratos favoritos nas opções e encontre-os no topo do cardápio.",
          "“Recentes” mostra o que você anotou por último nesse aparelho.",
          "Marque um prato como esgotado hoje: ninguém pode anotá-lo, e ele volta sozinho amanhã.",
        ],
      },
      zh: {
        title: "POS：常用、最近和售罄",
        items: [
          "在菜品选项中设为常用，即可在菜单顶部找到。",
          "「最近」显示这台设备上最近加入的菜品。",
          "将菜品标记为今日售罄：任何人都无法加入，明天会自动恢复。",
        ],
      },
    },
  },
  {
    // Primera receta corta y «Sigue con esto» (docs/453).
    version: "2026-12-27",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: {
        title: "Tu primera receta en 3 minutos y qué hacer después",
        items: [
          "Al empezar, costea un plato con solo tres ingredientes y sus porciones.",
          "Cada módulo te sugiere un solo paso siguiente con lo que ya tienes.",
          "En «Qué hacer hoy» ves el nombre de lo que falta, no solo la cantidad.",
        ],
      },
      en: {
        title: "Your first recipe in 3 minutes, and what to do next",
        items: [
          "When you start, cost a dish with just three ingredients and its servings.",
          "Each module suggests one next step from what you already have.",
          "“What to do today” names what’s missing, not just how many.",
        ],
      },
      da: {
        title: "Din første opskrift på 3 minutter, og hvad du gør bagefter",
        items: [
          "Når du begynder, kan du beregne en ret med kun tre ingredienser og antal portioner.",
          "Hvert modul foreslår ét næste skridt ud fra det, du allerede har.",
          "Dagens opgaver viser navnet på det, der mangler, ikke kun antallet.",
        ],
      },
      fr: {
        title: "Votre première recette en 3 minutes, et la suite",
        items: [
          "Pour commencer, calculez un plat avec trois ingrédients et ses portions.",
          "Chaque module suggère une seule étape suivante, à partir de ce que vous avez déjà.",
          "Les tâches du jour indiquent le nom de ce qui manque, pas seulement le nombre.",
        ],
      },
      pt: {
        title: "Sua primeira receita em 3 minutos e o que fazer depois",
        items: [
          "Para começar, calcule um prato com só três ingredientes e suas porções.",
          "Cada módulo sugere um único próximo passo com o que você já tem.",
          "As tarefas do dia mostram o nome do que falta, não só a quantidade.",
        ],
      },
      zh: {
        title: "3 分钟完成第一份配方，并知道下一步",
        items: [
          "刚开始时，只需三种食材和份数即可核算一道菜。",
          "每个模块会根据你已有的数据提示一个下一步。",
          "今日待办会显示缺少项目的名称，而不只是数量。",
        ],
      },
    },
  },
  {
    // Notas de crédito y facturación por país (docs/449).
    version: "2026-12-26",
    tutorialHref: tourHref("ventas"),
    content: {
      es: {
        title: "Notas de crédito y lo que pide tu país",
        items: [
          "Corrige una factura, completa o por líneas, con una nota de crédito que resta de tus ventas.",
          "Guarda el número de la factura oficial que emites en tu sistema autorizado.",
          "En Configuración ves qué pide tu país en sus facturas y qué cambia en 2027.",
        ],
      },
      en: {
        title: "Credit notes and what your country requires",
        items: [
          "Correct an invoice, in full or by line, with a credit note that comes off your sales.",
          "Keep the number of the official invoice you issue in your authorized system.",
          "Settings shows what your country requires on invoices and what changes in 2027.",
        ],
      },
      da: {
        title: "Kreditnotaer og dit lands krav",
        items: [
          "Ret en faktura, helt eller pr. linje, med en kreditnota, der trækkes fra salget.",
          "Gem nummeret på den officielle faktura fra dit godkendte system.",
          "I Indstillinger ser du, hvad dit land kræver af fakturaer, og hvad der ændres i 2027.",
        ],
      },
      fr: {
        title: "Notes de crédit et exigences de votre pays",
        items: [
          "Corrigez une facture, en entier ou par ligne, avec une note de crédit déduite de vos ventes.",
          "Gardez le numéro de la facture officielle émise dans votre système autorisé.",
          "Les paramètres indiquent ce que votre pays exige sur les factures et ce qui change en 2027.",
        ],
      },
      pt: {
        title: "Notas de crédito e o que seu país exige",
        items: [
          "Corrija uma fatura, inteira ou por linha, com uma nota de crédito descontada das vendas.",
          "Guarde o número da nota fiscal oficial emitida no sistema autorizado.",
          "Em Configurações você vê o que seu país exige nas faturas e o que muda em 2027.",
        ],
      },
      zh: {
        title: "贷记单与所在国家/地区的要求",
        items: [
          "可用贷记单更正发票（全部或部分行），并从销售额中扣除。",
          "保存你在授权系统中开具的官方发票编号。",
          "在设置中查看所在国家/地区的发票要求以及 2027 年的变化。",
        ],
      },
    },
  },
  {
    // Encargos en cocina, MEP y compras (docs/448).
    version: "2026-12-25",
    tutorialHref: tourHref("salon"),
    content: {
      es: {
        title: "Encargos en cocina, MEP y compras",
        items: [
          "Cocina ve cada encargo en preparación, con su día, hora y notas.",
          "La Mise en Place junta lo que hay que hacer para los encargos de cada día.",
          "«Comprar lo que falta» arma la orden con tus encargos, menos tu inventario.",
        ],
      },
      en: {
        title: "Bookings in kitchen, mise en place and purchasing",
        items: [
          "The kitchen sees each booking being prepared, with its day, time and notes.",
          "Mise en place gathers what to make for each day’s bookings.",
          "“Buy what is missing” builds the order from your bookings, minus your inventory.",
        ],
      },
      da: {
        title: "Forudbestillinger i køkken, mise en place og indkøb",
        items: [
          "Køkkenet ser hver forudbestilling under forberedelse med dag, tid og noter.",
          "Mise en place samler det, der skal laves til dagens forudbestillinger.",
          "»Køb det, der mangler« laver ordren ud fra dine forudbestillinger minus dit lager.",
        ],
      },
      fr: {
        title: "Commandes en cuisine, mise en place et achats",
        items: [
          "La cuisine voit chaque commande en préparation, avec jour, heure et notes.",
          "La mise en place réunit ce qu’il faut faire pour les commandes de chaque jour.",
          "« Acheter ce qui manque » prépare le bon à partir de vos commandes, moins votre stock.",
        ],
      },
      pt: {
        title: "Encomendas na cozinha, mise en place e compras",
        items: [
          "A cozinha vê cada encomenda em preparo, com dia, hora e notas.",
          "A mise en place reúne o que fazer para as encomendas de cada dia.",
          "«Comprar o que falta» monta a ordem com suas encomendas, menos seu estoque.",
        ],
      },
      zh: {
        title: "预订单接入厨房、备料与采购",
        items: [
          "厨房可看到制作中的每个预订单及其日期、时间和备注。",
          "备料清单汇总每天预订单需要制作的内容。",
          "“采购缺少的食材”根据预订单生成采购单，并减去库存。",
        ],
      },
    },
  },
  {
    // Cotizaciones, eventos y servicios (docs/447).
    version: "2026-12-24",
    tutorialHref: tourHref("salon"),
    content: {
      es: {
        title: "Cotizaciones para eventos y servicios",
        items: [
          "Haz una cotización con personas, validez, anticipo y condiciones, y mándala en PDF sin mostrar tus costos.",
          "Cuando la acepten, pasa a tus encargos con un toque.",
          "Ve lo que te queda antes de decir que sí.",
        ],
      },
      en: {
        title: "Quotes for events and services",
        items: [
          "Make a quote with guests, validity, deposit and terms, and send it as a PDF without showing your costs.",
          "When it is accepted, it becomes a booking in one tap.",
          "See what you keep before you say yes.",
        ],
      },
      da: {
        title: "Tilbud til arrangementer og services",
        items: [
          "Lav et tilbud med personer, gyldighed, depositum og betingelser, og send det som PDF uden dine omkostninger.",
          "Når det accepteres, bliver det til en forudbestilling med ét tryk.",
          "Se, hvad du beholder, før du siger ja.",
        ],
      },
      fr: {
        title: "Devis pour événements et prestations",
        items: [
          "Faites un devis avec personnes, validité, acompte et conditions, et envoyez-le en PDF sans montrer vos coûts.",
          "Une fois accepté, il devient une commande d’un seul geste.",
          "Voyez ce qu’il vous reste avant de dire oui.",
        ],
      },
      pt: {
        title: "Orçamentos para eventos e serviços",
        items: [
          "Faça um orçamento com pessoas, validade, sinal e condições, e envie em PDF sem mostrar seus custos.",
          "Quando aceitarem, vira encomenda com um toque.",
          "Veja o que fica para você antes de dizer sim.",
        ],
      },
      zh: {
        title: "活动与服务报价单",
        items: [
          "制作包含人数、有效期、定金和条款的报价单，以 PDF 发送，不显示您的成本。",
          "客户接受后，一键转为预订单。",
          "答应之前先看看能剩下多少。",
        ],
      },
    },
  },
  {
    // Precio por canal (docs/446).
    version: "2026-12-23",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: {
        title: "Precio propio en cada canal",
        items: [
          "Toca una receta, un menú o un producto y abre «Precio por canal»: escribe cuánto vale en salón, para llevar, a domicilio o en tu app de pedidos. La receta sigue siendo una sola.",
          "Ves el costo y lo que te queda en cada canal, después del impuesto, la comisión y el empaque.",
          "En Configuración → Regional, cada canal acepta también una comisión fija por cuenta y comisión sobre la venta sin impuesto. Desde Chef de Partie.",
        ],
      },
      en: {
        title: "A price of its own in each channel",
        items: [
          "Tap a recipe, menu or product and open “Price by channel”: set what it costs in the dining room, takeaway, delivery or your ordering app. It is still one recipe.",
          "See the cost and what you keep in each channel, after tax, commission and packaging.",
          "In Settings → Regional, each channel also takes a fixed fee per bill and commission on the sale without tax. From Chef de Partie.",
        ],
      },
      da: {
        title: "Egen pris i hver kanal",
        items: [
          "Tryk på en opskrift, en menu eller et produkt, og åbn »Pris pr. kanal«: skriv prisen i restauranten, til takeaway, levering eller i din bestillingsapp. Det er stadig én opskrift.",
          "Se omkostningen og det, du beholder i hver kanal, efter moms, provision og emballage.",
          "I Indstillinger → Regionalt kan hver kanal også have et fast gebyr pr. regning og provision af salget uden moms. Fra Chef de Partie.",
        ],
      },
      fr: {
        title: "Un prix propre à chaque canal",
        items: [
          "Touchez une recette, un menu ou un produit et ouvrez « Prix par canal » : indiquez son prix en salle, à emporter, en livraison ou dans votre application de commande. La recette reste unique.",
          "Voyez le coût et ce qu’il vous reste dans chaque canal, après taxe, commission et emballage.",
          "Dans Paramètres → Régional, chaque canal accepte aussi une commission fixe par addition et une commission sur la vente hors taxe. Dès Chef de Partie.",
        ],
      },
      pt: {
        title: "Preço próprio em cada canal",
        items: [
          "Toque em uma receita, um menu ou um produto e abra «Preço por canal»: escreva quanto vale no salão, para viagem, na entrega ou no seu app de pedidos. A receita continua sendo uma só.",
          "Veja o custo e o que fica em cada canal, depois do imposto, da comissão e da embalagem.",
          "Em Configurações → Regional, cada canal também aceita comissão fixa por conta e comissão sobre a venda sem imposto. A partir do Chef de Partie.",
        ],
      },
      zh: {
        title: "每个渠道单独定价",
        items: [
          "点按配方、菜单或产品，打开“按渠道定价”：分别填写堂食、外带、外送或点餐应用中的价格，配方仍只有一份。",
          "查看各渠道扣除税费、佣金和包装后的成本与剩余金额。",
          "在“设置 → 区域”中，每个渠道还可设置每单固定佣金，以及按不含税销售额计算的佣金。Chef de Partie 及以上套餐可用。",
        ],
      },
    },
  },
  {
    // Encargos, clientes y anticipos (docs/445).
    version: "2026-12-22",
    tutorialHref: tourHref("salon"),
    content: {
      es: {
        title: "POS: encargos con anticipo",
        items: [
          "Nueva pestaña «Encargos»: anota pedidos para otro día con el cliente, la fecha, la hora y lo que lleva.",
          "Registra anticipos y al entregar cobra el saldo, de una o varias formas, o déjalo por cobrar.",
          "Tus clientes quedan guardados con lo que compraron y lo que deben. Desde Sous Chef.",
        ],
      },
      en: {
        title: "POS: bookings with a deposit",
        items: [
          "New “Bookings” tab: take orders for another day with the customer, date, time and what they include.",
          "Record deposits and, on delivery, charge the balance in one or several ways, or leave it to collect.",
          "Your customers are saved with what they bought and what they owe. From Sous Chef.",
        ],
      },
      da: {
        title: "POS: forudbestillinger med depositum",
        items: [
          "Ny fane »Forudbestillinger«: tag ordrer til en anden dag med kunde, dato, tidspunkt og indhold.",
          "Registrér depositum, og opkræv resten ved levering på én eller flere måder, eller lad den stå til gode.",
          "Dine kunder gemmes med det, de har købt, og det, de skylder. Fra Sous Chef.",
        ],
      },
      fr: {
        title: "POS : commandes avec acompte",
        items: [
          "Nouvel onglet « Commandes à l’avance » : notez les commandes pour un autre jour avec le client, la date, l’heure et le contenu.",
          "Enregistrez les acomptes et, à la remise, encaissez le solde d’une ou plusieurs façons, ou laissez-le à encaisser.",
          "Vos clients sont enregistrés avec leurs achats et ce qu’ils doivent. Dès Sous Chef.",
        ],
      },
      pt: {
        title: "POS: encomendas com sinal",
        items: [
          "Nova aba «Encomendas»: anote pedidos para outro dia com cliente, data, hora e o que leva.",
          "Registre sinais e, na entrega, cobre o saldo de uma ou várias formas, ou deixe a receber.",
          "Seus clientes ficam salvos com o que compraram e o que devem. A partir do Sous Chef.",
        ],
      },
      zh: {
        title: "POS：带定金的预订单",
        items: [
          "新增“预订单”标签：登记改日订单，包括客户、日期、时间和内容。",
          "登记定金；交付时可用一种或多种方式收取余额，也可稍后收款。",
          "客户资料会保存购买额和欠款。Sous Chef 及以上套餐可用。",
        ],
      },
    },
  },
  {
    // Rediseño del POS (docs/443).
    version: "2026-12-21",
    tutorialHref: tourHref("salon"),
    content: {
      es: {
        title: "POS: la carta y la cuenta, juntas",
        items: [
          "Toca una mesa y tienes todo en una pantalla: la carta a un lado y la cuenta al otro. Un toque agrega el plato; en la cuenta lo corriges.",
          "Cobra antes de preparar un pedido sin mesa: sigue en Cocina como «Pagado» hasta que tocas «Entregado».",
          "Cocina se lee de lejos: cuántos platos faltan en total y «Todo listo» para un pedido entero. Desde Sous Chef.",
        ],
      },
      en: {
        title: "POS: the menu and the bill, together",
        items: [
          "Tap a table and everything is on one screen: the menu on one side, the bill on the other. One tap adds the dish; fix it on the bill.",
          "Charge before preparing an order without a table: it stays in Kitchen as “Paid” until you tap “Handed over”.",
          "Kitchen reads from a distance: how many of each dish are left and “All ready” for a whole order. From Sous Chef.",
        ],
      },
      da: {
        title: "POS: menukort og regning samlet",
        items: [
          "Tryk på et bord, så er alt på én skærm: menukortet på den ene side og regningen på den anden. Ét tryk tilføjer retten; ret den i regningen.",
          "Tag betaling, før en bestilling uden bord laves: den bliver i Køkken som »Betalt«, indtil du trykker »Udleveret«.",
          "Køkken kan læses på afstand: hvor mange der mangler af hver ret, og »Alt er klar« til en hel bestilling. Fra Sous Chef.",
        ],
      },
      fr: {
        title: "POS : la carte et l'addition, ensemble",
        items: [
          "Touchez une table et tout est sur un seul écran : la carte d'un côté, l'addition de l'autre. Un geste ajoute le plat ; corrigez-le dans l'addition.",
          "Encaissez une commande sans table avant de la préparer : elle reste dans Cuisine comme « Payé » jusqu'à ce que vous touchiez « Remis ».",
          "Cuisine se lit de loin : ce qu'il reste de chaque plat et « Tout est prêt » pour une commande entière. Dès Sous Chef.",
        ],
      },
      pt: {
        title: "POS: o cardápio e a conta, juntos",
        items: [
          "Toque em uma mesa e tudo fica em uma tela: o cardápio de um lado e a conta do outro. Um toque adiciona o prato; corrija na conta.",
          "Cobre um pedido sem mesa antes de preparar: ele continua em Cozinha como “Pago” até você tocar em “Entregue”.",
          "Cozinha se lê de longe: quantos de cada prato faltam e “Tudo pronto” para um pedido inteiro. A partir do Sous Chef.",
        ],
      },
      zh: {
        title: "POS：菜单和账单在同一页面",
        items: [
          "点一张桌子，所有内容都在一个页面：一边是菜单，另一边是账单。点一下即可加菜，在账单里修改。",
          "没有桌位的订单可以先收款再制作：订单会以“已付款”留在厨房，直到你点“已交付”。",
          "厨房页面远处也能看清：每道菜还差多少份，并可用“全部完成”标记整张订单。从 Sous Chef 起可用。",
        ],
      },
    },
  },
  {
    // Canales de venta (docs/442).
    version: "2026-12-20",
    tutorialHref: tourHref("salon"),
    content: {
      es: {
        title: "Canales de venta: cada uno con su precio",
        items: [
          "Di en Configuración → Regional → «Canales de venta» si atiendes en mesas. Sin mesas, el POS abre en tus pedidos.",
          "Agrega tus canales, como una app de pedidos, y sube el precio solo ahí. La app te dice cuánto subir para cubrir la comisión.",
          "El POS y las ventas aplican el precio, la comisión y el impuesto del canal, y Reportes muestra cuánto vendió y cuánto te queda en cada uno. Desde Chef de Partie; el POS, desde Sous Chef.",
        ],
      },
      en: {
        title: "Sales channels: each with its own price",
        items: [
          "In Settings → Regional → “Sales channels”, say whether you serve at tables. Without tables, the POS opens on your orders.",
          "Add your channels, like a delivery app, and raise the price only there. The app tells you how much to raise to cover the commission.",
          "The POS and sales apply the channel's price, commission and tax, and Reports shows what each one sold and what you keep. From Chef de Partie; the POS, from Sous Chef.",
        ],
      },
      da: {
        title: "Salgskanaler: hver med sin egen pris",
        items: [
          "Angiv under Indstillinger → Regional → »Salgskanaler«, om du serverer ved borde. Uden borde åbner POS på dine bestillinger.",
          "Tilføj dine kanaler, f.eks. en bestillingsapp, og hæv kun prisen dér. Appen fortæller, hvor meget der skal til for at dække provisionen.",
          "POS og salg bruger kanalens pris, provision og moms, og Rapporter viser, hvad hver kanal solgte, og hvad du beholder. Fra Chef de Partie; POS fra Sous Chef.",
        ],
      },
      fr: {
        title: "Canaux de vente : chacun avec son prix",
        items: [
          "Dans Paramètres → Régional → « Canaux de vente », indiquez si vous servez à table. Sans tables, le POS s'ouvre sur vos commandes.",
          "Ajoutez vos canaux, comme une appli de commande, et augmentez le prix seulement là. L'application vous dit de combien pour couvrir la commission.",
          "Le POS et les ventes appliquent le prix, la commission et la taxe du canal, et Rapports montre ce que chacun a vendu et ce qu'il vous reste. Dès Chef de Partie ; le POS, dès Sous Chef.",
        ],
      },
      pt: {
        title: "Canais de venda: cada um com seu preço",
        items: [
          "Em Configurações → Regional → “Canais de venda”, diga se você atende em mesas. Sem mesas, o POS abre nos seus pedidos.",
          "Adicione seus canais, como um app de pedidos, e aumente o preço só ali. O app diz quanto aumentar para cobrir a comissão.",
          "O POS e as vendas aplicam o preço, a comissão e o imposto do canal, e Relatórios mostra quanto cada um vendeu e quanto sobra. A partir do Chef de Partie; o POS, a partir do Sous Chef.",
        ],
      },
      zh: {
        title: "销售渠道：每个渠道有自己的价格",
        items: [
          "在“设置 → 区域 → 销售渠道”中说明是否提供桌位。没有桌位时，POS 会直接打开订单。",
          "添加你的渠道，例如外卖平台，并只在那里提高价格。应用会告诉你提高多少才能抵消佣金。",
          "POS 和销售会应用渠道的价格、佣金和税，报表会显示每个渠道的销售额和你留下的金额。从 Chef de Partie 起可用；POS 从 Sous Chef 起可用。",
        ],
      },
    },
  },
  {
    // Impuesto de las compras (docs/439).
    version: "2026-12-19d",
    tutorialHref: tourHref("ordenes-compra"),
    content: {
      es: {
        title: "El impuesto de tus compras, en su lugar",
        items: [
          "Di en Configuración si recuperas el impuesto de tus compras: todo, nada o una parte.",
          "Al recibir una orden o registrar una compra, al costo entra solo lo que no recuperas: 100 + 15 cuesta 100, 115 o lo que corresponda.",
          "Tus precios actuales y tus compras pasadas quedan como están.",
        ],
      },
      en: {
        title: "The tax on your purchases, where it belongs",
        items: [
          "In Settings, say whether you recover the tax on your purchases: all, none or part of it.",
          "When you receive an order or record a purchase, only what you don't recover goes into the cost: 100 + 15 costs 100, 115 or whatever applies.",
          "Your current prices and past purchases stay as they are.",
        ],
      },
      da: {
        title: "Afgiften på dine indkøb, hvor den hører til",
        items: [
          "Angiv under Indstillinger, om du får afgiften på dine indkøb tilbage: hele, intet eller en del.",
          "Når du modtager en ordre eller registrerer et indkøb, indgår kun det, du ikke får tilbage, i kostprisen: 100 + 15 koster 100, 115 eller det, der gælder.",
          "Dine nuværende priser og tidligere indkøb forbliver, som de er.",
        ],
      },
      fr: {
        title: "La taxe de vos achats, à sa place",
        items: [
          "Dans Paramètres, indiquez si vous récupérez la taxe de vos achats : en totalité, pas du tout ou en partie.",
          "À la réception d'une commande ou à l'enregistrement d'un achat, seule la part non récupérée entre dans le coût : 100 + 15 coûte 100, 115 ou ce qui s'applique.",
          "Vos prix actuels et vos achats passés restent inchangés.",
        ],
      },
      pt: {
        title: "O imposto das suas compras, no lugar certo",
        items: [
          "Em Configurações, diga se você recupera o imposto das suas compras: tudo, nada ou uma parte.",
          "Ao receber um pedido ou registrar uma compra, só entra no custo o que você não recupera: 100 + 15 custa 100, 115 ou o que corresponder.",
          "Seus preços atuais e compras passadas ficam como estão.",
        ],
      },
      zh: {
        title: "采购税，归位计算",
        items: [
          "在设置中说明你能否抵扣采购税：全部、不能或部分。",
          "收货或登记采购时，只有不可抵扣的部分计入成本：100 + 15 的成本为 100、115 或相应金额。",
          "现有价格和过往采购保持不变。",
        ],
      },
    },
  },
  {
    // Productos sin receta (docs/438).
    version: "2026-12-19c",
    tutorialHref: tourHref("ventas"),
    content: {
      es: {
        title: "Vende también lo que no lleva receta",
        items: [
          "En Ventas → Productos, crea un agua, un servicio o un paquete sin inventar una receta.",
          "Un producto comprado toma el costo de su ingrediente y lo descuenta del inventario.",
          "Un paquete suma lo que lleva. Un servicio puede ir sin costo, y entonces queda fuera del margen.",
          "Salen en el POS, en el registro de ventas, en las facturas y en tus reportes.",
        ],
      },
      en: {
        title: "Sell what doesn't need a recipe too",
        items: [
          "In Sales → Products, create a water, a service or a package without making up a recipe.",
          "A purchased product takes its ingredient's cost and is deducted from inventory.",
          "A package adds up what's inside. A service can go without a cost, and then it stays out of the margin.",
          "They appear in the POS, the sales log, invoices and your reports.",
        ],
      },
      da: {
        title: "Sælg også det, der ikke har en opskrift",
        items: [
          "Under Salg → Produkter kan du oprette en vand, en ydelse eller en pakke uden at opfinde en opskrift.",
          "Et indkøbt produkt får ingrediensens kostpris og trækkes fra lageret.",
          "En pakke lægger indholdet sammen. En ydelse kan stå uden kostpris og holdes så uden for marginen.",
          "De vises i POS, salgsregistreringen, fakturaer og dine rapporter.",
        ],
      },
      fr: {
        title: "Vendez aussi ce qui n'a pas de recette",
        items: [
          "Dans Ventes → Produits, créez une eau, un service ou un lot sans inventer de recette.",
          "Un produit acheté prend le coût de son ingrédient et est déduit de l'inventaire.",
          "Un lot additionne son contenu. Un service peut rester sans coût ; il est alors hors de la marge.",
          "Ils apparaissent dans le POS, le registre des ventes, les factures et vos rapports.",
        ],
      },
      pt: {
        title: "Venda também o que não tem receita",
        items: [
          "Em Vendas → Produtos, crie uma água, um serviço ou um pacote sem inventar uma receita.",
          "Um produto comprado usa o custo do ingrediente e é descontado do inventário.",
          "Um pacote soma o que leva. Um serviço pode ficar sem custo e, nesse caso, fica fora da margem.",
          "Aparecem no POS, no registro de vendas, nas faturas e nos seus relatórios.",
        ],
      },
      zh: {
        title: "没有配方的商品也能销售",
        items: [
          "在“销售 → 产品”中创建一瓶水、一项服务或一个组合包，无需编造配方。",
          "外购产品使用其食材的成本，并从库存中扣除。",
          "组合包会合计内含物品。服务可以没有成本，此时不计入毛利。",
          "它们会出现在 POS、销售登记、发票和报告中。",
        ],
      },
    },
  },
  {
    // Precio de venta e impuestos en la Ficha (docs/437).
    version: "2026-12-19b",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: {
        title: "El precio de tus recetas, con su impuesto a la vista",
        items: [
          "Si tu negocio cobra impuesto, la Ficha Técnica muestra la venta neta, el impuesto y lo que paga el cliente.",
          "Escribe el precio con o sin impuesto y elige la categoría de cada receta.",
          "Food Cost, margen y ganancia sobre el costo salen juntos, cada uno con su «¿Cómo se calcula?».",
          "Tus recetas guardadas no cambian: tú decides si pasarlas, viendo antes qué cambia.",
        ],
      },
      en: {
        title: "Your recipe prices, with the tax in plain sight",
        items: [
          "If your business charges tax, the Recipe Sheet shows the net sale, the tax and what the customer pays.",
          "Enter the price with or without tax and choose each recipe's category.",
          "Food Cost, margin and markup appear together, each with its “How is it calculated?”.",
          "Your saved recipes don't change: you decide whether to move them, seeing first what changes.",
        ],
      },
      da: {
        title: "Dine opskriftspriser med synlig moms",
        items: [
          "Hvis din virksomhed opkræver moms, viser opskriften nettosalget, momsen og det, kunden betaler.",
          "Skriv prisen med eller uden moms, og vælg kategori for hver opskrift.",
          "Food cost, margin og avance på kostprisen vises samlet, hver med »Hvordan beregnes det?«.",
          "Dine gemte opskrifter ændres ikke: du bestemmer, om de skal flyttes, og ser først, hvad der ændres.",
        ],
      },
      fr: {
        title: "Le prix de vos recettes, taxe bien visible",
        items: [
          "Si votre établissement facture une taxe, la fiche technique montre la vente nette, la taxe et ce que paie le client.",
          "Saisissez le prix avec ou sans taxe et choisissez la catégorie de chaque recette.",
          "Food cost, marge et gain sur le coût s'affichent ensemble, chacun avec son « Comment est-ce calculé ? ».",
          "Vos recettes enregistrées ne changent pas : vous décidez de les passer, en voyant d'abord ce qui change.",
        ],
      },
      pt: {
        title: "O preço das suas receitas, com o imposto à vista",
        items: [
          "Se o seu negócio cobra imposto, a Ficha Técnica mostra a venda líquida, o imposto e o que o cliente paga.",
          "Digite o preço com ou sem imposto e escolha a categoria de cada receita.",
          "Food cost, margem e ganho sobre o custo aparecem juntos, cada um com seu “Como se calcula?”.",
          "Suas receitas salvas não mudam: você decide se quer passá-las, vendo antes o que muda.",
        ],
      },
      zh: {
        title: "配方售价，税款一目了然",
        items: [
          "如果你的店铺收税，技术配方表会显示净售价、税款和顾客支付的金额。",
          "输入含税或不含税的价格，并为每个配方选择类别。",
          "食材成本率、毛利率和成本加成率一起显示，各自附有计算说明。",
          "已保存的配方不会改变：你可以先查看变化，再决定是否更改。",
        ],
      },
    },
  },
  {
    // Perfil fiscal, impuesto guardado en cada venta, facturas y recibo (docs/435).
    version: "2026-12-19a",
    tutorialHref: tourHref("ventas"),
    content: {
      es: {
        title: "Impuestos claros en cada venta",
        items: [
          "Di una vez si cobras impuesto y tus tasas, en Configuración → Regional.",
          "Cada venta guarda el impuesto de su día: cambiar una tasa ya no mueve lo vendido antes.",
          "Las facturas separan el impuesto por tasa y respetan tus precios de carta.",
          "El recibo del POS dice cuánto del total es impuesto.",
          "Reportes suma el impuesto de cada tasa.",
        ],
      },
      en: {
        title: "Clear taxes on every sale",
        items: [
          "Say once whether you charge tax and your rates, in Settings → Regional.",
          "Each sale keeps that day's tax: changing a rate no longer alters past sales.",
          "Invoices separate tax by rate and respect your menu prices.",
          "The POS receipt says how much of the total is tax.",
          "Reports adds up the tax for each rate.",
        ],
      },
      da: {
        title: "Tydelig moms på hvert salg",
        items: [
          "Angiv én gang, om du opkræver moms, og dine satser, i Indstillinger → Regional.",
          "Hvert salg gemmer dagens moms: En ny sats ændrer ikke længere tidligere salg.",
          "Fakturaer viser momsen pr. sats og følger dine menupriser.",
          "POS-kvitteringen viser, hvor meget af totalen der er moms.",
          "Rapporter lægger momsen sammen pr. sats.",
        ],
      },
      fr: {
        title: "Des taxes claires sur chaque vente",
        items: [
          "Indiquez une fois si vous facturez une taxe et vos taux, dans Paramètres → Régional.",
          "Chaque vente garde la taxe du jour : changer un taux ne modifie plus les ventes passées.",
          "Les factures séparent la taxe par taux et respectent les prix de votre carte.",
          "Le reçu du POS indique la part de taxe dans le total.",
          "Les rapports additionnent la taxe de chaque taux.",
        ],
      },
      pt: {
        title: "Impostos claros em cada venda",
        items: [
          "Diga uma vez se você cobra imposto e suas taxas, em Configurações → Regional.",
          "Cada venda guarda o imposto do dia: mudar uma taxa não altera mais o que já foi vendido.",
          "As faturas separam o imposto por taxa e respeitam os preços do cardápio.",
          "O recibo do POS diz quanto do total é imposto.",
          "Os relatórios somam o imposto de cada taxa.",
        ],
      },
      zh: {
        title: "每笔销售的税费一目了然",
        items: [
          "在“设置 → 区域”中设置一次是否收税及税率。",
          "每笔销售保存当天的税费：更改税率不再影响已有销售。",
          "发票按税率单独列出税费，并沿用你的菜单价格。",
          "POS 收据会显示总额中的税费。",
          "报表会汇总各税率的税费。",
        ],
      },
    },
  },
  {
    // MEP por día y por estación, alérgenos más claros, «?» en las pantallas y color en los PDF (docs/431–433).
    version: "2026-12-18c",
    tutorialHref: tourHref("mep"),
    content: {
      es: {
        title: "La MEP, a tu manera",
        items: [
          "Elige qué se prepara cada día y cuánto. Repite el plan de otro día con un toque.",
          "Pasa una preparación a otra estación o agrega una que no está en el menú.",
          "Alérgenos de la Ficha Técnica, más claros: qué contiene, para quién es apto y qué trazas puede tener.",
          "Menos texto en las pantallas: la explicación está en el «?» junto a cada título.",
          "Tus PDF usan el color de tu negocio también en las gráficas y los recibos. Quitamos la Ficha rápida: quedan la de cocina y la administrativa.",
        ],
      },
      en: {
        title: "Your MEP, your way",
        items: [
          "Choose what gets prepped each day and how much. Repeat another day's plan with one tap.",
          "Move a prep to another station, or add one that isn't on the menu.",
          "Clearer allergens in the Recipe Sheet: what it contains, who it suits and which traces it may have.",
          "Less text on screen: the explanation is in the “?” next to each title.",
          "Your PDFs now use your business color in charts and receipts too. We removed the Quick sheet: the kitchen and admin copies remain.",
        ],
      },
      da: {
        title: "Din MEP, på din måde",
        items: [
          "Vælg, hvad der skal forberedes hver dag, og hvor meget. Gentag en anden dags plan med ét tryk.",
          "Flyt en forberedelse til en anden station, eller tilføj en, der ikke er i menuen.",
          "Tydeligere allergener i den tekniske opskrift: hvad den indeholder, hvem den egner sig til, og hvilke spor den kan have.",
          "Mindre tekst på skærmen: forklaringen ligger i »?« ved siden af hver titel.",
          "Dine PDF'er bruger nu også din forretnings farve i grafer og kvitteringer. Vi har fjernet den hurtige udgave: køkkenkopien og den administrative er tilbage.",
        ],
      },
      fr: {
        title: "Votre MEP, à votre façon",
        items: [
          "Choisissez ce qui se prépare chaque jour et en quelle quantité. Répétez le plan d'un autre jour d'un geste.",
          "Passez une préparation à un autre poste ou ajoutez-en une qui n'est pas au menu.",
          "Allergènes plus clairs dans la fiche technique : ce que le plat contient, à qui il convient et les traces possibles.",
          "Moins de texte à l'écran : l'explication se trouve dans le « ? » à côté de chaque titre.",
          "Vos PDF utilisent la couleur de votre établissement aussi dans les graphiques et les reçus. La fiche rapide est supprimée : restent la copie de cuisine et l'administrative.",
        ],
      },
      pt: {
        title: "A MEP, do seu jeito",
        items: [
          "Escolha o que se prepara em cada dia e quanto. Repita o plano de outro dia com um toque.",
          "Passe um preparo para outra estação ou adicione um que não está no menu.",
          "Alergênicos mais claros na Ficha Técnica: o que contém, para quem é adequado e quais traços pode ter.",
          "Menos texto nas telas: a explicação está no «?» ao lado de cada título.",
          "Seus PDF usam a cor do seu negócio também nos gráficos e recibos. Tiramos a Ficha rápida: ficam a de cozinha e a administrativa.",
        ],
      },
      zh: {
        title: "按你的方式安排 MEP",
        items: [
          "选择每天要准备什么、准备多少。一键重复其他日期的安排。",
          "把准备项目移到其他工作站，或添加菜单以外的项目。",
          "技术配方表中的过敏原更清楚：含有什么、适合标注为什么、可能含哪些微量成分。",
          "屏幕文字更少：说明都在每个标题旁的「?」里。",
          "PDF 的图表和收据也使用你店铺的颜色。我们取消了快速版：保留厨房版和管理版。",
        ],
      },
    },
  },
  {
    // PDF administrativo completo: precio explicado y subrecetas por dentro (docs/430).
    version: "2026-12-18b",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: {
        title: "El PDF administrativo, completo",
        items: [
          "El desglose va del costo al precio de venta, y cada línea dice qué es: ingredientes, gastos, ISV, comisión, ganancia y redondeo.",
          "Cada subreceta sale abierta: qué lleva, cuánto usa este plato y cuánto cuesta.",
          "Los ingredientes muestran proveedor, merma y su % del costo.",
          "La copia de cocina marca las subrecetas e incluye las notas.",
        ],
      },
      en: {
        title: "The complete admin PDF",
        items: [
          "The breakdown goes from cost to sale price, and each line says what it is: ingredients, expenses, tax, commission, profit and rounding.",
          "Each sub-recipe is opened up: what it contains, how much this dish uses and what it costs.",
          "Ingredients show supplier, waste and their % of the cost.",
          "The kitchen copy marks sub-recipes and includes the notes.",
        ],
      },
      da: {
        title: "Den komplette administrative PDF",
        items: [
          "Fordelingen går fra kostpris til salgspris, og hver linje siger, hvad den er: ingredienser, udgifter, skat, provision, fortjeneste og afrunding.",
          "Hver delopskrift er foldet ud: hvad den indeholder, hvor meget retten bruger, og hvad det koster.",
          "Ingredienserne viser leverandør, svind og deres % af kostprisen.",
          "Køkkenkopien markerer delopskrifter og har noterne med.",
        ],
      },
      fr: {
        title: "Le PDF administratif, complet",
        items: [
          "La répartition va du coût au prix de vente, et chaque ligne dit à quoi elle correspond : ingrédients, dépenses, taxe, commission, bénéfice et arrondi.",
          "Chaque sous-recette est détaillée : ce qu'elle contient, la quantité utilisée par ce plat et son coût.",
          "Les ingrédients indiquent le fournisseur, la perte et leur % du coût.",
          "La copie de cuisine signale les sous-recettes et inclut les notes.",
        ],
      },
      pt: {
        title: "O PDF administrativo, completo",
        items: [
          "O detalhamento vai do custo ao preço de venda, e cada linha diz o que é: ingredientes, despesas, imposto, comissão, lucro e arredondamento.",
          "Cada sub-receita aparece aberta: o que leva, quanto este prato usa e quanto custa.",
          "Os ingredientes mostram fornecedor, perda e sua % do custo.",
          "A cópia de cozinha marca as sub-receitas e inclui as notas.",
        ],
      },
      zh: {
        title: "完整的管理版 PDF",
        items: [
          "明细从成本一直列到售价，每一行都说明是什么：食材、开支、税、佣金、利润和取整。",
          "每个子配方都会展开：包含什么、这道菜用了多少、成本是多少。",
          "食材显示供应商、损耗和占成本的百分比。",
          "厨房版会标出子配方，并包含备注。",
        ],
      },
    },
  },
  {
    // PDF de cocina y administrativo, minimalistas (docs/429).
    version: "2026-12-18",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: {
        title: "PDF de recetas más limpios",
        items: [
          "La copia administrativa ahora es blanca y sencilla: arriba, en grande, el costo, el precio, la ganancia y el margen; debajo, los ingredientes y el desglose.",
          "La copia de cocina deja a la vista lo que se usa al cocinar: cantidades en negrita y pasos con letra grande.",
          "Las cifras y los datos son los mismos de siempre.",
        ],
      },
      en: {
        title: "Cleaner recipe PDFs",
        items: [
          "The admin copy is now white and simple: cost, price, profit and margin in large type at the top; ingredients and breakdown below.",
          "The kitchen copy keeps in view what you use while cooking: bold quantities and steps in large type.",
          "The figures and data are the same as always.",
        ],
      },
      da: {
        title: "Enklere opskrifts-PDF'er",
        items: [
          "Administrationskopien er nu hvid og enkel: øverst, med stor skrift, kostpris, pris, fortjeneste og margin; nedenunder ingredienser og fordeling.",
          "Køkkenkopien viser det, du bruger, når du laver mad: mængder med fed og trin med stor skrift.",
          "Tallene og oplysningerne er de samme som altid.",
        ],
      },
      fr: {
        title: "Des PDF de recettes plus clairs",
        items: [
          "La copie administrative est maintenant blanche et simple : en haut, en grand, le coût, le prix, le bénéfice et la marge ; en dessous, les ingrédients et la répartition.",
          "La copie de cuisine met en avant ce qui sert en cuisinant : quantités en gras et étapes en grands caractères.",
          "Les chiffres et les données restent les mêmes.",
        ],
      },
      pt: {
        title: "PDF de receitas mais limpos",
        items: [
          "A cópia administrativa agora é branca e simples: no topo, em destaque, o custo, o preço, o lucro e a margem; abaixo, os ingredientes e o detalhamento.",
          "A cópia de cozinha deixa à vista o que se usa ao cozinhar: quantidades em negrito e passos com letra grande.",
          "Os números e os dados são os mesmos de sempre.",
        ],
      },
      zh: {
        title: "更简洁的配方 PDF",
        items: [
          "管理版改为简洁的白色版面：顶部用大字显示成本、价格、利润和利润率，下方是食材和构成明细。",
          "厨房版突出烹饪时要看的内容：加粗的用量和大字号的步骤。",
          "数字和数据与以前完全一致。",
        ],
      },
    },
  },
  {
    // Reportes: «Tus negocios», inventario por estación y solo negocios propios en el Dashboard (docs/428).
    version: "2026-12-17b",
    tutorialHref: tourHref("estadisticas"),
    content: {
      es: {
        title: "Reportes: tus negocios y tus estaciones",
        items: [
          "En Reportes → Finanzas de tu Dashboard, «Tus negocios» muestra cada negocio que creaste: ventas netas, food cost, margen, inventario y último conteo, con un botón a sus reportes.",
          "En Reportes → Panorama, «Inventario por estación» muestra cuánto vale lo de cada estación y cuándo se contó.",
          "Las ventas de tu Dashboard ya no suman las de negocios de otras personas donde eres parte del equipo.",
        ],
      },
      en: {
        title: "Reports: your businesses and your stations",
        items: [
          "In Reports → Finance on your Dashboard, «Your businesses» shows each business you created: net sales, food cost, margin, inventory and last count, with a button to its reports.",
          "In Reports → Overview, «Inventory by station» shows what each station holds and when it was counted.",
          "Your Dashboard sales no longer include businesses of other people where you're on the team.",
        ],
      },
      da: {
        title: "Rapporter: dine virksomheder og stationer",
        items: [
          "I Rapporter → Økonomi på dit Dashboard viser «Dine virksomheder» hver virksomhed, du har oprettet: nettosalg, food cost, margin, lager og sidste optælling, med en knap til dens rapporter.",
          "I Rapporter → Overblik viser «Lager pr. station», hvad hver station er værd, og hvornår den blev talt.",
          "Salget på dit Dashboard medregner ikke længere andres virksomheder, hvor du er på holdet.",
        ],
      },
      fr: {
        title: "Rapports : vos établissements et vos postes",
        items: [
          "Dans Rapports → Finances de votre Dashboard, « Vos établissements » montre chaque établissement que vous avez créé : ventes nettes, food cost, marge, stock et dernier comptage, avec un bouton vers ses rapports.",
          "Dans Rapports → Vue d'ensemble, « Stock par poste » montre ce que vaut chaque poste et quand il a été compté.",
          "Les ventes de votre Dashboard n'incluent plus les établissements d'autres personnes dont vous faites partie de l'équipe.",
        ],
      },
      pt: {
        title: "Relatórios: seus negócios e suas estações",
        items: [
          "Em Relatórios → Finanças do seu Dashboard, «Seus negócios» mostra cada negócio que você criou: vendas líquidas, food cost, margem, estoque e última contagem, com um botão para os relatórios dele.",
          "Em Relatórios → Panorama, «Estoque por estação» mostra quanto vale cada estação e quando foi contada.",
          "As vendas do seu Dashboard não somam mais as de negócios de outras pessoas em que você faz parte da equipe.",
        ],
      },
      zh: {
        title: "报表：你的商户和工作站",
        items: [
          "在仪表盘的「报表 → 财务」中，「你的商户」会显示你创建的每个商户：净销售额、食材成本、利润、库存和上次盘点，并可一键打开其报表。",
          "在「报表 → 概览」中，「各工作站库存」会显示每个工作站的价值和盘点时间。",
          "你的仪表盘销售额不再计入你作为团队成员加入的他人商户。",
        ],
      },
    },
  },
  {
    // Tutorial después de importar en la bienvenida, «Saltar esta parte» e importar en la Ficha (docs/427).
    version: "2026-12-17",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: {
        title: "Un tutorial más a tu medida",
        items: [
          "Si importas tus datos en la bienvenida, el tutorial empieza solo en el Dashboard y no te pide agregar ingredientes ni crear recetas: te explica cada módulo.",
          "Ahora puedes saltar una parte del tutorial con «Saltar esta parte», saltarlo entero o cerrarlo y retomarlo. «Reiniciar tutorial» lo vuelve a empezar.",
          "La primera vez que entras a la Ficha Técnica sin recetas, te ofrece importar la que ya tienes escrita.",
        ],
      },
      en: {
        title: "A tutorial that fits you better",
        items: [
          "If you import your data at the welcome, the tutorial starts on its own on the Dashboard and doesn't ask you to add ingredients or create recipes: it explains each module.",
          "You can now skip one part of the tutorial with «Skip this part», skip it entirely, or close it and pick it up later. «Restart tutorial» starts it again.",
          "The first time you open the Recipe Sheet with no recipes, it offers to import the one you already have written.",
        ],
      },
      da: {
        title: "En vejledning, der passer bedre til dig",
        items: [
          "Importerer du dine data ved velkomsten, starter vejledningen af sig selv på Dashboard og beder dig ikke tilføje ingredienser eller oprette opskrifter: den forklarer hvert modul.",
          "Nu kan du springe en del af vejledningen over med «Spring denne del over», springe det hele over eller lukke den og fortsætte senere. «Genstart tutorial» starter forfra.",
          "Første gang du åbner opskriftsarket uden opskrifter, tilbyder det at importere den, du allerede har skrevet.",
        ],
      },
      fr: {
        title: "Un tutoriel plus adapté",
        items: [
          "Si vous importez vos données à l'accueil, le tutoriel démarre seul sur le Dashboard et ne vous demande pas d'ajouter des ingrédients ni de créer des recettes : il explique chaque module.",
          "Vous pouvez maintenant passer une partie du tutoriel avec « Passer cette partie », le passer en entier ou le fermer et le reprendre plus tard. « Redémarrer le tutoriel » le recommence.",
          "La première fois que vous ouvrez la fiche technique sans recettes, elle vous propose d'importer celle que vous avez déjà écrite.",
        ],
      },
      pt: {
        title: "Um tutorial mais do seu jeito",
        items: [
          "Se você importar seus dados nas boas-vindas, o tutorial começa sozinho no Dashboard e não pede para adicionar ingredientes nem criar receitas: explica cada módulo.",
          "Agora você pode pular uma parte do tutorial com «Pular esta parte», pular tudo ou fechá-lo e retomar depois. «Reiniciar tutorial» começa de novo.",
          "Na primeira vez que você entra na Ficha Técnica sem receitas, ela oferece importar a que você já tem escrita.",
        ],
      },
      zh: {
        title: "更贴合你的教程",
        items: [
          "如果你在欢迎页导入了数据，教程会在仪表盘自动开始，不会要求你添加食材或创建配方，只介绍各个模块。",
          "现在可以用「跳过这一部分」跳过教程的某一部分，也可以跳过整个教程，或关闭后稍后继续。「重新开始教程」可以从头再来。",
          "第一次在没有配方时打开技术配方表，会提示你导入已写好的配方。",
        ],
      },
    },
  },
  {
    // Presentación desde Inventario, guardada también en Ingredientes (docs/426).
    version: "2026-12-15d",
    tutorialHref: tourHref("inventario"),
    content: {
      es: {
        title: "Presentación desde Inventario",
        items: ["Si un producto no tiene presentación, la eliges en Inventario (en la columna «Presentación» o en su panel) con la misma lista de Ingredientes, y se guarda también ahí."],
      },
      en: {
        title: "Packaging from Inventory",
        items: ["If a product has no packaging, choose it in Inventory (in the «Packaging» column or its panel) from the same list as Ingredients, and it's saved there too."],
      },
      da: {
        title: "Emballage fra Lager",
        items: ["Har en vare ingen emballage, vælger du den under Lager (i kolonnen «Emballage» eller i dens panel) fra samme liste som Ingredienser, og den gemmes også dér."],
      },
      fr: {
        title: "Conditionnement depuis l'Inventaire",
        items: ["Si un produit n'a pas de conditionnement, choisissez-le dans Inventaire (colonne « Conditionnement » ou son panneau) dans la même liste qu'Ingrédients : il y est aussi enregistré."],
      },
      pt: {
        title: "Apresentação pelo Estoque",
        items: ["Se um produto não tem apresentação, escolha no Estoque (na coluna «Apresentação» ou no painel) com a mesma lista de Ingredientes, e ela é salva lá também."],
      },
      zh: {
        title: "在库存中设置包装",
        items: ["如果产品没有包装，可在库存中（「包装」列或其面板）从与食材相同的列表中选择，也会保存到食材中。"],
      },
    },
  },
  {
    // Inventario Fase 2: estaciones de trabajo compartidas con la Mise en Place (docs/424).
    version: "2026-12-15c",
    tutorialHref: tourHref("inventario"),
    content: {
      es: {
        title: "Estaciones de trabajo en Inventario y Mise en Place",
        items: [
          "En Inventario → «Acciones» → «Organizar por estaciones», la app te sugiere una estación por cada sección de tus recetas (Pastelería, Cocina caliente…), con sus productos. Es opcional.",
          "La pestaña «Estaciones» muestra cuántos productos lleva contados cada una, lo que hay que reponer y su último conteo.",
          "«Contar estación» cuenta solo sus productos; el resto del inventario no cambia.",
          "En la Mise en Place, la vista por sección agrupa por estación, y desde cada estación abres la suya.",
          "El stock sigue siendo uno solo: un producto en dos estaciones no se cuenta dos veces.",
        ],
      },
      en: {
        title: "Work stations in Inventory and Mise en Place",
        items: [
          "In Inventory → «Actions» → «Organize by stations», the app suggests one station per section of your recipes (Pastry, Hot line…), with their products. It's optional.",
          "The «Stations» tab shows how many products each one has counted, what needs restocking and its last count.",
          "«Count station» counts only its products; the rest of the inventory doesn't change.",
          "In the Mise en Place, the by-section view groups by station, and each station opens its own.",
          "Stock stays a single count: a product in two stations isn't counted twice.",
        ],
      },
      da: {
        title: "Arbejdsstationer i Lager og Mise en Place",
        items: [
          "Under Lager → «Handlinger» → «Organisér efter stationer» foreslår appen én station pr. sektion i dine opskrifter (Konditori, Varmt køkken…) med deres varer. Det er valgfrit.",
          "Fanen «Stationer» viser, hvor mange varer hver station har optalt, hvad der skal genopfyldes, og seneste optælling.",
          "«Optæl station» optæller kun dens varer; resten af lageret ændres ikke.",
          "I Mise en Place samler visningen pr. sektion efter station, og hver station åbner sin egen.",
          "Lageret er stadig ét: en vare i to stationer tælles ikke to gange.",
        ],
      },
      fr: {
        title: "Postes de travail dans Inventaire et Mise en Place",
        items: [
          "Dans Inventaire → « Actions » → « Organiser par postes », l'app propose un poste par section de vos recettes (Pâtisserie, Cuisine chaude…), avec leurs produits. C'est facultatif.",
          "L'onglet « Postes » indique combien de produits chacun a comptés, ce qu'il faut réapprovisionner et son dernier comptage.",
          "« Compter le poste » ne compte que ses produits ; le reste de l'inventaire ne change pas.",
          "Dans la Mise en Place, la vue par section regroupe par poste, et chaque poste ouvre la sienne.",
          "Le stock reste unique : un produit dans deux postes n'est pas compté deux fois.",
        ],
      },
      pt: {
        title: "Estações de trabalho no Estoque e na Mise en Place",
        items: [
          "Em Estoque → «Ações» → «Organizar por estações», o app sugere uma estação por seção das suas receitas (Confeitaria, Cozinha quente…), com os produtos delas. É opcional.",
          "A aba «Estações» mostra quantos produtos cada uma já contou, o que falta repor e a última contagem.",
          "«Contar estação» conta só os produtos dela; o resto do estoque não muda.",
          "Na Mise en Place, a visão por seção agrupa por estação, e cada estação abre a sua.",
          "O estoque continua sendo um só: um produto em duas estações não é contado duas vezes.",
        ],
      },
      zh: {
        title: "库存与备料中的工作站",
        items: [
          "在库存 →「操作」→「按工作站整理」中，应用会按配方的每个分区（甜点、热厨……）建议一个工作站，并带上相关产品。此功能可选。",
          "「工作站」标签显示每个工作站已盘点多少产品、需补货的产品及上次盘点。",
          "「盘点工作站」只盘点该工作站的产品，其余库存不变。",
          "在备料中，按分区查看会按工作站归组，每个工作站都能打开自己的备料。",
          "库存仍然只有一份：一个产品属于两个工作站也不会重复计算。",
        ],
      },
    },
  },
  {
    // Inventario Fase 1: existencias, estados con texto, desglose del estimado y conteo vacío ≠ 0 (docs/423).
    version: "2026-12-15b",
    tutorialHref: tourHref("inventario"),
    content: {
      es: {
        title: "Inventario más claro: contar, reponer y ver de dónde sale cada número",
        items: [
          "«Contar existencias» es el botón principal; lo demás (agregar, pérdida, recibir compra, importar conteo, PDF) está en «Acciones».",
          "Cada producto dice su estado con texto: Disponible, Stock bajo, Reponer, Agotado o Sin contar. Las cifras de arriba filtran la lista.",
          "Al tocar un producto ves su stock estimado y de dónde sale: último conteo + compras − ventas − pérdidas.",
          "Al contar, lo que dejas vacío no cambia y un 0 se guarda como agotado. Antes un 0 no se guardaba.",
          "«Qué hacer hoy» en el Dashboard muestra solo lo que hay que hacer.",
        ],
      },
      en: {
        title: "Clearer inventory: count, restock and see where each number comes from",
        items: [
          "«Count stock» is the main button; everything else (add, loss, receive a purchase, import a count, PDF) is under «Actions».",
          "Each product shows its status in words: In stock, Low stock, Restock, Out of stock or Not counted. The figures at the top filter the list.",
          "Tap a product to see its estimated stock and where it comes from: last count + purchases − sales − losses.",
          "When counting, anything left empty stays as it was and a 0 is saved as out of stock. Before, a 0 wasn't saved.",
          "«What to do today» on the Dashboard shows only what needs doing.",
        ],
      },
      da: {
        title: "Tydeligere lager: optæl, genopfyld og se, hvor hvert tal kommer fra",
        items: [
          "«Optæl lager» er hovedknappen; resten (tilføj, svind, modtag køb, importér optælling, PDF) ligger under «Handlinger».",
          "Hver vare viser sin status med tekst: På lager, Lavt lager, Genopfyld, Udsolgt eller Ikke optalt. Tallene øverst filtrerer listen.",
          "Tryk på en vare for at se det anslåede lager og hvor det kommer fra: seneste optælling + køb − salg − svind.",
          "Ved optælling ændres tomme felter ikke, og 0 gemmes som udsolgt. Før blev 0 ikke gemt.",
          "«Hvad skal du gøre i dag» på Dashboard viser kun det, der skal gøres.",
        ],
      },
      fr: {
        title: "Un stock plus clair : compter, réapprovisionner et voir d'où vient chaque chiffre",
        items: [
          "« Compter le stock » est le bouton principal ; le reste (ajouter, perte, recevoir un achat, importer un comptage, PDF) est dans « Actions ».",
          "Chaque produit affiche son statut en toutes lettres : Disponible, Stock bas, À commander, En rupture ou Non compté. Les chiffres en haut filtrent la liste.",
          "Touchez un produit pour voir son stock estimé et son origine : dernier comptage + achats − ventes − pertes.",
          "Au comptage, ce que vous laissez vide ne change pas et un 0 est enregistré comme rupture. Avant, un 0 n'était pas enregistré.",
          "« À faire aujourd'hui » sur le tableau de bord n'affiche que ce qu'il faut faire.",
        ],
      },
      pt: {
        title: "Estoque mais claro: contar, repor e ver de onde vem cada número",
        items: [
          "«Contar estoque» é o botão principal; o resto (adicionar, perda, receber compra, importar contagem, PDF) fica em «Ações».",
          "Cada produto mostra o estado por escrito: Disponível, Estoque baixo, Repor, Esgotado ou Sem contagem. Os números no topo filtram a lista.",
          "Toque em um produto para ver o estoque estimado e de onde ele vem: última contagem + compras − vendas − perdas.",
          "Ao contar, o que ficar vazio não muda e um 0 é salvo como esgotado. Antes, um 0 não era salvo.",
          "«O que fazer hoje» no Dashboard mostra só o que precisa ser feito.",
        ],
      },
      zh: {
        title: "库存更清楚：盘点、补货，并看懂每个数字的来源",
        items: [
          "「盘点库存」是主按钮；其他操作（添加、损耗、收货、导入盘点、PDF）都在「操作」里。",
          "每个产品都用文字显示状态：有库存、库存偏低、需补货、缺货或未盘点。顶部的数字可以筛选列表。",
          "点开产品即可看到估计库存及其来源：上次盘点 + 采购 − 销售 − 损耗。",
          "盘点时留空的不会改变，填 0 会记为缺货。以前填 0 不会保存。",
          "仪表板的「今天要做的事」只显示需要处理的事项。",
        ],
      },
    },
  },
  {
    // Arrastrar y soltar en toda la app, menú de importar, ingredientes nuevos y alérgenos (docs/421).
    version: "2026-12-15",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: {
        title: "Arrastra y suelta: fotos, PDF, Excel, Word y más",
        items: [
          "Arrastra un archivo a cualquier ventana de importar (o a Mis Recetas y a la bienvenida) y se importa solo; ya no hace falta buscar el botón.",
          "Importar receta empieza con una zona grande para soltar o elegir el archivo, y debajo tomar foto, pegar texto o usar un enlace.",
          "Al revisar una receta importada, los ingredientes que no están en tu lista se marcan en azul, y en amarillo los que van sin precio. Los ingredientes sin precio también te los recordamos en el Dashboard y en Ingredientes.",
          "Si al guardar falta algo en la Ficha Técnica (como la clasificación), la pantalla te lleva a ese campo y lo marca.",
          "En Ingredientes ves los alérgenos de cada uno en la lista; en la Ficha, el «?» de Alérgenos explica de dónde salen. La foto de la receta se quita con la X de la esquina.",
        ],
      },
      en: {
        title: "Drag and drop: photos, PDFs, Excel, Word and more",
        items: [
          "Drag a file onto any import window (or onto My Recipes and the welcome screen) and it imports on its own; no need to look for the button.",
          "Import recipe now starts with a big area to drop or choose the file, with take a photo, paste text or use a link below it.",
          "When reviewing an imported recipe, ingredients that aren't in your list are marked in blue, and those without a price in yellow. Ingredients without a price are also flagged on the Dashboard and in Ingredients.",
          "If something is missing when you save the Recipe Sheet (like the classification), the screen takes you to that field and highlights it.",
          "In Ingredients you see each one's allergens in the list; in the Recipe Sheet, the \"?\" next to Allergens explains where they come from. The recipe photo is removed with the X in the corner.",
        ],
      },
      da: {
        title: "Træk og slip: fotos, PDF, Excel, Word og mere",
        items: [
          "Træk en fil ind i et vilkårligt importvindue (eller på Mine opskrifter og velkomstskærmen), så importeres den af sig selv; du behøver ikke lede efter knappen.",
          "Importér opskrift starter nu med et stort felt, hvor du slipper eller vælger filen, og nedenunder tag et foto, indsæt tekst eller brug et link.",
          "Når du tjekker en importeret opskrift, markeres ingredienser, der ikke er på din liste, med blåt og dem uden pris med gult. Ingredienser uden pris vises også på Dashboard og i Ingredienser.",
          "Mangler der noget, når du gemmer opskriftsarket (fx kategorien), fører skærmen dig hen til feltet og markerer det.",
          "I Ingredienser ser du hver ingrediens' allergener på listen; i opskriftsarket forklarer »?« ved Allergener, hvor de kommer fra. Opskriftens foto fjernes med X'et i hjørnet.",
        ],
      },
      fr: {
        title: "Glisser-déposer : photos, PDF, Excel, Word et plus",
        items: [
          "Glissez un fichier sur n'importe quelle fenêtre d'import (ou sur Mes recettes et l'écran d'accueil) et il s'importe tout seul ; plus besoin de chercher le bouton.",
          "Importer une recette commence par une grande zone pour déposer ou choisir le fichier, avec en dessous prendre une photo, coller du texte ou utiliser un lien.",
          "En vérifiant une recette importée, les ingrédients absents de votre liste sont marqués en bleu, et ceux sans prix en jaune. Les ingrédients sans prix sont aussi signalés sur le Dashboard et dans Ingrédients.",
          "S'il manque quelque chose à l'enregistrement de la fiche technique (comme la classification), l'écran vous amène au champ et le met en évidence.",
          "Dans Ingrédients, vous voyez les allergènes de chacun dans la liste ; dans la fiche technique, le « ? » à côté d'Allergènes explique d'où ils viennent. La photo de la recette se retire avec le X dans le coin.",
        ],
      },
      pt: {
        title: "Arraste e solte: fotos, PDF, Excel, Word e mais",
        items: [
          "Arraste um arquivo para qualquer janela de importar (ou para Minhas Receitas e a tela de boas-vindas) e ele é importado sozinho; não precisa procurar o botão.",
          "Importar receita agora começa com uma área grande para soltar ou escolher o arquivo e, abaixo, tirar foto, colar texto ou usar um link.",
          "Ao revisar uma receita importada, os ingredientes que não estão na sua lista ficam marcados em azul, e os sem preço em amarelo. Os ingredientes sem preço também aparecem no Dashboard e em Ingredientes.",
          "Se faltar algo ao salvar a ficha técnica (como a classificação), a tela leva você até o campo e o destaca.",
          "Em Ingredientes você vê os alérgenos de cada um na lista; na ficha técnica, o \"?\" de Alérgenos explica de onde eles vêm. A foto da receita é removida com o X no canto.",
        ],
      },
      zh: {
        title: "拖放导入：照片、PDF、Excel、Word 等",
        items: [
          "把文件拖到任意导入窗口（或「我的配方」和欢迎页面）即可自动导入，不用再找按钮。",
          "「导入配方」现在以一个大的拖放区开始，可拖入或选择文件；下方可以拍照、粘贴文本或使用链接。",
          "检查导入的配方时，不在你列表中的食材会以蓝色标出，没有价格的以黄色标出。没有价格的食材也会在仪表板和「食材」中提醒你。",
          "保存技术配方表时如果缺少内容（例如分类），页面会带你到该字段并标出来。",
          "在「食材」列表中可以看到每种食材的过敏原；在技术配方表中，「过敏原」旁的「?」会说明它们来自哪里。配方照片可用角落的 X 删除。",
        ],
      },
    },
  },
  {
    // Varias recetas de un mismo archivo: se eligen y se guardan juntas con su costo (docs/415).
    version: "2026-12-12b",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: {
        title: "Trae varias recetas de un mismo archivo",
        items: [
          "En Mis Recetas → «Importar receta», sube un PDF (con texto o escaneado), un Word, un texto o un Excel con una receta por hoja: si trae varias recetas, te mostramos la lista para elegir cuáles traer.",
          "Se guardan juntas directo en Mis Recetas, cada una con su costo y su precio sugerido. Un ingrediente nuevo que sale en varias recetas se crea una sola vez.",
          "Al terminar ves la lista de lo que se importó. Si eliges una sola, sigue como siempre: la revisas y se abre en la Ficha Técnica.",
        ],
      },
      en: {
        title: "Bring several recipes from one file",
        items: [
          "In My Recipes → \"Import recipe\", upload a PDF (with text or scanned), a Word file, a text file or an Excel with one recipe per sheet: if it has several recipes, we show you the list so you can choose which ones to bring.",
          "They're saved together straight to My Recipes, each with its cost and suggested price. A new ingredient that appears in several recipes is created only once.",
          "When it's done you see the list of what was imported. If you choose just one, it works as always: you review it and it opens in the Recipe Sheet.",
        ],
      },
      da: {
        title: "Hent flere opskrifter fra én fil",
        items: [
          "Under Mine opskrifter → \"Importér opskrift\" kan du uploade en PDF (med tekst eller scannet), en Word-fil, en tekstfil eller en Excel med én opskrift pr. ark: har den flere opskrifter, viser vi listen, så du kan vælge, hvilke du vil hente.",
          "De gemmes samlet direkte i Mine opskrifter, hver med sin kostpris og foreslåede pris. En ny ingrediens, der optræder i flere opskrifter, oprettes kun én gang.",
          "Til sidst ser du listen over det, der blev importeret. Vælger du kun én, fungerer det som altid: du tjekker den, og den åbnes i opskriftsarket.",
        ],
      },
      fr: {
        title: "Importez plusieurs recettes d'un même fichier",
        items: [
          "Dans Mes recettes → « Importer une recette », téléversez un PDF (avec texte ou scanné), un Word, un texte ou un Excel avec une recette par feuille : s'il contient plusieurs recettes, nous vous montrons la liste pour choisir celles à importer.",
          "Elles sont enregistrées ensemble directement dans Mes recettes, chacune avec son coût et son prix suggéré. Un nouvel ingrédient présent dans plusieurs recettes n'est créé qu'une fois.",
          "À la fin, vous voyez la liste de ce qui a été importé. Si vous n'en choisissez qu'une, rien ne change : vous la vérifiez et elle s'ouvre dans la fiche technique.",
        ],
      },
      pt: {
        title: "Traga várias receitas de um mesmo arquivo",
        items: [
          "Em Minhas Receitas → \"Importar receita\", envie um PDF (com texto ou escaneado), um Word, um texto ou um Excel com uma receita por aba: se tiver várias receitas, mostramos a lista para você escolher quais trazer.",
          "Elas são salvas juntas direto em Minhas receitas, cada uma com seu custo e preço sugerido. Um ingrediente novo que aparece em várias receitas é criado uma só vez.",
          "No final você vê a lista do que foi importado. Se escolher só uma, segue como sempre: você revisa e ela abre na ficha técnica.",
        ],
      },
      zh: {
        title: "从一个文件导入多个配方",
        items: [
          "在「我的配方」→「导入配方」中，上传 PDF（文字版或扫描版）、Word、文本，或每个工作表一个配方的 Excel：如果里面有多个配方，我们会列出来，让你选择要导入哪些。",
          "它们会一起直接保存到我的配方，每个都带有成本和建议售价。在多个配方中出现的新食材只创建一次。",
          "完成后可以看到导入内容的列表。如果只选一个，流程照旧：检查后在技术配方表中打开。",
        ],
      },
    },
  },
  {
    // Menú de Importar receta, foto con su texto leído y bienvenida que importa ahí mismo (docs/412).
    version: "2026-12-12a",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: {
        title: "Importar una receta: primero eliges cómo",
        items: [
          "En Mis Recetas → «Importar receta» ahora eliges primero la forma: foto, archivo, texto, enlace o desde cero en la Ficha Técnica.",
          "Con una foto ves primero el texto que se leyó, al lado de la foto, para corregirlo antes de analizar la receta.",
          "Al crear tu cuenta, la bienvenida importa tus ingredientes y tus recetas ahí mismo, sin cambiar de pantalla.",
        ],
      },
      en: {
        title: "Import a recipe: choose how first",
        items: [
          "In My Recipes → \"Import recipe\" you now choose the way first: photo, file, text, link or from scratch in the Recipe Sheet.",
          "With a photo you first see the text that was read, next to the photo, so you can fix it before the recipe is analyzed.",
          "When you create your account, the welcome imports your ingredients and recipes right there, without changing screens.",
        ],
      },
      da: {
        title: "Importér en opskrift: vælg først hvordan",
        items: [
          "Under Mine opskrifter → \"Importér opskrift\" vælger du nu først måden: foto, fil, tekst, link eller fra bunden i opskriftsarket.",
          "Med et foto ser du først den tekst, der blev læst, ved siden af fotoet, så du kan rette den, før opskriften analyseres.",
          "Når du opretter din konto, importerer velkomsten dine ingredienser og opskrifter lige der, uden at skifte skærm.",
        ],
      },
      fr: {
        title: "Importer une recette : choisissez d'abord comment",
        items: [
          "Dans Mes recettes → « Importer une recette », vous choisissez maintenant d'abord la façon : photo, fichier, texte, lien ou de zéro dans la fiche technique.",
          "Avec une photo, vous voyez d'abord le texte lu, à côté de la photo, pour le corriger avant l'analyse de la recette.",
          "À la création de votre compte, l'accueil importe vos ingrédients et vos recettes au même endroit, sans changer d'écran.",
        ],
      },
      pt: {
        title: "Importar uma receita: primeiro você escolhe como",
        items: [
          "Em Minhas Receitas → \"Importar receita\" agora você escolhe primeiro a forma: foto, arquivo, texto, link ou do zero na ficha técnica.",
          "Com uma foto, você vê primeiro o texto lido, ao lado da foto, para corrigi-lo antes de analisar a receita.",
          "Ao criar sua conta, a boas-vindas importa seus ingredientes e receitas ali mesmo, sem trocar de tela.",
        ],
      },
      zh: {
        title: "导入配方：先选择方式",
        items: [
          "在「我的配方」→「导入配方」中，现在先选择方式：照片、文件、文本、链接，或在技术配方表中从头开始。",
          "使用照片时，会先在照片旁显示识别出的文字，方便你在分析配方前修改。",
          "创建账户时，欢迎页面会直接在原处导入你的食材和配方，无需切换页面。",
        ],
      },
    },
  },
  {
    // Importar receta desde un enlace (docs/393). El botón vive en Mis Recetas → «Importar receta».
    version: "2026-12-11d",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: {
        title: "Importa una receta desde un enlace",
        items: [
          "En Mis Recetas → «Importar receta», toca «Desde un enlace» y pega la dirección de una página de recetas: un blog, una revista o un sitio de cocina.",
          "Traemos el nombre, las porciones, los ingredientes y los pasos, y cada ingrediente se une con los de tu base como al pegar el texto. Revisas y se abre en la Ficha Técnica.",
          "Funciona en todos los planes. Si la página no tiene una receta, te decimos qué hacer.",
        ],
      },
      en: {
        title: "Import a recipe from a link",
        items: [
          "In My Recipes → \"Import recipe\", tap \"From a link\" and paste the address of a recipe page: a blog, a magazine or a cooking site.",
          "We bring in the name, servings, ingredients and steps, and each ingredient is matched with your list just like pasted text. You review it and it opens in the Recipe Sheet.",
          "It works on every plan. If the page has no recipe, we tell you what to do.",
        ],
      },
      da: {
        title: "Importér en opskrift fra et link",
        items: [
          "Under Mine opskrifter → \"Importér opskrift\" trykker du på \"Fra et link\" og indsætter adressen på en opskriftsside: en blog, et magasin eller en madside.",
          "Vi henter navn, portioner, ingredienser og trin, og hver ingrediens matches med din liste, ligesom når du indsætter tekst. Du gennemgår den, og den åbnes i opskriftsarket.",
          "Det virker i alle abonnementer. Har siden ingen opskrift, fortæller vi dig, hvad du kan gøre.",
        ],
      },
      fr: {
        title: "Importez une recette depuis un lien",
        items: [
          "Dans Mes recettes → « Importer une recette », touchez « Depuis un lien » et collez l'adresse d'une page de recettes : un blog, un magazine ou un site de cuisine.",
          "Nous récupérons le nom, les portions, les ingrédients et les étapes, et chaque ingrédient est associé à votre base comme pour un texte collé. Vous vérifiez, puis elle s'ouvre dans la Fiche technique.",
          "Disponible dans tous les forfaits. Si la page n'a pas de recette, nous vous disons quoi faire.",
        ],
      },
      pt: {
        title: "Importe uma receita a partir de um link",
        items: [
          "Em Minhas receitas → «Importar receita», toque em «De um link» e cole o endereço de uma página de receitas: um blog, uma revista ou um site de culinária.",
          "Trazemos o nome, as porções, os ingredientes e os passos, e cada ingrediente é ligado à sua base como ao colar o texto. Você revisa e ela abre na Ficha Técnica.",
          "Funciona em todos os planos. Se a página não tiver uma receita, dizemos o que fazer.",
        ],
      },
      zh: {
        title: "从链接导入配方",
        items: [
          "在“我的配方”→“导入配方”中点“从链接导入”，粘贴配方网页的地址：博客、杂志或美食网站。",
          "我们会读取名称、份数、食材和步骤，每种食材会像粘贴文本时一样与你的食材库匹配。核对后在技术配方表中打开。",
          "所有套餐均可使用。如果网页上没有配方，我们会告诉你怎么做。",
        ],
      },
    },
  },
  {
    // Resumen de las dos últimas semanas, pedido del dueño (docs/392).
    version: "2026-12-11c",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: {
        title: "Lo nuevo de estas dos semanas",
        items: [
          "Tu color pinta toda la app: fondo, tarjetas, menú y campos, en claro y oscuro. Cada negocio puede tener el suyo.",
          "Un diseño más limpio: las cifras en una franja, sin adornos, y el color del tema para el botón principal.",
          "Cada pantalla carga hasta 3 veces menos datos: trae solo tu idioma y lo que necesita.",
          "Importar tickets y fotos funciona mejor: se leen por filas, las fotos torcidas u oscuras se enderezan y aclaran, y el impuesto ya no entra como ingrediente.",
          "Ficha Técnica: cambia o quita la foto de una receta, también en el celular. «Alérgenos y tipo de plato» y el cálculo del precio se pliegan.",
          "Los números cuadran: la Ficha, Mis Recetas, el PDF y Reportes muestran el mismo costo. Finanzas, las facturas y los menús vendidos restan la comisión de venta.",
          "Inventario y compras: una devolución al proveedor corrige el costo promedio y el último precio. Te avisamos si importas ventas del POS que ya estaban.",
          "Personal: Finanzas te avisa si hay turnos incompletos, para que el costo de personal no quede corto.",
          "Equipo: quien no tiene «Ver costos» ya no los recibe en su aparato. El manual tiene un capítulo para quien fue invitado a un equipo.",
          "Si algo no se pudo guardar, te avisamos y la pantalla vuelve a lo guardado: nada se pierde en silencio.",
          "El botón de ayuda muestra lo de la pantalla en la que estás, y el chat reúne preguntas, errores y sugerencias en una conversación.",
          "Te avisamos 3 días antes de que se acabe tu plan. Y si algo pide un plan mayor, puedes conseguirlo con «Regala un mes, gana un mes».",
          "Si saltas el tutorial, ya no vuelve, tampoco en tu otro aparato.",
          "Mis Recetas: al seleccionar varias, la casilla ya no tapa el nombre. Los menús y las listas ya no tocan el borde de la pantalla.",
        ],
      },
      en: {
        title: "What's new in the last two weeks",
        items: [
          "Your color now paints the whole app: background, cards, menu and fields, in light and dark mode. Each business can have its own.",
          "A cleaner design: figures in one strip, no decorations, and your theme color for the main button.",
          "Each screen loads up to 3 times less data: it brings only your language and what it needs.",
          "Importing receipts and photos works better: they're read line by line, crooked or dark photos are straightened and brightened, and tax no longer comes in as an ingredient.",
          "Recipe Sheet: change or remove a recipe's photo, also on your phone. \"Allergens and dish type\" and the price calculation can be collapsed.",
          "The numbers match: the Recipe Sheet, My Recipes, the PDF and Reports show the same cost. Finances, invoices and sold menus subtract the sales commission.",
          "Inventory and purchasing: a return to the supplier corrects the average cost and the last price. We warn you if you import POS sales that were already there.",
          "Staff: Finances warns you about incomplete shifts, so labor cost doesn't come up short.",
          "Team: people without \"See costs\" no longer receive them on their device. The manual has a chapter for people invited to a team.",
          "If something couldn't be saved, we tell you and the screen goes back to what was saved: nothing gets lost silently.",
          "The help button shows what's on the screen you're on, and the chat keeps questions, errors and suggestions in one conversation.",
          "We let you know 3 days before your plan ends. And if something needs a bigger plan, you can get it with \"Give a month, get a month\".",
          "If you skip the tutorial, it doesn't come back, not even on your other device.",
          "My Recipes: when selecting several, the checkbox no longer covers the name. Menus and lists no longer touch the edge of the screen.",
        ],
      },
      da: {
        title: "Nyt fra de sidste to uger",
        items: [
          "Din farve maler nu hele appen: baggrund, kort, menu og felter, i lyst og mørkt tema. Hver virksomhed kan have sin egen.",
          "Et renere design: tallene i én stribe, ingen pynt, og din temafarve på hovedknappen.",
          "Hver skærm henter op til 3 gange færre data: kun dit sprog og det, den skal bruge.",
          "Import af kvitteringer og fotos virker bedre: de læses linje for linje, skæve eller mørke fotos rettes op og lysnes, og moms kommer ikke længere ind som ingrediens.",
          "Recipe Sheet: skift eller fjern en opskrifts foto, også på mobilen. «Allergener og rettype» og prisberegningen kan foldes sammen.",
          "Tallene passer: Recipe Sheet, Mine opskrifter, PDF'en og Rapporter viser samme omkostning. Økonomi, fakturaer og solgte menuer trækker salgskommissionen fra.",
          "Lager og indkøb: en returnering til leverandøren retter gennemsnitsprisen og den seneste pris. Vi advarer dig, hvis du importerer POS-salg, der allerede var der.",
          "Personale: Økonomi advarer dig om ufuldstændige vagter, så lønomkostningen ikke bliver for lav.",
          "Team: den, der ikke har «Se omkostninger», modtager dem ikke længere på sin enhed. Manualen har et kapitel til dem, der er inviteret til et team.",
          "Hvis noget ikke kunne gemmes, siger vi det, og skærmen går tilbage til det gemte: intet forsvinder i stilhed.",
          "Hjælpeknappen viser det, der hører til skærmen, du er på, og chatten samler spørgsmål, fejl og forslag i én samtale.",
          "Vi giver dig besked 3 dage før dit abonnement udløber. Og kræver noget et større abonnement, kan du få det med «Giv en måned, få en måned».",
          "Hvis du springer guiden over, kommer den ikke igen, heller ikke på din anden enhed.",
          "Mine opskrifter: når du vælger flere, dækker afkrydsningsfeltet ikke længere navnet. Menuer og lister rører ikke længere skærmens kant.",
        ],
      },
      fr: {
        title: "Les nouveautés de ces deux semaines",
        items: [
          "Votre couleur habille toute l'appli : fond, cartes, menu et champs, en mode clair et sombre. Chaque établissement peut avoir la sienne.",
          "Un design plus épuré : les chiffres sur une bande, sans décorations, et la couleur de votre thème pour le bouton principal.",
          "Chaque écran charge jusqu'à 3 fois moins de données : seulement votre langue et ce dont il a besoin.",
          "L'import de tickets et de photos fonctionne mieux : lecture ligne par ligne, photos de travers ou sombres redressées et éclaircies, et la taxe n'entre plus comme ingrédient.",
          "Fiche technique : changez ou retirez la photo d'une recette, aussi sur mobile. « Allergènes et type de plat » et le calcul du prix se replient.",
          "Les chiffres concordent : la fiche technique, Mes recettes, le PDF et les rapports affichent le même coût. Les finances, les factures et les menus vendus déduisent la commission de vente.",
          "Inventaire et achats : un retour au fournisseur corrige le coût moyen et le dernier prix. Nous vous prévenons si vous importez des ventes du POS déjà présentes.",
          "Personnel : les finances vous préviennent s'il y a des services incomplets, pour que le coût du personnel ne soit pas sous-estimé.",
          "Équipe : qui n'a pas « Voir les coûts » ne les reçoit plus sur son appareil. Le manuel a un chapitre pour les personnes invitées dans une équipe.",
          "Si quelque chose n'a pas pu être enregistré, nous vous prévenons et l'écran revient à ce qui était enregistré : rien ne se perd en silence.",
          "Le bouton d'aide montre ce qui concerne l'écran où vous êtes, et le chat réunit questions, erreurs et suggestions dans une seule conversation.",
          "Nous vous prévenons 3 jours avant la fin de votre forfait. Et si quelque chose demande un forfait supérieur, vous pouvez l'obtenir avec « Offrez un mois, gagnez un mois ».",
          "Si vous passez le tutoriel, il ne revient plus, même sur votre autre appareil.",
          "Mes recettes : en sélectionnant plusieurs recettes, la case ne cache plus le nom. Les menus et les listes ne touchent plus le bord de l'écran.",
        ],
      },
      pt: {
        title: "O que há de novo nestas duas semanas",
        items: [
          "Sua cor agora pinta todo o app: fundo, cartões, menu e campos, no modo claro e escuro. Cada estabelecimento pode ter a sua.",
          "Um design mais limpo: os números em uma faixa, sem enfeites, e a cor do seu tema no botão principal.",
          "Cada tela carrega até 3 vezes menos dados: traz só o seu idioma e o que precisa.",
          "Importar cupons e fotos funciona melhor: são lidos por linhas, fotos tortas ou escuras são endireitadas e clareadas, e o imposto não entra mais como ingrediente.",
          "Ficha técnica: troque ou remova a foto de uma receita, também no celular. «Alérgenos e tipo de prato» e o cálculo do preço podem ser recolhidos.",
          "Os números batem: a ficha técnica, Minhas receitas, o PDF e os relatórios mostram o mesmo custo. Finanças, as faturas e os menus vendidos descontam a comissão de venda.",
          "Estoque e compras: uma devolução ao fornecedor corrige o custo médio e o último preço. Avisamos se você importar vendas do POS que já estavam lá.",
          "Equipe de trabalho: Finanças avisa se há turnos incompletos, para que o custo de pessoal não fique abaixo do real.",
          "Equipe: quem não tem «Ver custos» não os recebe mais no aparelho. O manual tem um capítulo para quem foi convidado para uma equipe.",
          "Se algo não pôde ser salvo, avisamos e a tela volta ao que estava salvo: nada se perde em silêncio.",
          "O botão de ajuda mostra o que é da tela em que você está, e o chat reúne perguntas, erros e sugestões em uma conversa.",
          "Avisamos 3 dias antes de o seu plano acabar. E se algo pede um plano maior, você pode consegui-lo com «Dê um mês, ganhe um mês».",
          "Se você pular o tutorial, ele não volta mais, nem no seu outro aparelho.",
          "Minhas receitas: ao selecionar várias, a caixa de seleção não cobre mais o nome. Menus e listas não tocam mais a borda da tela.",
        ],
      },
      zh: {
        title: "这两周的新功能",
        items: [
          "你选的颜色现在覆盖整个应用：背景、卡片、菜单和输入框，浅色和深色模式都适用。每个店铺可以有自己的颜色。",
          "更简洁的设计：数字集中在一条横栏里，去掉装饰，主题色用在主按钮上。",
          "每个页面加载的数据最多减少到三分之一：只加载你的语言和所需内容。",
          "导入小票和照片更准确：按行识别，歪斜或较暗的照片会自动摆正和提亮，税费不再被当成食材。",
          "技术配方表：可以更换或删除配方照片，手机上也可以。「过敏原和菜品类型」与售价计算可以折叠。",
          "数字处处一致：技术配方表、我的配方、PDF 和报表显示相同的成本。财务、发票和已售套餐都会扣除销售佣金。",
          "库存和采购：退货给供应商会更正平均成本和最近价格。如果导入已存在的 POS 销售，我们会提醒你。",
          "员工：财务会提醒你有未完成的班次，避免人工成本算少。",
          "团队：没有「查看成本」权限的人，设备上不再收到成本数据。手册新增了一章，专门写给被邀请加入团队的人。",
          "如果有内容没能保存，我们会提醒你，页面会恢复到已保存的状态：不会悄悄丢失任何内容。",
          "帮助按钮会显示你当前页面的内容，聊天把问题、错误和建议集中在同一个对话里。",
          "在你的套餐到期前 3 天我们会提醒你。如果某项功能需要更高套餐，可以通过「送一个月，得一个月」获得。",
          "跳过教程后，它不会再出现，在你的其他设备上也不会。",
          "我的配方：选择多个配方时，复选框不再遮住名称。菜单和列表不再贴到屏幕边缘。",
        ],
      },
    },
  },
  {
    // Paleta completa por tema (docs/389).
    version: "2026-12-11b",
    tutorialHref: tourHref("negocios"),
    content: {
      es: { title: "Tu color ahora pinta toda la app", items: ["El color que eliges ya no cambia solo los botones: también el fondo, las tarjetas, el menú, los campos y lo seleccionado, en modo claro y oscuro.", "Naranja Brasa sigue siendo el de siempre, con el fondo color hueso.", "Cada negocio puede tener su propio color; al cambiar de negocio, toda la pantalla cambia con él. Los colores de alerta (stock bajo, errores, ganancias) no cambian."] },
      en: { title: "Your color now paints the whole app", items: ["The color you choose no longer changes just the buttons: it also changes the background, cards, menu, fields and selected items, in light and dark mode.", "Naranja Brasa stays the same as always, with the bone-white background.", "Each business can have its own color; when you switch business, the whole screen changes with it. Alert colors (low stock, errors, profits) don't change."] },
      da: { title: "Din farve farver nu hele appen", items: ["Den farve, du vælger, ændrer ikke længere kun knapperne: også baggrunden, kortene, menuen, felterne og det valgte, i lys og mørk tilstand.", "Naranja Brasa er som altid, med den benhvide baggrund.", "Hver virksomhed kan have sin egen farve; når du skifter virksomhed, skifter hele skærmen med. Advarselsfarverne (lav lagerbeholdning, fejl, gevinster) ændres ikke."] },
      fr: { title: "Votre couleur habille maintenant toute l'application", items: ["La couleur choisie ne change plus seulement les boutons : aussi le fond, les cartes, le menu, les champs et les éléments sélectionnés, en mode clair et sombre.", "Naranja Brasa reste comme toujours, avec le fond blanc cassé.", "Chaque établissement peut avoir sa propre couleur ; quand vous changez d'établissement, tout l'écran change avec lui. Les couleurs d'alerte (stock bas, erreurs, bénéfices) ne changent pas."] },
      pt: { title: "Sua cor agora pinta o aplicativo inteiro", items: ["A cor que você escolhe não muda mais só os botões: também o fundo, os cartões, o menu, os campos e o que está selecionado, no modo claro e escuro.", "Naranja Brasa continua como sempre, com o fundo cor de osso.", "Cada negócio pode ter sua própria cor; ao trocar de negócio, a tela toda muda junto. As cores de alerta (estoque baixo, erros, lucros) não mudam."] },
      zh: { title: "你的颜色现在覆盖整个应用", items: ["你选择的颜色不再只改变按钮：背景、卡片、菜单、输入框和选中项也会随之改变，浅色和深色模式都一样。", "Naranja Brasa 保持原样，仍是象牙白背景。", "每个商家都可以有自己的颜色；切换商家时，整个界面随之改变。提醒颜色（库存不足、错误、利润）不会改变。"] },
    },
  },
  {
    // Ficha, PDF y Finanzas con los mismos números (docs/384, docs/386).
    version: "2026-12-11a",
    tutorialHref: tourHref("estadisticas"),
    content: {
      es: { title: "Reportes y Ficha: los números cuadran en todas partes", items: ["Finanzas ahora resta la comisión de venta, igual que la Ficha: el margen por plato, el punto de equilibrio y el Menu Engineering salen con la ganancia real. La utilidad muestra las comisiones en su propia línea.","Después de cambiar el precio de un ingrediente, la Ficha, Mis Recetas y el PDF muestran el mismo costo, línea por línea.","El PDF interno de un menú calcula el margen como la Ficha y cuenta un paso «elige uno» como el promedio de sus opciones.","Los platos sin receta ya no aparecen con 100 % de margen, y el costo de cocina y barra se mide solo con lo que tiene receta."] },
      en: { title: "Reports and Recipe Sheet: the numbers match everywhere", items: ["Finance now subtracts the sales commission, just like the Recipe Sheet: margin per dish, break-even and Menu Engineering show your real profit. Profit shows commissions on their own line.","After you change an ingredient price, the Recipe Sheet, My Recipes and the PDF show the same cost, line by line.","A menu's internal PDF works out margin like the Recipe Sheet and counts a “choose one” step as the average of its options.","Dishes without a recipe no longer show a 100 % margin, and kitchen and bar cost only measure what has a recipe."] },
      da: { title: "Rapporter og opskriftsark: tallene passer overalt", items: ["Økonomi trækker nu salgsprovisionen fra, ligesom opskriftsarket: dækningsbidrag pr. ret, nulpunkt og Menu Engineering viser din reelle fortjeneste. Overskuddet viser provision på sin egen linje.","Når du ændrer prisen på en ingrediens, viser opskriftsarket, Mine opskrifter og PDF'en den samme omkostning, linje for linje.","Den interne PDF for en menu beregner avancen som opskriftsarket og tæller et »vælg én«-trin som gennemsnittet af valgmulighederne.","Retter uden opskrift vises ikke længere med 100 % avance, og omkostningen i køkken og bar måles kun på det, der har en opskrift."] },
      fr: { title: "Rapports et fiche technique : les chiffres concordent partout", items: ["Les finances déduisent maintenant la commission sur les ventes, comme la fiche technique : la marge par plat, le seuil de rentabilité et le Menu Engineering montrent votre vrai bénéfice. Le bénéfice affiche les commissions sur leur propre ligne.","Après un changement de prix d’ingrédient, la fiche technique, Mes recettes et le PDF affichent le même coût, ligne par ligne.","Le PDF interne d’un menu calcule la marge comme la fiche technique et compte une étape « au choix » comme la moyenne de ses options.","Les plats sans recette n’affichent plus 100 % de marge, et le coût cuisine et bar ne mesure que ce qui a une recette."] },
      pt: { title: "Relatórios e Ficha: os números batem em todo lugar", items: ["Finanças agora desconta a comissão de venda, igual à Ficha: a margem por prato, o ponto de equilíbrio e o Menu Engineering mostram o lucro real. O lucro mostra as comissões em linha própria.","Depois de mudar o preço de um ingrediente, a Ficha, Minhas Receitas e o PDF mostram o mesmo custo, linha por linha.","O PDF interno de um cardápio calcula a margem como a Ficha e conta uma etapa «escolha um» como a média das opções.","Pratos sem receita não aparecem mais com 100 % de margem, e o custo de cozinha e bar mede só o que tem receita."] },
      zh: { title: "报表和技术配方表：各处数字一致", items: ["财务现在会扣除销售佣金，与技术配方表一致：每道菜的边际贡献、盈亏平衡点和菜单工程都显示真实利润。利润中单独列出佣金。","修改食材价格后，技术配方表、我的配方和 PDF 显示相同的成本，逐行一致。","套餐的内部 PDF 按技术配方表的方式计算毛利，并把“任选一项”的步骤按各选项的平均值计算。","没有配方的菜品不再显示 100% 毛利，厨房和吧台成本只按有配方的部分计算。"] },
    },
  },
  {
    // Costos protegidos también en el servidor (docs/381).
    version: "2026-12-10a",
    tutorialHref: tourHref("equipo"),
    content: {
      es: { title: "Equipo: los costos ya no llegan a quien no debe verlos", items: ["Quien no tiene «Ver costos, márgenes y precios de compra» ya no los recibe en su aparato: antes solo se ocultaban en pantalla.", "Esa persona ve las recetas con sus ingredientes, cantidades y precio de venta. Puede cambiar el nombre, los pasos, la foto y los alérgenos; los ingredientes, cantidades y rendimiento, y crear recetas, quedan para quien ve costos.", "Inventario, órdenes de compra, reportes y merma necesitan precios: al darlos en Equipo se marca también «Ver costos». Las ventas que cobra el mesero siguen llegando a Reportes con su costo."] },
      en: { title: "Team: costs no longer reach people who shouldn't see them", items: ["People without “See costs, margins and purchase prices” no longer receive them on their device: before, they were only hidden on screen.", "That person sees recipes with their ingredients, quantities and sale price. They can change the name, steps, photo and allergens; ingredients, quantities and yield, and creating recipes, are for someone who sees costs.", "Inventory, purchase orders, reports and waste need prices: giving them in Team also ticks “See costs”. Sales charged by servers still reach Reports with their cost."] },
      da: { title: "Team: omkostninger når ikke længere frem til dem, der ikke skal se dem", items: ["Personer uden »Se omkostninger, avancer og indkøbspriser« modtager dem ikke længere på deres enhed: før blev de kun skjult på skærmen.", "Personen ser opskrifter med ingredienser, mængder og salgspris. Personen kan ændre navn, trin, foto og allergener; ingredienser, mængder og udbytte samt nye opskrifter er for den, der ser omkostninger.", "Lager, indkøbsordrer, rapporter og svind kræver priser: giver du dem i Team, markeres »Se omkostninger« også. Salg, som tjeneren tager betaling for, når stadig Rapporter med deres omkostning."] },
      fr: { title: "Équipe : les coûts n'arrivent plus à qui ne doit pas les voir", items: ["Une personne sans « Voir les coûts, les marges et les prix d'achat » ne les reçoit plus sur son appareil : avant, ils étaient seulement masqués à l'écran.", "Elle voit les recettes avec leurs ingrédients, quantités et prix de vente. Elle peut changer le nom, les étapes, la photo et les allergènes ; les ingrédients, les quantités, le rendement et la création de recettes sont pour qui voit les coûts.", "L'inventaire, les bons de commande, les rapports et la perte ont besoin des prix : les donner dans Équipe coche aussi « Voir les coûts ». Les ventes encaissées par le serveur arrivent toujours dans les Rapports avec leur coût."] },
      pt: { title: "Equipe: os custos não chegam mais a quem não deve vê-los", items: ["Quem não tem «Ver custos, margens e preços de compra» não os recebe mais no aparelho: antes, só ficavam ocultos na tela.", "Essa pessoa vê as receitas com ingredientes, quantidades e preço de venda. Pode mudar o nome, os passos, a foto e os alérgenos; ingredientes, quantidades e rendimento, e criar receitas, ficam para quem vê custos.", "Estoque, ordens de compra, relatórios e perda precisam de preços: ao dá-los em Equipe, «Ver custos» também é marcado. As vendas que o garçom cobra continuam chegando aos Relatórios com o custo."] },
      zh: { title: "团队：成本不再传给不该看到的人", items: ["没有「查看成本、毛利和采购价」的人，设备上不再收到这些数据：以前只是在屏幕上隐藏。", "此人可以看到配方的食材、用量和售价，可以修改名称、步骤、照片和过敏原；食材、用量、出成率以及新建配方，由能查看成本的人负责。", "库存、采购订单、报表和损耗需要价格：在团队中给了这些，也会勾选「查看成本」。服务员收款的销售仍会带着成本进入报表。"] },
    },
  },
  {
    // Horas ahorradas según tu respuesta, en «Tu plan» (docs/372).
    version: "2026-12-05c",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Mira cuántas horas llevas ahorradas", items: ["Pronto te preguntaremos, en una pregunta corta, cuántas horas a la semana te ahorra GastroMetrics. Cuando respondas, en Mi Plan → «Tu plan» ves las horas que llevas ahorradas desde que creaste tu cuenta."] },
      en: { title: "See how many hours you've saved", items: ["Soon we'll ask you, in a short question, how many hours a week GastroMetrics saves you. Once you answer, My Plan → “Your plan” shows the hours you've saved since you created your account."] },
      da: { title: "Se, hvor mange timer du har sparet", items: ["Snart spørger vi dig i et kort spørgsmål, hvor mange timer om ugen GastroMetrics sparer dig. Når du har svaret, viser Min plan → »Din plan« de timer, du har sparet, siden du oprettede din konto."] },
      fr: { title: "Voyez combien d’heures vous avez gagnées", items: ["Bientôt, une courte question vous demandera combien d’heures par semaine GastroMetrics vous fait gagner. Une fois votre réponse donnée, Mon forfait → « Votre forfait » affiche les heures gagnées depuis la création de votre compte."] },
      pt: { title: "Veja quantas horas você já economizou", items: ["Em breve vamos perguntar, numa pergunta curta, quantas horas por semana o GastroMetrics economiza para você. Quando você responder, em Meu Plano → «Seu plano» você vê as horas economizadas desde que criou sua conta."] },
      zh: { title: "看看你已节省了多少小时", items: ["我们很快会用一个简短的问题问你 GastroMetrics 每周为你节省多少小时。回答后，在“我的套餐”→“你的套餐”中可以看到自创建账户以来已节省的小时数。"] },
    },
  },
  {
    // Cambiar y quitar la foto de una receta, también en el celular (docs/372).
    version: "2026-12-05b",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Cambia o quita la foto de una receta", items: ["En la Ficha Técnica, al editar una receta con foto, ahora tienes «Cambiar foto» y «Quitar foto». Antes solo se podía arrastrando otra imagen, y en el celular no había cómo."] },
      en: { title: "Change or remove a recipe photo", items: ["In the Recipe Sheet, when you edit a recipe with a photo, you now have “Change photo” and “Remove photo”. Before, you could only drag another image in, and on a phone there was no way."] },
      da: { title: "Skift eller fjern billedet af en opskrift", items: ["I opskriftsarket har du nu »Skift foto« og »Fjern foto«, når du redigerer en opskrift med billede. Før kunne du kun trække et andet billede ind, og på telefonen var det ikke muligt."] },
      fr: { title: "Changez ou retirez la photo d’une recette", items: ["Dans la fiche technique, quand vous modifiez une recette avec photo, vous avez maintenant « Changer la photo » et « Retirer la photo ». Avant, il fallait glisser une autre image, et sur téléphone c’était impossible."] },
      pt: { title: "Troque ou remova a foto de uma receita", items: ["Na Ficha Técnica, ao editar uma receita com foto, agora você tem «Trocar foto» e «Remover foto». Antes só dava para arrastar outra imagem, e no celular não havia como."] },
      zh: { title: "更换或移除配方照片", items: ["在技术配方表中编辑带照片的配方时，现在有“更换照片”和“移除照片”。以前只能拖入另一张图片，在手机上则无法操作。"] },
    },
  },
  {
    // Identidad visual «Oficio de cocina» (docs/371): menos adornos, la acción principal en el color del tema.
    version: "2026-12-05",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: { title: "Un diseño más limpio", items: ["Quitamos adornos que no decían nada: íconos junto a montos y títulos, burbujas y tarjetas de colores. Las cifras se leen en una sola franja.", "El color de tu tema queda para lo importante: el botón principal de cada pantalla. Lo que eliges se marca en tinta, y los textos en color se leen bien en los 15 colores, en claro y en oscuro.", "Todo sigue en su lugar: tus datos, tus fotos y tus funciones no cambian."] },
      en: { title: "A cleaner design", items: ["We removed decoration that said nothing: icons next to amounts and titles, bubbles and colored cards. Figures now read in a single strip.", "Your theme color is kept for what matters: the main button on each screen. What you pick is marked in ink, and colored text is easy to read in all 15 colors, light and dark.", "Everything is where it was: your data, your photos and your features don't change."] },
      da: { title: "Et renere design", items: ["Vi har fjernet pynt, der ikke sagde noget: ikoner ved beløb og titler, bobler og farvede kort. Tallene læses nu i én stribe.", "Din temafarve bruges til det vigtige: hovedknappen på hver skærm. Det, du vælger, markeres med blæk, og farvet tekst er let at læse i alle 15 farver, lyst og mørkt.", "Alt er, hvor det var: dine data, dine billeder og dine funktioner ændres ikke."] },
      fr: { title: "Un design plus épuré", items: ["Nous avons retiré les ornements qui n’apportaient rien : icônes à côté des montants et des titres, bulles et cartes colorées. Les chiffres se lisent sur une seule bande.", "La couleur de votre thème est réservée à l’essentiel : le bouton principal de chaque écran. Ce que vous choisissez est marqué à l’encre, et les textes en couleur restent lisibles dans les 15 couleurs, en clair et en sombre.", "Tout reste à sa place : vos données, vos photos et vos fonctions ne changent pas."] },
      pt: { title: "Um design mais limpo", items: ["Tiramos enfeites que não diziam nada: ícones ao lado de valores e títulos, bolhas e cartões coloridos. Os números agora se leem em uma só faixa.", "A cor do seu tema fica para o importante: o botão principal de cada tela. O que você escolhe é marcado em tinta, e os textos em cor são fáceis de ler nas 15 cores, no claro e no escuro.", "Tudo continua no lugar: seus dados, suas fotos e suas funções não mudam."] },
      zh: { title: "更简洁的设计", items: ["我们去掉了没有意义的装饰：金额和标题旁的图标、气泡和彩色卡片。数字现在在一条横栏里显示。", "主题颜色只用于重要的地方：每个页面的主要按钮。你选中的内容用深色标出，彩色文字在 15 种颜色的浅色和深色模式下都清晰易读。", "一切都在原来的位置：你的数据、照片和功能都没有变化。"] },
    },
  },
  {
    // Aviso de plan por vencer, también al cancelar la suscripción, con «Regala un mes» (docs/370).
    version: "2026-12-04",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Te avisamos antes de que se acabe tu plan", items: ["3 días antes y el día que se acaba tu plan te avisamos aquí y por correo, también si cancelaste tu suscripción: en ese caso puedes mantenerla con un toque.", "En el mismo aviso: «Regala un mes, gana un mes». Invita a otra cocina y sigue con Chef Ejecutivo sin pagar."] },
      en: { title: "We let you know before your plan ends", items: ["3 days before and on the day your plan ends, we let you know here and by email, also if you cancelled your subscription: then you can keep it with one tap.", "In the same notice: “Give a month, get a month”. Invite another kitchen and keep Chef Ejecutivo without paying."] },
      da: { title: "Vi giver dig besked, før din plan slutter", items: ["3 dage før og på dagen, hvor din plan slutter, giver vi dig besked her og på e-mail, også hvis du har opsagt dit abonnement: så kan du beholde det med ét tryk.", "I samme besked: »Giv en måned, få en måned«. Inviter et andet køkken og fortsæt med Chef Ejecutivo uden at betale."] },
      fr: { title: "Nous vous prévenons avant la fin de votre forfait", items: ["3 jours avant et le jour où votre forfait se termine, nous vous prévenons ici et par e-mail, y compris si vous avez annulé votre abonnement : vous pouvez alors le garder en un geste.", "Dans le même avis : « Offrez un mois, gagnez un mois ». Invitez une autre cuisine et gardez Chef Ejecutivo sans payer."] },
      pt: { title: "Avisamos antes que seu plano acabe", items: ["3 dias antes e no dia em que seu plano acaba, avisamos aqui e por e-mail, também se você cancelou sua assinatura: nesse caso você pode mantê-la com um toque.", "No mesmo aviso: «Dê um mês, ganhe um mês». Convide outra cozinha e continue com Chef Ejecutivo sem pagar."] },
      zh: { title: "套餐结束前我们会提醒你", items: ["套餐结束前 3 天和当天，我们会在这里和邮件中提醒你；如果你已取消订阅也会提醒，届时可一键保留订阅。", "同一提醒中还有“送一个月，得一个月”：邀请另一家厨房，无需付费即可继续使用 Chef Ejecutivo。"] },
    },
  },
  {
    // Ayuda según la pantalla y chat sin ticket aparte (docs/368). El tutorial de la Ficha
    // termina en el botón de ayuda (paso «support-chat»).
    version: "2026-12-03b",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Una ayuda nueva, según la pantalla", items: ["El botón de ayuda ahora sabe dónde estás: te muestra cómo se ve ese módulo, lo más preguntado ahí, un buscador y el tutorial de la pantalla.", "¿Sigues con dudas? Toca «Escribir» y elige el tema. Reportar un error, una sugerencia o una queja ahora va en la misma conversación: ya no hay un ticket aparte.", "Te respondemos por orden de llegada, aquí y por correo."] },
      en: { title: "New help, based on your screen", items: ["The help button now knows where you are: it shows what that module looks like, the most asked questions there, a search box and the screen's tutorial.", "Still have questions? Tap “Write” and pick the topic. Bug reports, suggestions and complaints now go in the same conversation: there's no separate ticket anymore.", "We reply in order of arrival, here and by email."] },
      da: { title: "Ny hjælp, der passer til skærmen", items: ["Hjælpeknappen ved nu, hvor du er: den viser, hvordan modulet ser ud, det mest spurgte om der, en søgning og skærmens gennemgang.", "Har du stadig spørgsmål? Tryk på »Skriv« og vælg emnet. Fejl, forslag og klager hører nu til samme samtale: der er ikke længere en separat sag.", "Vi svarer i rækkefølge, her og på e-mail."] },
      fr: { title: "Une nouvelle aide, selon l’écran", items: ["Le bouton d’aide sait maintenant où vous êtes : il montre à quoi ressemble ce module, les questions fréquentes, une recherche et le tutoriel de l’écran.", "Encore des questions ? Touchez « Écrire » et choisissez le sujet. Erreurs, suggestions et réclamations passent désormais par la même conversation : il n’y a plus de ticket séparé.", "Nous répondons par ordre d’arrivée, ici et par e-mail."] },
      pt: { title: "Uma ajuda nova, de acordo com a tela", items: ["O botão de ajuda agora sabe onde você está: mostra como é esse módulo, o mais perguntado ali, uma busca e o tutorial da tela.", "Ainda tem dúvidas? Toque em «Escrever» e escolha o assunto. Erros, sugestões e reclamações agora vão na mesma conversa: não há mais um chamado separado.", "Respondemos por ordem de chegada, aqui e por e-mail."] },
      zh: { title: "新的帮助：按页面显示", items: ["帮助按钮现在知道你在哪里：会显示该模块的界面、这里的常见问题、搜索框和本页教程。", "还有疑问？点“留言”并选择主题。报告错误、建议和投诉现在都在同一个对话中，不再有单独的工单。", "我们按先后顺序在这里和邮件中回复。"] },
    },
  },
  {
    // Ventanas de invitación: módulos, funciones, Equipo y Referidos (docs/367).
    version: "2026-12-03",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Descubre lo que tu plan ya incluye", items: ["De vez en cuando, como mucho una vez por semana, una ventana te cuenta un módulo o una función de tu plan que todavía no usas, como la merma o las subrecetas.", "Si tu plan incluye Equipo, te recuerda que puedes invitar a quien trabaja contigo. También te recuerda «Regala un mes, gana un mes».", "¿No te interesa? Toca «No mostrar más» en la ventana, o apágalas todas en Configuración → Notificaciones."] },
      en: { title: "Discover what your plan already includes", items: ["Now and then, at most once a week, a window tells you about a module or feature in your plan you're not using yet, like Waste or sub-recipes.", "If your plan includes Team, it reminds you that you can invite the people you work with. It also reminds you about «Give a month, get a month».", "Not interested? Tap «Don't show more» in the window, or turn them all off in Settings → Notifications."] },
      da: { title: "Opdag, hvad din plan allerede indeholder", items: ["En gang imellem, højst én gang om ugen, fortæller et vindue dig om et modul eller en funktion i din plan, som du ikke bruger endnu, som svind eller underopskrifter.", "Hvis din plan indeholder Team, minder det dig om, at du kan invitere dem, du arbejder sammen med. Det minder dig også om «Giv en måned, få en måned».", "Ikke interesseret? Tryk på «Vis ikke mere» i vinduet, eller slå dem alle fra under Indstillinger → Notifikationer."] },
      fr: { title: "Découvrez ce que votre forfait inclut déjà", items: ["De temps en temps, au plus une fois par semaine, une fenêtre vous présente un module ou une fonction de votre forfait que vous n'utilisez pas encore, comme les pertes ou les sous-recettes.", "Si votre forfait inclut Équipe, elle vous rappelle que vous pouvez inviter ceux qui travaillent avec vous. Elle vous rappelle aussi « Offrez un mois, gagnez un mois ».", "Pas intéressé ? Touchez « Ne plus afficher » dans la fenêtre, ou désactivez-les toutes dans Configuration → Notifications."] },
      pt: { title: "Descubra o que seu plano já inclui", items: ["De vez em quando, no máximo uma vez por semana, uma janela mostra um módulo ou uma função do seu plano que você ainda não usa, como o desperdício ou as sub-receitas.", "Se seu plano inclui Equipe, ela lembra que você pode convidar quem trabalha com você. Também lembra do «Dê um mês, ganhe um mês».", "Não tem interesse? Toque em «Não mostrar mais» na janela, ou desative todas em Configuração → Notificações."] },
      zh: { title: "发现你的套餐已包含的功能", items: ["偶尔（每周最多一次）会有一个窗口，介绍你套餐里还没用过的模块或功能，比如损耗或子配方。", "如果你的套餐包含团队，它会提醒你可以邀请一起工作的人，也会提醒你「送一个月，赚一个月」。", "不感兴趣？在窗口中点「不再显示」，或在设置 → 通知中全部关闭。"] },
    },
  },
  {
    // Tablas anchas que se desplazan de lado en el celular (docs/365).
    version: "2026-11-29",
    tutorialHref: tourHref("ingredientes"),
    content: {
      es: { title: "Tablas anchas en el celular, completas", items: ["En el celular, la tabla de Gestionar mermas y la vista previa al importar ventas ahora se desplazan de lado: llegas a todas las columnas.", "Antes, las columnas de la derecha quedaban cortadas."] },
      en: { title: "Wide tables on phones, complete", items: ["On phones, the Manage Waste table and the preview when importing sales now scroll sideways: you can reach every column.", "Before, the columns on the right were cut off."] },
      da: { title: "Brede tabeller på mobilen, hele vejen", items: ["På mobilen kan tabellen i Administrer svind og forhåndsvisningen ved import af salg nu rulles sidelæns: du når alle kolonner.", "Før blev kolonnerne til højre skåret af."] },
      fr: { title: "Tableaux larges sur mobile, en entier", items: ["Sur mobile, le tableau de Gérer les pertes et l’aperçu lors de l’import des ventes défilent désormais sur le côté : vous atteignez toutes les colonnes.", "Avant, les colonnes de droite étaient coupées."] },
      pt: { title: "Tabelas largas no celular, completas", items: ["No celular, a tabela de Gerenciar perdas e a prévia ao importar vendas agora rolam para o lado: você chega a todas as colunas.", "Antes, as colunas da direita ficavam cortadas."] },
      zh: { title: "手机上的宽表格完整显示", items: ["在手机上，“管理损耗”表格和导入销售时的预览现在可以左右滑动：所有列都能看到。", "以前，右侧的列会被截掉。"] },
    },
  },
  {
    // Al crear un negocio: no empiezas de cero (docs/362).
    version: "2026-11-28d",
    tutorialHref: tourHref("negocios"),
    content: {
      es: { title: "Un negocio nuevo no empieza de cero", items: ["Al crear un negocio te lo decimos desde el primer paso: puedes traer en un paso tus recetas, ingredientes y subrecetas del dashboard principal.", "Tu dashboard principal no cambia, y también puedes hacerlo después, dentro del negocio, con «Traer de mi espacio principal».", "En pantallas bajas, el menú lateral plegado ahora se desplaza: llegas siempre a Ventas, Reportes, Negocios e Invita.", "En el celular, los botones de Gestionar mermas ya no se salen de la pantalla."] },
      en: { title: "A new business doesn't start from scratch", items: ["When you create a business we tell you from the first step: you can bring your recipes, ingredients and sub-recipes from your main dashboard in one step.", "Your main dashboard stays the same, and you can also do it later, inside the business, with “Bring from my main space”.", "On short screens, the folded side menu now scrolls: you can always reach Sales, Reports, Businesses and Invite.", "On phones, the Manage Waste buttons no longer spill off the screen."] },
      da: { title: "En ny virksomhed starter ikke fra bunden", items: ["Når du opretter en virksomhed, fortæller vi det fra første trin: du kan hente dine opskrifter, ingredienser og underopskrifter fra dit hoveddashboard i ét trin.", "Dit hoveddashboard forbliver uændret, og du kan også gøre det senere inde i virksomheden med »Hent fra mit hovedområde«.", "På lave skærme kan den foldede sidemenu nu rulles: du når altid Salg, Rapporter, Virksomheder og Inviter.", "På mobilen går knapperne i Administrer svind ikke længere ud over skærmen."] },
      fr: { title: "Un nouvel établissement ne part pas de zéro", items: ["À la création d’un établissement, nous vous le disons dès la première étape : vous pouvez apporter en une étape vos recettes, ingrédients et sous-recettes de votre tableau de bord principal.", "Votre tableau de bord principal ne change pas, et vous pouvez aussi le faire plus tard, dans l’établissement, avec « Importer depuis mon espace principal ».", "Sur les écrans peu hauts, le menu latéral replié défile désormais : vous atteignez toujours Ventes, Rapports, Établissements et Inviter.", "Sur mobile, les boutons de Gérer les pertes ne dépassent plus de l’écran."] },
      pt: { title: "Um negócio novo não começa do zero", items: ["Ao criar um negócio, avisamos desde o primeiro passo: você pode trazer em um passo suas receitas, ingredientes e sub-receitas do painel principal.", "Seu painel principal não muda, e você também pode fazer isso depois, dentro do negócio, com «Trazer do meu espaço principal».", "Em telas baixas, o menu lateral recolhido agora rola: você sempre chega a Vendas, Relatórios, Negócios e Convidar.", "No celular, os botões de Gerenciar perdas não saem mais da tela."] },
      zh: { title: "新商家无需从零开始", items: ["创建商家时，我们从第一步就提醒你：可以一步把主控制台中的配方、食材和子配方带过来。", "主控制台不会改变；你也可以稍后在商家内通过“从我的主空间带入”完成。", "在较矮的屏幕上，收起的侧边菜单现在可以滚动：始终能找到销售、报表、商户和邀请。", "在手机上，“管理损耗”的按钮不再超出屏幕。"] },
    },
  },
  {
    // «Regala un mes, gana un mes» en más momentos (docs/361).
    version: "2026-11-28c",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Gana meses sin pagar", items: ["Cuando algo pide un plan mayor, ahora también puedes conseguirlo invitando a un colega: cuando empiece a usar GastroMetrics, ganas un mes de Chef Ejecutivo, con todo incluido.", "Lo encuentras siempre en Mi Plan → «Regala un mes, gana un mes»."] },
      en: { title: "Earn months without paying", items: ["When something needs a higher plan, you can now also get it by inviting a colleague: when they start using GastroMetrics, you earn a month of Chef Ejecutivo, with everything included.", "You'll always find it in My Plan → “Give a month, get a month”."] },
      da: { title: "Tjen måneder uden at betale", items: ["Når noget kræver en højere plan, kan du nu også få det ved at invitere en kollega: når vedkommende begynder at bruge GastroMetrics, får du en måned med Chef Ejecutivo, med alt inkluderet.", "Du finder det altid under Min plan → »Giv en måned, få en måned«."] },
      fr: { title: "Gagnez des mois sans payer", items: ["Quand une fonction demande un forfait supérieur, vous pouvez aussi l’obtenir en invitant un collègue : quand il commence à utiliser GastroMetrics, vous gagnez un mois de Chef Ejecutivo, tout compris.", "Vous le trouvez toujours dans Mon forfait → « Offrez un mois, gagnez un mois »."] },
      pt: { title: "Ganhe meses sem pagar", items: ["Quando algo pede um plano maior, agora você também pode conseguir convidando um colega: quando ele começar a usar o GastroMetrics, você ganha um mês de Chef Ejecutivo, com tudo incluído.", "Você sempre encontra em Meu Plano → «Dê um mês, ganhe um mês»."] },
      zh: { title: "不付费也能赢得月份", items: ["当某项功能需要更高的套餐时，现在也可以通过邀请同行获得：对方开始使用 GastroMetrics 后，你将获得一个月的 Chef Ejecutivo，所有功能都包含。", "随时可在“我的套餐”→“送一个月，得一个月”中找到。"] },
    },
  },
  {
    // Cálculo del precio de venta, plegable en la Ficha (docs/360).
    version: "2026-11-28b",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "El cálculo del precio, plegable", items: ["En la Ficha Técnica también puedes plegar el cálculo del precio de venta: toca su título.", "Plegado te muestra el método y el precio de venta en una línea, y recuerda cómo lo dejaste."] },
      en: { title: "Price calculation, now foldable", items: ["In the Recipe Sheet you can also fold the selling-price calculation: tap its title.", "Folded, it shows the method and the selling price in one line, and it remembers how you left it."] },
      da: { title: "Prisberegningen kan nu foldes", items: ["I opskriftsarket kan du også folde beregningen af salgsprisen: tryk på titlen.", "Foldet viser den metoden og salgsprisen på én linje, og den husker, hvordan du lod den stå."] },
      fr: { title: "Le calcul du prix, repliable", items: ["Dans la fiche technique, vous pouvez aussi replier le calcul du prix de vente : touchez son titre.", "Replié, il affiche la méthode et le prix de vente sur une ligne, et se souvient de votre choix."] },
      pt: { title: "O cálculo do preço, recolhível", items: ["Na Ficha Técnica você também pode recolher o cálculo do preço de venda: toque no título.", "Recolhido, mostra o método e o preço de venda em uma linha, e lembra como você o deixou."] },
      zh: { title: "售价计算可收起", items: ["在技术配方表中，售价计算部分也可以收起：点按其标题即可。", "收起时用一行显示计价方法和售价，并记住你的选择。"] },
    },
  },
  {
    // Alérgenos y tipo de plato, plegable en la Ficha (docs/358).
    version: "2026-11-28",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Alérgenos y tipo de plato, plegable", items: ["En la Ficha Técnica, la sección «Alérgenos y tipo de plato» ahora se pliega: toca su título para abrirla o cerrarla.", "Plegada te muestra en una línea lo que verá tu cliente (vegano, sin gluten, alérgenos…), y recuerda si la dejaste abierta."] },
      en: { title: "Allergens and dish type, now foldable", items: ["In the Recipe Sheet, the “Allergens and dish type” section now folds: tap its title to open or close it.", "Folded, it shows in one line what your guests will see (vegan, gluten-free, allergens…), and it remembers if you left it open."] },
      da: { title: "Allergener og rettype kan nu foldes", items: ["I opskriftsarket kan afsnittet »Allergener og rettype« nu foldes: tryk på titlen for at åbne eller lukke det.", "Foldet viser det på én linje, hvad dine gæster ser (vegansk, glutenfri, allergener…), og det husker, om du lod det stå åbent."] },
      fr: { title: "Allergènes et type de plat, repliable", items: ["Dans la fiche technique, la section « Allergènes et type de plat » se replie désormais : touchez son titre pour l’ouvrir ou la fermer.", "Repliée, elle affiche sur une ligne ce que verront vos clients (végétalien, sans gluten, allergènes…) et se souvient si vous l’avez laissée ouverte."] },
      pt: { title: "Alergênicos e tipo de prato, recolhível", items: ["Na Ficha Técnica, a seção «Alergênicos e tipo de prato» agora se recolhe: toque no título para abrir ou fechar.", "Recolhida, mostra em uma linha o que seu cliente verá (vegano, sem glúten, alergênicos…) e lembra se você a deixou aberta."] },
      zh: { title: "过敏原与菜品类型可收起", items: ["在技术配方表中，“过敏原与菜品类型”部分现在可以收起：点按标题即可展开或收起。", "收起时用一行显示顾客将看到的信息（纯素、无麸质、过敏原……），并记住你是否让它保持展开。"] },
    },
  },
  {
    // «Subreceta» vuelve a ser una clasificación (docs/352; deshace la casilla de docs/350).
    version: "2026-11-24",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "«Subreceta» vuelve a Clasificación", items: ["En la Ficha Técnica, para crear una subreceta elige otra vez «Subreceta / producción» en Clasificación, como siempre. Ya no hay casilla aparte.", "Si ayer marcaste una receta con la casilla, sigue siendo subreceta: al abrirla verás «Subreceta» en Clasificación."] },
      en: { title: "“Sub-recipe” is back in Classification", items: ["In the Recipe Sheet, to create a sub-recipe pick “Sub-recipe / production” in Classification again, as always. There's no separate box anymore.", "If you ticked the box on a recipe yesterday, it's still a sub-recipe: when you open it you'll see “Sub-recipe” in Classification."] },
      da: { title: "»Underopskrift« er tilbage under Klassificering", items: ["I opskriftsarket vælger du igen »Underopskrift / produktion« under Klassificering for at lave en underopskrift, som altid. Der er ikke længere et separat felt.", "Hvis du markerede feltet på en opskrift i går, er den stadig en underopskrift: når du åbner den, står der »Underopskrift« under Klassificering."] },
      fr: { title: "« Sous-recette » revient dans Classification", items: ["Dans la fiche technique, pour créer une sous-recette, choisissez de nouveau « Sous-recette / production » dans Classification, comme toujours. Il n'y a plus de case à part.", "Si vous avez coché la case sur une recette hier, elle reste une sous-recette : en l'ouvrant, vous verrez « Sous-recette » dans Classification."] },
      pt: { title: "«Sub-receita» volta para Classificação", items: ["Na Ficha Técnica, para criar uma sub-receita escolha de novo «Sub-receita / produção» em Classificação, como sempre. Não há mais caixa à parte.", "Se ontem você marcou a caixa em uma receita, ela continua sendo sub-receita: ao abrir, você verá «Sub-receita» em Classificação."] },
      zh: { title: "“子配方”回到分类中", items: ["在技术配方表中，创建子配方时请像以前一样在“分类”中选择“子配方 / 生产”，不再有单独的复选框。", "如果你昨天在某个配方上勾选了复选框，它仍然是子配方：打开后会在“分类”中看到“子配方”。"] },
    },
  },
  {
    // Chat de soporte: cierre a las 24 horas, conversación por correo e historial (docs/349).
    version: "2026-11-23d",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Chat de soporte: tu conversación siempre a mano", items: ["Si te respondimos y no escribes en 24 horas, cerramos el caso y te mandamos la conversación completa por correo. Si necesitas algo más, escribe y abrimos uno nuevo.", "En el chat ves tus conversaciones anteriores y puedes pedir cualquiera por correo con «Enviármela por correo»."] },
      en: { title: "Support chat: your conversation always at hand", items: ["If we replied and you don't write back within 24 hours, we close the case and email you the full conversation. If you need anything else, write and we'll open a new one.", "In the chat you see your past conversations and can get any of them by email with “Email it to me”."] },
      da: { title: "Supportchat: din samtale altid ved hånden", items: ["Hvis vi har svaret, og du ikke skriver inden for 24 timer, lukker vi sagen og sender dig hele samtalen på e-mail. Hvis du har brug for mere, så skriv, så åbner vi en ny.", "I chatten ser du dine tidligere samtaler og kan få enhver af dem på e-mail med »Send den til mig på e-mail«."] },
      fr: { title: "Chat d'assistance : votre conversation toujours à portée de main", items: ["Si nous avons répondu et que vous n'écrivez pas sous 24 heures, nous clôturons la demande et vous envoyons la conversation complète par e-mail. Besoin d'autre chose ? Écrivez et nous en ouvrirons une nouvelle.", "Dans le chat, vous voyez vos conversations précédentes et pouvez recevoir n'importe laquelle par e-mail avec « Me l'envoyer par e-mail »."] },
      pt: { title: "Chat de suporte: sua conversa sempre à mão", items: ["Se respondemos e você não escrever em 24 horas, encerramos o atendimento e enviamos a conversa completa por e-mail. Se precisar de algo mais, escreva e abrimos um novo.", "No chat você vê suas conversas anteriores e pode receber qualquer uma por e-mail com «Enviar para meu e-mail»."] },
      zh: { title: "支持聊天：对话记录随时可查", items: ["如果我们已回复而你 24 小时内没有回复，我们会关闭请求，并通过邮件发送完整对话记录。如需其他帮助，留言即可开启新的请求。", "在聊天中可以查看以往对话，并通过“发送到我的邮箱”获取任意一段对话。"] },
    },
  },
  {
    // Importar receta: lista plegable con los ingredientes sugeridos de tu base (docs/348).
    version: "2026-11-23c",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: { title: "Importar receta: elige tus ingredientes más rápido", items: ["En cada ingrediente leído de la foto o el documento ves cuál de tu base eligió la app. Ábrelo para ver los sugeridos arriba, buscar entre todos tus ingredientes, crearlo nuevo o no usarlo.", "Si la app leyó mal un nombre (por ejemplo «tomte»), corrígelo y vuelve a buscar el ingrediente de tu base solo."] },
      en: { title: "Import recipe: pick your ingredients faster", items: ["For each ingredient read from the photo or document you see which one from your list the app picked. Open it to see suggestions at the top, search all your ingredients, create it new or leave it out.", "If the app misread a name (for example “tomte”), fix it and it searches your list again on its own."] },
      da: { title: "Importér opskrift: vælg dine ingredienser hurtigere", items: ["For hver ingrediens, der er læst fra fotoet eller dokumentet, ser du, hvilken fra din liste appen valgte. Åbn den for at se forslag øverst, søge blandt alle dine ingredienser, oprette den eller udelade den.", "Hvis appen læste et navn forkert (fx »tomte«), så ret det, og den søger selv i din liste igen."] },
      fr: { title: "Importer une recette : choisissez vos ingrédients plus vite", items: ["Pour chaque ingrédient lu sur la photo ou le document, vous voyez lequel de votre base l'application a choisi. Ouvrez-le pour voir les suggestions en haut, chercher parmi tous vos ingrédients, le créer ou l'ignorer.", "Si l'application a mal lu un nom (par exemple « tomte »), corrigez-le : elle recherche à nouveau dans votre base."] },
      pt: { title: "Importar receita: escolha seus ingredientes mais rápido", items: ["Em cada ingrediente lido da foto ou do documento você vê qual da sua base o app escolheu. Abra para ver os sugeridos no topo, buscar entre todos os seus ingredientes, criar novo ou não usar.", "Se o app leu um nome errado (por exemplo «tomte»), corrija e ele busca de novo na sua base sozinho."] },
      zh: { title: "导入配方：更快选择食材", items: ["对于从照片或文档中识别出的每种食材，你都能看到应用从你的食材库中选中的项目。打开即可在顶部查看推荐、搜索全部食材、新建或不使用。", "如果应用识别错了名称（例如“tomte”），修正后它会自动重新在你的食材库中查找。"] },
    },
  },
  {
    // Regala un mes, gana un mes: qué hace cada lado para ganar (docs/346).
    version: "2026-11-23b",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Regala un mes, gana un mes: más claro para los dos", items: ["Si te invitaron, tu Dashboard te dice cuántos días te quedan de Chef Ejecutivo y que, al guardar tu primera receta con costo, tu colega gana su mes.", "Si invitas, tu mensaje ya le explica a tu colega qué hacer, y en Invita ves qué tiene que pasar para que ganes cada mes."] },
      en: { title: "Give a month, get a month: clearer for both of you", items: ["If you were invited, your Dashboard shows how many days of Chef Ejecutivo you have left and that saving your first recipe with cost earns your colleague their month.", "If you invite, your message now tells your colleague what to do, and in Invite you see what has to happen for you to earn each month."] },
      da: { title: "Giv en måned, få en måned: tydeligere for jer begge", items: ["Hvis du blev inviteret, viser dit Dashboard, hvor mange dage med Chef Ejecutivo du har tilbage, og at din kollega får sin måned, når du gemmer din første opskrift med kostpris.", "Hvis du inviterer, forklarer din besked nu din kollega, hvad vedkommende skal gøre, og under Invitér ser du, hvad der skal ske, for at du får hver måned."] },
      fr: { title: "Offrez un mois, gagnez un mois : plus clair pour tous les deux", items: ["Si vous avez été invité, votre tableau de bord indique combien de jours de Chef Ejecutivo il vous reste et qu'en enregistrant votre première recette avec coût, votre collègue gagne son mois.", "Si vous invitez, votre message explique désormais à votre collègue quoi faire, et dans Inviter vous voyez ce qui doit se passer pour gagner chaque mois."] },
      pt: { title: "Dê um mês, ganhe um mês: mais claro para os dois", items: ["Se você foi convidado, seu Dashboard mostra quantos dias de Chef Ejecutivo faltam e que, ao salvar sua primeira receita com custo, seu colega ganha o mês dele.", "Se você convida, sua mensagem agora explica ao colega o que fazer, e em Convide você vê o que precisa acontecer para ganhar cada mês."] },
      zh: { title: "送一个月，得一个月：双方都更清楚", items: ["如果你是受邀者，仪表板会显示 Chef Ejecutivo 的剩余天数，并告诉你保存第一份带成本的配方后，你的同行就能获得一个月。", "如果你邀请别人，分享的消息现在会告诉对方该做什么；在“邀请”中也能看到你赢得每个月需要满足的条件。"] },
    },
  },
  {
    // Selección múltiple y cualquier formato de archivo (docs/345).
    version: "2026-11-23",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: { title: "Elige varias a la vez y sube cualquier archivo", items: ["En Mis Recetas e Ingredientes, toca «Seleccionar», elige las que quieras (o todas) y migrarlas a otro negocio o borrarlas de una vez. Las recetas van a la Papelera, como siempre.", "Al importar recetas, ingredientes, conteos de inventario o ventas, sube el archivo como lo tengas: Word, Excel, OpenDocument, Numbers, PDF, foto o texto."] },
      en: { title: "Pick several at once and upload any file", items: ["In My Recipes and Ingredients, tap “Select”, pick the ones you want (or all of them) and migrate them to another business or delete them in one go. Recipes go to the Trash, as always.", "When importing recipes, ingredients, inventory counts or sales, upload the file as you have it: Word, Excel, OpenDocument, Numbers, PDF, photo or text."] },
      da: { title: "Vælg flere på én gang, og upload enhver fil", items: ["I Mine opskrifter og Ingredienser trykker du på »Vælg«, vælger dem, du vil (eller alle), og flytter dem til en anden virksomhed eller sletter dem på én gang. Opskrifter havner i papirkurven som altid.", "Når du importerer opskrifter, ingredienser, lageroptællinger eller salg, uploader du filen, som du har den: Word, Excel, OpenDocument, Numbers, PDF, foto eller tekst."] },
      fr: { title: "Sélectionnez-en plusieurs et importez n'importe quel fichier", items: ["Dans Mes recettes et Ingrédients, touchez « Sélectionner », choisissez ceux que vous voulez (ou tous) et migrez-les vers un autre établissement ou supprimez-les d'un coup. Les recettes vont à la corbeille, comme toujours.", "Pour importer recettes, ingrédients, inventaires ou ventes, envoyez le fichier tel quel : Word, Excel, OpenDocument, Numbers, PDF, photo ou texte."] },
      pt: { title: "Escolha vários de uma vez e envie qualquer arquivo", items: ["Em Minhas Receitas e Ingredientes, toque em «Selecionar», escolha os que quiser (ou todos) e migre-os para outro negócio ou exclua-os de uma vez. As receitas vão para a Lixeira, como sempre.", "Ao importar receitas, ingredientes, contagens de inventário ou vendas, envie o arquivo como você o tem: Word, Excel, OpenDocument, Numbers, PDF, foto ou texto."] },
      zh: { title: "一次选择多项，上传任意文件", items: ["在“我的配方”和“食材”中点按“选择”，选中需要的项目（或全部），即可一次性迁移到其他商家或删除。配方仍会进入回收站。", "导入配方、食材、库存盘点或销售数据时，文件原样上传即可：Word、Excel、OpenDocument、Numbers、PDF、照片或文本。"] },
    },
  },
  {
    // Gastos reales del negocio y precio de lo migrado (docs/341).
    version: "2026-11-19c",
    tutorialHref: tourHref("negocios"),
    content: {
      es: { title: "Tus gastos reales, sin cobrarlos dos veces", items: ["En un negocio con gastos del mes y platos estimados, cada plato ya carga su parte como costo fijo. Las recetas nuevas de ese negocio empiezan con servicios, marketing, operación y personal en 0, y la Ficha te explica por qué.", "Al migrar recetas a un negocio, si su precio cambia ahí, te preguntamos receta por receta, o para todas, si mantienes el precio que tenían o usas el sugerido del negocio."] },
      en: { title: "Your real expenses, without charging them twice", items: ["In a business with monthly expenses and estimated dishes, each dish already carries its share as a fixed cost. New recipes in that business start with utilities, marketing, operations and staff at 0, and the Recipe Sheet explains why.", "When you migrate recipes to a business and their price changes there, we ask you recipe by recipe, or for all of them, whether to keep the price they had or use the business's suggested one."] },
      da: { title: "Dine faktiske udgifter, uden at opkræve dem to gange", items: ["I en virksomhed med månedlige udgifter og forventede retter bærer hver ret allerede sin andel som fast omkostning. Nye opskrifter i virksomheden starter med forsyning, marketing, drift og personale på 0, og opskriftsarket forklarer hvorfor.", "Når du migrerer opskrifter til en virksomhed, og prisen ændres der, spørger vi for hver opskrift, eller for dem alle, om du beholder den pris, de havde, eller bruger virksomhedens forslag."] },
      fr: { title: "Vos dépenses réelles, sans les compter deux fois", items: ["Dans un établissement avec dépenses du mois et plats estimés, chaque plat porte déjà sa part comme coût fixe. Les nouvelles recettes de cet établissement commencent avec services, marketing, exploitation et personnel à 0, et la fiche technique explique pourquoi.", "Quand vous migrez des recettes vers un établissement et que leur prix y change, nous vous demandons, recette par recette ou pour toutes, si vous gardez leur prix ou utilisez celui suggéré par l'établissement."] },
      pt: { title: "Suas despesas reais, sem cobrá-las duas vezes", items: ["Num negócio com despesas do mês e pratos estimados, cada prato já carrega sua parte como custo fixo. As receitas novas desse negócio começam com serviços, marketing, operação e pessoal em 0, e a Ficha explica por quê.", "Ao migrar receitas para um negócio, se o preço mudar lá, perguntamos receita por receita, ou para todas, se mantém o preço que tinham ou usa o sugerido do negócio."] },
      zh: { title: "实际开支，不再重复计算", items: ["在填写了每月开支和预计菜品数的商家中，每道菜已按比例承担固定成本。该商家的新配方中，公用事业、营销、运营和人员从 0 开始，技术配方表会说明原因。", "把配方迁移到商家时，若价格在那里发生变化，我们会逐个（或一次性全部）询问你：保留原价，还是使用商家的建议价。"] },
    },
  },
  {
    // Repaso rápido del tutorial e invitación a invitar a las 3 horas (docs/337).
    version: "2026-11-19b",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Repasa el tutorial más rápido", items: ["Al reiniciar el tutorial (completo o de un módulo), cada paso tiene «Siguiente»: lo recorres por encima sin tener que agregar ni guardar nada.", "Después de unas horas de uso te recordamos «Regala un mes, gana un mes»: tu colega prueba Chef Ejecutivo 30 días y tú ganas un mes cuando empieza."] },
      en: { title: "Go through the tutorial faster", items: ["When you restart the tutorial (all of it or one module), every step has “Next”: you skim through it without having to add or save anything.", "After a few hours of use we remind you of “Give a month, get a month”: your colleague tries Chef Ejecutivo for 30 days and you earn a month when they start."] },
      da: { title: "Gennemgå tutorialen hurtigere", items: ["Når du genstarter tutorialen (hele eller et modul), har hvert trin »Næste«: du skimmer den uden at skulle tilføje eller gemme noget.", "Efter nogle timers brug minder vi dig om »Giv en måned, få en måned«: din kollega prøver Chef Ejecutivo i 30 dage, og du får en måned, når kollegaen går i gang."] },
      fr: { title: "Parcourez le tutoriel plus vite", items: ["Quand vous redémarrez le tutoriel (en entier ou un module), chaque étape a « Suivant » : vous le parcourez sans rien ajouter ni enregistrer.", "Après quelques heures d'utilisation, nous vous rappelons « Offrez un mois, gagnez un mois » : votre collègue essaie Chef Ejecutivo 30 jours et vous gagnez un mois quand il commence."] },
      pt: { title: "Reveja o tutorial mais rápido", items: ["Ao reiniciar o tutorial (completo ou de um módulo), cada passo tem «Próximo»: você o percorre por cima sem precisar adicionar nem salvar nada.", "Depois de algumas horas de uso, lembramos você de «Dê um mês, ganhe um mês»: seu colega testa o Chef Ejecutivo por 30 dias e você ganha um mês quando ele começar."] },
      zh: { title: "更快地浏览教程", items: ["重新开始教程（完整或某个模块）时，每一步都有“下一步”：无需添加或保存任何内容即可快速浏览。", "使用几个小时后，我们会提醒你“送一个月，得一个月”：同行可试用 Chef Ejecutivo 30 天，对方开始使用后你也能获得一个月。"] },
    },
  },
  {
    // Tutorial completo al reiniciarlo y subrecetas en el recorrido (docs/335).
    version: "2026-11-19",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Tutorial completo y subrecetas", items: ["Reiniciar tutorial desde el Dashboard ahora te muestra el recorrido completo, aunque ya tengas ingredientes o recetas.", "El tutorial te cuenta desde el principio qué son las subrecetas, y en Ficha Técnica cómo se hacen y dónde aparecen: en Ingredientes con su costo, en el buscador de cualquier ficha y en Mis Recetas."] },
      en: { title: "Full tutorial and sub-recipes", items: ["Restart tutorial from the Dashboard now shows you the full tour, even if you already have ingredients or recipes.", "The tutorial tells you from the start what sub-recipes are, and in the Recipe Sheet how to make them and where they show up: in Ingredients with their cost, in the ingredient search of any recipe sheet and in My Recipes."] },
      da: { title: "Hele tutorialen og underopskrifter", items: ["Genstart tutorial fra Dashboard viser dig nu hele rundvisningen, selv om du allerede har ingredienser eller opskrifter.", "Tutorialen fortæller dig fra starten, hvad underopskrifter er, og i opskriftsarket, hvordan du laver dem, og hvor de vises: under Ingredienser med deres pris, i ingredienssøgningen i alle opskriftsark og under Mine opskrifter."] },
      fr: { title: "Tutoriel complet et sous-recettes", items: ["Redémarrer le tutoriel depuis le tableau de bord vous montre désormais le parcours complet, même si vous avez déjà des ingrédients ou des recettes.", "Le tutoriel vous explique dès le début ce que sont les sous-recettes et, dans la fiche technique, comment les faire et où elles apparaissent : dans Ingrédients avec leur coût, dans la recherche d'ingrédients de toute fiche technique et dans Mes recettes."] },
      pt: { title: "Tutorial completo e sub-receitas", items: ["Reiniciar tutorial no Dashboard agora mostra o percurso completo, mesmo que você já tenha ingredientes ou receitas.", "O tutorial explica desde o início o que são sub-receitas e, na Ficha técnica, como fazê-las e onde aparecem: em Ingredientes com seu custo, na busca de ingredientes de qualquer ficha e em Minhas receitas."] },
      zh: { title: "完整教程和子配方", items: ["现在在仪表盘中重新开始教程，会显示完整的引导，即使你已经有食材或配方。", "教程一开始就会介绍什么是子配方；在技术配方表中会说明如何制作以及它们出现在哪里：带着成本出现在食材中、任何技术配方表的食材搜索里以及我的配方中。"] },
    },
  },
  {
    // Planear y Personal desde Chef de Partie (docs/332).
    version: "2026-11-17",
    tutorialHref: tourHref("estadisticas"),
    content: {
      es: { title: "Pronóstico y horario, ahora desde Chef de Partie", items: ["Reportes → Planear: el pronóstico de ventas de cada día y la lista de lo que te va a faltar ya están en el plan Chef de Partie. El presupuesto del mes sigue en Sous Chef.", "Reportes → Personal: arma el horario de tu equipo en tus negocios desde Chef de Partie, sin necesitar el POS.", "En la tarjeta de cada plan ahora dice qué incluye: los alérgenos y el tipo de plato están en todos, también en Foodie."] },
      en: { title: "Forecast and schedule, now from Chef de Partie", items: ["Reports → Plan: each day's sales forecast and the list of what you'll be missing are now on the Chef de Partie plan. The monthly budget stays on Sous Chef.", "Reports → Staff: build your team's schedule in your businesses from Chef de Partie, no POS needed.", "Each plan card now says what it includes: allergens and dish type are on every plan, including Foodie."] },
      da: { title: "Prognose og vagtplan, nu fra Chef de Partie", items: ["Rapporter → Planlæg: dagens salgsprognose og listen over det, du mangler, er nu med i Chef de Partie. Månedsbudgettet er stadig i Sous Chef.", "Rapporter → Personale: læg holdets vagtplan i dine virksomheder fra Chef de Partie, uden POS.", "Hver plans kort viser nu, hvad den indeholder: allergener og rettype findes i alle planer, også Foodie."] },
      fr: { title: "Prévision et planning, désormais dès Chef de Partie", items: ["Rapports → Planifier : la prévision des ventes de chaque jour et la liste de ce qui va manquer sont désormais dans le forfait Chef de Partie. Le budget du mois reste dans Sous Chef.", "Rapports → Personnel : préparez le planning de votre équipe dans vos établissements dès Chef de Partie, sans POS.", "Chaque carte de forfait indique maintenant ce qu'elle inclut : les allergènes et le type de plat sont dans tous les forfaits, y compris Foodie."] },
      pt: { title: "Previsão e escala, agora a partir do Chef de Partie", items: ["Relatórios → Planejar: a previsão de vendas de cada dia e a lista do que vai faltar agora estão no plano Chef de Partie. O orçamento do mês continua no Sous Chef.", "Relatórios → Equipe de trabalho: monte a escala da sua equipe nos seus negócios a partir do Chef de Partie, sem precisar do POS.", "O cartão de cada plano agora diz o que inclui: alergênicos e tipo de prato estão em todos, inclusive no Foodie."] },
      zh: { title: "销售预测和排班，现在 Chef de Partie 起即可使用", items: ["报表 → 计划：每日销售预测和缺货清单现已包含在 Chef de Partie 套餐中。月度预算仍属于 Sous Chef。", "报表 → 员工：Chef de Partie 起即可在你的商家中安排团队排班，无需 POS。", "每个套餐卡片现在都会写明包含的内容：过敏原和菜品类型在所有套餐中都有，包括 Foodie。"] },
    },
  },
  {
    // Rendimiento vacío = peso de los ingredientes, también en unidades o porciones (docs/326).
    version: "2026-11-16h",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Rendimiento vacío: el peso de los ingredientes", items: ["Ficha Técnica: si dejas vacío el número del rendimiento, la app usa el peso de los ingredientes como rendimiento, también en unidades o porciones (1500 g de ingredientes rinden 1500). Así el costo por unidad sale igual que antes.", "Si tu receta rinde otra cantidad, escribe el número en Rendimiento."] },
      en: { title: "Empty yield: the ingredients' weight", items: ["Recipe Sheet: if you leave the yield number empty, the app uses the ingredients' weight as the yield, also in units or portions (1500 g of ingredients yield 1500). The cost per unit comes out as before.", "If your recipe yields a different amount, type the number in Yield."] },
      da: { title: "Tomt udbytte: ingrediensernes vægt", items: ["Opskriftsark: lader du udbyttets tal stå tomt, bruger appen ingrediensernes vægt som udbytte, også i stykker eller portioner (1500 g ingredienser giver 1500). Prisen pr. stk. bliver som før.", "Giver din opskrift en anden mængde, så skriv tallet i Udbytte."] },
      fr: { title: "Rendement vide : le poids des ingrédients", items: ["Fiche technique : si vous laissez vide le nombre du rendement, l'application utilise le poids des ingrédients comme rendement, aussi en unités ou en portions (1500 g d'ingrédients rendent 1500). Le coût par unité sort comme avant.", "Si votre recette rend une autre quantité, saisissez le nombre dans Rendement."] },
      pt: { title: "Rendimento vazio: o peso dos ingredientes", items: ["Ficha Técnica: se você deixar vazio o número do rendimento, o app usa o peso dos ingredientes como rendimento, também em unidades ou porções (1500 g de ingredientes rendem 1500). O custo por unidade sai como antes.", "Se sua receita rende outra quantidade, escreva o número em Rendimento."] },
      zh: { title: "产量留空：按食材重量", items: ["技术配方表：如果不填产量数字，应用会把食材重量当作产量，按“个”或“份”计时也一样（1500 g 食材即产出 1500）。每个的成本与以前相同。", "如果你的配方产量不同，请在“产量”中填写数字。"] },
    },
  },
  {
    // Ventas por tipo de plato en Reportes (docs/325).
    version: "2026-11-16g",
    tutorialHref: tourHref("estadisticas"),
    content: {
      es: { title: "Ventas por tipo de plato", items: ["Reportes → Finanzas: la tarjeta «Ventas por tipo de plato» muestra cuánto vendes de platos con res, cerdo, pollo, pescado o mariscos, y de vegetarianos, veganos y sin gluten, con qué parte de tu venta es cada uno.", "Usa los mismos platos que el Menu Engineering y el tipo sale de los ingredientes de cada receta. El «?» muestra el cálculo con tus cifras."] },
      en: { title: "Sales by dish type", items: ["Reports → Finance: the “Sales by dish type” card shows how much you sell of dishes with beef, pork, chicken, fish or seafood, and of vegetarian, vegan and gluten-free dishes, with each one’s share of your sales.", "It uses the same dishes as Menu Engineering, and the type comes from each recipe’s ingredients. The “?” shows the calculation with your figures."] },
      da: { title: "Salg efter rettype", items: ["Rapporter → Økonomi: kortet »Salg efter rettype« viser, hvor meget du sælger af retter med okse, svin, kylling, fisk eller skaldyr, og af vegetariske, veganske og glutenfri retter, med hver types andel af salget.", "Det bruger de samme retter som Menu Engineering, og typen kommer fra hver opskrifts ingredienser. »?« viser beregningen med dine tal."] },
      fr: { title: "Ventes par type de plat", items: ["Rapports → Finances : la carte « Ventes par type de plat » montre ce que vous vendez en plats avec bœuf, porc, poulet, poisson ou fruits de mer, et en plats végétariens, végétaliens et sans gluten, avec la part de chacun dans vos ventes.", "Elle utilise les mêmes plats que le Menu Engineering et le type vient des ingrédients de chaque recette. Le « ? » montre le calcul avec vos chiffres."] },
      pt: { title: "Vendas por tipo de prato", items: ["Relatórios → Finanças: o cartão “Vendas por tipo de prato” mostra quanto você vende de pratos com carne bovina, porco, frango, peixe ou frutos do mar, e de vegetarianos, veganos e sem glúten, com a parte de cada um na sua venda.", "Usa os mesmos pratos do Menu Engineering e o tipo vem dos ingredientes de cada receita. O “?” mostra o cálculo com seus números."] },
      zh: { title: "按菜品类型的销售", items: ["报表 → 财务：“按菜品类型的销售”卡片显示含牛肉、猪肉、鸡肉、鱼或海鲜的菜品，以及素食、纯素和无麸质菜品的销售额及其占比。", "使用与菜单工程相同的菜品，类型来自每个配方的食材。“?”会用你的数据说明计算方式。"] },
    },
  },
  {
    // Alérgenos sugeridos, tipo de plato, íconos propios e historial de horarios (docs/324).
    version: "2026-11-16f",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Alérgenos y tipo de plato", items: ["Ingredientes: la app te sugiere los alérgenos según la categoría y el nombre (Harina → gluten, salvo harina de arroz o «sin gluten»). Tú decides: un toque en «Agregar». No es obligatorio, pero se recomienda.", "Arriba en Ingredientes, «Revisar alérgenos sugeridos» te deja revisarlos todos de una vez.", "Ficha Técnica → «Alérgenos y tipo de plato»: ves de qué ingrediente viene cada alérgeno, si el plato lleva res, cerdo, pollo, pescado o mariscos, y confirmas si es vegetariano, vegano, sin gluten o sin alérgenos. También puedes marcar «Puede contener trazas de…».", "Mis Recetas: cada receta muestra sus íconos y puedes filtrar (sin gluten, vegano, sin lácteos, con res…).", "Al descargar la ficha o la carta eliges íconos, texto, los dos o nada. Los íconos son propios de GastroMetrics.", "POS → Horario: «Historial» guarda cada semana descargada para volver a verla o bajar su PDF."] },
      en: { title: "Allergens and dish type", items: ["Ingredients: the app suggests allergens from the category and name (Flour → gluten, except rice flour or “gluten-free”). You decide with one tap on “Add”. Not required, but recommended.", "At the top of Ingredients, “Review suggested allergens” lets you check them all at once.", "Recipe Sheet → “Allergens and dish type”: see which ingredient each allergen comes from, whether the dish has beef, pork, chicken, fish or seafood, and confirm whether it’s vegetarian, vegan, gluten-free or allergen-free. You can also mark “May contain traces of…”.", "My Recipes: each recipe shows its icons and you can filter (gluten-free, vegan, dairy-free, with beef…).", "When you download the sheet or the carte, choose icons, text, both or none. The icons are GastroMetrics’ own.", "POS → Schedule: “History” keeps every downloaded week so you can see it again or get its PDF."] },
      da: { title: "Allergener og rettype", items: ["Ingredienser: appen foreslår allergener ud fra kategori og navn (Mel → gluten, undtagen rismel eller »glutenfri«). Du bestemmer med et tryk på »Tilføj«. Ikke påkrævet, men anbefalet.", "Øverst i Ingredienser lader »Gennemgå foreslåede allergener« dig tjekke dem alle på én gang.", "Opskriftskort → »Allergener og rettype«: se hvilken ingrediens hvert allergen kommer fra, om retten har okse, svin, kylling, fisk eller skaldyr, og bekræft om den er vegetarisk, vegansk, glutenfri eller uden allergener. Du kan også markere »Kan indeholde spor af…«.", "Mine opskrifter: hver opskrift viser sine ikoner, og du kan filtrere (glutenfri, vegansk, uden mælk, med okse…).", "Når du downloader kortet eller spisekortet, vælger du ikoner, tekst, begge dele eller ingen. Ikonerne er GastroMetrics’ egne.", "POS → Vagtplan: »Historik« gemmer hver downloadet uge, så du kan se den igen eller hente dens PDF."] },
      fr: { title: "Allergènes et type de plat", items: ["Ingrédients : l’application suggère les allergènes d’après la catégorie et le nom (Farine → gluten, sauf farine de riz ou « sans gluten »). Vous décidez d’un geste sur « Ajouter ». Facultatif, mais recommandé.", "En haut d’Ingrédients, « Vérifier les allergènes suggérés » permet de tout vérifier d’un coup.", "Fiche technique → « Allergènes et type de plat » : voyez de quel ingrédient vient chaque allergène, si le plat contient du bœuf, du porc, du poulet, du poisson ou des fruits de mer, et confirmez s’il est végétarien, végétalien, sans gluten ou sans allergènes. Vous pouvez aussi indiquer « Peut contenir des traces de… ».", "Mes recettes : chaque recette affiche ses icônes et vous pouvez filtrer (sans gluten, végétalien, sans lait, avec bœuf…).", "En téléchargeant la fiche ou la carte, choisissez icônes, texte, les deux ou rien. Les icônes sont propres à GastroMetrics.", "POS → Planning : « Historique » garde chaque semaine téléchargée pour la revoir ou en obtenir le PDF."] },
      pt: { title: "Alergênicos e tipo de prato", items: ["Ingredientes: o app sugere os alergênicos pela categoria e pelo nome (Farinha → glúten, exceto farinha de arroz ou “sem glúten”). Você decide com um toque em “Adicionar”. Não é obrigatório, mas é recomendado.", "No topo de Ingredientes, “Revisar alergênicos sugeridos” permite revisar todos de uma vez.", "Ficha Técnica → “Alergênicos e tipo de prato”: veja de qual ingrediente vem cada alergênico, se o prato leva carne bovina, porco, frango, peixe ou frutos do mar, e confirme se é vegetariano, vegano, sem glúten ou sem alergênicos. Também pode marcar “Pode conter traços de…”.", "Minhas Receitas: cada receita mostra seus ícones e você pode filtrar (sem glúten, vegano, sem leite, com carne bovina…).", "Ao baixar a ficha ou o cardápio, escolha ícones, texto, os dois ou nada. Os ícones são próprios do GastroMetrics.", "POS → Escala: “Histórico” guarda cada semana baixada para ver de novo ou baixar o PDF."] },
      zh: { title: "过敏原与菜品类型", items: ["食材：应用会根据分类和名称建议过敏原（面粉 → 麸质，米粉或“无麸质”除外）。由你决定，点“添加”即可。不是必填，但建议完成。", "在“食材”顶部，“检查建议的过敏原”可一次检查全部。", "技术配方表 →“过敏原与菜品类型”：查看每种过敏原来自哪种食材、菜品是否含牛肉、猪肉、鸡肉、鱼或海鲜，并确认是否为素食、纯素、无麸质或无过敏原。也可标记“可能含有微量……”。", "我的配方：每个配方都会显示图标，并可筛选（无麸质、纯素、不含奶、含牛肉……）。", "下载技术配方表或菜单时，可选择图标、文字、两者或不显示。图标为 GastroMetrics 原创。", "POS → 排班：“历史”保存每一周已下载的排班，可再次查看或下载 PDF。"] },
    },
  },
  {
    // Horario del personal y presentación con contenido en las órdenes (docs/323).
    version: "2026-11-16e",
    tutorialHref: tourHref("salon"),
    content: {
      es: { title: "Horario del personal y órdenes más claras", items: ["POS → Horario: agrega a tu gente y arrástrala a sus días (en el celular, tócala y luego «Poner aquí»). Mueve los turnos de un día a otro, copia la semana anterior y descarga la semana en un PDF para imprimirla o mandarla.", "En Equipo puedes darle a una persona la parte «Horario del personal» para que lo arme ella. Reportes → Personal usa el mismo horario para el costo de personal.", "Órdenes de compra: cada producto dice su presentación con el contenido, por ejemplo «3 latas de 500 ml», en la pantalla, el PDF y el mensaje para el proveedor."] },
      en: { title: "Staff schedule and clearer purchase orders", items: ["POS → Schedule: add your people and drag them onto their days (on a phone, tap them and then “Put here”). Move shifts between days, copy last week and download the week as a PDF to print or send.", "In Team you can give someone the “Staff schedule” part so they can build it. Reports → Staff uses the same schedule for staff cost.", "Purchase orders: each product shows its pack with the content, for example “3 cans of 500 ml”, on screen, in the PDF and in the message to the supplier."] },
      da: { title: "Personalevagtplan og tydeligere indkøbsordrer", items: ["POS → Vagtplan: tilføj dine folk og træk dem til deres dage (på mobilen: tryk og derefter »Sæt her«). Flyt vagter mellem dage, kopiér sidste uge og download ugen som PDF til print eller deling.", "I Team kan du give en person delen »Personalevagtplan«, så vedkommende kan lave den. Rapporter → Personale bruger samme vagtplan til personaleomkostningen.", "Indkøbsordrer: hvert produkt viser emballagen med indhold, f.eks. »3 dåser à 500 ml«, på skærmen, i PDF'en og i beskeden til leverandøren."] },
      fr: { title: "Planning du personnel et bons de commande plus clairs", items: ["POS → Planning : ajoutez votre équipe et faites glisser chacun sur ses jours (sur mobile, touchez puis « Mettre ici »). Déplacez les horaires, copiez la semaine précédente et téléchargez la semaine en PDF pour l'imprimer ou l'envoyer.", "Dans Équipe, vous pouvez donner à une personne la partie « Planning du personnel » pour qu'elle le prépare. Rapports → Personnel utilise le même planning pour le coût du personnel.", "Bons de commande : chaque produit indique son conditionnement avec le contenu, par exemple « 3 canettes de 500 ml », à l'écran, dans le PDF et dans le message au fournisseur."] },
      pt: { title: "Escala da equipe e pedidos de compra mais claros", items: ["POS → Escala: adicione sua equipe e arraste para os dias (no celular, toque e depois «Pôr aqui»). Mova turnos entre dias, copie a semana anterior e baixe a semana em PDF para imprimir ou mandar.", "Em Equipe você pode dar a uma pessoa a parte «Escala da equipe» para ela montar. Relatórios → Equipe de trabalho usa a mesma escala para o custo da equipe.", "Pedidos de compra: cada produto mostra a embalagem com o conteúdo, por exemplo «3 latas de 500 ml», na tela, no PDF e na mensagem ao fornecedor."] },
      zh: { title: "员工排班与更清晰的采购单", items: ["POS → 排班：添加员工并拖到对应日期（手机上：先点人员再点“放到这里”）。可在日期间移动班次、复制上周，并把整周下载为 PDF 打印或发送。", "在“团队”中可以给某人“员工排班”权限，让其负责安排。“报表 → 员工”使用同一份排班计算人工成本。", "采购单：每种商品都会显示包装及净含量，例如“3 罐（每罐 500 ml）”，在页面、PDF 和发给供应商的消息中都一样。"] },
    },
  },
  {
    // Planear y Personal en Reportes (docs/322).
    version: "2026-11-16d",
    tutorialHref: tourHref("estadisticas"),
    content: {
      es: { title: "Planea tu semana y tu mes", items: ["Reportes → Planear: lo que esperas vender cada día de la próxima semana, según tus semanas anteriores, y la lista de compras con solo lo que te va a faltar, para descargarla, mandarla al proveedor o llevarla al mercado.", "Presupuesto del mes: pones cuánto quieres vender y cuánto puedes gastar, y ves cuánto llevas y cómo terminarías el mes a este ritmo.", "En tus negocios, Reportes → Personal: anota a tu gente con su pago por hora y los turnos de cada día. Ves el costo de personal y qué parte de la venta se lleva, y Finanzas lo usa en el Prime Cost.", "Cada número tiene su «¿Cómo se calcula?» con tus cifras."] },
      en: { title: "Plan your week and your month", items: ["Reports → Plan: what you expect to sell each day next week, based on previous weeks, and a shopping list with only what you'll be missing, to download, send to the supplier or take to the market.", "Monthly budget: enter how much you want to sell and spend, and see where you are and how you'd end the month at this pace.", "In your businesses, Reports → Staff: add your people with their hourly pay and each day's shifts. See staff cost and its share of sales; Finance uses it in Prime Cost.", "Every number has its “How is this calculated?” with your figures."] },
      da: { title: "Planlæg ugen og måneden", items: ["Rapporter → Planlæg: forventet salg hver dag i næste uge ud fra tidligere uger, og en indkøbsliste med kun det, der mangler, til at downloade, sende til leverandøren eller tage med på indkøb.", "Månedsbudget: angiv, hvor meget du vil sælge og bruge, og se, hvor du er, og hvordan måneden ender i dette tempo.", "I dine virksomheder, Rapporter → Personale: tilføj dine folk med timeløn og dagens vagter. Se personaleomkostningen og dens andel af salget; Økonomi bruger den i Prime Cost.", "Hvert tal har sit »Hvordan beregnes det?« med dine tal."] },
      fr: { title: "Planifiez votre semaine et votre mois", items: ["Rapports → Planifier : les ventes prévues pour chaque jour de la semaine prochaine, d'après les semaines précédentes, et une liste de courses avec seulement ce qui va manquer, à télécharger, envoyer au fournisseur ou emporter au marché.", "Budget du mois : indiquez combien vous voulez vendre et dépenser, et voyez où vous en êtes et comment vous finiriez le mois à ce rythme.", "Dans vos établissements, Rapports → Personnel : ajoutez votre équipe avec son salaire horaire et les horaires de chaque jour. Voyez le coût du personnel et sa part des ventes ; Finances l'utilise dans le Prime Cost.", "Chaque chiffre a son « Comment est-ce calculé ? » avec vos données."] },
      pt: { title: "Planeje sua semana e seu mês", items: ["Relatórios → Planejar: o que você espera vender a cada dia da próxima semana, com base nas semanas anteriores, e a lista de compras só com o que vai faltar, para baixar, mandar ao fornecedor ou levar ao mercado.", "Orçamento do mês: coloque quanto quer vender e gastar, e veja quanto você tem e como terminaria o mês nesse ritmo.", "Nos seus negócios, Relatórios → Equipe de trabalho: anote sua equipe com o pagamento por hora e os turnos de cada dia. Veja o custo da equipe e sua parte da venda; Finanças usa isso no Prime Cost.", "Cada número tem seu «Como é calculado?» com seus dados."] },
      zh: { title: "规划你的一周和一个月", items: ["报表 → 计划：根据前几周的数据显示下周每天的预计销售，并可生成只含缺少部分的采购清单，下载、发给供应商或带去采购。", "月度预算：填写销售和支出目标，查看目前进度以及按当前速度的月底结果。", "在你的商家中，报表 → 员工：添加员工及时薪并记录每天的班次。查看人工成本及其占销售额的比例；“财务”的主成本会使用这些数据。", "每个数字都有“这是怎么算的？”，用你的实际数据说明。"] },
    },
  },
  {
    // Recibir revisando y devolver al proveedor (docs/322).
    version: "2026-11-16c",
    tutorialHref: tourHref("ordenes-compra"),
    content: {
      es: { title: "Recibe revisando y devuelve al proveedor", items: ["Órdenes de compra: «Recibir y revisar» te deja escribir cuánto llegó y a qué precio te lo cobraron. Ves la diferencia en dinero contra lo pedido, y al inventario entra lo que de verdad llegó.", "«Devolver al proveedor»: eliges cuánto devuelves y por qué; sale del inventario, ves cuánto te deben y se resta de tus compras del mes en Finanzas.", "Finanzas cuenta como compra lo que llegó a precio de factura, menos las devoluciones."] },
      en: { title: "Receive with a check and return to suppliers", items: ["Purchase orders: “Receive and check” lets you enter how much arrived and the price you were charged. See the difference in money against the order; inventory gets what really arrived.", "“Return to supplier”: choose how much you return and why; it leaves inventory, you see what you're owed and it's subtracted from the month's purchases in Finance.", "Finance counts as a purchase what arrived at the invoice price, minus returns."] },
      da: { title: "Modtag med tjek og returnér til leverandøren", items: ["Indkøbsordrer: »Modtag og tjek« lader dig skrive, hvor meget der kom, og hvad du blev opkrævet. Se forskellen i penge mod ordren; lageret får det, der faktisk kom.", "»Returnér til leverandør«: vælg hvor meget og hvorfor; det trækkes fra lageret, du ser, hvad du har til gode, og det trækkes fra månedens indkøb i Økonomi.", "Økonomi tæller som indkøb det modtagne til fakturapris minus returneringer."] },
      fr: { title: "Recevoir en vérifiant et retourner au fournisseur", items: ["Bons de commande : « Recevoir et vérifier » permet d'indiquer ce qui est arrivé et le prix facturé. Vous voyez l'écart en argent avec la commande ; le stock reçoit ce qui est vraiment arrivé.", "« Retour fournisseur » : choisissez la quantité et le motif ; cela sort du stock, vous voyez ce qu'on vous doit et c'est déduit des achats du mois dans Finances.", "Finances compte comme achat ce qui est arrivé au prix facturé, moins les retours."] },
      pt: { title: "Receba conferindo e devolva ao fornecedor", items: ["Pedidos de compra: «Receber e conferir» deixa você escrever quanto chegou e o preço cobrado. Veja a diferença em dinheiro em relação ao pedido; entra no estoque o que realmente chegou.", "«Devolver ao fornecedor»: escolha quanto devolve e por quê; sai do estoque, você vê quanto te devem e é descontado das compras do mês em Finanças.", "Finanças conta como compra o que chegou pelo preço da nota, menos as devoluções."] },
      zh: { title: "核对收货与退货给供应商", items: ["采购单：“收货并核对”可填写实到数量和收取的价格，查看与订单的金额差异；库存按实际到货入账。", "“退货给供应商”：选择退货数量和原因；退货会从库存扣除，显示供应商应退金额，并从“财务”的本月采购中减去。", "“财务”中的采购额 = 按发票价格计算的实到金额减去退货。"] },
    },
  },
  {
    // Prueba de rendimiento por cortes (docs/322).
    version: "2026-11-16b",
    tutorialHref: tourHref("ingredientes"),
    content: {
      es: { title: "Prueba de rendimiento por cortes", items: ["Ingredientes → Gestionar mermas: en la merma por ingrediente, las tijeras abren la prueba de rendimiento. Pesas la pieza que compraste y cada parte (lo que usas, lo que aprovechas aparte y lo que se bota).", "Te dice cuánto rinde, cuánto te cuesta de verdad cada kilo útil y la merma exacta para tus recetas, con su «¿Cómo se calcula?». Desde Home Cook."] },
      en: { title: "Yield test by cuts", items: ["Ingredients → Manage waste: in per-ingredient waste, the scissors open the yield test. Weigh the piece you bought and each part (what you use, what you use elsewhere and what's thrown away).", "It tells you the yield, what each usable kilo really costs and the exact waste for your recipes, with its “How is this calculated?”. From Home Cook."] },
      da: { title: "Udbyttetest efter udskæring", items: ["Ingredienser → Administrér svind: i svind pr. ingrediens åbner saksen udbyttetesten. Vej det købte stykke og hver del (det, du bruger, det, der bruges andetsteds, og det, der smides ud).", "Du får udbyttet, den reelle pris pr. brugbar kilo og det præcise svind til dine opskrifter med »Hvordan beregnes det?«. Fra Home Cook."] },
      fr: { title: "Test de rendement par découpe", items: ["Ingrédients → Gérer les pertes : dans la perte par ingrédient, les ciseaux ouvrent le test de rendement. Pesez la pièce achetée et chaque partie (ce que vous utilisez, ce qui est valorisé à part et ce qui est jeté).", "Vous obtenez le rendement, le coût réel de chaque kilo utile et la perte exacte pour vos recettes, avec son « Comment est-ce calculé ? ». Dès Home Cook."] },
      pt: { title: "Teste de rendimento por cortes", items: ["Ingredientes → Gerenciar perdas: na perda por ingrediente, a tesoura abre o teste de rendimento. Pese a peça que você comprou e cada parte (o que usa, o que aproveita à parte e o que vai fora).", "Ele mostra o rendimento, quanto custa de verdade cada quilo útil e a perda exata para suas receitas, com seu «Como é calculado?». A partir do Home Cook."] },
      zh: { title: "按部位的出成率测试", items: ["食材 → 管理损耗：在按食材设置的损耗中，点剪刀图标打开出成率测试。称出所买整块及每个部分（可用部分、另作他用部分和丢弃部分）的重量。", "它会给出出成率、每公斤可用部分的真实成本，以及配方应使用的准确损耗，并附“这是怎么算的？”。Home Cook 套餐起提供。"] },
    },
  },
  {
    // Rendimiento por defecto en unidades (docs/320).
    version: "2026-11-16",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Las recetas nuevas rinden en unidades", items: ["Ficha Técnica: una receta nueva empieza con el rendimiento en unidades, así el costo y el precio salen por unidad. Para salsas, masas y bases elige kg o L.", "Si dejas vacío el número del rendimiento, la app usa el peso de los ingredientes como rendimiento, también en unidades o porciones."] },
      en: { title: "New recipes yield units", items: ["Recipe Sheet: a new recipe starts with its yield in units, so cost and price come out per unit. For sauces, doughs and bases choose kg or L.", "If you leave the yield number empty, the app uses the ingredients' weight as the yield, also in units or portions."] },
      da: { title: "Nye opskrifter giver stykker", items: ["Opskriftsark: en ny opskrift starter med udbyttet i stykker, så omkostning og pris beregnes pr. stk. Til saucer, deje og baser vælger du kg eller L.", "Lader du udbyttets tal stå tomt, bruger appen ingrediensernes vægt som udbytte, også i stykker eller portioner."] },
      fr: { title: "Les nouvelles recettes rendent des unités", items: ["Fiche technique : une nouvelle recette commence avec un rendement en unités, donc le coût et le prix sortent par unité. Pour les sauces, pâtes et bases, choisissez kg ou L.", "Si vous laissez vide le nombre du rendement, l'application utilise le poids des ingrédients comme rendement, aussi en unités ou en portions."] },
      pt: { title: "Receitas novas rendem unidades", items: ["Ficha Técnica: uma receita nova começa com o rendimento em unidades, então o custo e o preço saem por unidade. Para molhos, massas e bases, escolha kg ou L.", "Se você deixar vazio o número do rendimento, o app usa o peso dos ingredientes como rendimento, também em unidades ou porções."] },
      zh: { title: "新配方默认按“个”计产量", items: ["技术配方表：新配方的产量默认以“个”为单位，因此成本和价格按每个计算。酱汁、面团和底料请选择 kg 或 L。", "如果不填产量数字，应用会把食材重量当作产量，按“个”或“份”计时也一样。"] },
    },
  },
  {
    // Menús con elecciones y punto de equilibrio (docs/314).
    version: "2026-11-15i",
    tutorialHref: tourHref("menus"),
    content: {
      es: { title: "Menús con elecciones y punto de equilibrio", items: ["Menús: si en un paso el cliente elige uno de los platos (sopa o ensalada), activa «El cliente elige uno». El precio, el costo y el inventario del menú usan el promedio de las opciones; antes sumaban todas.", "Reportes → Finanzas: nuevo «Punto de equilibrio del período», con la venta sin ISV, los platos y los comensales que necesitas para cubrir tus gastos fijos.", "El simulador de escenarios del negocio calcula el equilibrio con la venta sin ISV y descontando la comisión, igual que la Ficha Técnica."] },
      en: { title: "Menus with choices and break-even", items: ["Menus: if the guest picks one dish in a course (soup or salad), turn on “Guest picks one”. The menu's price, cost and inventory use the average of the options; before, they added them all up.", "Reports → Finance: new “Break-even for the period”, with the sales before tax, the dishes and the guests you need to cover your fixed costs.", "The business scenario simulator calculates break-even with sales before tax and minus the commission, just like the Recipe Sheet."] },
      da: { title: "Menuer med valg og nulpunkt", items: ["Menuer: hvis gæsten vælger én ret i en servering (suppe eller salat), slå »Gæsten vælger én« til. Menuens pris, omkostning og lager bruger gennemsnittet af valgmulighederne; før blev de lagt sammen.", "Rapporter → Økonomi: nyt »Nulpunkt for perioden« med salg uden moms, retter og gæster, du skal bruge for at dække dine faste omkostninger.", "Virksomhedens scenariesimulator beregner nulpunktet med salg uden moms og fratrukket kommission, ligesom Opskriftsarket."] },
      fr: { title: "Menus à choix et seuil de rentabilité", items: ["Menus : si le client choisit un plat dans un service (soupe ou salade), activez « Le client en choisit un ». Le prix, le coût et le stock du menu utilisent la moyenne des options ; avant, ils les additionnaient toutes.", "Rapports → Finances : nouveau « Seuil de rentabilité de la période », avec les ventes hors taxe, les plats et les couverts nécessaires pour couvrir vos charges fixes.", "Le simulateur de scénarios de l'établissement calcule le seuil avec les ventes hors taxe et en déduisant la commission, comme la Fiche technique."] },
      pt: { title: "Menus com escolhas e ponto de equilíbrio", items: ["Menus: se o cliente escolhe um prato em uma etapa (sopa ou salada), ative «O cliente escolhe um». O preço, o custo e o estoque do menu usam a média das opções; antes somavam todas.", "Relatórios → Finanças: novo «Ponto de equilíbrio do período», com a venda sem imposto, os pratos e os clientes que você precisa para cobrir seus custos fixos.", "O simulador de cenários do negócio calcula o equilíbrio com a venda sem imposto e descontando a comissão, igual à Ficha Técnica."] },
      zh: { title: "可选套餐与盈亏平衡点", items: ["套餐：如果某一道菜由顾客任选其一（汤或沙拉），请开启“顾客任选其一”。套餐的价格、成本和库存按各选项的平均值计算；以前会把所有选项相加。", "报表 → 财务：新增“本期盈亏平衡点”，显示覆盖固定费用所需的不含税销售额、菜品数和客人数。", "商家情景模拟器按不含税销售额并扣除佣金计算盈亏平衡，与技术配方表一致。"] },
    },
  },
  {
    // Unidades de rendimiento, escalados coherentes y valoración del inventario (docs/313).
    version: "2026-11-15h",
    tutorialHref: tourHref("inventario"),
    content: {
      es: { title: "Escalados que tienen sentido y valoración del inventario", items: ["Ficha Técnica: si la receta rinde en porciones o piezas, el PAX es un número entero; en kg o L admite decimales. Los huevos y otras piezas se redondean a piezas enteras, y una receta sin rendimiento escrito se escala desde lo que de verdad rinde.", "Menús: una receta que rinde en kg o L ya no se multiplica por las porciones planeadas al armar la orden de compra; te avisamos para que revises.", "Inventario → Faltantes y pérdidas: «Valoración del inventario» muestra el valor al último precio de compra, al costo promedio ponderado y a reposición. Elige el que usa tu negocio: también valora tus conteos y el costo real de Reportes."] },
      en: { title: "Scaling that makes sense and inventory valuation", items: ["Recipe Sheet: if the recipe yields portions or pieces, the PAX is a whole number; in kg or L it allows decimals. Eggs and other pieces round up to whole pieces, and a recipe with no written yield scales from what it really yields.", "Menus: a recipe that yields kg or L is no longer multiplied by the planned portions when building the purchase order; we warn you so you can check.", "Inventory → Shortages and losses: “Inventory valuation” shows the value at last purchase price, weighted average cost and replacement. Choose the one your business uses: it also values your counts and the real cost in Reports."] },
      da: { title: "Skalering der giver mening og værdiansættelse af lager", items: ["Opskriftsark: giver opskriften portioner eller stykker, er PAX et heltal; i kg eller L er decimaler tilladt. Æg og andre stykker rundes op til hele stykker, og en opskrift uden skrevet udbytte skaleres ud fra det, den faktisk giver.", "Menuer: en opskrift, der giver kg eller L, ganges ikke længere med de planlagte portioner i indkøbsordren; vi advarer dig, så du kan tjekke.", "Lager → Mangler og tab: »Værdiansættelse af lager« viser værdien til seneste købspris, vægtet gennemsnitspris og genanskaffelse. Vælg den, din virksomhed bruger: den værdisætter også dine optællinger og den reelle omkostning i Rapporter."] },
      fr: { title: "Des mises à l'échelle cohérentes et la valorisation du stock", items: ["Fiche technique : si la recette rend des portions ou des pièces, le PAX est un nombre entier ; en kg ou L, il accepte les décimales. Les œufs et autres pièces sont arrondis à des pièces entières, et une recette sans rendement saisi se met à l'échelle à partir de ce qu'elle rend vraiment.", "Menus : une recette qui rend des kg ou des L n'est plus multipliée par les portions prévues dans le bon de commande ; nous vous prévenons pour que vous vérifiiez.", "Stock → Écarts et pertes : « Valorisation du stock » montre la valeur au dernier prix d'achat, au coût moyen pondéré et au remplacement. Choisissez celle de votre établissement : elle valorise aussi vos inventaires et le coût réel dans Rapports."] },
      pt: { title: "Escalas que fazem sentido e valorização do estoque", items: ["Ficha Técnica: se a receita rende porções ou peças, o PAX é um número inteiro; em kg ou L aceita decimais. Ovos e outras peças são arredondados para peças inteiras, e uma receita sem rendimento escrito é escalada a partir do que realmente rende.", "Menus: uma receita que rende kg ou L não é mais multiplicada pelas porções planejadas no pedido de compra; avisamos para você conferir.", "Estoque → Faltas e perdas: «Valorização do estoque» mostra o valor pelo último preço de compra, pelo custo médio ponderado e pela reposição. Escolha o que seu negócio usa: ele também valoriza suas contagens e o custo real em Relatórios."] },
      zh: { title: "合理的缩放与库存估值", items: ["技术配方表：配方按份数或件数计产量时，PAX 只能填整数；按 kg 或 L 计时可以填小数。鸡蛋等按件计的食材向上取整为整件；未填写产量的配方按其实际产量缩放。", "套餐：按 kg 或 L 计产量的配方在生成采购单时不再乘以计划份数；我们会提醒你检查。", "库存 → 短缺与损耗：“库存估值”显示按最近采购价、加权平均成本和重置价值计算的金额。选择你的商家使用的方法：它也用于你的盘点和报表中的实际成本。"] },
    },
  },
  {
    // Contraste de los colores del tema como texto e íconos (docs/311).
    version: "2026-11-15g",
    tutorialHref: tourHref("negocios"),
    content: {
      es: { title: "Colores más fáciles de leer", items: ["Con Naranja Brasa, Teal Especia, Ámbar Miel, Amarillo y Rosa Pastel, los textos e íconos de color usan un tono un poco más hondo en modo claro: se leen mejor sobre blanco. Botones, logo y PDF no cambian.", "Con Ámbar Miel y Amarillo, el texto de los botones ahora es oscuro, que se lee mejor que el blanco."] },
      en: { title: "Colors that are easier to read", items: ["With Naranja Brasa, Teal Especia, Ámbar Miel, Amarillo and Rosa Pastel, colored text and icons use a slightly deeper shade in light mode, so they read better on white. Buttons, logo and PDFs don't change.", "With Ámbar Miel and Amarillo, button text is now dark, which reads better than white."] },
      da: { title: "Farver der er lettere at læse", items: ["Med Naranja Brasa, Teal Especia, Ámbar Miel, Amarillo og Rosa Pastel bruger farvet tekst og ikoner en lidt dybere nuance i lys tilstand, så de læses bedre på hvidt. Knapper, logo og PDF'er ændres ikke.", "Med Ámbar Miel og Amarillo er teksten på knapperne nu mørk, hvilket læses bedre end hvid."] },
      fr: { title: "Des couleurs plus lisibles", items: ["Avec Naranja Brasa, Teal Especia, Ámbar Miel, Amarillo et Rosa Pastel, les textes et icônes colorés prennent une teinte un peu plus profonde en mode clair : ils se lisent mieux sur fond blanc. Boutons, logo et PDF ne changent pas.", "Avec Ámbar Miel et Amarillo, le texte des boutons est maintenant foncé, plus lisible que le blanc."] },
      pt: { title: "Cores mais fáceis de ler", items: ["Com Naranja Brasa, Teal Especia, Ámbar Miel, Amarillo e Rosa Pastel, textos e ícones coloridos usam um tom um pouco mais forte no modo claro: ficam mais legíveis sobre o branco. Botões, logo e PDFs não mudam.", "Com Ámbar Miel e Amarillo, o texto dos botões agora é escuro, mais legível que o branco."] },
      zh: { title: "颜色更易读", items: ["使用 Naranja Brasa、Teal Especia、Ámbar Miel、Amarillo 和 Rosa Pastel 时，浅色模式下的彩色文字和图标使用稍深的色调，在白色上更易读。按钮、标志和 PDF 不变。", "使用 Ámbar Miel 和 Amarillo 时，按钮文字改为深色，比白色更易读。"] },
    },
  },
  {
    // Tamaños y márgenes en celular y computadora, contraste en claro y oscuro (docs/310).
    version: "2026-11-15f",
    tutorialHref: tourHref("ingredientes"),
    content: {
      es: { title: "Mejor en el teléfono y más fácil de leer", items: ["En Configuración, en el teléfono, el botón «Guardar» ya no queda fuera de la pantalla.", "En Ingredientes, la unidad (kilogramos) se lee completa y los filtros se acomodan en el teléfono. Las pantallas tienen el mismo margen.", "Los textos grises son más fáciles de leer, y en modo oscuro el rojo de errores y montos negativos se ve bien. Con Rosa Pastel, íconos y textos de color se leen sobre blanco."] },
      en: { title: "Better on your phone and easier to read", items: ["In Settings, on your phone, the “Save” button no longer falls off the screen.", "In Ingredients, the unit (kilograms) shows in full and the filters fit on your phone. Screens share the same margins.", "Gray text is easier to read, and in dark mode the red for errors and negative amounts is clear. With Rosa Pastel, colored icons and text are readable on white."] },
      da: { title: "Bedre på telefonen og lettere at læse", items: ["I Indstillinger på telefonen ryger knappen »Gem« ikke længere ud af skærmen.", "I Ingredienser vises enheden (kilogram) helt, og filtrene passer på telefonen. Skærmene har samme margen.", "Grå tekst er lettere at læse, og i mørk tilstand ses det røde for fejl og negative beløb tydeligt. Med Rosa Pastel kan farvede ikoner og tekst læses på hvidt."] },
      fr: { title: "Mieux sur téléphone et plus facile à lire", items: ["Dans Paramètres, sur téléphone, le bouton « Enregistrer » ne sort plus de l'écran.", "Dans Ingrédients, l'unité (kilogrammes) s'affiche en entier et les filtres tiennent sur téléphone. Les écrans ont les mêmes marges.", "Le texte gris est plus lisible et, en mode sombre, le rouge des erreurs et des montants négatifs se voit bien. Avec Rosa Pastel, les icônes et textes colorés se lisent sur fond blanc."] },
      pt: { title: "Melhor no celular e mais fácil de ler", items: ["Em Configurações, no celular, o botão «Salvar» não fica mais fora da tela.", "Em Ingredientes, a unidade (quilogramas) aparece inteira e os filtros cabem no celular. As telas têm as mesmas margens.", "Os textos cinza ficaram mais fáceis de ler e, no modo escuro, o vermelho de erros e valores negativos aparece bem. Com Rosa Pastel, ícones e textos coloridos se leem sobre o branco."] },
      zh: { title: "手机上更好用，文字更易读", items: ["在手机上的设置中，“保存”按钮不再跑出屏幕。", "在食材中，单位（千克）完整显示，筛选在手机上也能放下。各页面边距一致。", "灰色文字更易读；深色模式下，错误和负数金额的红色更清楚。使用 Rosa Pastel 时，彩色图标和文字在白色上也能看清。"] },
    },
  },
  {
    // Color de la persona y de cada negocio en todos los aparatos, 3 colores nuevos (docs/309).
    version: "2026-11-15e",
    tutorialHref: tourHref("negocios"),
    content: {
      es: { title: "Tu color en todos tus aparatos, y un color por negocio", items: ["Tu color y el modo claro u oscuro se guardan en tu cuenta: al entrar desde la computadora o el teléfono ves lo mismo. Lo que ya habías elegido en este aparato se sube solo.", "Cada negocio puede tener un color distinto al tuyo, o «Igual que mi color». Sus pantallas y todos sus PDF salen en ese color; antes, un negocio sin color propio salía en naranja.", "Tres colores nuevos: Terracota, Oliva y Azul Marino. Los íconos de los módulos también toman tu color."] },
      en: { title: "Your color on all your devices, and a color per business", items: ["Your color and light or dark mode are saved to your account: you see the same on your computer and phone. What you had already chosen on this device is uploaded automatically.", "Each business can have a color different from yours, or “Same as my color”. Its screens and all its PDFs use that color; before, a business without its own color came out orange.", "Three new colors: Terracota, Oliva and Azul Marino. Module icons also take your color."] },
      da: { title: "Din farve på alle dine enheder og en farve pr. virksomhed", items: ["Din farve og lys eller mørk tilstand gemmes på din konto: du ser det samme på computer og telefon. Det, du allerede havde valgt på denne enhed, uploades automatisk.", "Hver virksomhed kan have en anden farve end din eller »Samme som min farve«. Dens skærme og alle dens PDF'er bruger den farve; før kom en virksomhed uden egen farve ud i orange.", "Tre nye farver: Terracota, Oliva og Azul Marino. Modulikonerne får også din farve."] },
      fr: { title: "Votre couleur sur tous vos appareils, et une couleur par établissement", items: ["Votre couleur et le mode clair ou sombre sont enregistrés dans votre compte : vous voyez la même chose sur ordinateur et téléphone. Ce que vous aviez déjà choisi sur cet appareil est envoyé automatiquement.", "Chaque établissement peut avoir une couleur différente de la vôtre, ou « Comme ma couleur ». Ses écrans et tous ses PDF prennent cette couleur ; avant, un établissement sans couleur propre sortait en orange.", "Trois nouvelles couleurs : Terracota, Oliva et Azul Marino. Les icônes des modules prennent aussi votre couleur."] },
      pt: { title: "Sua cor em todos os seus aparelhos, e uma cor por negócio", items: ["Sua cor e o modo claro ou escuro ficam salvos na sua conta: você vê o mesmo no computador e no celular. O que você já tinha escolhido neste aparelho é enviado sozinho.", "Cada negócio pode ter uma cor diferente da sua, ou «Igual à minha cor». As telas e todos os PDFs dele saem nessa cor; antes, um negócio sem cor própria saía em laranja.", "Três cores novas: Terracota, Oliva e Azul Marino. Os ícones dos módulos também usam sua cor."] },
      zh: { title: "你的颜色在所有设备上一致，每个商家也可有自己的颜色", items: ["你的颜色和浅色或深色模式保存在账户中：在电脑和手机上看到的都一样。此设备上已选的设置会自动上传。", "每个商家可以使用与你不同的颜色，或选择“与我的颜色相同”。其页面和所有 PDF 都使用该颜色；以前没有自己颜色的商家会显示为橙色。", "新增三种颜色：Terracota、Oliva 和 Azul Marino。模块图标也会使用你的颜色。"] },
    },
  },
  {
    // Historial con el margen de Finanzas, PAX en peso e íconos propios (docs/307).
    version: "2026-11-15d",
    tutorialHref: tourHref("estadisticas"),
    content: {
      es: { title: "Historial de ventas con el mismo margen que Finanzas, e íconos propios", items: ["El historial de ventas por día, semana, mes o año (y su PDF) calcula el margen igual que Finanzas: sobre la venta sin ISV y solo con los platos que tienen receta. Si hay ventas sin receta, te dice qué parte son.", "Con un rendimiento en kg, L u otra unidad, el campo de PAX de la Ficha se llama «Nuevo rendimiento».", "GastroMetrics tiene íconos propios en el menú, la barra del celular y los encabezados: una casa para el inicio, un gorro de chef para crear recetas, una zanahoria para los ingredientes, una caja registradora para el POS… Se entienden sin leer."] },
      en: { title: "Sales history with the same margin as Finance, and our own icons", items: ["The sales history by day, week, month or year (and its PDF) calculates margin like Finance: on sales without tax and only with dishes that have a recipe. If there are sales without a recipe, it tells you how much they are.", "With a yield in kg, L or another unit, the Recipe Sheet's PAX field is called “New yield”.", "GastroMetrics has its own icons in the menu, the phone bar and the headers: a house for home, a chef's hat to create recipes, a carrot for ingredients, a cash register for the POS… You can tell them apart without reading."] },
      da: { title: "Salgshistorik med samme avance som Økonomi, og egne ikoner", items: ["Salgshistorikken pr. dag, uge, måned eller år (og dens PDF) beregner avancen som Økonomi: på salg uden moms og kun med retter, der har en opskrift. Er der salg uden opskrift, viser den, hvor stor en del det er.", "Med udbytte i kg, L eller en anden enhed hedder PAX-feltet i opskriftsarket »Nyt udbytte«.", "GastroMetrics har egne ikoner i menuen, mobilbjælken og overskrifterne: et hus for start, en kokkehue til at oprette opskrifter, en gulerod for råvarer, et kasseapparat for POS… De kan forstås uden at læse."] },
      fr: { title: "Historique des ventes avec la même marge que Finances, et nos propres icônes", items: ["L'historique des ventes par jour, semaine, mois ou année (et son PDF) calcule la marge comme Finances : sur les ventes hors taxe et uniquement avec les plats qui ont une recette. S'il y a des ventes sans recette, il indique leur part.", "Avec un rendement en kg, L ou une autre unité, le champ PAX de la fiche s'appelle « Nouveau rendement ».", "GastroMetrics a ses propres icônes dans le menu, la barre mobile et les en-têtes : une maison pour l'accueil, une toque pour créer des recettes, une carotte pour les ingrédients, une caisse enregistreuse pour le POS… On les comprend sans lire."] },
      pt: { title: "Histórico de vendas com a mesma margem de Finanças, e ícones próprios", items: ["O histórico de vendas por dia, semana, mês ou ano (e seu PDF) calcula a margem como Finanças: sobre a venda sem imposto e só com os pratos que têm receita. Se houver vendas sem receita, mostra quanto elas são.", "Com rendimento em kg, L ou outra unidade, o campo de PAX da ficha se chama «Novo rendimento».", "O GastroMetrics tem ícones próprios no menu, na barra do celular e nos cabeçalhos: uma casa para o início, um chapéu de chef para criar receitas, uma cenoura para os ingredientes, uma caixa registradora para o POS… Dá para entender sem ler."] },
      zh: { title: "销售历史与财务的毛利口径一致，并使用自有图标", items: ["按日、周、月或年的销售历史（及其 PDF）与财务使用相同的毛利计算方式：基于不含税销售额，且只计算有配方的菜品。如有无配方的销售，会显示其占比。", "产量单位为 kg、L 或其他单位时，配方表中的人数字段称为“新产量”。", "GastroMetrics 在菜单、手机底栏和标题中使用自有图标：房子代表首页，厨师帽代表创建配方，胡萝卜代表食材，收银机代表 POS……不用看文字也能看懂。"] },
    },
  },
  {
    // Facturas: estado de cobro y anulación (docs/305).
    version: "2026-11-15c",
    tutorialHref: tourHref("ventas"),
    content: {
      es: { title: "Facturas: pagadas y anuladas", items: ["Cada factura muestra su estado: Emitida, Pagada o Anulada. Desde la factura puedes marcarla como pagada o volverla a pendiente.", "«Anular» deja la factura con su número y la marca como anulada, también en el PDF. Deja de contar como venta y ya no descuenta inventario. El total facturado ya no suma las anuladas."] },
      en: { title: "Invoices: paid and void", items: ["Each invoice shows its status: Issued, Paid or Void. From the invoice you can mark it as paid or back to unpaid.", "“Void” keeps the invoice with its number and marks it as void, also on the PDF. It stops counting as a sale and no longer deducts inventory. The invoiced total no longer adds void invoices."] },
      da: { title: "Fakturaer: betalte og annullerede", items: ["Hver faktura viser sin status: Udstedt, Betalt eller Annulleret. Fra fakturaen kan du markere den som betalt eller tilbage til ubetalt.", "»Annullér« bevarer fakturaen med sit nummer og markerer den som annulleret, også i PDF'en. Den tæller ikke længere som salg og trækker ikke lager. Det fakturerede beløb tæller ikke annullerede med."] },
      fr: { title: "Factures : payées et annulées", items: ["Chaque facture affiche son statut : Émise, Payée ou Annulée. Depuis la facture, vous pouvez la marquer comme payée ou la remettre en impayée.", "« Annuler la facture » la conserve avec son numéro et la marque comme annulée, y compris dans le PDF. Elle ne compte plus comme vente et ne déduit plus le stock. Le total facturé n'inclut plus les factures annulées."] },
      pt: { title: "Faturas: pagas e anuladas", items: ["Cada fatura mostra seu estado: Emitida, Paga ou Anulada. Na fatura você pode marcá-la como paga ou voltar para pendente.", "«Anular» mantém a fatura com seu número e a marca como anulada, também no PDF. Deixa de contar como venda e não desconta mais estoque. O total faturado não soma mais as anuladas."] },
      zh: { title: "发票：已付款和已作废", items: ["每张发票都会显示状态：已开具、已付款或已作废。可在发票中标记为已付款，或改回未付款。", "“作废”会保留发票编号并标记为已作废，PDF 中也会显示。它不再计为销售，也不再扣减库存。开票总额不再包含已作废的发票。"] },
    },
  },
  {
    // Ficha Técnica: gastos contados dos veces y ganancia sobre el precio (docs/305).
    version: "2026-11-15b",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Ficha Técnica: sin cobrar dos veces los mismos gastos", items: ["Con los seis rubros, si ya cargaste los gastos reales del negocio, la Ficha te avisa que servicios, marketing, operación y personal podrían cobrarse dos veces, con un botón para usar solo tus gastos reales.", "La ganancia de los seis rubros es un % del costo: ahora ves cuánto es del precio de venta (30 % del costo es menos del 30 % del precio).", "Con un rendimiento en kg, L u otra unidad, el modificador de PAX explica que el número es el nuevo rendimiento en esa unidad."] },
      en: { title: "Recipe Sheet: don't charge the same expenses twice", items: ["With the six items, if you've entered the business's real expenses, the Sheet warns that utilities, marketing, operations and staff could be charged twice, with a button to use only your real expenses.", "Profit in the six items is a % of cost: you now see how much of the sale price it is (30% of cost is less than 30% of price).", "With a yield in kg, L or another unit, the PAX modifier explains that the number is the new yield in that unit."] },
      da: { title: "Opskriftsark: opkræv ikke de samme udgifter to gange", items: ["Med de seks poster advarer arket, hvis du har indtastet virksomhedens faktiske udgifter, om at forsyning, marketing, drift og personale kan blive opkrævet to gange, med en knap til kun at bruge de faktiske udgifter.", "Fortjenesten i de seks poster er en % af omkostningen: nu ser du, hvor meget af salgsprisen det er (30 % af omkostningen er mindre end 30 % af prisen).", "Med udbytte i kg, L eller en anden enhed forklarer PAX-modifikatoren, at tallet er det nye udbytte i den enhed."] },
      fr: { title: "Fiche technique : ne pas compter deux fois les mêmes dépenses", items: ["Avec les six postes, si vous avez saisi les dépenses réelles de l'établissement, la fiche signale que services, marketing, fonctionnement et personnel pourraient être comptés deux fois, avec un bouton pour n'utiliser que vos dépenses réelles.", "Le bénéfice des six postes est un % du coût : vous voyez maintenant ce qu'il représente du prix de vente (30 % du coût, c'est moins de 30 % du prix).", "Avec un rendement en kg, L ou une autre unité, le modificateur de PAX précise que le nombre est le nouveau rendement dans cette unité."] },
      pt: { title: "Ficha Técnica: sem cobrar duas vezes os mesmos gastos", items: ["Com os seis itens, se você já cadastrou os gastos reais do negócio, a ficha avisa que serviços, marketing, operação e pessoal podem ser cobrados duas vezes, com um botão para usar só os gastos reais.", "O lucro dos seis itens é um % do custo: agora você vê quanto ele é do preço de venda (30 % do custo é menos de 30 % do preço).", "Com rendimento em kg, L ou outra unidade, o modificador de PAX explica que o número é o novo rendimento nessa unidade."] },
      zh: { title: "配方表：同一笔费用不再重复计算", items: ["使用六项费用法时，如果你已录入实际经营费用，配方表会提示水电、营销、运营和人工可能被重复计算，并提供“只用我的实际费用”按钮。", "六项费用中的利润是成本的百分比：现在会显示它占售价的多少（成本的 30% 少于售价的 30%）。", "产量单位为 kg、L 或其他单位时，人数调整器会说明这个数字是该单位下的新产量。"] },
    },
  },
  {
    // Finanzas: costo real y margen más exactos (docs/305).
    version: "2026-11-15",
    tutorialHref: tourHref("estadisticas"),
    content: {
      es: { title: "Reportes → Finanzas: costo real y margen más exactos", items: ["El costo real (inventario inicial + compras − inventario final) ahora cuenta solo las órdenes de compra recibidas, por la fecha en que llegaron. Antes sumaba también las pendientes y las canceladas.", "Los platos vendidos sin receta vinculada ya no cuentan como costo cero: quedan fuera del food cost teórico, del margen y del Menu Engineering, y un aviso te dice qué parte de tu venta son."] },
      en: { title: "Reports → Finance: more accurate real cost and margin", items: ["Real cost (opening inventory + purchases − closing inventory) now only counts received purchase orders, by the date they arrived. Before, it also added pending and cancelled ones.", "Dishes sold without a linked recipe no longer count as zero cost: they're left out of theoretical food cost, margin and Menu Engineering, and a notice tells you how much of your sales they are."] },
      da: { title: "Rapporter → Økonomi: mere præcis reel omkostning og avance", items: ["Reel omkostning (startlager + indkøb − slutlager) tæller nu kun modtagne indkøbsordrer, efter den dato de kom. Før talte ventende og annullerede også med.", "Retter solgt uden tilknyttet opskrift tæller ikke længere som nul: de holdes uden for teoretisk food cost, dækningsbidrag og Menu Engineering, og en besked viser, hvor stor en del af salget de er."] },
      fr: { title: "Rapports → Finances : coût réel et marge plus exacts", items: ["Le coût réel (stock initial + achats − stock final) ne compte plus que les bons de commande reçus, à leur date de réception. Avant, il ajoutait aussi les commandes en attente et annulées.", "Les plats vendus sans recette liée ne comptent plus comme un coût nul : ils sont exclus du food cost théorique, de la marge et du Menu Engineering, et un avis indique leur part dans vos ventes."] },
      pt: { title: "Relatórios → Finanças: custo real e margem mais exatos", items: ["O custo real (estoque inicial + compras − estoque final) agora só conta as ordens de compra recebidas, pela data em que chegaram. Antes somava também as pendentes e as canceladas.", "Os pratos vendidos sem receita vinculada não contam mais como custo zero: ficam fora do food cost teórico, da margem e do Menu Engineering, e um aviso mostra quanto da venda eles representam."] },
      zh: { title: "报表 → 财务：更准确的真实成本和毛利", items: ["真实成本（期初库存 + 采购 − 期末库存）现在只计算已收货的采购单，并按到货日期计入。以前还会计入待处理和已取消的采购单。", "没有关联配方的已售菜品不再按零成本计算：它们不计入理论食材成本率、毛利和菜单工程，并会提示它们占销售额的比例。"] },
    },
  },
  {
    // Equipo: quién ve costos y márgenes (docs/304).
    version: "2026-11-14d",
    tutorialHref: tourHref("equipo"),
    content: {
      es: { title: "Equipo: decide quién ve costos y márgenes", items: ["Nuevo en Equipo: «Ver costos, márgenes y precios de compra». Sin eso, la persona trabaja con recetas, ingredientes, inventario y POS, pero solo ve los precios de venta.", "Se ocultan el costo de recetas e ingredientes, el food cost, el margen, el valor del inventario, los faltantes en dinero y los gastos del negocio. Puede crear un ingrediente con su precio, pero no ve ni cambia el de uno que ya existe.", "Quien ya estaba invitado los sigue viendo hasta que lo edites. Las plantillas Mesero, Cocina y Cajero vienen sin costos; Encargado, con costos."] },
      en: { title: "Team: decide who sees costs and margins", items: ["New in Team: “See costs, margins and purchase prices”. Without it, the person works with recipes, ingredients, inventory and the POS but only sees sale prices.", "Recipe and ingredient costs, food cost, margin, inventory value, shortages in money and business expenses are hidden. They can create an ingredient with its price, but can't see or change the price of an existing one.", "People already invited keep seeing them until you edit them. The Server, Kitchen and Cashier templates come without costs; Manager, with costs."] },
      da: { title: "Team: bestem, hvem der ser omkostninger og avancer", items: ["Nyt i Team: »Se omkostninger, avancer og indkøbspriser«. Uden det arbejder personen med opskrifter, råvarer, lager og POS, men ser kun salgspriser.", "Omkostninger for opskrifter og råvarer, food cost, avance, lagerværdi, mangler i kroner og virksomhedens udgifter skjules. Personen kan oprette en råvare med pris, men kan ikke se eller ændre prisen på en eksisterende.", "Allerede inviterede ser dem fortsat, indtil du redigerer dem. Skabelonerne Tjener, Køkken og Kasserer er uden omkostninger; Leder med."] },
      fr: { title: "Équipe : choisissez qui voit les coûts et les marges", items: ["Nouveau dans Équipe : « Voir les coûts, les marges et les prix d'achat ». Sans cela, la personne travaille avec les recettes, les ingrédients, le stock et le POS, mais ne voit que les prix de vente.", "Le coût des recettes et des ingrédients, le food cost, la marge, la valeur du stock, les écarts en argent et les dépenses de l'établissement sont masqués. Elle peut créer un ingrédient avec son prix, mais ne voit ni ne modifie celui d'un ingrédient existant.", "Les personnes déjà invitées continuent de les voir jusqu'à ce que vous les modifiiez. Les modèles Serveur, Cuisine et Caissier sont sans coûts ; Responsable, avec."] },
      pt: { title: "Equipe: decida quem vê custos e margens", items: ["Novo em Equipe: «Ver custos, margens e preços de compra». Sem isso, a pessoa trabalha com receitas, ingredientes, estoque e POS, mas só vê os preços de venda.", "Ficam ocultos o custo de receitas e ingredientes, o food cost, a margem, o valor do estoque, as faltas em dinheiro e os gastos do negócio. A pessoa pode criar um ingrediente com preço, mas não vê nem muda o de um que já existe.", "Quem já foi convidado continua vendo até você editar. Os modelos Garçom, Cozinha e Caixa vêm sem custos; Gerente, com custos."] },
      zh: { title: "团队：决定谁能看到成本和毛利", items: ["团队新增“查看成本、毛利和采购价”。不勾选时，此人可以使用配方、食材、库存和 POS，但只能看到售价。", "会隐藏配方和食材成本、食材成本率、毛利、库存价值、以金额计的短缺和经营费用。此人可以新建食材并填写价格，但看不到也改不了已有食材的价格。", "已邀请的成员在你编辑之前仍可看到。服务员、厨房和收银员模板不含成本；经理模板包含成本。"] },
    },
  },
  {
    // Equipo: plantillas, partes de cada módulo y PDF por tipo (docs/303).
    version: "2026-11-14c",
    tutorialHref: tourHref("equipo"),
    content: {
      es: { title: "Equipo: decide qué parte de cada módulo usa cada persona", items: ["Al invitar, una plantilla de un toque: Mesero, Cocina, Cajero o Encargado. Después puedes cambiar cada casilla.", "Los módulos van agrupados por área. En el POS eliges qué puede hacer: tomar pedidos, pantalla de cocina, cobrar, dar descuentos, anular, pre-cuenta y recibo, cambiar el plano del día o Ajustes.", "En PDF, además del nivel, eliges qué tipos puede bajar: fichas, menús, MEP, inventario, órdenes, facturas, cuadre o historial. Quien ya estaba invitado sigue igual hasta que lo edites."] },
      en: { title: "Team: choose which part of each module each person uses", items: ["When inviting, a one-tap template: Server, Kitchen, Cashier or Manager. Then you can change each box.", "Modules are grouped by area. In the POS you choose what they can do: take orders, kitchen screen, charge, give discounts, void, check and receipt, change today's floor plan or Settings.", "For PDFs, besides the level, you choose which types they can download: recipe sheets, menus, MEP, inventory, orders, invoices, cash-up or history. People already invited stay the same until you edit them."] },
      da: { title: "Team: vælg, hvilken del af hvert modul hver person bruger", items: ["Når du inviterer, en skabelon med ét tryk: Tjener, Køkken, Kasserer eller Leder. Bagefter kan du ændre hvert felt.", "Modulerne er grupperet efter område. I POS vælger du, hvad personen kan: tage imod bestillinger, køkkenskærm, tage betaling, give rabat, annullere, foreløbig regning og kvittering, ændre dagens plantegning eller Indstillinger.", "For PDF'er vælger du ud over niveauet, hvilke typer personen kan downloade: opskriftsark, menuer, MEP, lager, ordrer, fakturaer, kasseopgørelse eller historik. Allerede inviterede er uændrede, indtil du redigerer dem."] },
      fr: { title: "Équipe : choisissez quelle partie de chaque module chaque personne utilise", items: ["En invitant, un modèle en un toucher : Serveur, Cuisine, Caissier ou Responsable. Ensuite, vous pouvez changer chaque case.", "Les modules sont regroupés par domaine. Dans le POS, vous choisissez ce que la personne peut faire : prendre les commandes, écran cuisine, encaisser, accorder des remises, annuler, addition et reçu, modifier le plan du jour ou Réglages.", "Pour les PDF, en plus du niveau, vous choisissez les types qu'elle peut télécharger : fiches, menus, MEP, stock, bons de commande, factures, clôture de caisse ou historique. Les personnes déjà invitées restent pareilles jusqu'à ce que vous les modifiiez."] },
      pt: { title: "Equipe: escolha qual parte de cada módulo cada pessoa usa", items: ["Ao convidar, um modelo com um toque: Garçom, Cozinha, Caixa ou Gerente. Depois você pode mudar cada caixa.", "Os módulos ficam agrupados por área. No POS você escolhe o que a pessoa pode fazer: anotar pedidos, tela da cozinha, cobrar, dar descontos, cancelar, pré-conta e recibo, mudar a planta do dia ou Ajustes.", "Em PDF, além do nível, você escolhe quais tipos ela pode baixar: fichas, menus, MEP, estoque, ordens, faturas, fechamento de caixa ou histórico. Quem já foi convidado continua igual até você editar."] },
      zh: { title: "团队：决定每个人能用各模块的哪些部分", items: ["邀请时可一键套用模板：服务员、厨房、收银员或经理，之后可逐项修改。", "模块按领域分组。在 POS 中选择此人能做什么：点单、厨房屏幕、收款、给折扣、作废、预结单和收据、修改当日平面图或设置。", "PDF 除了级别，还可以选择能下载哪些类型：配方表、套餐、MEP、库存、采购单、发票、收银对账或历史。已邀请的成员在你编辑之前保持不变。"] },
    },
  },
  {
    // POS: plano base y cambios del día (docs/303).
    version: "2026-11-14b",
    tutorialHref: tourHref("salon"),
    content: {
      es: { title: "POS: plano base y cambios del día", items: ["En POS → Ajustes arma tu «Plano base», cómo se arma el salón normalmente. Para un grupo, junta o mueve mesas en «Hoy» sin tocar la base.", "«Volver al plano base» deshace los cambios del día; las mesas con cuenta abierta se quedan. «Guardar hoy como base» los vuelve fijos. Si quieres, vuelve solo a la base cada día."] },
      en: { title: "POS: base plan and day changes", items: ["In POS → Settings, set up your “Base plan”: how your floor is normally arranged. For a group, join or move tables in “Today” without touching the base.", "“Back to the base plan” undoes the day's changes; tables with an open check stay. “Save today as base” makes them permanent. If you like, it goes back to the base on its own every day."] },
      da: { title: "POS: grundplan og dagsændringer", items: ["Under POS → Indstillinger sætter du din »Grundplan« op: sådan er lokalet normalt indrettet. Til et selskab sætter du borde sammen eller flytter dem under »I dag« uden at røre grundplanen.", "»Tilbage til grundplanen« fortryder dagens ændringer; borde med åben regning bliver. »Gem i dag som grundplan« gør dem faste. Hvis du vil, går det selv tilbage til grundplanen hver dag."] },
      fr: { title: "POS : plan de base et changements du jour", items: ["Dans POS → Réglages, organisez votre « Plan de base » : la disposition habituelle de la salle. Pour un groupe, réunissez ou déplacez des tables dans « Aujourd'hui » sans toucher à la base.", "« Revenir au plan de base » annule les changements du jour ; les tables avec une addition ouverte restent. « Enregistrer aujourd'hui comme base » les rend permanents. Si vous voulez, la salle revient toute seule à la base chaque jour."] },
      pt: { title: "POS: planta base e mudanças do dia", items: ["Em POS → Ajustes monte a sua «Planta base»: como o salão é montado normalmente. Para um grupo, junte ou mova mesas em «Hoje» sem mexer na base.", "«Voltar à planta base» desfaz as mudanças do dia; as mesas com conta aberta ficam. «Salvar hoje como base» as torna fixas. Se quiser, volta sozinho à base todo dia."] },
      zh: { title: "POS：基础平面图和当日调整", items: ["在“POS → 设置”中布置“基础平面图”：餐厅平时的摆放方式。遇到团体客人时，在“今天”中拼桌或移动桌台，不影响基础布局。", "“恢复基础平面图”可撤销当日调整，有未结账单的桌台会保留。“将今天保存为基础”会让调整固定下来。也可以设为每天自动恢复基础布局。"] },
    },
  },
  {
    // POS pensado para el mesero con el celular (docs/302).
    version: "2026-11-14",
    tutorialHref: tourHref("salon"),
    content: {
      es: { title: "POS pensado para tus meseros", items: ["En el celular, las mesas salen como tarjetas grandes con su total, los minutos y los platos listos. El plano sigue a un toque.", "Cuando cocina marca listo un plato de tus mesas, te avisa y el celular vibra. El mesero se anota solo con el nombre de su cuenta.", "Pre-cuenta en PDF desde la mesa. Al cobrar: propina con un toque, billetes rápidos y el vuelto. Después bajas el recibo (tira de 80 mm, lista para imprimir o mandar) o haces la factura con el nombre y el número fiscal del cliente. La factura queda en Ventas → Facturas y la venta no se cuenta dos veces.", "Si en Equipo le das a alguien solo el POS, entra directo al salón y no ve los ajustes del plano."] },
      en: { title: "A POS built for your servers", items: ["On a phone, tables show as large cards with their total, minutes and ready dishes. The floor plan is still one tap away.", "When the kitchen marks a dish from your tables as ready, you get an alert and the phone vibrates. The server is filled in with the account's name.", "Check as a PDF from the table. When you charge: one-tap tip, quick cash amounts and the change. Then download the receipt (an 80 mm strip, ready to print or send) or make the invoice with the customer's name and tax ID. The invoice goes to Sales → Invoices and the sale isn't counted twice.", "If you give someone only the POS in Team, they go straight to the floor and don't see the floor-plan settings."] },
      da: { title: "POS lavet til dine tjenere", items: ["På mobilen vises bordene som store kort med total, minutter og retter, der er klar. Plantegningen er stadig ét tryk væk.", "Når køkkenet melder en ret fra dine borde klar, får du besked, og telefonen vibrerer. Tjeneren udfyldes med kontoens navn.", "Foreløbig regning som PDF fra bordet. Ved betaling: drikkepenge med ét tryk, hurtige kontantbeløb og byttepenge. Bagefter downloader du kvitteringen (en 80 mm strimmel, klar til at printe eller sende) eller laver fakturaen med kundens navn og skattenummer. Fakturaen lægges i Salg → Fakturaer, og salget tælles ikke to gange.", "Giver du nogen kun POS i Team, kommer de direkte til lokalet og ser ikke indstillingerne for plantegningen."] },
      fr: { title: "Un POS pensé pour vos serveurs", items: ["Sur le téléphone, les tables s'affichent en grandes cartes avec leur total, les minutes et les plats prêts. Le plan reste à un toucher.", "Quand la cuisine indique qu'un plat de vos tables est prêt, vous êtes prévenu et le téléphone vibre. Le serveur est rempli avec le nom du compte.", "Addition en PDF depuis la table. À l'encaissement : pourboire en un toucher, montants rapides en espèces et monnaie à rendre. Ensuite, téléchargez le reçu (bande de 80 mm, prête à imprimer ou à envoyer) ou faites la facture avec le nom et le numéro fiscal du client. La facture va dans Ventes → Factures et la vente n'est pas comptée deux fois.", "Si, dans Équipe, vous ne donnez à quelqu'un que le POS, il arrive directement en salle et ne voit pas les réglages du plan."] },
      pt: { title: "POS feito para seus garçons", items: ["No celular, as mesas aparecem como cartões grandes com o total, os minutos e os pratos prontos. A planta continua a um toque.", "Quando a cozinha marca como pronto um prato das suas mesas, você recebe um aviso e o celular vibra. O garçom é preenchido com o nome da conta.", "Pré-conta em PDF na mesa. Ao cobrar: gorjeta com um toque, valores rápidos em dinheiro e o troco. Depois você baixa o recibo (tira de 80 mm, pronta para imprimir ou enviar) ou faz a fatura com o nome e o número fiscal do cliente. A fatura fica em Vendas → Faturas e a venda não conta duas vezes.", "Se em Equipe você der a alguém só o POS, a pessoa entra direto no salão e não vê os ajustes da planta."] },
      zh: { title: "为服务员设计的 POS", items: ["在手机上，桌台以大卡片显示金额、用时和已好的菜。平面图仍然一点即达。", "厨房把你桌台的菜标为已好时，会提醒你并让手机振动。服务员会自动填上账户名称。", "在桌台导出预结单 PDF。收款时：一键小费、快捷现金金额和找零。之后可下载收据（80 毫米小票，可直接打印或发送），或填写客户姓名和税号开发票。发票保存在“销售 → 发票”中，销售不会重复计算。", "如果在“团队”中只给某人 POS 权限，此人会直接进入餐厅页面，看不到平面图设置。"] },
    },
  },
  {
    // Subrecetas: nota al agregar ingredientes y en la Ficha (docs/299).
    version: "2026-11-13",
    tutorialHref: tourHref("ingredientes"),
    content: {
      es: { title: "Tus salsas y masas, como subrecetas", items: ["Si preparas una salsa, masa o fondo que usas en otros platos, no la cargues como ingrediente: créala en Ficha Técnica y elige «Subreceta» en Clasificación. Aparece sola en Ingredientes con su costo y se actualiza si cambian sus ingredientes.", "Te lo recordamos al agregar un ingrediente nuevo y en la Ficha Técnica, hasta que crees tu primera subreceta. Si ya tienes recetas, te lo mostramos una vez con un ejemplo: la salsa de tomate de tus espaguetis."] },
      en: { title: "Your sauces and doughs, as sub-recipes", items: ["If you make a sauce, dough or stock that you use in other dishes, don't add it as an ingredient: create it in the Recipe Sheet and choose “Sub-recipe” under Classification. It shows up in Ingredients on its own, with its cost, and updates when its ingredients change.", "We remind you when you add a new ingredient and in the Recipe Sheet, until you create your first sub-recipe. If you already have recipes, we show it once with an example: the tomato sauce for your spaghetti."] },
      da: { title: "Dine saucer og deje som underopskrifter", items: ["Laver du en sauce, dej eller fond, som du bruger i andre retter, så tilføj den ikke som råvare: opret den i opskriftsarket, og vælg »Underopskrift« under Klassifikation. Den dukker selv op under Råvarer med sin pris og opdateres, når dens råvarer ændres.", "Vi minder dig om det, når du tilføjer en ny råvare og i opskriftsarket, indtil du opretter din første underopskrift. Har du allerede opskrifter, viser vi det én gang med et eksempel: tomatsaucen til din spaghetti."] },
      fr: { title: "Vos sauces et pâtes, en sous-recettes", items: ["Si vous préparez une sauce, une pâte ou un fond utilisé dans d'autres plats, ne l'ajoutez pas comme ingrédient : créez-le dans la fiche technique et choisissez « Sous-recette » dans Classification. Il apparaît tout seul dans Ingrédients, avec son coût, et se met à jour quand ses ingrédients changent.", "Nous vous le rappelons quand vous ajoutez un nouvel ingrédient et dans la fiche technique, jusqu'à votre première sous-recette. Si vous avez déjà des recettes, nous vous le montrons une fois avec un exemple : la sauce tomate de vos spaghettis."] },
      pt: { title: "Seus molhos e massas, como sub-receitas", items: ["Se você prepara um molho, massa ou fundo que usa em outros pratos, não o cadastre como ingrediente: crie-o na Ficha Técnica e escolha «Sub-receita» em Classificação. Ele aparece sozinho em Ingredientes, com seu custo, e se atualiza quando os ingredientes mudam.", "Lembramos você ao adicionar um ingrediente novo e na Ficha Técnica, até criar sua primeira sub-receita. Se você já tem receitas, mostramos uma vez com um exemplo: o molho de tomate do seu espaguete."] },
      zh: { title: "把你的酱汁和面团做成子配方", items: ["自制并用于其他菜品的酱汁、面团或高汤，不要作为食材添加：在技术配方表中创建，并在“分类”中选择“子配方”。它会自动出现在食材中并带有成本，食材变动时也会自动更新。", "在你创建第一个子配方之前，添加新食材时和在技术配方表中都会提醒你。如果你已有配方，还会举例提醒一次：意大利面的番茄酱汁。"] },
    },
  },
  {
    // Volumen de las bebidas preparadas (docs/286).
    version: "2026-11-12d",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Cócteles: cuánto se sirve", items: ["En una bebida preparada, la Ficha Técnica suma el líquido de cada servicio y, con el método (agitado, removido, directo, licuado…), estima cuánto se sirve con la dilución del hielo. Te ayuda a elegir el vaso.", "Solo cuentan los ingredientes medidos en volumen (ml, L, oz…)."] },
      en: { title: "Cocktails: how much is served", items: ["For a prepared drink, the Recipe Sheet adds up the liquid per serving and, with the method (shaken, stirred, built, blended…), estimates how much is served with the ice dilution. It helps you choose the glass.", "Only ingredients measured by volume (ml, L, oz…) count."] },
      da: { title: "Cocktails: hvor meget der serveres", items: ["For en tilberedt drik lægger opskriftsarket væsken pr. servering sammen og anslår ud fra metoden (rystet, rørt, bygget, blendet…), hvor meget der serveres med fortyndingen fra isen. Det hjælper dig med at vælge glas.", "Kun råvarer målt i volumen (ml, L, oz…) tæller."] },
      fr: { title: "Cocktails : ce qui est servi", items: ["Pour une boisson préparée, la fiche technique additionne le liquide par service et, selon la méthode (shaker, mélangé, au verre, mixé…), estime ce qui est servi avec la dilution de la glace. Cela aide à choisir le verre.", "Seuls les ingrédients mesurés en volume (ml, L, oz…) comptent."] },
      pt: { title: "Coquetéis: quanto é servido", items: ["Numa bebida preparada, a Ficha Técnica soma o líquido de cada serviço e, pelo método (batido, mexido, montado, batido no liquidificador…), estima quanto é servido com a diluição do gelo. Ajuda a escolher o copo.", "Só contam os ingredientes medidos em volume (ml, L, oz…)."] },
      zh: { title: "鸡尾酒：出品量", items: ["调制饮品的技术配方表会汇总每份的液体量，并根据调制方法（摇和、搅拌、直调、搅打……）估算加冰稀释后的出品量，方便选择杯子。", "只计算按体积计量的食材（ml、L、oz……）。"] },
    },
  },
  {
    // Recuperar la cuenta (docs/285). Lo de /admin no se menciona (docs/280).
    version: "2026-11-12c",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Recupera tu cuenta, aunque no recuerdes tu correo", items: ["Al iniciar sesión, «¿Problemas para entrar?» te ayuda si olvidaste tu contraseña, no recuerdas con qué correo te registraste o ya no tienes acceso a tu correo. Lo revisa una persona y te contesta en 1 o 2 días hábiles.", "Si pediste eliminar tu cuenta, al entrar ves cuándo se borrará y la reactivas con un toque, sin escribirnos.", "¿Borraste tu contenido por error? En Mi Plan → Tu cuenta pides que restauremos un respaldo."] },
      en: { title: "Recover your account, even if you don't remember your email", items: ["When signing in, “Trouble signing in?” helps if you forgot your password, don't remember which email you used or no longer have access to it. A person reviews it and replies within 1 or 2 business days.", "If you asked to delete your account, when you sign in you see when it will be deleted and can reactivate it in one tap, without writing to us.", "Deleted your content by mistake? In My Plan → Your account you can ask us to restore a backup."] },
      da: { title: "Gendan din konto, også selvom du ikke kan huske din e-mail", items: ["Ved login hjælper »Problemer med at logge ind?«, hvis du har glemt din adgangskode, ikke kan huske, hvilken e-mail du brugte, eller ikke længere har adgang til den. En person gennemgår det og svarer inden for 1-2 hverdage.", "Har du bedt om at slette din konto, ser du ved login, hvornår den slettes, og kan genaktivere den med ét tryk uden at skrive til os.", "Har du slettet dit indhold ved en fejl? Under Min plan → Din konto kan du bede os om at gendanne en sikkerhedskopi."] },
      fr: { title: "Récupérez votre compte, même sans vous souvenir de votre e-mail", items: ["À la connexion, « Un problème pour vous connecter ? » vous aide si vous avez oublié votre mot de passe, ne vous souvenez plus de votre e-mail ou n'y avez plus accès. Une personne l'examine et répond sous 1 ou 2 jours ouvrés.", "Si vous avez demandé la suppression de votre compte, vous voyez en vous connectant quand il sera supprimé et pouvez le réactiver d'un geste, sans nous écrire.", "Vous avez supprimé votre contenu par erreur ? Dans Mon forfait → Votre compte, demandez-nous de restaurer une sauvegarde."] },
      pt: { title: "Recupere sua conta, mesmo sem lembrar o e-mail", items: ["Ao entrar, «Problemas para entrar?» ajuda se você esqueceu a senha, não lembra com qual e-mail se cadastrou ou não tem mais acesso a ele. Uma pessoa revisa e responde em 1 ou 2 dias úteis.", "Se você pediu para excluir a conta, ao entrar vê quando ela será excluída e pode reativá-la com um toque, sem nos escrever.", "Apagou seu conteúdo por engano? Em Meu plano → Sua conta, peça para restaurarmos um backup."] },
      zh: { title: "即使不记得邮箱也能找回账户", items: ["登录时，「登录遇到问题？」可帮助你处理忘记密码、不记得注册邮箱或无法访问邮箱的情况。工作人员会审核，并在 1–2 个工作日内回复。", "如果你申请了删除账户，登录后会看到删除日期，一键即可重新激活，无需联系我们。", "误删了内容？在「我的套餐」→「你的账户」中申请恢复备份。"] },
    },
  },
  {
    // Traer lo del dashboard principal a un negocio (docs/284).
    version: "2026-11-12b",
    tutorialHref: tourHref("negocios"),
    content: {
      es: { title: "Trae tu dashboard principal a un negocio nuevo", items: ["Al crear un negocio te contamos que empieza vacío —sus datos no se mezclan— y te ofrecemos traer lo que ya tienes en tu dashboard principal.", "«Traer de mi espacio principal» lleva de una vez las recetas que elijas (o todas) con sus ingredientes y subrecetas, ya costeadas con los precios del negocio, y si quieres también los ingredientes que ninguna receta usa. Lo que ya está con el mismo nombre no se duplica.", "Está también en la página de cada negocio, arriba. Tu dashboard principal no cambia."] },
      en: { title: "Bring your main dashboard into a new business", items: ["When you create a business we tell you it starts empty —its data never mixes— and offer to bring what you already have on your main dashboard.", "“Bring from my main space” takes the recipes you choose (or all of them) at once, with their ingredients and sub-recipes, already costed with the business's prices, and, if you want, the ingredients no recipe uses. Anything already there with the same name isn't duplicated.", "It's also at the top of each business's page. Your main dashboard doesn't change."] },
      da: { title: "Hent dit hoveddashboard til en ny virksomhed", items: ["Når du opretter en virksomhed, fortæller vi, at den starter tom —dens data blandes ikke— og tilbyder at hente det, du allerede har på dit hoveddashboard.", "»Hent fra mit hovedområde« henter de opskrifter, du vælger (eller alle), på én gang med råvarer og underopskrifter, beregnet med virksomhedens priser, og hvis du vil, også de råvarer, som ingen opskrift bruger. Det, der allerede findes med samme navn, dubleres ikke.", "Det findes også øverst på hver virksomheds side. Dit hoveddashboard ændres ikke."] },
      fr: { title: "Importez votre tableau de bord principal dans un nouvel établissement", items: ["Quand vous créez un établissement, nous vous indiquons qu'il commence vide —ses données ne se mélangent pas— et vous proposons d'importer ce que vous avez déjà sur votre tableau de bord principal.", "« Importer depuis mon espace principal » importe d'un coup les recettes choisies (ou toutes) avec leurs ingrédients et sous-recettes, déjà calculées aux prix de l'établissement, et si vous voulez les ingrédients qu'aucune recette n'utilise. Ce qui existe déjà sous le même nom n'est pas dupliqué.", "C'est aussi en haut de la page de chaque établissement. Votre tableau de bord principal ne change pas."] },
      pt: { title: "Traga seu dashboard principal para um negócio novo", items: ["Ao criar um negócio, avisamos que ele começa vazio —os dados não se misturam— e oferecemos trazer o que você já tem no dashboard principal.", "«Trazer do meu espaço principal» leva de uma vez as receitas que você escolher (ou todas) com os ingredientes e subreceitas, já calculadas com os preços do negócio, e, se quiser, também os ingredientes que nenhuma receita usa. O que já está lá com o mesmo nome não é duplicado.", "Também está no alto da página de cada negócio. O dashboard principal não muda."] },
      zh: { title: "把主控制台带到新商户", items: ["创建商户时，我们会告诉你它从空白开始（数据不会混在一起），并提供把主控制台已有内容带过来的选项。", "「从我的主空间带入」可一次带入你选的配方（或全部），连同食材和子配方，并按商户的价格计算成本；也可以选择带入没有配方使用的食材。已有的同名内容不会重复。", "每个商户页面顶部也有这个按钮。主控制台保持不变。"] },
    },
  },
  {
    // Pérdidas fuera de las ventas y faltantes en dinero (docs/283).
    version: "2026-11-12",
    tutorialHref: tourHref("inventario"),
    content: {
      es: { title: "Faltantes y pérdidas en dinero", items: ["En el panel de cada producto de Inventario, «Registrar pérdida» anota un derrame, una botella rota, una cortesía servida fuera del POS o algo vencido, con su motivo. Con botellas y latas, ¼, ½ o 1 envase de un toque.", "La pérdida se resta del stock y el próximo conteo ya no la cuenta como faltante.", "Inventario → «Faltantes y pérdidas» (y Reportes → Merma) muestra lo que falta sin explicación en tu último conteo y lo perdido por motivo, en dinero. Con bebidas, «Solo barra» muestra la barra."] },
      en: { title: "Shortages and losses in money", items: ["In each Inventory product's panel, “Record a loss” logs a spill, a broken bottle, a courtesy poured outside the POS or something expired, with its reason. With bottles and cans, ¼, ½ or 1 package in one tap.", "The loss is taken off the stock and the next count no longer treats it as a shortage.", "Inventory → “Shortages and losses” (and Reports → Waste) shows what's missing with no explanation in your last count and what was lost by reason, in money. With drinks, “Bar only” shows the bar."] },
      da: { title: "Mangler og svind i penge", items: ["I hvert produkts panel i Lager noterer »Registrér svind« et spild, en knust flaske, en gratis drink uden om POS eller noget udløbet med årsagen. Med flasker og dåser ¼, ½ eller 1 emballage med ét tryk.", "Svindet trækkes fra lageret, og næste optælling regner det ikke længere som en mangel.", "Lager → »Mangler og svind« (og Rapporter → Svind) viser, hvad der mangler uden forklaring ved seneste optælling, og hvad der er tabt pr. årsag, i penge. Med drikkevarer viser »Kun bar« baren."] },
      fr: { title: "Manques et pertes en argent", items: ["Dans le panneau de chaque produit de l'Inventaire, « Enregistrer une perte » note un renversement, une bouteille cassée, une offerte servie hors POS ou un produit périmé, avec son motif. Avec les bouteilles et canettes, ¼, ½ ou 1 contenant en un geste.", "La perte est retirée du stock et le prochain comptage ne la compte plus comme un manque.", "Inventaire → « Manques et pertes » (et Rapports → Pertes) montre ce qui manque sans explication au dernier comptage et ce qui a été perdu par motif, en argent. Avec les boissons, « Bar seulement » montre le bar."] },
      pt: { title: "Faltas e perdas em dinheiro", items: ["No painel de cada produto do Estoque, «Registrar perda» anota um derramamento, uma garrafa quebrada, uma cortesia servida fora do POS ou algo vencido, com o motivo. Com garrafas e latas, ¼, ½ ou 1 embalagem com um toque.", "A perda sai do estoque e a próxima contagem não a conta mais como falta.", "Estoque → «Faltas e perdas» (e Relatórios → Perdas) mostra o que falta sem explicação na última contagem e o que se perdeu por motivo, em dinheiro. Com bebidas, «Só bar» mostra o bar."] },
      zh: { title: "以金额显示短缺与损失", items: ["在库存中每个产品的面板里，「登记损失」可记录洒出、打碎、POS 之外的招待或过期，并注明原因。瓶装和罐装可一键选择 ¼、½ 或 1 个包装。", "损失会从库存扣除，下次盘点不再算作短缺。", "库存 →「短缺与损失」（以及报表 → 损耗）以金额显示上次盘点中无法解释的短缺和按原因分类的损失。有饮品时，「仅吧台」只显示吧台。"] },
    },
  },
  {
    version: "2026-11-09h",
    tutorialHref: tourHref("salon"),
    content: {
      es: { title: "El POS trabaja dentro de cada negocio", items: ["Al abrir el POS trabajas en un negocio a la vez: tu espacio principal o cualquiera de tus otros negocios. Con uno solo, entra directo. Cada negocio tiene su salón, su carta, sus extras, su caja, sus ventas y sus reportes, sin mezclarse.", "Arriba siempre ves en qué negocio estás, con «Cambiar de negocio». Desde la barra lateral de un negocio, el POS abre el de ese negocio.", "En un negocio nuevo, POS → Ajustes → «Copiar el plano del espacio principal» trae sus áreas, mesas y extras."] },
      en: { title: "The POS works inside each business", items: ["When you open the POS you work in one business at a time: your main space or any of your other businesses. With only one, it opens straight away. Each business has its own floor, menu, extras, cash-up, sales and reports, never mixed.", "At the top you always see which business you're in, with “Switch business”. From a business's sidebar, the POS opens that business's POS.", "In a new business, POS → Settings → “Copy the main-space floor plan” brings its areas, tables and extras."] },
      da: { title: "POS arbejder inde i hver virksomhed", items: ["Når du åbner POS, arbejder du i én virksomhed ad gangen: dit hovedområde eller en af dine andre virksomheder. Har du kun én, åbnes den direkte. Hver virksomhed har sin egen salon, menu, tilvalg, kasse, salg og rapporter, uden at blandes.", "Øverst ser du altid, hvilken virksomhed du er i, med »Skift virksomhed«. Fra en virksomheds sidepanel åbner POS den virksomheds POS.", "I en ny virksomhed henter POS → Indstillinger → »Kopiér plantegningen fra hovedområdet« dens områder, borde og tilvalg."] },
      fr: { title: "Le POS fonctionne dans chaque établissement", items: ["En ouvrant le POS, vous travaillez dans un établissement à la fois : votre espace principal ou l'un de vos autres établissements. S'il n'y en a qu'un, il s'ouvre directement. Chaque établissement a sa salle, sa carte, ses suppléments, sa caisse, ses ventes et ses rapports, sans mélange.", "En haut, vous voyez toujours dans quel établissement vous êtes, avec « Changer d'établissement ». Depuis la barre latérale d'un établissement, le POS ouvre celui de cet établissement.", "Dans un nouvel établissement, POS → Réglages → « Copier le plan de l'espace principal » reprend ses zones, tables et suppléments."] },
      pt: { title: "O POS trabalha dentro de cada negócio", items: ["Ao abrir o POS você trabalha em um negócio de cada vez: seu espaço principal ou qualquer um dos seus outros negócios. Com um só, abre direto. Cada negócio tem seu salão, cardápio, extras, caixa, vendas e relatórios, sem se misturar.", "No alto você sempre vê em qual negócio está, com “Trocar de negócio”. Pela barra lateral de um negócio, o POS abre o desse negócio.", "Num negócio novo, POS → Ajustes → “Copiar a planta do espaço principal” traz as áreas, mesas e extras."] },
      zh: { title: "POS 在每个商家内运行", items: ["打开 POS 时每次只在一个商家内工作：主空间或你的其他任一商家。只有一个时直接进入。每个商家都有自己的餐厅、菜单、加料、收银、销售和报表，互不混淆。", "顶部始终显示当前所在商家，并可“切换商家”。从某个商家的侧边栏进入时，打开的是该商家的 POS。", "在新商家中，POS → 设置 →“复制主空间的平面图”可带入区域、餐桌和加料。"] },
    },
  },
  {
    version: "2026-11-09g",
    tutorialHref: tourHref("salon"),
    content: {
      es: { title: "POS más confiable en servicio", items: ["«Anular» quita un plato ya mandado a cocina con su motivo: no se preparó, se perdió o cortesía. Lo perdido y las cortesías gastan ingredientes y su costo sale en Reportes.", "Si se cae internet, los cambios quedan guardados en el aparato y se guardan solos al volver; un aviso te dice cuántos faltan.", "Dos aparatos en la misma mesa ya no se pisan: se juntan los dos cambios. Y una cuenta nunca se cobra dos veces, aunque toques «Cobrar» de nuevo tras un error."] },
      en: { title: "A more reliable POS during service", items: ["“Void” removes a dish already sent to the kitchen with a reason: not prepared, wasted or on the house. Waste and comps use ingredients and their cost shows in Reports.", "If the internet drops, changes stay on the device and save on their own when it's back; a notice tells you how many are left.", "Two devices on the same table no longer overwrite each other: both changes are merged. And a bill is never charged twice, even if you tap “Check out” again after an error."] },
      da: { title: "Et mere pålideligt POS under serveringen", items: ["»Annullér« fjerner en ret, der allerede er sendt til køkkenet, med en årsag: ikke tilberedt, spildt eller gratis. Spild og gratis bruger ingredienser, og omkostningen vises i Rapporter.", "Falder internettet ud, bliver ændringerne på enheden og gemmes automatisk, når det er tilbage; en besked viser, hvor mange der mangler.", "To enheder ved samme bord overskriver ikke længere hinanden: begge ændringer flettes. Og en regning betales aldrig to gange, selv hvis du trykker »Tag betaling« igen efter en fejl."] },
      fr: { title: "Un POS plus fiable en service", items: ["« Annuler » retire un plat déjà envoyé en cuisine avec un motif : pas préparé, perdu ou offert. Les pertes et les offerts utilisent des ingrédients et leur coût apparaît dans les rapports.", "Si Internet coupe, les modifications restent sur l'appareil et s'enregistrent seules au retour ; un avis indique combien il en reste.", "Deux appareils sur la même table ne s'écrasent plus : les deux modifications sont fusionnées. Et une addition n'est jamais encaissée deux fois, même si vous touchez à nouveau « Encaisser » après une erreur."] },
      pt: { title: "Um POS mais confiável no serviço", items: ["“Anular” tira um prato já enviado para a cozinha com um motivo: não foi preparado, perdido ou cortesia. As perdas e as cortesias gastam ingredientes e o custo aparece em Relatórios.", "Se a internet cair, as alterações ficam no aparelho e são salvas sozinhas quando voltar; um aviso diz quantas faltam.", "Dois aparelhos na mesma mesa não se sobrescrevem mais: as duas alterações são juntadas. E uma conta nunca é cobrada duas vezes, mesmo se você tocar em “Cobrar” de novo depois de um erro."] },
      zh: { title: "服务时更可靠的 POS", items: ["“作废”可移除已送到厨房的菜并选择原因：未制作、报废或赠送。报废和赠送会消耗食材，成本显示在报表中。", "断网时，改动会保存在设备上，恢复后自动保存；提示会显示还剩多少条。", "两台设备操作同一张桌子不再互相覆盖，两处改动会合并。同一张账单绝不会重复收款，即使出错后再次点“结账”也一样。"] },
    },
  },
  {
    version: "2026-11-09f",
    tutorialHref: tourHref("salon"),
    content: {
      es: { title: "Extras del POS desde tus recetas", items: ["En POS → Ajustes, «Desde una receta» convierte una receta o subreceta en extra con su nombre, precio y costo; «Extra propio» sigue creando uno a mano.", "Las ventanas y paneles laterales quedan alineados con su contenido en celular y computadora."] },
      en: { title: "POS extras from your recipes", items: ["In POS → Settings, “From a recipe” turns a recipe or sub-recipe into an extra with its name, price and cost; “Custom extra” still creates one by hand.", "Dialogs and side panels are now aligned with their content on phone and computer."] },
      da: { title: "POS-tilvalg fra dine opskrifter", items: ["Under POS → Indstillinger gør »Fra en opskrift« en opskrift eller underopskrift til et tilvalg med navn, pris og omkostning; »Eget tilvalg« opretter stadig ét i hånden.", "Vinduer og sidepaneler flugter nu med indholdet på telefon og computer."] },
      fr: { title: "Suppléments du POS depuis vos recettes", items: ["Dans POS → Réglages, « Depuis une recette » transforme une recette ou sous-recette en supplément avec son nom, son prix et son coût ; « Supplément libre » en crée toujours un à la main.", "Les fenêtres et panneaux latéraux sont alignés avec leur contenu sur téléphone et ordinateur."] },
      pt: { title: "Extras do POS a partir das suas receitas", items: ["Em POS → Ajustes, “De uma receita” transforma uma receita ou subreceita em extra com nome, preço e custo; “Extra próprio” continua criando um à mão.", "As janelas e painéis laterais ficam alinhados com o conteúdo no celular e no computador."] },
      zh: { title: "用你的配方创建 POS 加料", items: ["在 POS → 设置中，“从配方添加”可把配方或子配方变成加料，沿用名称、价格和成本；“自定义加料”仍可手动创建。", "弹窗和侧边面板在手机和电脑上都与内容对齐。"] },
    },
  },
  {
    version: "2026-11-09e",
    tutorialHref: tourHref("salon"),
    content: {
      es: { title: "POS más fácil en pleno servicio", items: ["Arriba del plano ves cuántas mesas hay libres, ocupadas, con platos listos y pidiendo la cuenta, y el total abierto; las pestañas avisan con un número.", "En cada mesa, un solo botón grande con lo que toca: mandar a cocina o cobrar. El mesero se recuerda en el aparato.", "En la carta, el «+» agrega un plato de un toque y la carta queda abierta para seguir pidiendo.", "En las bebidas por medida o por envase solo salen bebidas, y las medidas usan la unidad de tu base de datos (ml u onzas)."] },
      en: { title: "An easier POS during service", items: ["Above the floor plan you see how many tables are free, occupied, dish-ready and waiting for the bill, plus the open total; the tabs show a number.", "On each table, one big button with what's next: send to kitchen or check out. The server's name is remembered on the device.", "In the menu, the “+” adds a dish in one tap and the menu stays open to keep ordering.", "For drinks by measure or by package, only drinks are listed, and measures use your database's unit (ml or ounces)."] },
      da: { title: "Et nemmere POS midt i serveringen", items: ["Over plantegningen ser du, hvor mange borde der er ledige, optagne, med retter klar og venter på regningen, plus det åbne beløb; fanerne viser et tal.", "Ved hvert bord én stor knap med det næste: send til køkkenet eller tag betaling. Tjenerens navn huskes på enheden.", "I menuen tilføjer »+« en ret med ét tryk, og menuen forbliver åben, så du kan bestille videre.", "Ved drikke pr. mål eller pr. emballage vises kun drikkevarer, og målene bruger enheden fra din database (ml eller ounces)."] },
      fr: { title: "Un POS plus simple en plein service", items: ["Au-dessus du plan, vous voyez combien de tables sont libres, occupées, avec des plats prêts et en attente de l'addition, et le total en cours ; les onglets affichent un nombre.", "Sur chaque table, un seul grand bouton pour l'étape suivante : envoyer en cuisine ou encaisser. Le nom du serveur est mémorisé sur l'appareil.", "Dans la carte, le « + » ajoute un plat en un geste et la carte reste ouverte pour continuer.", "Pour les boissons à la mesure ou à l'unité, seules les boissons apparaissent, et les mesures suivent l'unité de votre base (ml ou onces)."] },
      pt: { title: "Um POS mais fácil em pleno serviço", items: ["Acima da planta você vê quantas mesas estão livres, ocupadas, com pratos prontos e esperando a conta, e o total em aberto; as abas mostram um número.", "Em cada mesa, um só botão grande com o próximo passo: enviar para a cozinha ou cobrar. O nome do garçom fica salvo no aparelho.", "No cardápio, o “+” adiciona um prato com um toque e o cardápio fica aberto para continuar pedindo.", "Nas bebidas por medida ou por embalagem só aparecem bebidas, e as medidas usam a unidade do seu banco de dados (ml ou onças)."] },
      zh: { title: "服务高峰时更好用的 POS", items: ["平面图上方显示空闲、用餐中、菜已备好和等待结账的桌数，以及未结金额；标签页也会显示数字。", "每张桌子只有一个大按钮显示下一步：送到厨房或结账。设备会记住服务员姓名。", "在菜单中点“+”即可一键加菜，菜单保持打开以便继续点单。", "按量或按瓶罐的饮品只列出饮品，份量使用你数据库中的单位（毫升或盎司）。"] },
    },
  },
  {
    version: "2026-11-09d",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Ficha Técnica de Bebidas y merma en todos los planes", items: ["En la Ficha Técnica eliges «Comida» o «Bebida». Una bebida puede ser preparada (un cóctel con su receta), por medida (copa de vino, shot, cerveza de barril) o por envase (una lata o una botella).", "Por medida calcula cuántos servicios salen de cada botella y el costo de cada uno; las bebidas preparadas guardan vaso, hielo, decoración y método, y salen en el PDF. Los jarabes y mezclas de barra son subrecetas, con la misma cascada de costos.", "Reportes → Finanzas muestra el pour cost por tipo de bebida contra el objetivo de tus fichas, y Mis Recetas filtra comida o bebidas.", "La merma por categoría ya está en todos los planes, también en Foodie; la merma personalizada por ingrediente sigue desde Home Cook."] },
      en: { title: "Drink recipe sheets and waste on every plan", items: ["In the Recipe Sheet you choose “Food” or “Drink”. A drink can be prepared (a cocktail with its recipe), by measure (a glass of wine, a shot, draft beer) or by package (a can or a bottle).", "By measure works out how many servings come from each bottle and what each one costs; prepared drinks keep the glass, ice, garnish and method, printed in the PDF. Bar syrups and mixes are sub-recipes, with the same cost cascade.", "Reports → Finance shows pour cost by drink type against your recipe-sheet targets, and My Recipes filters food or drinks.", "Waste by category is now on every plan, Foodie included; custom waste per ingredient is still from Home Cook."] },
      da: { title: "Opskriftsark til drikke og svind i alle planer", items: ["I opskriftsarket vælger du »Mad« eller »Drik«. En drik kan være tilberedt (en cocktail med opskrift), pr. mål (et glas vin, en shot, fadøl) eller pr. emballage (en dåse eller en flaske).", "Pr. mål beregner, hvor mange serveringer der er i hver flaske, og hvad hver koster; tilberedte drikke gemmer glas, is, pynt og metode, som kommer med i PDF'en. Barsiruper og mixe er underopskrifter med samme omkostningskaskade.", "Rapporter → Økonomi viser pour cost pr. drikketype mod målene i dine opskriftsark, og Mine opskrifter kan filtrere mad eller drikke.", "Svind pr. kategori er nu i alle planer, også Foodie; tilpasset svind pr. ingrediens er stadig fra Home Cook."] },
      fr: { title: "Fiches techniques de boissons et pertes dans tous les forfaits", items: ["Dans la fiche technique, vous choisissez « Plat » ou « Boisson ». Une boisson peut être préparée (un cocktail avec sa recette), à la mesure (un verre de vin, un shot, une bière pression) ou à l'unité (une canette ou une bouteille).", "À la mesure calcule combien de services sortent de chaque bouteille et leur coût ; les boissons préparées gardent le verre, la glace, la décoration et la méthode, imprimés dans le PDF. Les sirops et mélanges du bar sont des sous-recettes, avec la même cascade de coûts.", "Rapports → Finances affiche le pour cost par type de boisson face à l'objectif de vos fiches, et Mes recettes filtre plats ou boissons.", "Les pertes par catégorie sont désormais dans tous les forfaits, Foodie compris ; les pertes personnalisées par ingrédient restent dès Home Cook."] },
      pt: { title: "Ficha técnica de bebidas e perdas em todos os planos", items: ["Na Ficha Técnica você escolhe “Comida” ou “Bebida”. Uma bebida pode ser preparada (um coquetel com sua receita), por medida (taça de vinho, dose, chope) ou por embalagem (uma lata ou uma garrafa).", "Por medida calcula quantas doses saem de cada garrafa e o custo de cada uma; as bebidas preparadas guardam copo, gelo, decoração e método, que saem no PDF. Os xaropes e misturas do bar são subreceitas, com a mesma cascata de custos.", "Relatórios → Finanças mostra o pour cost por tipo de bebida contra a meta das suas fichas, e Minhas Receitas filtra comida ou bebidas.", "As perdas por categoria agora estão em todos os planos, também no Foodie; as perdas personalizadas por ingrediente continuam a partir do Home Cook."] },
      zh: { title: "饮品技术配方表，所有套餐都有损耗计算", items: ["在技术配方表中选择“菜品”或“饮品”。饮品可以是调制（有配方的鸡尾酒）、按量（一杯葡萄酒、一份烈酒、扎啤）或按瓶罐（一罐或一瓶）。", "按量会算出每瓶能出多少份以及每份成本；调制饮品会记录杯型、冰、装饰和制作方法，并显示在 PDF 中。吧台的糖浆和预调料是子配方，成本同样逐级更新。", "报表 → 财务按饮品类型显示饮品成本率，并与配方卡中的目标对比；我的配方可按菜品或饮品筛选。", "按类别计算的损耗现在所有套餐都有，包括 Foodie；按食材自定义损耗仍从 Home Cook 起提供。"] },
    },
  },
  {
    version: "2026-11-09c",
    tutorialHref: tourHref("salon"),
    content: {
      es: { title: "POS: elige la carta al tomar el pedido", items: ["Al agregar un plato eliges la carta: uno de tus menús, con sus platos por paso y el menú completo, o todas tus recetas.", "Los platos con foto en su receta se ven con su foto; los demás, solo con el nombre y el precio.", "Ya no hace falta apagar platos en Ajustes: lo que no se vende en un menú, quítalo de ese menú."] },
      en: { title: "POS: choose the menu when taking an order", items: ["When you add a dish, you choose the menu: one of your menus, with its dishes by course and the whole menu, or all your recipes.", "Dishes whose recipe has a photo show it; the rest show just the name and price.", "No more turning dishes off in Settings: if something isn't sold on a menu, remove it from that menu."] },
      da: { title: "POS: vælg menukortet, når du tager imod en bestilling", items: ["Når du tilføjer en ret, vælger du menukortet: en af dine menuer med retterne pr. servering og hele menuen, eller alle dine opskrifter.", "Retter, hvis opskrift har et billede, vises med det; de øvrige kun med navn og pris.", "Du skal ikke længere slå retter fra under Indstillinger: sælges noget ikke på en menu, fjerner du det fra den menu."] },
      fr: { title: "POS : choisissez la carte en prenant la commande", items: ["En ajoutant un plat, vous choisissez la carte : l'un de vos menus, avec ses plats par service et le menu complet, ou toutes vos recettes.", "Les plats dont la recette a une photo l'affichent ; les autres, seulement le nom et le prix.", "Plus besoin de désactiver des plats dans Réglages : ce qui ne se vend pas dans un menu, retirez-le de ce menu."] },
      pt: { title: "POS: escolha o cardápio ao anotar o pedido", items: ["Ao adicionar um prato, você escolhe o cardápio: um dos seus cardápios, com os pratos por etapa e o cardápio completo, ou todas as suas receitas.", "Os pratos com foto na receita aparecem com a foto; os demais, só com o nome e o preço.", "Não é mais preciso desligar pratos em Ajustes: o que não se vende em um cardápio, tire-o desse cardápio."] },
      zh: { title: "POS：点单时选择菜单", items: ["添加菜品时可选择菜单：你的某个套餐（按道次列出菜品，另有整套套餐）或全部配方。", "配方有照片的菜品显示照片，其余只显示名称和价格。", "不必再在设置中关闭菜品：某道菜不在套餐中出售，就把它从该套餐中移除。"] },
    },
  },
  {
    version: "2026-11-09b",
    tutorialHref: tourHref("estadisticas"),
    content: {
      es: { title: "El POS en el menú y todo en Reportes", items: ["Salón ahora se llama «POS» en el menú, y Ventas tiene una tarjeta para abrirlo.", "Reportes → Finanzas muestra lo que anotas en Ventas y cobras en el POS: ventas por mesa, mesero, forma de pago y hora, propinas, extras vendidos y tiempo de cocina.", "También en Finanzas: el resumen de tus cuadres de caja, con faltantes, sobrantes y días sin cuadrar."] },
      en: { title: "The POS in the menu and everything in Reports", items: ["Floor is now called “POS” in the menu, and Sales has a card to open it.", "Reports → Finance shows what you record in Sales and charge in the POS: sales by table, server, payment method and hour, tips, extras sold and kitchen time.", "Also in Finance: a summary of your cash-ups, with shortages, overages and days not cashed up."] },
      da: { title: "POS i menuen og alt i Rapporter", items: ["Salon hedder nu »POS« i menuen, og Salg har et kort til at åbne det.", "Rapporter → Økonomi viser det, du registrerer i Salg og tager betaling for i POS: salg pr. bord, tjener, betalingsform og time, drikkepenge, solgte tilvalg og køkkentid.", "Også i Økonomi: en oversigt over dine kasseopgørelser med manko, overskud og dage uden opgørelse."] },
      fr: { title: "Le POS dans le menu et tout dans Rapports", items: ["Salle s'appelle désormais « POS » dans le menu, et Ventes a une carte pour l'ouvrir.", "Rapports → Finances affiche ce que vous saisissez dans Ventes et encaissez dans le POS : ventes par table, serveur, mode de paiement et heure, pourboires, suppléments vendus et temps en cuisine.", "Aussi dans Finances : le résumé de vos clôtures de caisse, avec manques, excédents et jours non clôturés."] },
      pt: { title: "O POS no menu e tudo em Relatórios", items: ["Salão agora se chama “POS” no menu, e Vendas tem um cartão para abri-lo.", "Relatórios → Finanças mostra o que você registra em Vendas e cobra no POS: vendas por mesa, garçom, forma de pagamento e hora, gorjetas, extras vendidos e tempo de cozinha.", "Também em Finanças: o resumo dos seus fechamentos de caixa, com faltas, sobras e dias sem fechamento."] },
      zh: { title: "菜单中的 POS，报表里的一切", items: ["“餐厅”在菜单中改名为“POS”，销售页面有一张卡片可以打开它。", "报表 → 财务显示你在销售中记录、在 POS 中收款的数据：按餐桌、服务员、付款方式和时段的销售额、小费、已售加料和出餐时间。", "财务中还有收银对账汇总：短款、长款和未对账的日子。"] },
    },
  },
  {
    version: "2026-11-09",
    tutorialHref: tourHref("salon"),
    content: {
      es: { title: "Salón: tu POS dentro de GastroMetrics", items: ["Dibuja tu salón con sus áreas y mesas, con el número y las sillas de cada una.", "Toca una mesa, elige la silla y agrega platos desde su foto, con extras con precio («Extra queso +L 20») y notas como «sin cebolla».", "Manda el pedido a cocina, que lo ve en su pantalla y marca cada plato «Listo». Cobra toda la cuenta o por sillas: la venta se guarda sola en Ventas y en tus reportes. Desde Sous Chef."] },
      en: { title: "Floor: your POS inside GastroMetrics", items: ["Draw your floor with its areas and tables, each with its number and seats.", "Tap a table, pick the seat and add dishes from their photo, with priced extras (“Extra cheese +L 20”) and notes like “no onion”.", "Send the order to the kitchen, which sees it on its screen and marks each dish “Ready”. Charge the whole bill or by seat: the sale is saved in Sales and your reports. From Sous Chef."] },
      da: { title: "Salon: dit POS i GastroMetrics", items: ["Tegn din salon med områder og borde, hver med nummer og stole.", "Tryk på et bord, vælg stolen, og tilføj retter fra deres billede, med tilvalg med pris (»Ekstra ost +L 20«) og noter som »uden løg«.", "Send bestillingen til køkkenet, der ser den på sin skærm og markerer hver ret »Klar«. Tag betaling for hele regningen eller pr. stol: salget gemmes i Salg og dine rapporter. Fra Sous Chef."] },
      fr: { title: "Salle : votre caisse dans GastroMetrics", items: ["Dessinez votre salle avec ses zones et ses tables, chacune avec son numéro et ses places.", "Touchez une table, choisissez la place et ajoutez les plats depuis leur photo, avec des suppléments payants (« Supplément fromage +L 20 ») et des notes comme « sans oignon ».", "Envoyez la commande en cuisine, qui la voit sur son écran et marque chaque plat « Prêt ». Encaissez toute l'addition ou par place : la vente est enregistrée dans Ventes et vos rapports. À partir de Sous Chef."] },
      pt: { title: "Salão: seu PDV dentro do GastroMetrics", items: ["Desenhe seu salão com as áreas e mesas, cada uma com número e cadeiras.", "Toque em uma mesa, escolha a cadeira e adicione pratos pela foto, com extras com preço (“Extra queijo +L 20”) e notas como “sem cebola”.", "Envie o pedido para a cozinha, que o vê na tela dela e marca cada prato como “Pronto”. Cobre a conta toda ou por cadeira: a venda fica salva em Vendas e nos seus relatórios. A partir do Sous Chef."] },
      zh: { title: "餐厅：GastroMetrics 里的 POS", items: ["绘制你的餐厅，包括区域和桌子，每张桌子都有编号和座位。", "点一张桌子，选择座位，通过照片添加菜品，可加带价格的加料（“加芝士 +L 20”）和备注（如“不要洋葱”）。", "把订单送到厨房，厨房在自己的屏幕上看到并把每道菜标为“备好”。可整桌或按座位结账：销售自动记入销售和报表。Sous Chef 套餐起提供。"] },
    },
  },
  {
    version: "2026-11-08f",
    tutorialHref: tourHref("ordenes-compra"),
    content: {
      es: { title: "Una orden de compra por proveedor, de una vez", items: ["Si una orden nueva tiene ingredientes de varios proveedores, toca «Crear una orden por proveedor» y se crean todas, cada una con su subtotal y el impuesto repartido.", "Funciona también con la orden sugerida desde tu inventario o tus menús."] },
      en: { title: "One purchase order per supplier, in one go", items: ["If a new order has ingredients from several suppliers, tap “Create one order per supplier” and they're all created, each with its own subtotal and the tax split.", "It also works with the order suggested from your inventory or menus."] },
      da: { title: "Én indkøbsordre pr. leverandør, på én gang", items: ["Har en ny ordre ingredienser fra flere leverandører, så tryk på »Opret én ordre pr. leverandør«, og de oprettes alle, hver med sin subtotal og afgiften fordelt.", "Det virker også med den ordre, der foreslås ud fra dit lager eller dine menuer."] },
      fr: { title: "Une commande par fournisseur, en une seule fois", items: ["Si une nouvelle commande contient des ingrédients de plusieurs fournisseurs, touchez « Créer une commande par fournisseur » : elles sont toutes créées, chacune avec son sous-total et la taxe répartie.", "Cela fonctionne aussi avec la commande suggérée à partir de votre inventaire ou de vos menus."] },
      pt: { title: "Um pedido de compra por fornecedor, de uma vez", items: ["Se um pedido novo tiver ingredientes de vários fornecedores, toque em “Criar um pedido por fornecedor” e todos são criados, cada um com seu subtotal e o imposto dividido.", "Também funciona com o pedido sugerido a partir do seu estoque ou dos seus cardápios."] },
      zh: { title: "一次为每个供应商各建一份采购订单", items: ["如果新订单包含多个供应商的食材，点按“按供应商分别创建订单”，即可全部创建，每份各自计算小计，税额按比例分摊。", "根据库存或套餐生成的建议订单也可以这样用。"] },
    },
  },
  {
    version: "2026-11-08e",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: { title: "Migrar recetas, a tu manera", items: ["Al migrar, eliges para cada ingrediente que el negocio no tenga si lo copias o si usas uno que ya tengas ahí. El costo sale con los precios de ese negocio.", "Con «Mantener sincronizada con la original», la copia se actualiza sola cada vez que guardas la original. Así trabajas la receta en un solo lugar."] },
      en: { title: "Migrate recipes your way", items: ["When you migrate, you choose for each ingredient the business doesn't have whether to copy it or use one you already have there. The cost uses that business's prices.", "With “Keep in sync with the original”, the copy updates by itself every time you save the original, so you work on the recipe in one place."] },
      da: { title: "Flyt opskrifter, som du vil", items: ["Når du flytter, vælger du for hver ingrediens, virksomheden ikke har, om du kopierer den eller bruger en, du allerede har der. Omkostningen bruger den virksomheds priser.", "Med »Hold synkroniseret med originalen« opdateres kopien af sig selv, hver gang du gemmer originalen. Så arbejder du med opskriften ét sted."] },
      fr: { title: "Migrez vos recettes à votre façon", items: ["Quand vous migrez, vous choisissez pour chaque ingrédient que l'établissement n'a pas de le copier ou d'utiliser celui que vous avez déjà. Le coût utilise les prix de cet établissement.", "Avec « Garder synchronisée avec l'originale », la copie se met à jour toute seule chaque fois que vous enregistrez l'originale. Vous travaillez ainsi la recette à un seul endroit."] },
      pt: { title: "Migre receitas do seu jeito", items: ["Ao migrar, você escolhe para cada ingrediente que o negócio não tem se quer copiá-lo ou usar um que já tem lá. O custo usa os preços desse negócio.", "Com “Manter sincronizada com a original”, a cópia se atualiza sozinha cada vez que você salva a original. Assim você trabalha a receita em um só lugar."] },
      zh: { title: "按你的方式迁移配方", items: ["迁移时，可以为该商户没有的每种食材选择复制，或使用该商户已有的食材。成本使用该商户的价格。", "勾选“与原配方保持同步”后，每次保存原配方，副本都会自动更新，只需在一个地方维护配方。"] },
    },
  },
  {
    version: "2026-11-08d",
    tutorialHref: tourHref("negocios"),
    content: {
      es: { title: "Negocios y equipo, cada uno con su tutorial", items: ["En un negocio, un aviso corto te recuerda que funciona igual que tu dashboard principal, con sus cosas aparte, y cómo traer tus recetas con «Migrar a otro negocio».", "Quien invitas a tu equipo hace el tutorial completo la primera vez, solo con las herramientas que le diste.", "Al migrar una receta, cada ingrediente llega con su proveedor, aunque haya dos con el mismo nombre."] },
      en: { title: "Businesses and team, each with its own tutorial", items: ["In a business, a short note reminds you that it works like your main dashboard, with its things kept separate, and how to bring your recipes with “Migrate to another business”.", "People you invite to your team go through the full tutorial the first time, only with the tools you gave them.", "When you migrate a recipe, each ingredient arrives with its supplier, even if two share the same name."] },
      da: { title: "Virksomheder og team, hver med sin vejledning", items: ["I en virksomhed minder en kort besked dig om, at den fungerer som dit hoveddashboard, med tingene adskilt, og hvordan du henter dine opskrifter med »Flyt til anden virksomhed«.", "Dem, du inviterer til dit team, gennemgår hele vejledningen første gang, kun med de værktøjer, du har givet dem.", "Når du flytter en opskrift, kommer hver ingrediens med sin leverandør, også hvis to hedder det samme."] },
      fr: { title: "Établissements et équipe, chacun avec son tutoriel", items: ["Dans un établissement, un court message vous rappelle qu'il fonctionne comme votre tableau de bord principal, avec ses éléments à part, et comment apporter vos recettes avec « Migrer vers un autre établissement ».", "Les personnes que vous invitez dans votre équipe suivent le tutoriel complet la première fois, uniquement avec les outils que vous leur avez donnés.", "Quand vous migrez une recette, chaque ingrédient arrive avec son fournisseur, même si deux portent le même nom."] },
      pt: { title: "Negócios e equipe, cada um com seu tutorial", items: ["Em um negócio, um aviso curto lembra que ele funciona como o seu dashboard principal, com as coisas separadas, e como trazer suas receitas com “Migrar para outro negócio”.", "Quem você convida para a equipe faz o tutorial completo na primeira vez, só com as ferramentas que você deu.", "Ao migrar uma receita, cada ingrediente chega com seu fornecedor, mesmo que dois tenham o mesmo nome."] },
      zh: { title: "商户和团队，各有自己的教程", items: ["在商户中，一条简短提示会提醒你：用法与主控制台相同，内容单独存放，并可通过“迁移到其他商户”带入配方。", "你邀请的团队成员第一次会完整地走一遍教程，只包含你分配给他们的工具。", "迁移配方时，每种食材都会带着自己的供应商，即使有两种同名。"] },
    },
  },
  {
    version: "2026-11-08c",
    tutorialHref: tourHref("estadisticas"),
    content: {
      es: { title: "Los extras del POS ya cuentan en el costo", items: ["Al importar tus ventas, elige la columna de modificadores de tu POS («Extra queso, 2x Tocino»).", "Une cada extra a una receta pequeña: su costo se suma al plato y sus ingredientes salen del inventario teórico. No suma venta, porque ya va en el precio del plato."] },
      en: { title: "POS add-ons now count in the cost", items: ["When you import your sales, pick your POS modifiers column (“Extra cheese, 2x Bacon”).", "Link each add-on to a small recipe: its cost is added to the dish and its ingredients come out of theoretical inventory. It doesn't add to sales, because it's already in the dish price."] },
      da: { title: "Tilvalg fra dit POS tæller nu med i omkostningen", items: ["Når du importerer dit salg, vælger du kolonnen med tilvalg fra dit POS (»Ekstra ost, 2x Bacon«).", "Kobl hvert tilvalg til en lille opskrift: omkostningen lægges til retten, og ingredienserne trækkes fra det teoretiske lager. Det lægges ikke til salget, fordi det allerede er med i rettens pris."] },
      fr: { title: "Les suppléments de votre caisse comptent dans le coût", items: ["Quand vous importez vos ventes, choisissez la colonne des modificateurs de votre caisse (« Supplément fromage, 2x Bacon »).", "Reliez chaque supplément à une petite recette : son coût s'ajoute au plat et ses ingrédients sortent de l'inventaire théorique. Il ne s'ajoute pas aux ventes, car il est déjà dans le prix du plat."] },
      pt: { title: "Os adicionais do PDV já contam no custo", items: ["Ao importar suas vendas, escolha a coluna de modificadores do seu PDV (“Queijo extra, 2x Bacon”).", "Ligue cada adicional a uma receita pequena: o custo é somado ao prato e os ingredientes saem do estoque teórico. Não soma às vendas, porque já está no preço do prato."] },
      zh: { title: "POS 加料现在计入成本", items: ["导入销售数据时，选择 POS 的加料列（“加芝士, 2x 培根”）。", "把每个加料关联到一个小配方：其成本计入菜品，食材从理论库存中扣除。加料不计入销售额，因为已包含在菜品价格中。"] },
    },
  },
  {
    version: "2026-11-08b",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Entra con tu cuenta de Google", items: ["En el inicio de sesión y en el registro ya puedes tocar «Continuar con Google», sin contraseña.", "Si ya tenías una cuenta con ese mismo correo, entras a la misma cuenta. La primera vez te pedimos tu país, tu moneda y que aceptes los términos."] },
      en: { title: "Sign in with your Google account", items: ["On the sign-in and sign-up pages you can now tap “Continue with Google”, with no password.", "If you already had an account with that same email, you sign in to the same account. The first time, we ask for your country, your currency and that you accept the terms."] },
      da: { title: "Log ind med din Google-konto", items: ["På login- og tilmeldingssiden kan du nu trykke på »Fortsæt med Google« uden adgangskode.", "Havde du allerede en konto med samme e-mail, logger du ind på den samme konto. Første gang beder vi om dit land, din valuta og om, at du accepterer vilkårene."] },
      fr: { title: "Connectez-vous avec votre compte Google", items: ["Sur les pages de connexion et d'inscription, vous pouvez maintenant toucher « Continuer avec Google », sans mot de passe.", "Si vous aviez déjà un compte avec la même adresse e-mail, vous accédez au même compte. La première fois, nous vous demandons votre pays, votre devise et d'accepter les conditions."] },
      pt: { title: "Entre com sua conta do Google", items: ["No login e no cadastro, você já pode tocar em “Continuar com o Google”, sem senha.", "Se você já tinha uma conta com o mesmo e-mail, entra na mesma conta. Na primeira vez, pedimos seu país, sua moeda e que você aceite os termos."] },
      zh: { title: "使用 Google 账户登录", items: ["在登录和注册页面，现在可以点按“使用 Google 继续”，无需密码。", "如果你已有使用同一邮箱的账户，将登录到同一个账户。第一次使用时，我们会请你选择国家和货币，并接受条款。"] },
    },
  },
  {
    version: "2026-11-08",
    tutorialHref: tourHref("ingredientes"),
    content: {
      es: { title: "Empieza importando lo que ya tienes", items: ["El tutorial ahora te pregunta primero si quieres importar tu lista completa de ingredientes (Excel, CSV, PDF, foto del ticket o lista pegada) o agregarlos uno por uno.", "En la Ficha Técnica, puedes importar una receta escrita y solo revisarla, o crearla paso a paso."] },
      en: { title: "Start by importing what you already have", items: ["The tutorial now first asks whether you want to import your whole ingredient list (Excel, CSV, PDF, receipt photo or pasted list) or add them one by one.", "In the Recipe Sheet, you can import a written recipe and just review it, or create it step by step."] },
      da: { title: "Start med at importere det, du allerede har", items: ["Vejledningen spørger nu først, om du vil importere hele din ingrediensliste (Excel, CSV, PDF, foto af kvitteringen eller indsat liste) eller tilføje dem én ad gangen.", "I opskriftsarket kan du importere en nedskrevet opskrift og bare tjekke den, eller oprette den trin for trin."] },
      fr: { title: "Commencez par importer ce que vous avez déjà", items: ["Le tutoriel vous demande d'abord si vous voulez importer toute votre liste d'ingrédients (Excel, CSV, PDF, photo du ticket ou liste collée) ou les ajouter un par un.", "Dans la fiche technique, vous pouvez importer une recette écrite et simplement la vérifier, ou la créer étape par étape."] },
      pt: { title: "Comece importando o que você já tem", items: ["O tutorial agora pergunta primeiro se você quer importar sua lista completa de ingredientes (Excel, CSV, PDF, foto do cupom ou lista colada) ou adicioná-los um por um.", "Na ficha técnica, você pode importar uma receita escrita e só revisá-la, ou criá-la passo a passo."] },
      zh: { title: "从导入已有资料开始", items: ["教程现在会先问你：是一次导入整份食材清单（Excel、CSV、PDF、小票照片或粘贴的清单），还是逐个添加。", "在技术配方表中，你可以导入写好的配方后只需检查，或一步步创建。"] },
    },
  },
  {
    version: "2026-11-06",
    tutorialHref: tourHref("ordenes-compra"),
    content: {
      es: { title: "PDF más ordenados y con tus datos", items: ["Tus PDF de gestión comparten un mismo encabezado.", "Facturas y órdenes de compra pueden llevar tu razón social, ID fiscal, dirección, teléfono y correo. Se llenan en Configuración → Apariencia → Tus PDF.", "La carta del cliente usa el color de tu negocio, y puedes elegir tipografía clásica o moderna."] },
      en: { title: "Tidier PDFs with your details", items: ["Your management PDFs now share one header.", "Invoices and purchase orders can show your legal name, tax ID, address, phone and email. Fill them in under Settings → Appearance → Your PDFs.", "The customer menu uses your business color, and you can choose a classic or modern typeface."] },
      da: { title: "Pænere PDF'er med dine oplysninger", items: ["Dine administrative PDF'er har nu samme sidehoved.", "Fakturaer og indkøbsordrer kan vise juridisk navn, skattenummer, adresse, telefon og e-mail. Du udfylder dem under Indstillinger → Udseende → Dine PDF'er.", "Gæstemenuen bruger din virksomheds farve, og du kan vælge klassisk eller moderne skrifttype."] },
      fr: { title: "Des PDF plus soignés, avec vos informations", items: ["Vos PDF de gestion partagent désormais le même en-tête.", "Les factures et les bons de commande peuvent afficher votre raison sociale, n° fiscal, adresse, téléphone et e-mail. Renseignez-les dans Paramètres → Apparence → Vos PDF.", "La carte client utilise la couleur de votre établissement, et vous pouvez choisir une police classique ou moderne."] },
      pt: { title: "PDFs mais organizados e com seus dados", items: ["Seus PDFs de gestão agora têm o mesmo cabeçalho.", "Faturas e pedidos de compra podem mostrar sua razão social, ID fiscal, endereço, telefone e e-mail. Preencha em Configurações → Aparência → Seus PDFs.", "O cardápio do cliente usa a cor do seu negócio, e você pode escolher fonte clássica ou moderna."] },
      zh: { title: "PDF 更整齐，并显示你的信息", items: ["管理类 PDF 现在使用统一的页眉。", "发票和采购订单可显示法定名称、税号、地址、电话和邮箱。在 设置 → 外观 → 你的 PDF 中填写。", "客户菜单使用你的商家颜色，并可选择经典或现代字体。"] },
    },
  },
  {
    version: "2026-11-05",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Avisos en tu celular", items: ["Actívalos en Configuración → Notificaciones, en cada aparato: te avisamos cuando te respondamos en el chat, si falla un cobro, si tu plan está por vencer, si ganas un mes, si hay stock bajo o platos perdiendo margen.", "Solo lo importante: nada de publicidad. En iPhone, agrega GastroMetrics a la pantalla de inicio desde Safari."] },
      en: { title: "Alerts on your phone", items: ["Turn them on in Settings → Notifications, on each device: we alert you when we reply in the chat, if a charge fails, if your plan is about to end, if you earn a month, if stock is low or dishes are losing margin.", "Only what matters: no advertising. On iPhone, add GastroMetrics to your Home Screen from Safari."] },
      da: { title: "Beskeder på din telefon", items: ["Slå dem til under Indstillinger → Notifikationer på hver enhed: vi giver besked, når vi svarer i chatten, hvis en opkrævning fejler, hvis din plan er ved at udløbe, hvis du vinder en måned, ved lavt lager eller retter, der mister avance.", "Kun det vigtige: ingen reklamer. På iPhone: føj GastroMetrics til hjemmeskærmen fra Safari."] },
      fr: { title: "Des alertes sur votre téléphone", items: ["Activez-les dans Configuration → Notifications, sur chaque appareil : nous vous alertons quand nous répondons dans le chat, si un prélèvement échoue, si votre forfait va expirer, si vous gagnez un mois, si le stock est bas ou si des plats perdent de la marge.", "Seulement l’essentiel : pas de publicité. Sur iPhone, ajoutez GastroMetrics à l’écran d’accueil depuis Safari."] },
      pt: { title: "Avisos no seu celular", items: ["Ative em Configurações → Notificações, em cada aparelho: avisamos quando respondermos no chat, se uma cobrança falhar, se seu plano estiver perto de vencer, se você ganhar um mês, se houver estoque baixo ou pratos perdendo margem.", "Só o importante: nada de publicidade. No iPhone, adicione o GastroMetrics à tela inicial pelo Safari."] },
      zh: { title: "手机提醒", items: ["在 设置 → 通知 中为每台设备开启：我们回复聊天、扣费失败、套餐即将到期、获得一个月、库存不足或菜品毛利下降时都会提醒你。", "只提醒重要的事，没有广告。在 iPhone 上，请通过 Safari 将 GastroMetrics 添加到主屏幕。"] },
    },
  },
  {
    version: "2026-11-03c",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Chef Ejecutivo, sin pasar por ventas", items: ["Ya puedes contratar Chef Ejecutivo tú mismo, desde Planes o Mi Plan, igual que los demás planes: $120 al mes con tu tarjeta, sin escribirnos.", "Incluye hasta 5 negocios, un equipo de hasta 4 personas además de ti y PDF con la marca de tu negocio."] },
      en: { title: "Chef Ejecutivo, no sales call needed", items: ["You can now subscribe to Chef Ejecutivo yourself, from Plans or My Plan, like the other plans: $120 a month with your card, without writing to us.", "It includes up to 5 businesses, a team of up to 4 people besides you and PDFs with your business's brand."] },
      da: { title: "Chef Ejecutivo uden om salg", items: ["Nu kan du selv tegne Chef Ejecutivo under Planer eller Min plan, som de andre planer: $120 om måneden med dit kort, uden at skrive til os.", "Den omfatter op til 5 virksomheder, et team på op til 4 personer ud over dig og PDF'er med din virksomheds brand."] },
      fr: { title: "Chef Ejecutivo, sans passer par les ventes", items: ["Vous pouvez désormais souscrire vous-même à Chef Ejecutivo, depuis Forfaits ou Mon forfait, comme les autres forfaits : 120 $ par mois avec votre carte, sans nous écrire.", "Il comprend jusqu’à 5 établissements, une équipe de 4 personnes en plus de vous et des PDF à la marque de votre établissement."] },
      pt: { title: "Chef Ejecutivo, sem passar por vendas", items: ["Agora você mesmo pode assinar o Chef Ejecutivo, em Planos ou Meu plano, como os outros planos: $120 por mês com seu cartão, sem nos escrever.", "Inclui até 5 negócios, uma equipe de até 4 pessoas além de você e PDFs com a marca do seu negócio."] },
      zh: { title: "Chef Ejecutivo 可直接开通", items: ["现在你可以像其他套餐一样，在「套餐」或「我的套餐」中自行开通 Chef Ejecutivo：每月 $120，用银行卡支付，无需联系我们。", "包含最多 5 家店铺、除你之外最多 4 人的团队，以及带有你店铺品牌的 PDF。"] },
    },
  },
  {
    version: "2026-11-03b",
    tutorialHref: tourHref("inventario"),
    content: {
      es: { title: "Cálculos más claros y consistentes", items: ["Inventario: el color de cada producto usa el stock teórico cuando lo hay, así ves a tiempo lo que las ventas ya gastaron.", "Cuadre de caja: si al efectivo le falta y al datáfono le sobra, lo ves por separado, no como un total que los mezcla.", "El PDF de la ficha usa exactamente los mismos números que la pantalla, también con el modificador de PAX.", "Menús: ves también el precio del menú completo, además del promedio por plato."] },
      en: { title: "Clearer, more consistent figures", items: ["Inventory: each product's color uses the theoretical stock when there is one, so you see in time what sales have already used.", "Cash-up: if cash is short and the card terminal is over, you see each one separately, not a total that mixes them.", "The recipe sheet PDF uses exactly the same figures as the screen, also with the PAX modifier.", "Menus: you also see the full menu price, besides the average per dish."] },
      da: { title: "Tydeligere og mere ensartede tal", items: ["Lager: hver vares farve bruger det teoretiske lager, når det findes, så du i tide ser, hvad salget allerede har brugt.", "Kasseopgørelse: mangler der kontanter og er der for meget på kortterminalen, ser du hver for sig, ikke en total, der blander dem.", "Opskriftsarkets PDF bruger præcis de samme tal som skærmen, også med PAX-justering.", "Menuer: du ser også prisen for hele menuen, ud over gennemsnittet pr. ret."] },
      fr: { title: "Des chiffres plus clairs et cohérents", items: ["Inventaire : la couleur de chaque produit utilise le stock théorique quand il existe, pour voir à temps ce que les ventes ont déjà consommé.", "Clôture de caisse : s’il manque des espèces et qu’il y a trop sur le terminal, vous voyez chaque écart séparément, pas un total qui les mélange.", "Le PDF de la fiche utilise exactement les mêmes chiffres que l’écran, y compris avec le modificateur de couverts.", "Menus : vous voyez aussi le prix du menu complet, en plus de la moyenne par plat."] },
      pt: { title: "Cálculos mais claros e consistentes", items: ["Inventário: a cor de cada produto usa o estoque teórico quando existe, para você ver a tempo o que as vendas já consumiram.", "Fechamento de caixa: se falta dinheiro e sobra na maquininha, você vê cada um separado, não um total que mistura os dois.", "O PDF da ficha usa exatamente os mesmos números da tela, também com o modificador de PAX.", "Menus: você também vê o preço do menu completo, além da média por prato."] },
      zh: { title: "计算更清楚、更一致", items: ["库存：有理论库存时，每种商品的颜色按理论库存显示，及时看到销售已经用掉的部分。", "收银对账：现金少了、刷卡机多了时会分别显示，而不是混在一个合计里。", "技术配方表 PDF 与屏幕数字完全一致，使用份数调整时也一样。", "菜单：除了每道菜的平均价格，也会显示整套菜单价格。"] },
    },
  },
  {
    version: "2026-11-03",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "Tus cobros, más claros", items: ["Al cambiar de plan ves antes de confirmar cuánto pagas hoy y cuándo y cuánto es tu próximo cobro. Si la tarjeta rechaza el cambio, no queda nada pendiente de cobrar.", "Si cancelaste y cambias de idea, en Mi Plan tocas «Mantener mi suscripción»: sigue igual, sin cobros extra.", "Si un cobro mensual falla, Mi Plan te avisa y te lleva a actualizar tu tarjeta.", "Tu equipo trabaja dentro de tu plan: si tu plan deja de incluir Equipo, tus invitados pierden el acceso hasta que vuelvas, sin que se borre nada."] },
      en: { title: "Clearer charges", items: ["When you change plans you see, before confirming, what you pay today and when and how much your next charge is. If the card declines, nothing is left pending.", "If you cancelled and change your mind, tap “Keep my subscription” in My Plan: it continues as before, with no extra charges.", "If a monthly charge fails, My Plan tells you and takes you to update your card.", "Your team works within your plan: if your plan stops including Team, your invitees lose access until you come back, and nothing is deleted."] },
      da: { title: "Tydeligere opkrævninger", items: ["Når du skifter plan, ser du før du bekræfter, hvad du betaler i dag, og hvornår og hvor meget din næste opkrævning er. Afviser kortet, står intet til opkrævning.", "Har du opsagt og fortryder, trykker du »Behold mit abonnement« i Min plan: det fortsætter uden ekstra opkrævninger.", "Fejler en månedlig opkrævning, siger Min plan det og fører dig til at opdatere dit kort.", "Dit team arbejder inden for din plan: holder den op med at omfatte Team, mister dine inviterede adgangen, indtil du vender tilbage, og intet slettes."] },
      fr: { title: "Des prélèvements plus clairs", items: ["En changeant de forfait, vous voyez avant de confirmer ce que vous payez aujourd’hui, et quand et combien sera votre prochain prélèvement. Si la carte est refusée, rien ne reste à prélever.", "Si vous avez résilié et changez d’avis, touchez « Garder mon abonnement » dans Mon forfait : il continue, sans prélèvement supplémentaire.", "Si un prélèvement mensuel échoue, Mon forfait vous prévient et vous mène à la mise à jour de votre carte.", "Votre équipe travaille dans votre forfait : s’il n’inclut plus Équipe, vos invités perdent l’accès jusqu’à votre retour, sans que rien ne soit supprimé."] },
      pt: { title: "Suas cobranças, mais claras", items: ["Ao mudar de plano, você vê antes de confirmar quanto paga hoje e quando e quanto será a próxima cobrança. Se o cartão recusar, nada fica pendente.", "Se você cancelou e mudou de ideia, toque em «Manter minha assinatura» em Meu plano: continua igual, sem cobranças extras.", "Se uma cobrança mensal falhar, Meu plano avisa e leva você a atualizar seu cartão.", "Sua equipe trabalha dentro do seu plano: se ele deixar de incluir Equipe, seus convidados perdem o acesso até você voltar, sem que nada seja apagado."] },
      zh: { title: "扣费更清楚", items: ["更换套餐时，确认前就能看到今天要付多少，以及下次扣费的时间和金额。如果银行卡被拒，不会留下待扣款项。", "如果你已取消又改变主意，在「我的套餐」点击「保留我的订阅」：照常继续，不会额外扣费。", "如果月度扣费失败，「我的套餐」会提醒你并引导你更新银行卡。", "你的团队在你的套餐范围内工作：如果套餐不再包含团队功能，受邀成员会失去访问权限，直到你恢复，且不会删除任何内容。"] },
    },
  },
  {
    version: "2026-11-02b",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: { title: "PDF con tu marca y respuestas del chat por correo", items: ["Chef Ejecutivo: tus PDF ya no dicen GastroMetrics. En Configuración → Apariencia → «Tus PDF» pones el nombre de tu negocio y una línea al pie (dirección, teléfono, RTN).", "Cuando te respondemos en el chat de soporte te llega un correo; su botón abre el chat para seguir tu caso, aunque hayas salido de la app.", "La app ya no aparece vacía al entrar: si la primera carga falla, se reintenta sola y no hace falta recargar."] },
      en: { title: "PDFs with your brand and chat replies by email", items: ["Chef Ejecutivo: your PDFs no longer say GastroMetrics. In Settings → Appearance → “Your PDFs” you set your business name and a footer line (address, phone, tax ID).", "When we reply in the support chat you get an email; its button opens the chat so you can continue your case, even if you left the app.", "The app no longer shows up empty when you sign in: if the first load fails, it retries on its own and you don't need to reload."] },
      da: { title: "PDF'er med dit brand og chatsvar på e-mail", items: ["Chef Ejecutivo: dine PDF'er viser ikke længere GastroMetrics. Under Indstillinger → Udseende → »Dine PDF'er« angiver du din virksomheds navn og en linje nederst (adresse, telefon, CVR).", "Når vi svarer i supportchatten, får du en e-mail; knappen åbner chatten, så du kan fortsætte din sag, selv om du har forladt appen.", "Appen er ikke længere tom, når du logger ind: fejler den første indlæsning, prøver den selv igen, og du behøver ikke genindlæse."] },
      fr: { title: "Des PDF à votre marque et les réponses du chat par e-mail", items: ["Chef Ejecutivo : vos PDF n'affichent plus GastroMetrics. Dans Paramètres → Apparence → « Vos PDF », indiquez le nom de votre établissement et une ligne de pied de page (adresse, téléphone, numéro fiscal).", "Quand nous répondons dans le chat d'assistance, vous recevez un e-mail ; son bouton ouvre le chat pour poursuivre votre demande, même si vous avez quitté l'application.", "L'application n'apparaît plus vide à la connexion : si le premier chargement échoue, elle réessaie seule, sans recharger."] },
      pt: { title: "PDFs com a sua marca e respostas do chat por e-mail", items: ["Chef Ejecutivo: seus PDFs não mostram mais GastroMetrics. Em Configurações → Aparência → “Seus PDFs” você coloca o nome do seu negócio e uma linha no rodapé (endereço, telefone, CNPJ).", "Quando respondemos no chat de suporte, você recebe um e-mail; o botão abre o chat para continuar seu caso, mesmo que tenha saído do app.", "O app não aparece mais vazio ao entrar: se o primeiro carregamento falhar, ele tenta de novo sozinho, sem precisar recarregar."] },
      zh: { title: "PDF 使用你的品牌，聊天回复会发邮件", items: ["Chef Ejecutivo：你的 PDF 不再显示 GastroMetrics。在 设置 → 外观 →「你的 PDF」中填写店铺名称和页脚文字（地址、电话、税号）。", "我们在客服聊天中回复你时会发送邮件；点击按钮即可打开聊天继续处理，即使你已退出应用。", "登录后应用不再显示为空：首次加载失败时会自动重试，无需刷新。"] },
    },
  },
  {
    version: "2026-11-02",
    tutorialHref: tourHref("ingredientes"),
    content: {
      es: { title: "La merma recalcula tus recetas", items: ["Si ya tienes recetas y enciendes, apagas o cambias la merma, antes de guardar ves qué recetas cambian de costo y qué pasa con su precio.", "Al confirmar, sus fichas técnicas se recalculan solas, también las que usan subrecetas.", "La ventana de porcentajes de la Ficha ya no se corta en pantallas grandes y respira mejor en el celular."] },
      en: { title: "Waste now recalculates your recipes", items: ["If you already have recipes and turn waste on, off or change it, before saving you see which recipes change cost and what happens to their price.", "When you confirm, their recipe sheets are recalculated automatically, including those with sub-recipes.", "The percentage settings window in the Recipe Sheet no longer gets cut off on large screens and has more room on your phone."] },
      da: { title: "Svind genberegner dine opskrifter", items: ["Har du allerede opskrifter og slår svind til, fra eller ændrer det, ser du før du gemmer, hvilke opskrifter der ændrer omkostning, og hvad der sker med prisen.", "Når du bekræfter, genberegnes de automatisk, også dem med underopskrifter.", "Vinduet med procenter i opskriften bliver ikke længere skåret af på store skærme og har mere plads på mobilen."] },
      fr: { title: "Les pertes recalculent vos recettes", items: ["Si vous avez déjà des recettes et activez, désactivez ou modifiez les pertes, avant d'enregistrer vous voyez quelles recettes changent de coût et ce qui arrive à leur prix.", "Quand vous confirmez, leurs fiches techniques sont recalculées automatiquement, y compris celles avec des sous-recettes.", "La fenêtre des pourcentages de la fiche technique n'est plus coupée sur grand écran et respire mieux sur mobile."] },
      pt: { title: "A perda recalcula suas receitas", items: ["Se você já tem receitas e liga, desliga ou muda a perda, antes de salvar vê quais receitas mudam de custo e o que acontece com o preço.", "Ao confirmar, as fichas técnicas são recalculadas sozinhas, inclusive as que usam subreceitas.", "A janela de percentuais da Ficha Técnica não fica mais cortada em telas grandes e tem mais espaço no celular."] },
      zh: { title: "损耗会重新计算你的配方", items: ["如果你已有配方并开启、关闭或修改损耗，保存前会看到哪些配方的成本会变化，以及售价会怎样。", "确认后，它们的技术配方表会自动重新计算，包括使用子配方的配方。", "技术配方表的百分比设置窗口在大屏幕上不再被截断，在手机上也更宽松。"] },
    },
  },
  {
    version: "2026-11-01b",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Porcentajes más claros en la Ficha", items: ["La configuración de porcentajes explica qué cubre cada rubro y cuánto suma por porción.", "Ves al momento el precio sugerido y el costo % que resultan, con aviso si el costo queda alto o no hay ganancia.", "Guarda tus porcentajes como predeterminados: las recetas nuevas empiezan con ellos (por ejemplo, tu ISV) y las guardadas no cambian."] },
      en: { title: "Clearer percentages in the Recipe Sheet", items: ["Percentage settings now explain what each category covers and how much it adds per serving.", "You see the resulting suggested price and food cost % right away, with a warning if the cost is high or there's no profit.", "Save your percentages as defaults: new recipes start with them (your tax, for example) and saved ones don't change."] },
      da: { title: "Tydeligere procenter i opskriften", items: ["Indstillingerne for procenter forklarer nu, hvad hver post dækker, og hvor meget den lægger til pr. portion.", "Du ser straks den foreslåede pris og råvareandelen, det giver, med en advarsel, hvis omkostningen er høj eller der ikke er fortjeneste.", "Gem dine procenter som standard: nye opskrifter starter med dem (fx din moms), og gemte ændres ikke."] },
      fr: { title: "Des pourcentages plus clairs dans la fiche technique", items: ["La configuration des pourcentages explique ce que couvre chaque poste et combien il ajoute par portion.", "Vous voyez aussitôt le prix suggéré et le food cost % obtenus, avec une alerte si le coût est élevé ou s'il n'y a pas de bénéfice.", "Enregistrez vos pourcentages par défaut : les nouvelles recettes commencent avec eux (votre TVA, par exemple) et celles déjà enregistrées ne changent pas."] },
      pt: { title: "Percentuais mais claros na Ficha Técnica", items: ["A configuração de percentuais explica o que cada item cobre e quanto soma por porção.", "Você vê na hora o preço sugerido e o custo % resultantes, com aviso se o custo ficar alto ou não houver lucro.", "Salve seus percentuais como padrão: as novas receitas começam com eles (seu imposto, por exemplo) e as salvas não mudam."] },
      zh: { title: "技术配方表中的百分比更清晰", items: ["百分比设置现在会说明每一项涵盖什么，以及每份增加多少。", "你会立即看到得出的建议售价和成本率；成本过高或没有利润时会提醒你。", "将百分比保存为默认值：新配方会从这些值开始（例如你的税率），已保存的配方不变。"] },
    },
  },
  {
    version: "2026-11-01",
    tutorialHref: tourHref("ingredientes"),
    content: {
      es: { title: "Tickets sin confusiones", items: ["Al escanear un ticket eliges el proveedor una sola vez (lo intentamos leer del ticket). Si tienes varios «Tomate», solo se actualiza el de ese proveedor.", "Cada línea muestra a qué ingrediente corresponde. Si hay duda, eliges tú y no se cambia nada hasta entonces, aunque se escriba distinto. La próxima vez lo reconocemos solo.", "Si agregas un ingrediente con un nombre que ya tienes, te avisamos. En la Ficha Técnica y las órdenes de compra, los que se llaman igual muestran su proveedor.", "El tutorial guiado ahora te señala en el menú dónde tocar para ir al siguiente módulo.", "La receta de ejemplo ya tiene su precio sugerido (antes salía en 0 en el PDF y el menú). El respaldo trae un LEEME con lo que contiene y el cuadre de caja calculado, e Inventario te avisa si un producto no está vinculado a un ingrediente."] },
      en: { title: "Receipts without mix-ups", items: ["When you scan a receipt you choose the supplier once (we try to read it from the receipt). If you have several “Tomato”, only that supplier's one is updated.", "Each line shows which ingredient it is. If in doubt, you choose and nothing changes until then, even if it's spelled differently. Next time we recognize it on our own.", "If you add an ingredient with a name you already have, we let you know. In the Recipe Sheet and purchase orders, those with the same name show their supplier.", "The guided tutorial now points out in the menu where to tap to go to the next module.", "The example recipe now has its suggested price (it showed 0 in the PDF and menu). The backup includes a LEEME with what it contains and the calculated cash-up, and Inventory tells you if a product isn't linked to an ingredient."] },
      da: { title: "Kvitteringer uden forvirring", items: ["Når du scanner en kvittering, vælger du leverandøren én gang (vi prøver at læse den fra kvitteringen). Har du flere »Tomat«, opdateres kun den leverandørs.", "Hver linje viser, hvilken ingrediens det er. Er der tvivl, vælger du, og intet ændres indtil da, selv om den staves anderledes. Næste gang genkender vi den selv.", "Tilføjer du en ingrediens med et navn, du allerede har, giver vi besked. I opskrifter og indkøbsordrer viser de med samme navn deres leverandør.", "Den guidede vejledning viser nu i menuen, hvor du skal trykke for at gå til næste modul.", "Eksempelopskriften har nu sin foreslåede pris (den viste 0 i PDF'en og menuen). Sikkerhedskopien har en LEEME med indholdet og den beregnede kasseafstemning, og Lager giver besked, hvis et produkt ikke er koblet til en ingrediens."] },
      fr: { title: "Des tickets sans confusion", items: ["En scannant un ticket, vous choisissez le fournisseur une seule fois (nous essayons de le lire sur le ticket). Si vous avez plusieurs « Tomate », seule celle de ce fournisseur est mise à jour.", "Chaque ligne indique l'ingrédient correspondant. En cas de doute, vous choisissez et rien ne change d'ici là, même s'il s'écrit autrement. La prochaine fois, nous le reconnaissons seuls.", "Si vous ajoutez un ingrédient avec un nom que vous avez déjà, nous vous prévenons. Dans la fiche technique et les bons de commande, ceux qui portent le même nom affichent leur fournisseur.", "Le tutoriel guidé vous montre maintenant dans le menu où toucher pour passer au module suivant.", "La recette d'exemple a maintenant son prix suggéré (elle affichait 0 dans le PDF et le menu). La sauvegarde inclut un LEEME avec son contenu et la clôture de caisse calculée, et l'Inventaire vous prévient si un produit n'est lié à aucun ingrédient."] },
      pt: { title: "Recibos sem confusão", items: ["Ao escanear um recibo, você escolhe o fornecedor uma vez só (tentamos ler do recibo). Se tiver vários “Tomate”, só o desse fornecedor é atualizado.", "Cada linha mostra a qual ingrediente corresponde. Na dúvida, você escolhe e nada muda até lá, mesmo escrito diferente. Na próxima vez reconhecemos sozinhos.", "Se você adicionar um ingrediente com um nome que já tem, avisamos. Na Ficha Técnica e nas ordens de compra, os que têm o mesmo nome mostram o fornecedor.", "O tutorial guiado agora mostra no menu onde tocar para ir ao próximo módulo.", "A receita de exemplo agora tem seu preço sugerido (aparecia 0 no PDF e no cardápio). O backup traz um LEEME com o que contém e o fechamento de caixa calculado, e o Inventário avisa se um produto não está vinculado a um ingrediente."] },
      zh: { title: "小票不再混淆", items: ["扫描小票时只需选择一次供应商（我们会尝试从小票读取）。如果你有多个“番茄”，只会更新该供应商的那个。", "每一行都会显示对应的食材。有疑问时由你选择，在此之前不会更改任何内容，即使写法不同。下次我们会自动识别。", "添加与现有食材同名的食材时会提醒你。在技术配方表和采购订单中，同名食材会显示供应商。", "引导教程现在会在菜单中指出下一步要点按的位置，带你进入下一个模块。", "示例配方现在有建议售价了（之前在 PDF 和套餐中显示为 0）。备份包含一份说明内容的 LEEME 和已计算的收银对账；库存会提醒你哪些产品未关联食材。"] },
    },
  },
  {
    version: "2026-10-31",
    tutorialHref: tourHref("mis-recetas"),
    content: {
      es: { title: "Toca y listo: paneles y pistas", items: ["Adiós a los menús de tres puntos: toca una receta, ingrediente, producto, menú, orden, venta, factura o negocio y se abre su panel con sus datos y todas sus acciones.", "Al guardar una Ficha Técnica te llevamos a Mis Recetas, con tu receta resaltada, para que veas qué puedes hacer con ella.", "Nuevo tutorial guiado: te lleva de la mano, botón por botón, y cada etapa se desbloquea con lo que haces. Tu primer ingrediente, la merma cuando ya tienes 3, tu primera ficha técnica con PAX y sistema de costeo, y luego cada módulo. Puedes volver a empezarlo con «Reiniciar tutorial»."] },
      en: { title: "Just tap: panels and tips", items: ["Goodbye three-dot menus: tap a recipe, ingredient, product, menu, order, sale, invoice or business and its panel opens with its details and every action.", "When you save a Recipe Sheet we take you to My Recipes, with your recipe highlighted, so you can see what you can do with it.", "New guided tutorial: it takes you by the hand, button by button, and each stage unlocks as you go. Your first ingredient, waste once you have 3, your first recipe sheet with PAX and costing method, and then each module. You can start it again with “Restart tutorial”."] },
      da: { title: "Bare tryk: paneler og tips", items: ["Farvel til menuer med tre prikker: tryk på en opskrift, ingrediens, et produkt, en menu, ordre, et salg, en faktura eller virksomhed, så åbner dens panel med detaljer og alle handlinger.", "Når du gemmer en opskrift, tager vi dig til Mine opskrifter med din opskrift fremhævet, så du kan se, hvad du kan gøre med den.", "Ny guidet vejledning: den tager dig i hånden, knap for knap, og hvert trin låses op, efterhånden som du arbejder. Din første ingrediens, svind når du har 3, din første opskrift med PAX og kalkulationsmetode og derefter hvert modul. Du kan starte forfra med »Genstart tutorial«."] },
      fr: { title: "Touchez, c'est tout : panneaux et astuces", items: ["Adieu les menus à trois points : touchez une recette, un ingrédient, un produit, un menu, une commande, une vente, une facture ou un établissement et son panneau s'ouvre avec ses données et toutes ses actions.", "Quand vous enregistrez une fiche technique, nous vous emmenons dans Mes recettes, avec votre recette mise en avant, pour voir ce que vous pouvez en faire.", "Nouveau tutoriel guidé : il vous accompagne bouton par bouton et chaque étape se débloque au fil de ce que vous faites. Votre premier ingrédient, la perte dès 3 ingrédients, votre première fiche technique avec PAX et méthode de calcul, puis chaque module. Vous pouvez le recommencer avec « Redémarrer le tutoriel »."] },
      pt: { title: "É só tocar: painéis e dicas", items: ["Adeus aos menus de três pontos: toque em uma receita, ingrediente, produto, cardápio, pedido, venda, fatura ou negócio e o painel abre com os dados e todas as ações.", "Ao salvar uma ficha técnica levamos você a Minhas receitas, com a receita destacada, para ver o que pode fazer com ela.", "Novo tutorial guiado: leva você pela mão, botão por botão, e cada etapa é desbloqueada conforme você avança. Seu primeiro ingrediente, a perda quando tiver 3, sua primeira ficha técnica com PAX e sistema de custeio, e depois cada módulo. Você pode recomeçar em “Reiniciar tutorial”."] },
      zh: { title: "一点即用：面板与提示", items: ["告别三点菜单：点按配方、食材、产品、套餐、订单、销售、发票或商家，即可打开面板，查看详情和所有操作。", "保存技术配方表后，我们会带你到“我的配方”并高亮该配方，让你看看可以做些什么。", "全新引导教程：手把手逐个按钮讲解，每个阶段随你的操作解锁。第一个食材、有 3 个食材后的损耗、带人数和成本核算方式的第一张技术配方表，然后是每个模块。可通过“重新开始教程”重新开始。"] },
    },
  },
  {
    version: "2026-10-30c",
    tutorialHref: tourHref("ventas"),
    content: {
      es: { title: "Cuadre de caja", items: ["Al cerrar el día, toca «Cuadre» en el registro de ventas: compara lo anotado en las cuentas con el efectivo contado, el total del datáfono y las transferencias, y te dice si falta o sobra dinero.", "Toma una foto del voucher del cierre de lote y leemos el total por ti. Anota el fondo inicial y las salidas de caja.", "Mira los días con diferencia y los que faltan por cuadrar, y descarga o comparte el cuadre en PDF o por WhatsApp."] },
      en: { title: "Cash-up", items: ["At closing, tap “Cash-up” on the day's sales entry: it compares what you logged on the checks with the counted cash, the card terminal total and transfers, and tells you if money is short or over.", "Take a photo of the batch close slip and we read the total for you. Note the opening float and cash payouts.", "See days with a difference and days still to close, and download or share the cash-up as a PDF or on WhatsApp."] },
      da: { title: "Kasseopgørelse", items: ["Ved lukning trykker du på «Opgørelse» på dagens salg: den sammenligner regningerne med optalte kontanter, terminalens total og overførsler og fortæller, om der mangler eller er penge i overskud.", "Tag et foto af dagsafslutningens kvittering, så læser vi totalen for dig. Angiv byttepenge og kontantudbetalinger.", "Se dage med difference og dage, der mangler, og download eller del opgørelsen som PDF eller på WhatsApp."] },
      fr: { title: "Clôture de caisse", items: ["À la fermeture, touchez « Clôture » sur l’enregistrement du jour : elle compare les additions avec les espèces comptées, le total du TPE et les virements, et vous indique s’il manque ou s’il y a trop d’argent.", "Photographiez le ticket de clôture du TPE et nous lisons le total pour vous. Notez le fond de caisse et les sorties.", "Voyez les jours avec un écart et ceux à clôturer, et téléchargez ou partagez la clôture en PDF ou sur WhatsApp."] },
      pt: { title: "Fechamento de caixa", items: ["Ao fechar o dia, toque em «Fechamento» no registro de vendas: compara as contas com o dinheiro contado, o total da maquininha e as transferências, e diz se falta ou sobra dinheiro.", "Tire foto do comprovante do fechamento de lote e lemos o total para você. Anote o fundo de troco e as saídas de caixa.", "Veja os dias com diferença e os que faltam fechar, e baixe ou compartilhe o fechamento em PDF ou pelo WhatsApp."] },
      zh: { title: "收银对账", items: ["打烊时，在当天的销售记录上点“对账”：把账单与清点的现金、POS 机合计和转账对比，告诉你是短款还是长款。", "拍下 POS 机结算小票，我们帮你识别合计。填写备用金和现金支出。", "查看有差额和未对账的日子，并可下载 PDF 或通过 WhatsApp 分享对账结果。"] },
    },
  },
  {
    version: "2026-10-30b",
    tutorialHref: tourHref("equipo"),
    content: {
      es: { title: "Equipo: permisos para todo", items: ["En Equipo ahora eliges por separado la MEP y el historial de ventas con el detalle por mesas: alguien puede registrar ventas sin ver los totales.", "El nivel de PDF aplica a todos los PDF: «Para compartir» (recetas sin costos, menú para clientes, MEP, facturas y órdenes de compra) o «Administrativo» (además costos, inventario valorizado e historial de ventas).", "Quien ya estaba en tu equipo conserva lo que tenía hasta que lo edites."] },
      en: { title: "Team: permissions for everything", items: ["In Team you now choose MEP and sales history with the by-table view separately: someone can log sales without seeing the totals.", "The PDF level applies to every PDF: “For sharing” (recipes without costs, client menu, MEP, invoices and purchase orders) or “Administrative” (plus costs, inventory value and sales history).", "People already on your team keep what they had until you edit them."] },
      da: { title: "Team: rettigheder til alt", items: ["Under Team vælger du nu MEP og salgshistorik med visning pr. bord hver for sig: en person kan registrere salg uden at se totalerne.", "PDF-niveauet gælder alle PDF’er: «Til deling» (opskrifter uden omkostninger, kundemenu, MEP, fakturaer og indkøbsordrer) eller «Administrativ» (plus omkostninger, lagerværdi og salgshistorik).", "Personer, der allerede er på dit team, beholder det, de havde, indtil du redigerer dem."] },
      fr: { title: "Équipe : des droits pour tout", items: ["Dans Équipe, vous choisissez maintenant séparément la MEP et l’historique des ventes avec le détail par table : quelqu’un peut enregistrer des ventes sans voir les totaux.", "Le niveau de PDF s’applique à tous les PDF : « À partager » (recettes sans coûts, menu client, MEP, factures et bons de commande) ou « Administratif » (en plus les coûts, la valeur du stock et l’historique des ventes).", "Les personnes déjà dans votre équipe gardent leurs accès jusqu’à ce que vous les modifiiez."] },
      pt: { title: "Equipe: permissões para tudo", items: ["Em Equipe agora você escolhe separadamente a MEP e o histórico de vendas com o detalhe por mesas: alguém pode registrar vendas sem ver os totais.", "O nível de PDF vale para todos os PDFs: «Para compartilhar» (receitas sem custos, cardápio para clientes, MEP, faturas e pedidos de compra) ou «Administrativo» (além disso custos, estoque valorizado e histórico de vendas).", "Quem já estava na sua equipe mantém o que tinha até você editar."] },
      zh: { title: "团队：所有功能都可设权限", items: ["在“团队”中现在可以单独开通备料（MEP）以及销售历史和按桌明细：可以让人登记销售但看不到总额。", "PDF 级别适用于所有 PDF：“可分享”（不含成本的配方、客户版菜单、备料、发票和采购单）或“管理版”（另含成本、库存价值和销售历史）。", "已在团队中的成员在你编辑之前保留原有权限。"] },
    },
  },
  {
    version: "2026-10-30",
    tutorialHref: tourHref("ventas"),
    content: {
      es: { title: "Ventas por mesa", items: ["Registra cada cuenta con su mesa (o para llevar, domicilio o barra), comensales, hora, mesero, forma de pago, descuento y propina.", "Busca el plato o toca uno de los que más vendes, y ajusta cantidades con − y +. Si ese día ya tenía ventas, te ofrecemos sumarlas.", "Nuevo «Detalle por mesas»: qué mesas venden más, ticket promedio, gasto por persona y ventas por canal, mesero, pago y hora."] },
      en: { title: "Sales by table", items: ["Log each check with its table (or takeaway, delivery or bar), guests, time, server, payment, discount and tip.", "Search for the dish or tap one of your best sellers, and adjust quantities with − and +. If that day already had sales, we offer to add to them.", "New “By table” view: which tables sell most, average check, spend per guest and sales by channel, server, payment and time."] },
      da: { title: "Salg pr. bord", items: ["Registrer hver regning med bord (eller takeaway, levering eller bar), gæster, tidspunkt, tjener, betaling, rabat og drikkepenge.", "Søg retten, eller tryk på en af dem, du sælger mest, og juster antal med − og +. Havde dagen allerede salg, tilbyder vi at lægge til.", "Ny «Pr. bord»: hvilke borde sælger mest, gennemsnitlig regning, forbrug pr. gæst og salg pr. kanal, tjener, betaling og tidspunkt."] },
      fr: { title: "Ventes par table", items: ["Enregistrez chaque addition avec sa table (ou à emporter, livraison ou bar), couverts, heure, serveur, paiement, remise et pourboire.", "Cherchez le plat ou touchez une de vos meilleures ventes, et ajustez les quantités avec − et +. Si ce jour avait déjà des ventes, nous proposons de les compléter.", "Nouveau « Détail par table » : les tables qui vendent le plus, ticket moyen, dépense par couvert et ventes par canal, serveur, paiement et heure."] },
      pt: { title: "Vendas por mesa", items: ["Registre cada conta com sua mesa (ou para viagem, delivery ou balcão), pessoas, hora, garçom, pagamento, desconto e gorjeta.", "Busque o prato ou toque em um dos mais vendidos, e ajuste as quantidades com − e +. Se o dia já tinha vendas, oferecemos somar.", "Novo «Detalhe por mesas»: quais mesas vendem mais, tíquete médio, gasto por pessoa e vendas por canal, garçom, pagamento e hora."] },
      zh: { title: "按桌登记销售", items: ["每张账单可填桌号（或外带、外送、吧台）、人数、时间、服务员、付款方式、折扣和小费。", "搜索菜品或点击最畅销的菜，用 − 和 + 调整数量。如果那天已有销售，会提示你合并。", "新增“按桌明细”：哪些桌卖得最多、平均客单价、人均消费，以及按渠道、服务员、付款方式和时间的销售。"] },
    },
  },
  {
    version: "2026-10-29",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "Tutoriales que muestran cómo se conecta todo", items: ["Cada paso de los tutoriales dice de dónde vienen los datos y dónde se usan (por ejemplo, la Ficha Técnica toma los precios de Ingredientes), con un ejemplo con números de funciones como el multiplicador.", "Toca una notificación para ver el detalle: el antes y el después, por qué pasó y un botón para ir a resolverlo. Las novedades también aparecen ahí y vuelven a abrir su tutorial.", "Cuando se desbloquea un módulo te avisamos y lo resaltamos en el menú hasta que entres."] },
      en: { title: "Tutorials that show how everything connects", items: ["Each tutorial step tells you where the data comes from and where it’s used (for example, the Recipe Sheet takes prices from Ingredients), with a worked example of features like the multiplier.", "Tap a notification to see the details: before and after, why it happened, and a button to go handle it. What’s new also shows up there and reopens its tutorial.", "When a module unlocks, we let you know and highlight it in the menu until you open it."] },
      da: { title: "Vejledninger, der viser, hvordan det hele hænger sammen", items: ["Hvert trin i vejledningerne fortæller, hvor data kommer fra, og hvor de bruges (fx henter opskriftsarket priserne fra Ingredienser), med et regneeksempel på funktioner som multiplikatoren.", "Tryk på en notifikation for at se detaljerne: før og efter, hvorfor det skete, og en knap til at tage dig af det. Nyheder vises også dér og åbner deres vejledning igen.", "Når et modul låses op, giver vi besked og fremhæver det i menuen, indtil du åbner det."] },
      fr: { title: "Des tutoriels qui montrent comment tout se relie", items: ["Chaque étape des tutoriels indique d’où viennent les données et où elles servent (par exemple, la fiche technique prend les prix dans Ingrédients), avec un exemple chiffré de fonctions comme le multiplicateur.", "Touchez une notification pour voir le détail : avant et après, pourquoi c’est arrivé et un bouton pour vous en occuper. Les nouveautés y apparaissent aussi et rouvrent leur tutoriel.", "Quand un module se débloque, nous vous prévenons et le mettons en évidence dans le menu jusqu’à ce que vous l’ouvriez."] },
      pt: { title: "Tutoriais que mostram como tudo se conecta", items: ["Cada passo dos tutoriais diz de onde vêm os dados e onde são usados (por exemplo, a ficha técnica pega os preços de Ingredientes), com um exemplo com números de funções como o multiplicador.", "Toque em uma notificação para ver o detalhe: antes e depois, por que aconteceu e um botão para resolver. As novidades também aparecem ali e reabrem o tutorial.", "Quando um módulo é desbloqueado, avisamos e o destacamos no menu até você entrar."] },
      zh: { title: "教程讲清各部分如何关联", items: ["教程的每一步都会说明数据从哪里来、用在哪里（例如技术配方表的价格来自食材库），并用数字举例说明倍数等功能。", "点击通知即可查看详情：变化前后、原因，以及前往处理的按钮。新功能也会出现在那里，并可重新打开对应教程。", "模块解锁时会提醒你，并在菜单中高亮显示，直到你打开它。"] },
    },
  },
  {
    version: "2026-10-27",
    tutorialHref: tourHref("mep"),
    content: {
      es: { title: "MEP: cada plato con sus subrecetas", items: ["En la MEP, cada plato lleva debajo sus subrecetas con la cantidad que necesita ese plato, como una checklist. Toca una para ver su receta completa.", "Al final, «Total por subreceta» suma lo de todos los platos, por si la preparas de una vez. El PDF y el mensaje de WhatsApp siguen el mismo orden."] },
      en: { title: "MEP: each dish with its sub-recipes", items: ["In the MEP, each dish has its sub-recipes below with the amount that dish needs, like a checklist. Tap one to see its full recipe.", "At the end, “Total per sub-recipe” adds up all dishes, in case you make it at once. The PDF and the WhatsApp message follow the same order."] },
      da: { title: "MEP: hver ret med sine underopskrifter", items: ["I MEP har hver ret sine underopskrifter nedenfor med den mængde, retten skal bruge, som en tjekliste. Tryk på en for at se hele opskriften.", "Til sidst lægger «Total pr. underopskrift» alle retter sammen, hvis du laver den på én gang. PDF’en og WhatsApp-beskeden følger samme rækkefølge."] },
      fr: { title: "MEP : chaque plat avec ses sous-recettes", items: ["Dans la MEP, chaque plat a ses sous-recettes en dessous avec la quantité dont il a besoin, comme une checklist. Touchez-en une pour voir la recette complète.", "À la fin, « Total par sous-recette » additionne tous les plats, si vous la préparez en une fois. Le PDF et le message WhatsApp suivent le même ordre."] },
      pt: { title: "MEP: cada prato com suas sub-receitas", items: ["Na MEP, cada prato tem suas sub-receitas abaixo com a quantidade que esse prato precisa, como uma checklist. Toque em uma para ver a receita completa.", "No final, «Total por sub-receita» soma todos os pratos, caso você prepare de uma vez. O PDF e a mensagem do WhatsApp seguem a mesma ordem."] },
      zh: { title: "MEP：每道菜及其子配方", items: ["在 MEP 中，每道菜下方列出子配方及该菜所需用量，就像一份清单。点击即可查看完整配方。", "最后的“各子配方合计”汇总所有菜品的用量，方便一次性准备。PDF 和 WhatsApp 消息采用相同顺序。"] },
    },
  },
  {
    version: "2026-10-26c",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: { title: "La ayuda, más clara y con tickets", items: ["El panel de ayuda tiene dos pestañas: «Chat», para preguntar con el manual a la mano, y «Enviar un ticket», para mandar un reporte de error, una sugerencia, una queja o tu experiencia con una captura.", "Al enviar un ticket ves su número y te respondemos por correo.", "Dashboard más claro: «Actividad reciente» muestra lo que tú y tu equipo hicieron, y «Notificaciones» solo lo que pasó solo o necesita tu atención (precios que subieron por un costo, tu plan, respuestas de soporte). Toca un aviso para ir a resolverlo."] },
      en: { title: "Clearer help, now with tickets", items: ["The help panel has two tabs: “Chat”, to ask with the manual at hand, and “Send a ticket”, to send a bug report, a suggestion, a complaint or your experience with a screenshot.", "When you send a ticket you see its number, and we reply by email.", "A clearer Dashboard: “Recent activity” shows what you and your team did, and “Notifications” only what happened on its own or needs your attention (prices raised by a cost change, your plan, support replies). Tap a notice to handle it."] },
      da: { title: "Tydeligere hjælp, nu med sager", items: ["Hjælpepanelet har to faner: «Chat», hvor du spørger med manualen ved hånden, og «Send en sag», hvor du sender en fejlrapport, et forslag, en klage eller din oplevelse med et skærmbillede.", "Når du sender en sag, ser du dens nummer, og vi svarer på e-mail.", "Et tydeligere Dashboard: «Seneste aktivitet» viser, hvad du og dit team har gjort, og «Notifikationer» kun det, der skete af sig selv eller kræver din opmærksomhed (priser hævet efter en omkostning, dit abonnement, svar fra support). Tryk på en besked for at tage dig af den."] },
      fr: { title: "Une aide plus claire, avec des tickets", items: ["Le panneau d’aide a deux onglets : « Chat », pour poser vos questions avec le manuel à portée de main, et « Envoyer un ticket », pour envoyer un rapport d’erreur, une suggestion, une réclamation ou votre expérience avec une capture.", "En envoyant un ticket, vous voyez son numéro et nous répondons par e-mail.", "Un tableau de bord plus clair : « Activité récente » montre ce que vous et votre équipe avez fait, et « Notifications » seulement ce qui s’est passé tout seul ou demande votre attention (prix augmentés par un coût, votre forfait, réponses du support). Touchez un avis pour vous en occuper."] },
      pt: { title: "Ajuda mais clara, agora com chamados", items: ["O painel de ajuda tem duas abas: «Chat», para perguntar com o manual à mão, e «Enviar um chamado», para mandar um relatório de erro, uma sugestão, uma reclamação ou sua experiência com uma captura.", "Ao enviar um chamado você vê o número dele e respondemos por e-mail.", "Dashboard mais claro: «Atividade recente» mostra o que você e sua equipe fizeram, e «Notificações» só o que aconteceu sozinho ou precisa da sua atenção (preços que subiram por um custo, seu plano, respostas do suporte). Toque em um aviso para resolver."] },
      zh: { title: "帮助更清晰，现在可以提交工单", items: ["帮助面板有两个标签：“聊天”，边看手册边提问；“提交工单”，附上截图提交错误报告、建议、投诉或使用体验。", "提交工单后会显示工单号，我们会通过邮件回复。", "仪表盘更清晰：“最近动态”显示你和团队做过的操作，“通知”只显示自动发生或需要你处理的事项（成本导致的涨价、套餐、支持回复）。点击提醒即可前往处理。"] },
    },
  },
  {
    version: "2026-10-26b",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: {
        title: "Nuevo: chat de ayuda dentro de la app",
        items: [
          "Toca el botón de ayuda en la esquina: elige el tema de tu duda y, mientras escribes, te mostramos la parte del manual que la responde.",
          "Si no te basta, mándala al equipo: te atendemos por orden de llegada y ves cuántas personas hay antes que tú. Puedes adjuntar fotos, PDF o Excel.",
          "La respuesta te llega en el chat y por correo.",
          "¿No te llegó el correo de confirmación? Ahora puedes pedirlo otra vez desde la pantalla de registro o al iniciar sesión.",
        ],
      },
      en: {
        title: "New: in-app help chat",
        items: [
          "Tap the help button in the corner: pick the topic of your question and, as you type, we show the part of the manual that answers it.",
          "If that’s not enough, send it to the team: we reply in order of arrival and you see how many people are ahead of you. You can attach photos, PDF or Excel files.",
          "The reply arrives in the chat and by email.",
          "Didn’t get the confirmation email? You can now request it again from the sign-up screen or when you log in.",
        ],
      },
      da: {
        title: "Nyt: hjælpechat i appen",
        items: [
          "Tryk på hjælpeknappen i hjørnet: vælg emnet for dit spørgsmål, og mens du skriver, viser vi den del af manualen, der svarer på det.",
          "Er det ikke nok, så send det til teamet: vi svarer i den rækkefølge, beskederne kommer ind, og du kan se, hvor mange der er foran dig. Du kan vedhæfte fotos, PDF eller Excel.",
          "Svaret kommer i chatten og på e-mail.",
          "Fik du ikke bekræftelsesmailen? Nu kan du bede om den igen fra tilmeldingen eller når du logger ind.",
        ],
      },
      fr: {
        title: "Nouveau : chat d’aide dans l’app",
        items: [
          "Touchez le bouton d’aide dans le coin : choisissez le sujet de votre question et, pendant que vous écrivez, nous affichons la partie du manuel qui y répond.",
          "Si cela ne suffit pas, envoyez-la à l’équipe : nous répondons par ordre d’arrivée et vous voyez combien de personnes sont avant vous. Vous pouvez joindre des photos, PDF ou fichiers Excel.",
          "La réponse arrive dans le chat et par e-mail.",
          "Vous n’avez pas reçu l’e-mail de confirmation ? Vous pouvez maintenant le redemander depuis l’inscription ou à la connexion.",
        ],
      },
      pt: {
        title: "Novo: chat de ajuda dentro do app",
        items: [
          "Toque no botão de ajuda no canto: escolha o assunto da sua dúvida e, enquanto você escreve, mostramos a parte do manual que responde.",
          "Se não bastar, mande para a equipe: atendemos por ordem de chegada e você vê quantas pessoas há antes de você. Você pode anexar fotos, PDF ou Excel.",
          "A resposta chega no chat e por e-mail.",
          "Não recebeu o e-mail de confirmação? Agora você pode pedir de novo na tela de cadastro ou ao entrar.",
        ],
      },
      zh: {
        title: "新功能：应用内帮助聊天",
        items: [
          "点击角落的帮助按钮：选择问题的主题，你输入时，我们会显示手册中能解答它的部分。",
          "如果还不够，就发送给团队：我们按到达顺序回复，你能看到前面还有多少人。可以附加照片、PDF 或 Excel 文件。",
          "回复会出现在聊天中，也会发送到你的邮箱。",
          "没收到确认邮件？现在可以在注册页面或登录时重新发送。",
        ],
      },
    },
  },
  {
    version: "2026-10-26",
    tutorialHref: tourHref("mep"),
    content: {
      es: {
        title: "Nuevo: MEP (mise en place), envío de órdenes y precios por proveedor",
        items: [
          "MEP: elige un menú y ve todo lo que hay que producir, con las preparaciones base primero y después cada plato, ya calculado con sus porciones. Toca una receta para ver ingredientes, cantidades y procedimiento, y marca lo que va estando listo.",
          "La MEP se descarga o se manda como PDF: la primera página es la lista completa y después va una receta por página.",
          "Puedes agruparla por área de cocina (las clasificaciones de la Ficha Técnica: línea caliente, línea fría, pastelería…) e imprimir la hoja de cada sección para su equipo.",
          "Órdenes de compra: nuevo botón «Enviar» para mandarlas por WhatsApp o por correo (tú eliges a quién). El PDF se sigue descargando como siempre.",
          "Reportes → Proveedores: historial de precios de cada ingrediente, qué proveedor te lo vende más barato, cuánto podrías ahorrar y qué subió en los últimos 30 días.",
          "Reportes → Merma: cuánto te cuesta la merma que configuraste (global o personalizada), en qué ingredientes pierdes más y dónde conviene activarla.",
        ],
      },
      en: {
        title: "New: MEP (mise en place), sending orders and prices by supplier",
        items: [
          "MEP: pick a menu and see everything to prepare, with base preps first and then each dish, already scaled to its portions. Tap a recipe to see ingredients, quantities and method, and check things off as they’re done.",
          "Download or send the MEP as a PDF: the first page is the full list, followed by one recipe per page.",
          "You can group it by kitchen area (the Recipe Sheet classifications: hot line, cold line, pastry…) and print each station’s sheet for its team.",
          "Purchase orders: new “Send” button to share them by WhatsApp or email (you choose who). The PDF still downloads as always.",
          "Reports → Suppliers: price history for each ingredient, which supplier sells it cheapest, how much you could save and what went up in the last 30 days.",
          "Reports → Waste: what the waste you set (global or custom) costs you, where you lose the most and where it’s worth turning on.",
        ],
      },
      da: {
        title: "Nyt: MEP (mise en place), afsendelse af ordrer og priser pr. leverandør",
        items: [
          "MEP: vælg en menu og se alt, der skal laves, med grundtilberedningerne først og derefter hver ret, allerede beregnet efter portionerne. Tryk på en opskrift for at se ingredienser, mængder og fremgangsmåde, og sæt flueben, når noget er klar.",
          "Download eller send MEP’en som PDF: første side er hele listen, derefter én opskrift pr. side.",
          "Du kan gruppere den efter køkkenområde (opskriftskortets klassificeringer: varm linje, kold linje, konditori…) og udskrive hver stations ark til holdet.",
          "Indkøbsordrer: ny knap “Send” til at dele dem på WhatsApp eller e-mail (du vælger modtager). PDF’en kan stadig downloades som altid.",
          "Rapporter → Leverandører: prishistorik for hver ingrediens, hvilken leverandør der er billigst, hvor meget du kan spare, og hvad der steg de seneste 30 dage.",
          "Rapporter → Svind: hvad det svind, du har sat (globalt eller tilpasset), koster dig, hvor du mister mest, og hvor det er værd at slå til.",
        ],
      },
      fr: {
        title: "Nouveau : MEP (mise en place), envoi des commandes et prix par fournisseur",
        items: [
          "MEP : choisissez un menu et voyez tout ce qu’il faut produire, avec d’abord les préparations de base puis chaque plat, déjà calculé selon les portions. Touchez une recette pour voir ingrédients, quantités et procédé, et cochez ce qui est prêt.",
          "Téléchargez ou envoyez la MEP en PDF : la première page est la liste complète, puis une recette par page.",
          "Vous pouvez la regrouper par poste de cuisine (les classifications de la fiche technique : chaud, froid, pâtisserie…) et imprimer la feuille de chaque section pour son équipe.",
          "Commandes d’achat : nouveau bouton « Envoyer » pour les partager par WhatsApp ou e-mail (vous choisissez le destinataire). Le PDF se télécharge toujours comme avant.",
          "Rapports → Fournisseurs : historique des prix de chaque ingrédient, le fournisseur le moins cher, l’économie possible et ce qui a augmenté sur 30 jours.",
          "Rapports → Pertes : ce que vous coûtent les pertes configurées (globales ou personnalisées), où vous perdez le plus et où il vaut la peine de les activer.",
        ],
      },
      pt: {
        title: "Novo: MEP (mise en place), envio de pedidos e preços por fornecedor",
        items: [
          "MEP: escolha um cardápio e veja tudo o que é preciso produzir, com as preparações base primeiro e depois cada prato, já calculado com as porções. Toque numa receita para ver ingredientes, quantidades e modo de preparo, e marque o que já está pronto.",
          "Baixe ou envie o MEP em PDF: a primeira página é a lista completa e depois vem uma receita por página.",
          "Você pode agrupá-lo por área da cozinha (as classificações da Ficha Técnica: linha quente, linha fria, confeitaria…) e imprimir a folha de cada seção para a equipe.",
          "Pedidos de compra: novo botão “Enviar” para mandar por WhatsApp ou e-mail (você escolhe para quem). O PDF continua sendo baixado como sempre.",
          "Relatórios → Fornecedores: histórico de preços de cada ingrediente, qual fornecedor vende mais barato, quanto você poderia economizar e o que subiu nos últimos 30 dias.",
          "Relatórios → Perdas: quanto custa a perda que você configurou (global ou personalizada), onde você perde mais e onde vale a pena ativá-la.",
        ],
      },
      zh: {
        title: "新功能：备料清单（MEP）、发送订单和按供应商比价",
        items: [
          "备料清单：选择一个菜单，就能看到需要准备的全部内容——先是基础备料，然后是每道菜，用量已按份数算好。点击配方可查看食材、用量和步骤，完成后可以打勾。",
          "备料清单可以下载或以 PDF 发送：第一页是完整清单，之后每页一个配方。",
          "可以按厨房区域分组（技术配方表的分类：热厨、冷厨、甜点……），并为每个工位打印清单交给团队。",
          "采购订单：新增“发送”按钮，可通过 WhatsApp 或邮件发送（由你选择收件人）。PDF 仍可照常下载。",
          "报表 → 供应商：每种食材的价格历史、哪家供应商最便宜、可以节省多少，以及最近 30 天涨价的食材。",
          "报表 → 损耗：你设置的损耗（通用或自定义）带来的成本、损失最多的食材，以及建议启用损耗的地方。",
        ],
      },
    },
  },
  {
    version: "2026-10-23d",
    tutorialHref: tourHref("ordenes-compra"),
    content: {
      es: {
        title: "Órdenes de compra e inventario más confiables",
        items: [
          "Órdenes de compra: al editar una orden ya no se pierde el impuesto, y las notas y la fecha de entrega esperada ahora se guardan.",
          "Al marcar una orden como «Recibida», se suma al Inventario aunque hayas renombrado el ingrediente, y si algún producto no está en Inventario te decimos cuál.",
          "Inventario: un producto que agregas a mano con el nombre de un ingrediente queda conectado a ese ingrediente (stock teórico y órdenes sugeridas).",
          "Mis Recetas: ahora puedes ordenarlas por margen.",
          "PAX: las cantidades muy pequeñas (por ejemplo, unos miligramos de azafrán) ya no se redondean de más.",
        ],
      },
      en: {
        title: "More reliable purchase orders and inventory",
        items: [
          "Purchase orders: editing an order no longer drops its sales tax, and notes and the expected delivery date are now saved.",
          "When you mark an order as \"Received\", it's added to Inventory even if you renamed the ingredient, and if a product isn't in Inventory we tell you which.",
          "Inventory: a product you add manually with an ingredient's name is linked to that ingredient (theoretical stock and suggested orders).",
          "My Recipes: you can now sort them by margin.",
          "PAX: very small quantities (a few milligrams of saffron, for example) are no longer rounded up too much.",
        ],
      },
      da: {
        title: "Mere pålidelige indkøbsordrer og lager",
        items: [
          "Indkøbsordrer: når du redigerer en ordre, forsvinder momsen ikke længere, og noter og forventet leveringsdato gemmes nu.",
          "Når du markerer en ordre som »Modtaget«, lægges den på Lager, selv om du har omdøbt ingrediensen, og hvis en vare ikke findes på Lager, fortæller vi dig hvilken.",
          "Lager: en vare, du tilføjer manuelt med en ingrediens' navn, kobles til den ingrediens (teoretisk lager og foreslåede ordrer).",
          "Mine Opskrifter: du kan nu sortere dem efter margin.",
          "PAX: meget små mængder (fx nogle få milligram safran) rundes ikke længere for meget op.",
        ],
      },
      fr: {
        title: "Des bons de commande et un inventaire plus fiables",
        items: [
          "Bons de commande : modifier une commande ne fait plus perdre la taxe, et les notes et la date de livraison prévue sont maintenant enregistrées.",
          "Quand vous marquez une commande comme « Reçue », elle s'ajoute à l'Inventaire même si vous avez renommé l'ingrédient, et si un produit n'y est pas, nous vous indiquons lequel.",
          "Inventaire : un produit ajouté à la main avec le nom d'un ingrédient est relié à cet ingrédient (stock théorique et commandes suggérées).",
          "Mes Recettes : vous pouvez maintenant les trier par marge.",
          "PAX : les très petites quantités (quelques milligrammes de safran, par exemple) ne sont plus trop arrondies.",
        ],
      },
      pt: {
        title: "Ordens de compra e estoque mais confiáveis",
        items: [
          "Ordens de compra: ao editar uma ordem, o imposto não se perde mais, e as notas e a data de entrega prevista agora são salvas.",
          "Ao marcar uma ordem como «Recebido», ela é somada ao Estoque mesmo que você tenha renomeado o ingrediente, e se algum produto não estiver no Estoque, avisamos qual.",
          "Estoque: um produto que você adiciona à mão com o nome de um ingrediente fica ligado a esse ingrediente (estoque teórico e ordens sugeridas).",
          "Minhas Receitas: agora você pode ordená-las por margem.",
          "PAX: quantidades muito pequenas (alguns miligramas de açafrão, por exemplo) não são mais arredondadas demais.",
        ],
      },
      zh: {
        title: "采购订单和库存更可靠",
        items: [
          "采购订单：编辑订单时不再丢失税费，备注和预计交货日期现在也会保存。",
          "将订单标记为“已收货”后，即使你改过食材名称也会计入库存；如有商品不在库存中，我们会告诉你是哪些。",
          "库存：手动添加且名称与某个食材相同的商品，会与该食材关联（理论库存和建议订单）。",
          "我的配方：现在可以按毛利排序。",
          "人数调整器：极小的用量（例如几毫克藏红花）不再被过度取整。",
        ],
      },
    },
  },
  {
    version: "2026-10-23c",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: {
        title: "Modificador de PAX más preciso",
        items: [
          "Ficha Técnica: al escalar a más o menos personas, las cantidades en kilos o litros se redondean al gramo o mililitro (antes 0.01 kg de sal podía salir 0.1 kg) y ya no suben un escalón de más por un error de decimales.",
          "El costo y el precio que ves con el PAX activo son exactamente los que se guardan y salen en el PDF.",
          "«Restaurar receta original» trae los precios de hoy, y respeta los cambios de unidad de tus ingredientes.",
          "Órdenes de compra desde un menú: un plato con 0 porciones ya no se compra.",
        ],
      },
      en: {
        title: "More accurate PAX modifier",
        items: [
          "Recipe Sheet: when scaling to more or fewer people, quantities in kilos or liters are rounded to the gram or milliliter (0.01 kg of salt used to become 0.1 kg) and no longer go one step too high because of a decimal error.",
          "The cost and price you see with PAX active are exactly the ones saved and printed in the PDF.",
          "\"Restore original recipe\" brings today's prices and respects unit changes in your ingredients.",
          "Purchase orders from a menu: a dish with 0 servings is no longer ordered.",
        ],
      },
      da: {
        title: "Mere præcis PAX-modifikator",
        items: [
          "Opskriftsark: når du skalerer til flere eller færre personer, rundes mængder i kilo eller liter til nærmeste gram eller milliliter (før kunne 0.01 kg salt blive til 0.1 kg), og de stiger ikke længere et trin for meget på grund af en decimalfejl.",
          "Omkostningen og prisen, du ser med PAX aktiv, er præcis dem, der gemmes og vises i PDF'en.",
          "»Gendan original opskrift« henter dagens priser og tager højde for enhedsændringer på dine ingredienser.",
          "Indkøbsordrer fra en menu: en ret med 0 portioner bestilles ikke længere.",
        ],
      },
      fr: {
        title: "Modificateur de PAX plus précis",
        items: [
          "Fiche technique : en ajustant à plus ou moins de personnes, les quantités en kilos ou en litres sont arrondies au gramme ou au millilitre (avant, 0.01 kg de sel pouvait devenir 0.1 kg) et ne montent plus d'un cran de trop à cause d'une erreur de décimales.",
          "Le coût et le prix affichés avec le PAX actif sont exactement ceux qui sont enregistrés et imprimés dans le PDF.",
          "« Restaurer la recette originale » reprend les prix du jour et respecte les changements d'unité de vos ingrédients.",
          "Bons de commande depuis un menu : un plat à 0 portion n'est plus commandé.",
        ],
      },
      pt: {
        title: "Modificador de PAX mais preciso",
        items: [
          "Ficha técnica: ao ajustar para mais ou menos pessoas, as quantidades em quilos ou litros são arredondadas ao grama ou mililitro (antes, 0.01 kg de sal podia virar 0.1 kg) e não sobem mais um degrau a mais por erro de decimais.",
          "O custo e o preço que você vê com o PAX ativo são exatamente os que são salvos e saem no PDF.",
          "«Restaurar receita original» traz os preços de hoje e respeita as mudanças de unidade dos seus ingredientes.",
          "Ordens de compra a partir de um cardápio: um prato com 0 porções não é mais comprado.",
        ],
      },
      zh: {
        title: "人数调整器更精确",
        items: [
          "技术配方表：按人数放大或缩小时，以公斤或升计的用量会精确到克或毫升（以前 0.01 kg 的盐可能变成 0.1 kg），也不会再因小数误差多进一位。",
          "人数调整器启用时看到的成本和价格，与保存后及 PDF 中的完全一致。",
          "“恢复原始配方”会使用当前价格，并考虑食材单位的更改。",
          "从菜单生成采购订单：份数为 0 的菜品不再采购。",
        ],
      },
    },
  },
  {
    version: "2026-10-23b",
    tutorialHref: tourHref("estadisticas"),
    content: {
      es: {
        title: "Textos más claros en todos los idiomas",
        items: [
          "Reportes y Dashboard: el margen promedio y el costo % ahora se miden igual que en la Ficha Técnica, sin el ISV incluido en tus precios y descontando la comisión.",
          "Revisamos la ortografía y la gramática de toda la app, los correos y el manual en los 6 idiomas, y unificamos los nombres: cada cosa se llama igual en todas las pantallas.",
          "Los mensajes de error ahora te dicen qué hacer para resolverlo.",
        ],
      },
      en: {
        title: "Clearer wording in every language",
        items: [
          "Reports and Dashboard: average margin and cost % are now measured the same way as on the Recipe Sheet, without the sales tax included in your prices and after commission.",
          "We reviewed spelling and grammar across the app, emails and manual in all 6 languages, and unified names so each thing is called the same on every screen.",
          "Error messages now tell you what to do to fix the problem.",
        ],
      },
      da: {
        title: "Klarere tekster på alle sprog",
        items: [
          "Rapporter og Dashboard: gennemsnitlig avance og omkostnings-% måles nu som i opskriftsarket, uden momsen i dine priser og efter kommission.",
          "Vi har gennemgået stavning og grammatik i hele appen, e-mails og manualen på alle 6 sprog og ensrettet navnene, så hver ting hedder det samme på alle skærme.",
          "Fejlbeskeder fortæller dig nu, hvad du skal gøre for at løse problemet.",
        ],
      },
      fr: {
        title: "Des textes plus clairs dans toutes les langues",
        items: [
          "Rapports et Dashboard : la marge moyenne et le coût % se mesurent désormais comme dans la fiche technique, hors taxe incluse dans vos prix et après commission.",
          "Nous avons revu l'orthographe et la grammaire de toute l'application, des e-mails et du manuel dans les 6 langues, et unifié les noms : chaque élément porte le même nom sur tous les écrans.",
          "Les messages d'erreur vous indiquent maintenant quoi faire pour résoudre le problème.",
        ],
      },
      pt: {
        title: "Textos mais claros em todos os idiomas",
        items: [
          "Relatórios e Dashboard: a margem média e o custo % agora são medidos como na ficha técnica, sem o imposto incluído nos seus preços e descontando a comissão.",
          "Revisamos a ortografia e a gramática de todo o app, dos e-mails e do manual nos 6 idiomas, e unificamos os nomes: cada coisa tem o mesmo nome em todas as telas.",
          "As mensagens de erro agora dizem o que fazer para resolver o problema.",
        ],
      },
      zh: {
        title: "所有语言的文字更清晰",
        items: [
          "报表和仪表盘：平均利润率和成本率现在与技术配方表的计算方式一致，不含价格中包含的税费，并扣除佣金。",
          "我们检查了应用、邮件和使用手册在 6 种语言中的拼写和语法，并统一了名称：同一功能在所有页面上名称一致。",
          "错误提示现在会告诉你如何解决问题。",
        ],
      },
    },
  },
  {
    version: "2026-10-23",
    tutorialHref: tourHref("estadisticas"),
    content: {
      es: {
        title: "Cálculos revisados y más precisos",
        items: [
          "Reportes → Finanzas: el food cost, el Prime Cost y el estado de resultados ahora se miden sobre las ventas netas, sin el ISV incluido en tus precios (igual que en la Ficha Técnica). Si tus porcentajes cambiaron, es por esto: antes el impuesto se contaba como venta.",
          "Menu Engineering usa el método estándar de la industria (Kasavana y Smith): un plato muy vendido pero con poco margen por plato ahora aparece como «Vaca lechera», no como «Estrella».",
          "Órdenes de compra: la merma ya no se cobra dos veces en el costo ni pide envases de más, y los precios por gramo o mililitro mantienen sus decimales.",
          "Ingredientes: cambiar de métrico a imperial (o la unidad de un ingrediente) convierte también tus recetas e inventario, sin cambiar ningún costo. Un rubro en 0 % se respeta, y las fechas de hoy usan tu hora local.",
        ],
      },
      en: {
        title: "Reviewed, more accurate calculations",
        items: [
          "Reports → Finance: food cost, Prime Cost and the income statement are now measured on net sales, without the sales tax included in your prices (same as the recipe sheet). If your percentages changed, this is why: tax used to be counted as sales.",
          "Menu Engineering uses the industry-standard method (Kasavana and Smith): a dish that sells a lot but earns little per plate now shows as a \"Cash Cow\", not a \"Star\".",
          "Purchase orders: waste is no longer charged twice in the cost or ordering extra packages, and prices per gram or milliliter keep their decimals.",
          "Ingredients: switching between metric and imperial (or an ingredient's unit) also converts your recipes and inventory, without changing any cost. A 0% cost line is respected, and today's dates use your local time.",
        ],
      },
      da: {
        title: "Gennemgåede og mere præcise beregninger",
        items: [
          "Rapporter → Økonomi: food cost, Prime Cost og resultatopgørelsen måles nu på nettosalget, uden den moms der er inkluderet i dine priser (som i opskriftskortet). Har dine procenter ændret sig, er det derfor: momsen blev tidligere talt med som salg.",
          "Menu Engineering bruger branchens standardmetode (Kasavana og Smith): en ret, der sælger meget men tjener lidt pr. ret, vises nu som «Malkeko», ikke som «Stjerne».",
          "Indkøbsordrer: svind tælles ikke længere to gange i omkostningen eller bestiller ekstra emballager, og priser pr. gram eller milliliter beholder deres decimaler.",
          "Ingredienser: skift mellem metrisk og imperial (eller en ingrediens' enhed) konverterer også dine opskrifter og dit lager uden at ændre nogen omkostning. En post på 0 % respekteres, og dagens dato bruger din lokale tid.",
        ],
      },
      fr: {
        title: "Calculs révisés et plus précis",
        items: [
          "Rapports → Finances : le food cost, le Prime Cost et le compte de résultat se mesurent désormais sur les ventes nettes, sans la taxe incluse dans vos prix (comme dans la fiche technique). Si vos pourcentages ont changé, c'est pour cela : la taxe était comptée comme vente.",
          "Le Menu Engineering utilise la méthode standard du secteur (Kasavana et Smith) : un plat très vendu mais peu rentable par assiette apparaît maintenant comme « Vache à lait », et non comme « Étoile ».",
          "Bons de commande : la perte n'est plus comptée deux fois dans le coût ni ne fait commander d'emballages en trop, et les prix au gramme ou au millilitre gardent leurs décimales.",
          "Ingrédients : passer du métrique à l'impérial (ou changer l'unité d'un ingrédient) convertit aussi vos recettes et votre inventaire, sans changer aucun coût. Un poste à 0 % est respecté, et la date du jour utilise votre heure locale.",
        ],
      },
      pt: {
        title: "Cálculos revisados e mais precisos",
        items: [
          "Relatórios → Finanças: o food cost, o Prime Cost e o DRE agora são medidos sobre as vendas líquidas, sem o imposto incluído nos seus preços (como na ficha técnica). Se seus percentuais mudaram, é por isso: antes o imposto era contado como venda.",
          "O Menu Engineering usa o método padrão do setor (Kasavana e Smith): um prato que vende muito mas rende pouco por prato agora aparece como «Vaca leiteira», não como «Estrela».",
          "Ordens de compra: a perda não é mais cobrada duas vezes no custo nem pede embalagens a mais, e os preços por grama ou mililitro mantêm seus decimais.",
          "Ingredientes: trocar entre métrico e imperial (ou a unidade de um ingrediente) também converte suas receitas e seu estoque, sem mudar nenhum custo. Uma rubrica em 0 % é respeitada, e a data de hoje usa seu horário local.",
        ],
      },
      zh: {
        title: "计算已复核，更加精确",
        items: [
          "报表 → 财务：食材成本率、Prime Cost 和损益表现在按净销售额计算，不含价格中包含的税费（与配方卡一致）。如果你的百分比有变化，原因就在这里：以前税费被算作销售额。",
          "菜单工程采用行业标准方法（Kasavana 与 Smith）：销量高但单份利润低的菜品现在显示为「摇钱树」，而不是「明星」。",
          "采购单：损耗不再在成本中重复计算，也不会多订包装；按克或毫升计的价格会保留小数。",
          "食材：在公制与英制之间切换（或更改食材单位）时，会同时换算你的配方和库存，任何成本都不会改变。0% 的费用项会被保留，今天的日期使用你的本地时间。",
        ],
      },
    },
  },
  {
    version: "2026-10-22d",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: {
        title: "Te confirmamos cada cobro",
        items: [
          "Cada vez que Stripe cobra tu plan, te llega un correo «Pago confirmado» con el monto, la fecha, tu siguiente cobro y la factura, y lo ves también al entrar a la app.",
          "Si un cobro no se puede hacer, te avisamos que no se te cobró nada y te dejamos actualizar tu tarjeta con un toque, antes de perder tu plan.",
          "En Mi Plan, la tarjeta «Tu plan» muestra tus últimos cobros, pagados o fallidos.",
        ],
      },
      en: {
        title: "We confirm every charge",
        items: [
          "Every time Stripe charges your plan, you get a \"Payment confirmed\" email with the amount, date, your next charge and the invoice, and you also see it when you open the app.",
          "If a charge can't be made, we let you know nothing was charged and let you update your card with one tap, before you lose your plan.",
          "In My Plan, the \"Your plan\" card shows your recent charges, paid or failed.",
        ],
      },
      da: {
        title: "Vi bekræfter hver opkrævning",
        items: [
          "Hver gang Stripe opkræver din plan, får du en e-mail \"Betaling bekræftet\" med beløb, dato, din næste opkrævning og fakturaen, og du ser det også, når du åbner appen.",
          "Kan en opkrævning ikke gennemføres, fortæller vi dig, at intet er opkrævet, og lader dig opdatere dit kort med ét tryk, før du mister din plan.",
          "I Min plan viser kortet \"Din plan\" dine seneste opkrævninger, betalte eller mislykkede.",
        ],
      },
      fr: {
        title: "Nous confirmons chaque prélèvement",
        items: [
          "Chaque fois que Stripe prélève votre forfait, vous recevez un e-mail « Paiement confirmé » avec le montant, la date, votre prochain prélèvement et la facture, et vous le voyez aussi en ouvrant l'application.",
          "Si un prélèvement échoue, nous vous indiquons que rien n'a été prélevé et vous permettons de mettre à jour votre carte en un geste, avant de perdre votre forfait.",
          "Dans Mon forfait, la carte « Votre forfait » affiche vos derniers prélèvements, payés ou échoués.",
        ],
      },
      pt: {
        title: "Confirmamos cada cobrança",
        items: [
          "Sempre que a Stripe cobra seu plano, você recebe um e-mail \"Pagamento confirmado\" com o valor, a data, sua próxima cobrança e a fatura, e também vê isso ao abrir o app.",
          "Se uma cobrança não puder ser feita, avisamos que nada foi cobrado e deixamos você atualizar o cartão com um toque, antes de perder seu plano.",
          "Em Meu plano, o cartão \"Seu plano\" mostra suas últimas cobranças, pagas ou com falha.",
        ],
      },
      zh: {
        title: "每一笔扣费我们都会确认",
        items: [
          "每次 Stripe 为你的套餐扣费，你都会收到「付款成功」邮件，包含金额、日期、下次扣费和发票；打开应用时也会看到。",
          "如果扣费失败，我们会告诉你没有收取任何费用，并让你一键更新银行卡，避免失去套餐。",
          "在「我的套餐」中，「你的套餐」卡片会显示最近的扣费记录，包括成功和失败。",
        ],
      },
    },
  },
  {
    version: "2026-10-22c",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: {
        title: "Ahora ganas Chef Ejecutivo, y tu cuenta en Mi Plan",
        items: [
          "«Regala un mes, gana un mes» mejora: tu colega recibe 30 días de Chef Ejecutivo, el plan más completo, y tú también ganas Chef Ejecutivo cuando empieza. Si ya tienes un plan con fecha (como las cocinas fundadoras), los 30 días se suman al final.",
          "En Mi Plan, al final, la nueva sección «Tu cuenta»: cancela tu suscripción (sigues con tu plan hasta el fin del período pagado), borra todo tu contenido o elimina tu cuenta.",
        ],
      },
      en: {
        title: "You now earn Chef Ejecutivo, and your account is in My Plan",
        items: [
          "\"Give a month, get a month\" gets better: your colleague gets 30 days of Chef Ejecutivo, the most complete plan, and you also earn Chef Ejecutivo when they get started. If you already have a plan with an end date (like founding kitchens), the 30 days are added at the end.",
          "At the bottom of My Plan, the new \"Your account\" section: cancel your subscription (you keep your plan until the end of the paid period), delete all your content or delete your account.",
        ],
      },
      da: {
        title: "Nu får du Chef Ejecutivo, og din konto ligger i Min plan",
        items: [
          "\"Giv en måned, få en måned\" bliver bedre: din kollega får 30 dage med Chef Ejecutivo, den mest komplette plan, og du får også Chef Ejecutivo, når de kommer i gang. Har du allerede en plan med slutdato (som stiftende køkkener), lægges de 30 dage til i slutningen.",
          "Nederst i Min plan finder du den nye sektion \"Din konto\": opsig dit abonnement (du beholder din plan til udgangen af den betalte periode), slet alt dit indhold eller slet din konto.",
        ],
      },
      fr: {
        title: "Vous gagnez désormais Chef Ejecutivo, et votre compte est dans Mon forfait",
        items: [
          "« Offrez un mois, gagnez un mois » s'améliore : votre collègue reçoit 30 jours de Chef Ejecutivo, le forfait le plus complet, et vous gagnez aussi Chef Ejecutivo quand il démarre. Si vous avez déjà un forfait avec une date de fin (comme les cuisines fondatrices), les 30 jours s'ajoutent à la fin.",
          "En bas de Mon forfait, la nouvelle section « Votre compte » : résiliez votre abonnement (vous gardez votre forfait jusqu'à la fin de la période payée), effacez tout votre contenu ou supprimez votre compte.",
        ],
      },
      pt: {
        title: "Agora você ganha Chef Ejecutivo, e sua conta está em Meu plano",
        items: [
          "\"Dê um mês, ganhe um mês\" fica melhor: seu colega recebe 30 dias de Chef Ejecutivo, o plano mais completo, e você também ganha Chef Ejecutivo quando ele começa. Se você já tem um plano com data (como as cozinhas fundadoras), os 30 dias se somam ao final.",
          "No fim de Meu plano, a nova seção \"Sua conta\": cancele sua assinatura (você continua com seu plano até o fim do período pago), apague todo o seu conteúdo ou exclua sua conta.",
        ],
      },
      zh: {
        title: "现在奖励升级为 Chef Ejecutivo，账户管理也在「我的套餐」",
        items: [
          "「送一个月，得一个月」升级：你的同行获得 30 天功能最全的 Chef Ejecutivo，对方开始使用时你也获得 Chef Ejecutivo。如果你已有带到期日的套餐（例如创始厨房），这 30 天会加在到期日之后。",
          "「我的套餐」底部新增「你的账户」：取消订阅（套餐保持到已付费周期结束）、清空所有内容或删除账户。",
        ],
      },
    },
  },
  {
    version: "2026-10-22b",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: {
        title: "Tu plan, tus cobros e invitar, todo en Mi Plan",
        items: [
          "Mi Plan reúne todo en una sola página: la tarjeta «Tu plan» (cuándo vence tu plan, tu siguiente cobro y desde y hasta cuándo corren los meses que ganaste invitando), «Regala un mes, gana un mes» y cambiar de plan.",
          "El atajo «Invita» del menú lateral te lleva directo a esa sección.",
          "Actualizamos los Términos de Uso (sección 4.7, programa de referidos) y la Política de Privacidad (qué ve quien te invitó).",
        ],
      },
      en: {
        title: "Your plan, your charges and inviting, all in My Plan",
        items: [
          "My Plan brings everything together on one page: the \"Your plan\" card (when your plan ends, your next charge, and from when to when the months you earned by inviting run), \"Give a month, get a month\" and changing plans.",
          "The \"Invite\" shortcut in the side menu takes you straight to that section.",
          "We updated the Terms of Use (section 4.7, referral program) and the Privacy Policy (what the person who invited you can see).",
        ],
      },
      da: {
        title: "Din plan, dine opkrævninger og invitationer, alt i Min plan",
        items: [
          "Min plan samler alt på én side: kortet \"Din plan\" (hvornår din plan udløber, din næste opkrævning, og fra hvornår til hvornår de måneder, du har optjent ved at invitere, løber), \"Giv en måned, få en måned\" og skift af plan.",
          "Genvejen \"Inviter\" i sidemenuen fører dig direkte til den sektion.",
          "Vi har opdateret Brugsvilkårene (afsnit 4.7, henvisningsprogram) og Privatlivspolitikken (hvad den, der inviterede dig, kan se).",
        ],
      },
      fr: {
        title: "Votre forfait, vos prélèvements et vos invitations, tout dans Mon forfait",
        items: [
          "Mon forfait réunit tout sur une seule page : la carte « Votre forfait » (fin de votre forfait, prochain prélèvement et période des mois gagnés en invitant), « Offrez un mois, gagnez un mois » et le changement de forfait.",
          "Le raccourci « Inviter » du menu latéral vous amène directement à cette section.",
          "Nous avons mis à jour les Conditions d'utilisation (section 4.7, programme de parrainage) et la Politique de confidentialité (ce que voit la personne qui vous a invité).",
        ],
      },
      pt: {
        title: "Seu plano, suas cobranças e convites, tudo em Meu plano",
        items: [
          "Meu plano reúne tudo em uma só página: o cartão \"Seu plano\" (quando seu plano vence, sua próxima cobrança e de quando até quando correm os meses que você ganhou convidando), \"Dê um mês, ganhe um mês\" e mudar de plano.",
          "O atalho \"Convidar\" do menu lateral leva você direto para essa seção.",
          "Atualizamos os Termos de Uso (seção 4.7, programa de indicação) e a Política de Privacidade (o que vê quem convidou você).",
        ],
      },
      zh: {
        title: "套餐、扣费和邀请，全部在「我的套餐」",
        items: [
          "「我的套餐」把所有内容整合在一个页面：「你的套餐」卡片（套餐何时到期、下次扣费，以及通过邀请赚到的月份的起止日期）、「送一个月，得一个月」和更换套餐。",
          "侧边菜单中的「邀请」快捷入口会直接带你到该部分。",
          "我们更新了《使用条款》（第 4.7 条，推荐计划）和《隐私政策》（邀请你的人能看到什么）。",
        ],
      },
    },
  },
  {
    version: "2026-10-22",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: {
        title: "Regala un mes, gana un mes",
        items: [
          "Nuevo: «Invita» en el menú lateral. Comparte tu enlace con otro chef o cocina: recibe 30 días de Chef Ejecutivo gratis, sin tarjeta y sin compromiso. Al terminar vuelve a Foodie sola si no quiere seguir.",
          "Tú ganas un mes cuando tu invitado empieza de verdad (guarda una receta con costo o elige un plan) dentro de sus primeros 30 días. Hasta 12 meses al año.",
          "Si eres cocina fundadora, no pierdes nada: cada mes que ganes se suma al final de tu Chef Ejecutivo. Si pagas, se descuenta de tu próxima factura.",
          "Toca el «?» en Invita para ver todas las reglas.",
        ],
      },
      en: {
        title: "Give a month, get a month",
        items: [
          "New: \"Invite\" in the side menu. Share your link with another chef or kitchen: they get 30 days of Chef Ejecutivo free, no card, no commitment. When it ends they go back to Foodie on their own if they don't want to continue.",
          "You earn a month when your guest really gets started (saves a recipe with cost or picks a plan) within their first 30 days. Up to 12 months a year.",
          "If you're a founding kitchen, you lose nothing: every month you earn is added to the end of your Chef Ejecutivo. If you pay, it comes off your next invoice.",
          "Tap the \"?\" in Invite to see all the rules.",
        ],
      },
      da: {
        title: "Giv en måned, få en måned",
        items: [
          "Nyt: \"Inviter\" i sidemenuen. Del dit link med en anden kok eller et køkken: de får 30 dage med Chef Ejecutivo gratis, uden kort og uden binding. Når perioden slutter, går de selv tilbage til Foodie, hvis de ikke vil fortsætte.",
          "Du får en måned, når din gæst kommer rigtigt i gang (gemmer en opskrift med kostpris eller vælger en plan) inden for de første 30 dage. Op til 12 måneder om året.",
          "Er du et stiftende køkken, mister du intet: hver måned, du optjener, lægges til i slutningen af din Chef Ejecutivo. Betaler du, trækkes den fra din næste faktura.",
          "Tryk på \"?\" i Inviter for at se alle reglerne.",
        ],
      },
      fr: {
        title: "Offrez un mois, gagnez un mois",
        items: [
          "Nouveau : « Inviter » dans le menu latéral. Partagez votre lien avec un autre chef ou une autre cuisine : il reçoit 30 jours de Chef Ejecutivo gratuits, sans carte et sans engagement. À la fin, il repasse tout seul à Foodie s'il ne veut pas continuer.",
          "Vous gagnez un mois quand votre invité démarre vraiment (enregistre une recette avec coût ou choisit un forfait) dans ses 30 premiers jours. Jusqu'à 12 mois par an.",
          "Si vous êtes une cuisine fondatrice, vous ne perdez rien : chaque mois gagné s'ajoute à la fin de votre Chef Ejecutivo. Si vous payez, il est déduit de votre prochaine facture.",
          "Touchez le « ? » dans Inviter pour voir toutes les règles.",
        ],
      },
      pt: {
        title: "Dê um mês, ganhe um mês",
        items: [
          "Novo: \"Convidar\" no menu lateral. Compartilhe seu link com outro chef ou cozinha: a pessoa recebe 30 dias de Chef Ejecutivo grátis, sem cartão e sem compromisso. Ao terminar, volta sozinha para o Foodie se não quiser continuar.",
          "Você ganha um mês quando seu convidado começa de verdade (salva uma receita com custo ou escolhe um plano) nos primeiros 30 dias. Até 12 meses por ano.",
          "Se você é uma cozinha fundadora, não perde nada: cada mês que ganhar se soma ao final do seu Chef Ejecutivo. Se você paga, é descontado da próxima fatura.",
          "Toque no \"?\" em Convidar para ver todas as regras.",
        ],
      },
      zh: {
        title: "送一个月，得一个月",
        items: [
          "新功能：侧边菜单中的「邀请」。把你的链接分享给其他厨师或厨房：对方免费获得 30 天 Chef Ejecutivo，无需银行卡、没有任何承诺。结束后如果不想继续，会自动回到 Foodie。",
          "当你邀请的人在前 30 天内真正开始使用（保存一份带成本的配方或选择一个套餐）时，你获得一个月。每年最多 12 个月。",
          "如果你是创始厨房，你不会损失任何东西：每赚到一个月，都会加在你的 Chef Ejecutivo 之后。如果你是付费用户，会从下一张账单中扣除。",
          "点击「邀请」页面中的「？」查看全部规则。",
        ],
      },
    },
  },
  {
    version: "2026-10-20b",
    tutorialHref: tourHref("ingredientes"),
    content: {
      es: {
        title: "Nunca pierdas lo que estabas haciendo",
        items: [
          "Si cierras o te sales sin guardar un ingrediente nuevo, un registro de inventario, un menú o una orden de compra, lo recuperas al volver: 24 horas para ingredientes, 3 días para inventario y órdenes, 7 días para menús.",
          "Todas las fechas de la app, los PDF y los correos se muestran como día/mes/año, en cualquier idioma. Los campos de fecha también: escribe dd/mm/aaaa o elige en el calendario.",
        ],
      },
      en: {
        title: "Never lose what you were working on",
        items: [
          "If you close or leave without saving a new ingredient, an inventory count, a menu or a purchase order, you'll get it back when you return: 24 hours for ingredients, 3 days for inventory and orders, 7 days for menus.",
          "Every date in the app, PDFs and emails now shows as day/month/year, in any language. Date fields too: type dd/mm/yyyy or pick from the calendar.",
        ],
      },
      da: {
        title: "Mist aldrig det, du var i gang med",
        items: [
          "Lukker eller forlader du en ny ingrediens, en lageroptælling, en menu eller en indkøbsordre uden at gemme, får du det tilbage, når du vender tilbage: 24 timer for ingredienser, 3 dage for lager og ordrer, 7 dage for menuer.",
          "Alle datoer i appen, PDF'erne og e-mails vises som dag/måned/år på alle sprog. Datofelter også: skriv dd/mm/åååå eller vælg i kalenderen.",
        ],
      },
      fr: {
        title: "Ne perdez plus jamais ce que vous faisiez",
        items: [
          "Si vous fermez ou partez sans enregistrer un nouvel ingrédient, un inventaire, un menu ou un bon de commande, vous le retrouvez à votre retour : 24 heures pour les ingrédients, 3 jours pour l'inventaire et les commandes, 7 jours pour les menus.",
          "Toutes les dates de l'application, des PDF et des e-mails s'affichent en jour/mois/année, dans toutes les langues. Les champs de date aussi : tapez jj/mm/aaaa ou choisissez dans le calendrier.",
        ],
      },
      pt: {
        title: "Nunca perca o que estava fazendo",
        items: [
          "Se fechar ou sair sem salvar um ingrediente novo, uma contagem de estoque, um cardápio ou uma ordem de compra, você recupera ao voltar: 24 horas para ingredientes, 3 dias para estoque e ordens, 7 dias para cardápios.",
          "Todas as datas do app, dos PDFs e dos e-mails aparecem como dia/mês/ano, em qualquer idioma. Os campos de data também: digite dd/mm/aaaa ou escolha no calendário.",
        ],
      },
      zh: {
        title: "再也不会丢失正在做的内容",
        items: [
          "如果未保存就关闭或离开新食材、库存盘点、菜单或采购单，回来时可以恢复：食材 24 小时，库存和采购单 3 天，菜单 7 天。",
          "应用、PDF 和邮件中的所有日期现在都以 日/月/年 显示，任何语言都一样。日期输入框也是：输入 日/月/年 或在日历中选择。",
        ],
      },
    },
  },
  {
    version: "2026-10-20",
    tutorialHref: tourHref("mi-plan"),
    content: {
      es: {
        title: "Tu plan, sin sorpresas",
        items: [
          "Si tu plan tiene fecha de vencimiento, el menú lateral te muestra cuántos días quedan, en gris, ámbar o rojo según se acerca la fecha.",
          "Tres días antes y el mismo día te avisamos en la app, con lo que perderías y el plan con el que quieres seguir.",
          "Puedes programar el pago para el día que vence tu plan. Tu plan solo cambia cuando Stripe confirma el cobro.",
          "Al crear tu cuenta ves todo lo que incluye cada plan antes de elegir; Foodie viene elegido por defecto.",
        ],
      },
      en: {
        title: "Your plan, no surprises",
        items: [
          "If your plan has an end date, the sidebar shows how many days are left, in gray, amber or red as the date gets closer.",
          "Three days before and on the day itself we remind you in the app, with what you'd lose and the plan you want to keep.",
          "You can schedule the payment for the day your plan ends. Your plan only changes once Stripe confirms the charge.",
          "When you create your account you see everything each plan includes before choosing; Foodie is selected by default.",
        ],
      },
      da: {
        title: "Din plan uden overraskelser",
        items: [
          "Hvis din plan har en udløbsdato, viser menuen, hvor mange dage der er tilbage, i gråt, ravgult eller rødt, efterhånden som datoen nærmer sig.",
          "Tre dage før og på selve dagen minder vi dig om det i appen, med hvad du ville miste, og den plan du vil fortsætte med.",
          "Du kan planlægge betalingen til den dag, din plan udløber. Din plan skifter kun, når Stripe bekræfter betalingen.",
          "Når du opretter din konto, ser du alt, hvad hver plan indeholder, før du vælger; Foodie er valgt som standard.",
        ],
      },
      fr: {
        title: "Votre formule, sans surprise",
        items: [
          "Si votre formule a une date d'expiration, le menu latéral affiche les jours restants, en gris, ambre ou rouge à mesure que la date approche.",
          "Trois jours avant et le jour même, nous vous le rappelons dans l'application, avec ce que vous perdriez et la formule à garder.",
          "Vous pouvez programmer le paiement pour le jour où votre formule expire. Votre formule ne change qu'une fois le prélèvement confirmé par Stripe.",
          "En créant votre compte, vous voyez tout ce que comprend chaque formule avant de choisir ; Foodie est sélectionnée par défaut.",
        ],
      },
      pt: {
        title: "Seu plano, sem surpresas",
        items: [
          "Se o seu plano tem data de vencimento, o menu lateral mostra quantos dias faltam, em cinza, âmbar ou vermelho conforme a data se aproxima.",
          "Três dias antes e no próprio dia avisamos você no app, com o que você perderia e o plano com o qual quer continuar.",
          "Você pode programar o pagamento para o dia em que seu plano vence. Seu plano só muda quando a Stripe confirma a cobrança.",
          "Ao criar sua conta, você vê tudo o que cada plano inclui antes de escolher; o Foodie vem escolhido por padrão.",
        ],
      },
      zh: {
        title: "你的套餐，不再有意外",
        items: [
          "如果你的套餐有到期日，侧边菜单会显示剩余天数，随着日期临近显示为灰色、琥珀色或红色。",
          "到期前三天和当天，我们会在应用中提醒你，并列出你将失去的功能和你想继续使用的套餐。",
          "你可以把付款预约在套餐到期当天。只有在 Stripe 确认扣款后，套餐才会更改。",
          "创建账户时，你可以先看到每个套餐包含的全部内容再选择；默认选中 Foodie。",
        ],
      },
    },
  },
  {
    version: "2026-10-17",
    tutorialHref: tourHref("ficha-tecnica"),
    content: {
      es: {
        title: "Subrecetas: costos al día en toda la cadena",
        items: [
          "Si sube un ingrediente, ahora también se recalculan los platos que lo usan a través de una subreceta (por ejemplo, los que llevan la salsa y no el tomate suelto), en cualquier nivel. Sus precios siguen la regla de siempre: solo suben.",
          "Si una subreceta tiene un precio de venta que escribiste a mano y su costo sube, la app te pregunta si también quieres subir ese precio: todas, una por una o ninguna, y puedes recordar tu elección.",
          "En la Ficha Técnica de cada subreceta eliges qué hacer con su precio cuando sube el costo: preguntarme, actualizar siempre o no actualizar nunca. Ahí también desmarcas una elección que recordaste.",
          "Guardar una subreceta recalcula al instante las recetas que la usan.",
        ],
      },
      en: {
        title: "Sub-recipes: costs up to date across the whole chain",
        items: [
          "When an ingredient goes up, the dishes that use it through a sub-recipe (for example, the ones with the sauce instead of loose tomato) are now recalculated too, at any level. Their prices follow the usual rule: they only go up.",
          "If a sub-recipe has a sale price you wrote by hand and its cost goes up, the app asks whether you also want to raise that price: all, one by one or none, and you can remember your choice.",
          "In each sub-recipe's Recipe Sheet you choose what happens to its price when the cost goes up: ask me, always update or never update. That's also where you uncheck a remembered choice.",
          "Saving a sub-recipe instantly recalculates the recipes that use it.",
        ],
      },
      da: {
        title: "Underopskrifter: opdaterede omkostninger i hele kæden",
        items: [
          "Når en ingrediens bliver dyrere, genberegnes nu også de retter, der bruger den via en underopskrift (fx dem med saucen i stedet for løse tomater), på alle niveauer. Deres priser følger den sædvanlige regel: de stiger kun.",
          "Hvis en underopskrift har en salgspris, du har skrevet i hånden, og dens omkostning stiger, spørger appen, om du også vil hæve prisen: alle, én ad gangen eller ingen, og du kan huske dit valg.",
          "I hver underopskrifts tekniske ark vælger du, hvad der sker med prisen, når omkostningen stiger: spørg mig, opdater altid eller opdater aldrig. Her fjerner du også et husket valg.",
          "Når du gemmer en underopskrift, genberegnes de opskrifter, der bruger den, med det samme.",
        ],
      },
      fr: {
        title: "Sous-recettes : des coûts à jour dans toute la chaîne",
        items: [
          "Quand un ingrédient augmente, les plats qui l'utilisent via une sous-recette (par exemple ceux avec la sauce plutôt que la tomate seule) sont maintenant recalculés aussi, à tous les niveaux. Leurs prix suivent la règle habituelle : ils ne font que monter.",
          "Si une sous-recette a un prix de vente saisi à la main et que son coût augmente, l'application vous demande si vous voulez aussi monter ce prix : toutes, une par une ou aucune, et vous pouvez mémoriser votre choix.",
          "Dans la fiche technique de chaque sous-recette, vous choisissez ce qui arrive à son prix quand le coût augmente : me demander, toujours mettre à jour ou ne jamais mettre à jour. C'est aussi là que vous décochez un choix mémorisé.",
          "Enregistrer une sous-recette recalcule immédiatement les recettes qui l'utilisent.",
        ],
      },
      pt: {
        title: "Sub-receitas: custos em dia em toda a cadeia",
        items: [
          "Quando um ingrediente sobe, agora também são recalculados os pratos que o usam através de uma sub-receita (por exemplo, os que levam o molho e não o tomate solto), em qualquer nível. Os preços seguem a regra de sempre: só sobem.",
          "Se uma sub-receita tem um preço de venda escrito à mão e o custo dela sobe, o app pergunta se você também quer subir esse preço: todas, uma por uma ou nenhuma, e você pode lembrar a escolha.",
          "Na Ficha Técnica de cada sub-receita você escolhe o que acontece com o preço quando o custo sobe: perguntar, atualizar sempre ou nunca atualizar. É ali também que você desmarca uma escolha lembrada.",
          "Salvar uma sub-receita recalcula na hora as receitas que a usam.",
        ],
      },
      zh: {
        title: "子配方：整条链上的成本保持最新",
        items: [
          "食材涨价时，通过子配方使用它的菜品（例如用酱汁而不是直接用番茄的菜）现在也会在任何层级重新计算。它们的价格遵循一贯规则：只升不降。",
          "如果某个子配方有你手动填写的售价且成本上涨，应用会询问是否也提高该售价：全部、逐个或都不，并且可以记住你的选择。",
          "在每个子配方的技术配方表中，你可以选择成本上涨时售价如何处理：每次询问、始终更新或从不更新。也可以在那里取消已记住的选择。",
          "保存子配方时，会立即重新计算使用它的配方。",
        ],
      },
    },
  },
  {
    version: "2026-10-11",
    content: {
      es: {
        title: "Precios que te cuidan el margen",
        items: [
          "Tus precios ya no bajan solos: si sube el costo de un ingrediente y una receta queda corta, su precio sube al nuevo sugerido. Si el costo baja, el precio se mantiene (como si lo hubieras escrito tú) y en Notificaciones te avisamos cuánto subió tu margen.",
          "Food Cost % es ahora el método de precio recomendado para recetas y negocios nuevos. Tus recetas guardadas conservan su método y su precio.",
          "ISV en Food Cost %: precio = costo ÷ objetivo × (1 + ISV). La Ficha Técnica muestra el ISV incluido y mide el margen sobre la venta sin impuesto.",
          "Al cambiar de plan te queda una notificación y un tutorial corto con lo que tu plan nuevo desbloquea y dónde está cada cosa.",
          "100 cocinas fundadoras: las primeras 100 cuentas nuevas reciben Chef Ejecutivo gratis por 30 días.",
          "Ficha Técnica e Ingredientes se ven completas en el celular, sin desplazarse de lado.",
          "Fechas de Notificaciones y Actividad en tu idioma, y al importar ingredientes te avisamos si un contenido en g o ml parece mal cargado.",
          "Síguenos en Instagram y Facebook (@gastrometrics.app) para tips de costeo y novedades: los enlaces están al pie del sitio.",
        ],
      },
      en: {
        title: "Prices that protect your margin",
        items: [
          "Your prices no longer drop on their own: if an ingredient's cost rises and a recipe falls short, its price moves up to the new suggested price. If the cost drops, the price stays (as if you had typed it) and Notifications tells you how much your margin rose.",
          "Food Cost % is now the recommended pricing method for new recipes and businesses. Your saved recipes keep their method and price.",
          "Sales tax in Food Cost %: price = cost ÷ target × (1 + tax). The Recipe Sheet shows the tax included and measures margin on sales before tax.",
          "When your plan changes you get a notification and a short tutorial showing what your new plan unlocks and where everything is.",
          "100 founding kitchens: the first 100 new accounts get Executive Chef free for 30 days.",
          "The Recipe Sheet and Ingredients fit fully on your phone, with no sideways scrolling.",
          "Notification and Activity dates in your language, and when importing ingredients we warn you if a content in g or ml looks wrong.",
          "Follow us on Instagram and Facebook (@gastrometrics.app) for costing tips and news: the links are at the bottom of the site.",
        ],
      },
      da: {
        title: "Priser, der beskytter din margin",
        items: [
          "Dine priser falder ikke længere af sig selv: stiger en ingrediens' kostpris, og en opskrift bliver for billig, hæves prisen til den nye foreslåede pris. Falder kostprisen, bliver prisen stående (som om du havde skrevet den), og under Notifikationer kan du se, hvor meget din margin steg.",
          "Food Cost % er nu den anbefalede prismetode for nye opskrifter og virksomheder. Dine gemte opskrifter beholder deres metode og pris.",
          "Moms i Food Cost %: pris = kostpris ÷ mål × (1 + moms). Det tekniske ark viser den inkluderede moms og måler marginen på salget uden moms.",
          "Når din plan ændres, får du en notifikation og en kort vejledning i, hvad din nye plan låser op, og hvor tingene findes.",
          "100 stiftende køkkener: de første 100 nye konti får Executive Chef gratis i 30 dage.",
          "Det tekniske ark og Ingredienser passer helt på mobilen uden sidelæns rulning.",
          "Datoer i Notifikationer og Aktivitet på dit sprog, og ved import af ingredienser advarer vi dig, hvis et indhold i g eller ml ser forkert ud.",
          "Følg os på Instagram og Facebook (@gastrometrics.app) for tips om kostberegning og nyheder: linkene er nederst på siden.",
        ],
      },
      fr: {
        title: "Des prix qui protègent votre marge",
        items: [
          "Vos prix ne baissent plus tout seuls : si le coût d'un ingrédient augmente et qu'une recette devient insuffisante, son prix passe au nouveau prix suggéré. Si le coût baisse, le prix reste (comme si vous l'aviez saisi) et Notifications vous indique de combien votre marge a augmenté.",
          "Le Food Cost % est désormais la méthode de prix recommandée pour les nouvelles recettes et établissements. Vos recettes enregistrées gardent leur méthode et leur prix.",
          "TVA dans le Food Cost % : prix = coût ÷ objectif × (1 + TVA). La fiche technique affiche la TVA incluse et mesure la marge sur les ventes hors taxe.",
          "Quand votre forfait change, vous recevez une notification et un court tutoriel sur ce que votre nouveau forfait débloque et où tout se trouve.",
          "100 cuisines fondatrices : les 100 premiers nouveaux comptes reçoivent Chef Exécutif gratuitement pendant 30 jours.",
          "La fiche technique et les Ingrédients s'affichent entièrement sur mobile, sans défilement horizontal.",
          "Dates des Notifications et de l'Activité dans votre langue, et à l'import d'ingrédients nous vous avertissons si un contenu en g ou ml semble erroné.",
          "Suivez-nous sur Instagram et Facebook (@gastrometrics.app) pour des conseils de calcul des coûts et des nouveautés : les liens sont en bas du site.",
        ],
      },
      pt: {
        title: "Preços que protegem a sua margem",
        items: [
          "Os seus preços não baixam mais sozinhos: se o custo de um ingrediente sobe e uma receita fica curta, o preço sobe para o novo sugerido. Se o custo baixa, o preço se mantém (como se você o tivesse digitado) e em Notificações avisamos quanto a sua margem subiu.",
          "Food Cost % agora é o método de preço recomendado para receitas e negócios novos. As suas receitas salvas mantêm o método e o preço.",
          "Imposto no Food Cost %: preço = custo ÷ objetivo × (1 + imposto). A Ficha Técnica mostra o imposto incluído e mede a margem sobre a venda sem imposto.",
          "Ao mudar de plano você recebe uma notificação e um tutorial curto com o que o novo plano libera e onde fica cada coisa.",
          "100 cozinhas fundadoras: as primeiras 100 contas novas recebem Chef Executivo grátis por 30 dias.",
          "A Ficha Técnica e Ingredientes cabem inteiras no celular, sem rolar para o lado.",
          "Datas de Notificações e Atividade no seu idioma, e ao importar ingredientes avisamos se um conteúdo em g ou ml parece errado.",
          "Siga-nos no Instagram e no Facebook (@gastrometrics.app) para dicas de custeio e novidades: os links estão no rodapé do site.",
        ],
      },
      zh: {
        title: "守护利润率的定价",
        items: [
          "售价不再自动下降：如果食材成本上涨导致配方售价不够，售价会调整到新的建议售价。如果成本下降，售价保持不变（就像你手动输入的一样），并会在“通知”中告诉你利润率提高了多少。",
          "食材成本率（Food Cost %）现在是新配方和新店铺的推荐定价方法。已保存的配方保留原来的方法和售价。",
          "食材成本率中的税：售价 = 成本 ÷ 目标 × (1 + 税率)。技术配方表会显示含税金额，并按不含税销售额计算利润率。",
          "更换套餐时，你会收到一条通知和一个简短教程，介绍新套餐解锁的功能及其位置。",
          "100 家创始厨房：前 100 个新账户可免费使用行政主厨套餐 30 天。",
          "技术配方表和食材页面在手机上可完整显示，无需左右滑动。",
          "通知和动态的日期以你的语言显示；导入食材时，如果以克或毫升计的含量看起来有误，我们会提醒你。",
          "在 Instagram 和 Facebook（@gastrometrics.app）关注我们，获取成本核算技巧和最新消息：链接在网站底部。",
        ],
      },
    },
  },
  {
    version: "2026-10-04-d",
    content: {
      es: {
        title: "Tickets, fichas técnicas y recetarios",
        items: [
          "Libros de Excel completos (.xlsx, .xlsm o .xls): la app elige la hoja de ingredientes o la de la ficha técnica, entiende columnas como «Conversión» y «Unidad receta», y deja importar en 0 los productos sin precio para completarlos después.",
          "Desde Home Cook, con cualquier lista (por ejemplo, la de tu proveedor) puedes actualizar el precio de los ingredientes que ya tienes y recalcular tus recetas.",
          "Inventario: en «Registrar inventario» puedes leer tu hoja de conteo desde una foto, un PDF o un Excel, y las cantidades se llenan solas.",
          "Nueva revisión de lo leído: vas directo a la receta entendida, con la foto al lado, un resumen y el estado de cada ingrediente («En tu base», «Nuevo» o «Revisa»).",
          "Nuevo: carga ingredientes desde la foto o el PDF de un ticket o factura del supermercado. La app lee cada producto con su precio, deja fuera totales e impuestos, y puedes corregir nombre y precio antes de importar.",
          "Desde Home Cook, con un ticket también puedes actualizar el precio de los ingredientes que ya tienes, y sus recetas se recalculan solas.",
          "Recetarios en PDF de muchas páginas: la app elige sola la primera página con una receta y puedes cambiarla. Si la ficha técnica trae costos, se usan como precio del ingrediente nuevo.",
          "Se leen mejor las fichas técnicas reales: tablas con columnas de costo o nutrición, nombres partidos en dos líneas, fichas a dos columnas y abreviaturas como «c», «t» y «T».",
          "Una foto tomada de lado se gira sola.",
          "Importar tus datos desde donde ya los tienes (texto, Excel, PDF, fotos y tickets) está incluido en todos los planes, también en Foodie.",
        ],
      },
      en: {
        title: "Receipts, recipe sheets and recipe books",
        items: [
          "Complete Excel workbooks (.xlsx, .xlsm or .xls): the app picks the ingredients sheet or the recipe sheet, understands columns like \"Conversion\" and \"Recipe unit\", and lets you import products without a price at 0 to complete later.",
          "From Home Cook, with any list (for example, your supplier's) you can update the price of the ingredients you already have and recalculate your recipes.",
          "Inventory: in \"Register inventory\" you can read your count sheet from a photo, a PDF or an Excel file, and the quantities fill in automatically.",
          "New review of what was read: you go straight to the recipe as understood, with the photo beside it, a summary and each ingredient's status (\"In your database\", \"New\" or \"Check\").",
          "New: load ingredients from the photo or PDF of a supermarket receipt or invoice. The app reads each product with its price, leaves out totals and taxes, and you can fix the name and price before importing.",
          "From Home Cook, with a receipt you can also update the price of ingredients you already have, and their recipes recalculate on their own.",
          "Multi-page PDF recipe books: the app picks the first page with a recipe and you can change it. If the recipe sheet includes costs, they're used as the new ingredient's price.",
          "Real recipe sheets are read better: tables with cost or nutrition columns, names split over two lines, two-column cards and abbreviations like \"c\", \"t\" and \"T\".",
          "A photo taken sideways is rotated automatically.",
          "Importing your data from wherever it already is (text, Excel, PDF, photos and receipts) is included in every plan, Foodie too.",
        ],
      },
      da: {
        title: "Kvitteringer, opskriftsark og opskriftsbøger",
        items: [
          "Hele Excel-projektmapper (.xlsx, .xlsm eller .xls): appen vælger arket med ingredienser eller opskriftsarket, forstår kolonner som \"Omregning\" og \"Opskriftsenhed\" og lader dig importere produkter uden pris til 0, så du kan udfylde dem senere.",
          "Fra Home Cook kan du med en hvilken som helst liste (f.eks. din leverandørs) opdatere prisen på de ingredienser, du allerede har, og genberegne dine opskrifter.",
          "Lager: under \"Registrer lager\" kan du læse dit optællingsark fra et foto, en PDF eller en Excel-fil, og mængderne udfyldes automatisk.",
          "Ny gennemgang af det læste: du kommer direkte til opskriften, som den er forstået, med fotoet ved siden af, et resumé og status for hver ingrediens (\"I din database\", \"Ny\" eller \"Tjek\").",
          "Nyt: indlæs ingredienser fra fotoet eller PDF'en af en kvittering eller faktura fra supermarkedet. Appen læser hvert produkt med pris, udelader totaler og moms, og du kan rette navn og pris før importen.",
          "Fra Home Cook kan du også med en kvittering opdatere prisen på de ingredienser, du allerede har, og deres opskrifter genberegnes af sig selv.",
          "Opskriftsbøger i PDF med mange sider: appen vælger selv den første side med en opskrift, og du kan skifte side. Har opskriftsarket priser, bruges de som pris for den nye ingrediens.",
          "Rigtige opskriftsark læses bedre: tabeller med pris- eller næringskolonner, navne delt over to linjer, kort i to kolonner og forkortelser som \"c\", \"t\" og \"T\".",
          "Et foto taget på langs drejes automatisk.",
          "Import af dine data, hvor de end ligger i dag (tekst, Excel, PDF, fotos og kvitteringer), er med i alle planer, også Foodie.",
        ],
      },
      fr: {
        title: "Tickets, fiches techniques et recueils de recettes",
        items: [
          "Classeurs Excel complets (.xlsx, .xlsm ou .xls) : l'application choisit la feuille des ingrédients ou celle de la fiche technique, comprend des colonnes comme « Conversion » et « Unité recette », et permet d'importer à 0 les produits sans prix pour les compléter plus tard.",
          "Dès Home Cook, avec n'importe quelle liste (par exemple celle de votre fournisseur), vous pouvez mettre à jour le prix des ingrédients que vous avez déjà et recalculer vos recettes.",
          "Inventaire : dans « Enregistrer l'inventaire », vous pouvez lire votre feuille de comptage depuis une photo, un PDF ou un fichier Excel, et les quantités se remplissent seules.",
          "Nouvelle vérification de ce qui a été lu : vous arrivez directement à la recette comprise, avec la photo à côté, un résumé et le statut de chaque ingrédient (« Dans votre base », « Nouveau » ou « À vérifier »).",
          "Nouveau : chargez des ingrédients depuis la photo ou le PDF d'un ticket ou d'une facture de supermarché. L'application lit chaque produit avec son prix, ignore totaux et taxes, et vous pouvez corriger nom et prix avant d'importer.",
          "Dès Home Cook, avec un ticket, vous pouvez aussi mettre à jour le prix des ingrédients que vous avez déjà, et leurs recettes se recalculent toutes seules.",
          "Recueils de recettes en PDF de nombreuses pages : l'application choisit seule la première page avec une recette et vous pouvez en changer. Si la fiche technique contient des coûts, ils servent de prix au nouvel ingrédient.",
          "Les vraies fiches techniques sont mieux lues : tableaux avec colonnes de coûts ou de nutrition, noms coupés sur deux lignes, fiches à deux colonnes et abréviations comme « c », « t » et « T ».",
          "Une photo prise de côté est pivotée automatiquement.",
          "Importer vos données là où elles se trouvent déjà (texte, Excel, PDF, photos et tickets) est inclus dans toutes les offres, Foodie compris.",
        ],
      },
      pt: {
        title: "Cupons, fichas técnicas e receituários",
        items: [
          "Pastas do Excel completas (.xlsx, .xlsm ou .xls): o app escolhe a planilha de ingredientes ou a da ficha técnica, entende colunas como «Conversão» e «Unidade receita» e permite importar em 0 os produtos sem preço para completar depois.",
          "A partir do Home Cook, com qualquer lista (por exemplo, a do seu fornecedor) você pode atualizar o preço dos ingredientes que já tem e recalcular suas receitas.",
          "Estoque: em «Registrar estoque» você pode ler sua folha de contagem a partir de uma foto, um PDF ou um Excel, e as quantidades são preenchidas sozinhas.",
          "Nova revisão do que foi lido: você vai direto para a receita entendida, com a foto ao lado, um resumo e o status de cada ingrediente («Na sua base», «Novo» ou «Revise»).",
          "Novo: cadastre ingredientes a partir da foto ou do PDF de um cupom ou nota fiscal do supermercado. O app lê cada produto com o preço, deixa de fora totais e impostos, e você pode corrigir nome e preço antes de importar.",
          "A partir do Home Cook, com um cupom você também pode atualizar o preço dos ingredientes que já tem, e suas receitas são recalculadas sozinhas.",
          "Receituários em PDF de muitas páginas: o app escolhe sozinho a primeira página com uma receita e você pode trocá-la. Se a ficha técnica traz custos, eles são usados como preço do ingrediente novo.",
          "Fichas técnicas reais são lidas melhor: tabelas com colunas de custo ou nutrição, nomes divididos em duas linhas, fichas em duas colunas e abreviações como «c», «t» e «T».",
          "Uma foto tirada de lado é girada automaticamente.",
          "Importar seus dados de onde eles já estão (texto, Excel, PDF, fotos e cupons) está incluído em todos os planos, inclusive no Foodie.",
        ],
      },
      zh: {
        title: "小票、技术配方表与配方合集",
        items: [
          "支持完整的 Excel 文件（.xlsx、.xlsm 或 .xls）：应用会自动选择食材表或技术配方表，能识别“换算”“配方单位”等列，没有价格的商品可按 0 导入，稍后补充。",
          "Home Cook 起，使用任何价目表（例如供应商的价目表）都可以更新已有食材的价格，并重新计算配方。",
          "库存：在“登记库存”中可以从照片、PDF 或 Excel 读取盘点表，数量会自动填入。",
          "全新的识别结果核对界面：直接显示已理解的配方，照片在旁边，顶部有摘要，每种食材都显示状态（“已在食材库”“新食材”或“请核对”）。",
          "新功能：可通过超市小票或发票的照片或 PDF 导入食材。应用会识别每件商品及其价格，忽略合计和税费，导入前可修改名称和价格。",
          "Home Cook 起，使用小票还可以更新已有食材的价格，相关配方会自动重新计算。",
          "多页 PDF 配方合集：应用会自动选择第一页含配方的页面，你也可以更换页面。如果技术配方表带有成本，会作为新食材的价格。",
          "更好地识别真实的技术配方表：带成本或营养列的表格、分两行书写的名称、双栏配方卡，以及“c”“t”“T”等缩写。",
          "横向拍摄的照片会自动旋转。",
          "从你现有的资料直接导入（文本、Excel、PDF、照片和小票），所有套餐（包括 Foodie）均包含。",
        ],
      },
    },
  },
  {
    version: "2026-10-04-c",
    content: {
      es: {
        title: "Trae tus cosas en minutos",
        items: [
          "Importar ingredientes ya no necesita la plantilla: sube tu Excel o CSV tal como lo tienes, o pega tu lista desde una hoja de cálculo, un correo o WhatsApp. Se leen bien los precios con símbolo de moneda («₡1.500», «$8,50») y antes de importar ves qué entra y qué se omite.",
          "Si la lista no trae categoría, se sugiere por el nombre del ingrediente.",
          "«Importar receta» ahora acepta Excel y PDF, incluso PDF escaneados, además de texto y fotos.",
          "No tienes que elegir el idioma de la receta: se asume el de tu app y, si la receta está en otro (de los 6), la app lo detecta y la lee con el correcto.",
          "«Tu camino» y los recorridos te llevan directo a importar: primero tus ingredientes, después tus recetas una tras otra.",
        ],
      },
      en: {
        title: "Bring your stuff in within minutes",
        items: [
          "Importing ingredients no longer needs the template: upload your Excel or CSV as it is, or paste your list from a spreadsheet, an email or WhatsApp. Prices with currency symbols (\"$8,50\", \"1,250.75\") are read correctly and before importing you see what comes in and what is skipped.",
          "If the list has no category, one is suggested from the ingredient name.",
          "\"Import recipe\" now accepts Excel and PDF, even scanned PDFs, as well as text and photos.",
          "You don't have to choose the recipe's language: your app language is assumed and, if the recipe is in another one (of the 6), the app detects it and reads it with the right one.",
          "\"Your path\" and the tours take you straight to importing: first your ingredients, then your recipes one after another.",
        ],
      },
      da: {
        title: "Hent dine ting ind på få minutter",
        items: [
          "Import af ingredienser kræver ikke længere skabelonen: upload din Excel eller CSV, som den er, eller indsæt listen fra et regneark, en e-mail eller WhatsApp. Priser med valutategn (\"12,50 kr\", \"1.250,75\") læses korrekt, og før importen ser du, hvad der kommer ind, og hvad der springes over.",
          "Har listen ingen kategori, foreslås en ud fra ingrediensens navn.",
          "\"Importér opskrift\" accepterer nu Excel og PDF, også scannede PDF'er, ud over tekst og fotos.",
          "Du behøver ikke vælge opskriftens sprog: appens sprog antages, og er opskriften på et andet (af de 6), opdager appen det og læser den med det rigtige.",
          "\"Din vej\" og guiderne fører dig direkte til import: først dine ingredienser, derefter dine opskrifter én efter én.",
        ],
      },
      fr: {
        title: "Importez vos données en quelques minutes",
        items: [
          "Importer des ingrédients ne demande plus le modèle : téléversez votre Excel ou CSV tel quel, ou collez votre liste depuis un tableur, un e-mail ou WhatsApp. Les prix avec symbole monétaire (« 1,50 € », « 1 250,75 ») sont bien lus et, avant d'importer, vous voyez ce qui entre et ce qui est ignoré.",
          "Si la liste n'a pas de catégorie, elle est suggérée d'après le nom de l'ingrédient.",
          "« Importer une recette » accepte maintenant Excel et PDF, même scannés, en plus du texte et des photos.",
          "Plus besoin de choisir la langue de la recette : celle de votre application est utilisée par défaut et, si la recette est dans une autre (parmi les 6), l'application la détecte et la lit avec la bonne.",
          "« Votre parcours » et les visites guidées vous mènent directement à l'import : d'abord vos ingrédients, puis vos recettes l'une après l'autre.",
        ],
      },
      pt: {
        title: "Traga suas coisas em minutos",
        items: [
          "Importar ingredientes não precisa mais do modelo: envie seu Excel ou CSV como está, ou cole sua lista de uma planilha, um e-mail ou WhatsApp. Preços com símbolo de moeda («R$ 1,50», «1.250,75») são lidos corretamente e, antes de importar, você vê o que entra e o que é ignorado.",
          "Se a lista não tiver categoria, ela é sugerida pelo nome do ingrediente.",
          "«Importar receita» agora aceita Excel e PDF, inclusive PDFs escaneados, além de texto e fotos.",
          "Você não precisa escolher o idioma da receita: assume-se o do seu app e, se a receita estiver em outro (dos 6), o app detecta e a lê com o certo.",
          "«Seu caminho» e os tours levam você direto a importar: primeiro seus ingredientes, depois suas receitas uma atrás da outra.",
        ],
      },
      zh: {
        title: "几分钟搬入你的数据",
        items: [
          "导入食材不再需要模板：按原样上传 Excel 或 CSV，或从表格、邮件、WhatsApp 粘贴清单。带货币符号的价格（“¥8.50”“1,250.75”）都能正确读取，导入前可看到哪些会导入、哪些会跳过。",
          "如果清单没有分类，会根据食材名称自动建议。",
          "“导入配方”现已支持 Excel 和 PDF（包括扫描版 PDF），以及文本和照片。",
          "无需选择配方语言：默认使用应用当前的语言；如果配方是其他语言（6 种之一），应用会自动识别并用正确的语言读取。",
          "“之路”和引导教程会直接带你去导入：先导入食材，再一份接一份地导入配方。",
        ],
      },
    },
  },
  {
    version: "2026-10-04-b",
    content: {
      es: {
        title: "Importa tus recetas y empieza más fácil",
        items: [
          "Nuevo: «Importar receta» en Mis Recetas. Pega una receta tal como la tienes escrita (o sube un archivo) y se convierte en una ficha técnica, con los ingredientes de tu base y las cantidades convertidas a su unidad.",
          "También puedes tomarle una foto a la receta con la cámara del celular: la app lee el texto, te marca las líneas dudosas para que las corrijas y lo convierte en ficha técnica. La foto se lee en tu propio dispositivo.",
          "El menú se va completando paso a paso: los módulos avanzados aparecen al crear tus primeras recetas, y el Dashboard te muestra «Tu camino». Si quieres verlo todo, hay un botón para mostrar todos los módulos.",
          "El recorrido de Ingredientes termina abriendo la importación masiva, para cargar toda tu lista de una vez (también puedes seguir agregándolos uno por uno).",
          "Nueva casilla «Recuérdame en este dispositivo» al iniciar sesión.",
        ],
      },
      en: {
        title: "Import your recipes and get started more easily",
        items: [
          "New: \"Import recipe\" in My Recipes. Paste a recipe as you have it written (or upload a file) and it becomes a recipe sheet, with your database ingredients and quantities converted to their unit.",
          "You can also take a photo of the recipe with your phone camera: the app reads the text, highlights doubtful lines for you to fix and turns it into a recipe sheet. The photo is read on your own device.",
          "The menu fills in step by step: advanced modules appear as you create your first recipes, and the Dashboard shows \"Your path\". To see everything, there's a button to show all modules.",
          "The Ingredients tour now ends by opening bulk import, so you can load your whole list at once (you can still add them one by one).",
          "New \"Remember me on this device\" box when signing in.",
        ],
      },
      da: {
        title: "Importér dine opskrifter, og kom lettere i gang",
        items: [
          "Nyt: \"Importér opskrift\" under Mine opskrifter. Indsæt en opskrift, som du har den (eller upload en fil), og den bliver til et opskriftsark med ingredienserne fra din database og mængderne omregnet til deres enhed.",
          "Du kan også tage et foto af opskriften med mobilens kamera: appen læser teksten, markerer usikre linjer, så du kan rette dem, og gør det til et opskriftsark. Fotoet læses på din egen enhed.",
          "Menuen udfyldes trin for trin: avancerede moduler dukker op, når du opretter dine første opskrifter, og Dashboardet viser \"Din vej\". Vil du se det hele, er der en knap til at vise alle moduler.",
          "Turen i Ingredienser slutter nu med at åbne masseimport, så du kan indlæse hele listen på én gang (du kan stadig tilføje dem én ad gangen).",
          "Nyt felt \"Husk mig på denne enhed\" ved login.",
        ],
      },
      fr: {
        title: "Importez vos recettes et démarrez plus facilement",
        items: [
          "Nouveau : « Importer une recette » dans Mes recettes. Collez une recette telle que vous l'avez écrite (ou téléversez un fichier) et elle devient une fiche technique, avec les ingrédients de votre base et les quantités converties dans leur unité.",
          "Vous pouvez aussi photographier la recette avec l'appareil photo du téléphone : l'application lit le texte, signale les lignes douteuses pour que vous les corrigiez et en fait une fiche technique. La photo est lue sur votre propre appareil.",
          "Le menu se complète étape par étape : les modules avancés apparaissent quand vous créez vos premières recettes, et le Dashboard affiche « Votre parcours ». Pour tout voir, un bouton affiche tous les modules.",
          "La visite des Ingrédients se termine désormais en ouvrant l'import en masse, pour charger toute votre liste d'un coup (vous pouvez toujours les ajouter un par un).",
          "Nouvelle case « Se souvenir de moi sur cet appareil » à la connexion.",
        ],
      },
      pt: {
        title: "Importe suas receitas e comece mais fácil",
        items: [
          "Novo: «Importar receita» em Minhas receitas. Cole uma receita como você a tem escrita (ou envie um arquivo) e ela vira uma ficha técnica, com os ingredientes da sua base e as quantidades convertidas para a unidade deles.",
          "Você também pode tirar uma foto da receita com a câmera do celular: o app lê o texto, marca as linhas duvidosas para você corrigir e transforma em ficha técnica. A foto é lida no seu próprio dispositivo.",
          "O menu vai se completando passo a passo: os módulos avançados aparecem ao criar suas primeiras receitas, e o Dashboard mostra «Seu caminho». Para ver tudo, há um botão para mostrar todos os módulos.",
          "O tour de Ingredientes agora termina abrindo a importação em massa, para cadastrar toda a lista de uma vez (você ainda pode adicioná-los um por um).",
          "Nova caixa «Lembrar de mim neste dispositivo» ao entrar.",
        ],
      },
      zh: {
        title: "导入你的配方，更轻松地开始",
        items: [
          "新功能：“我的配方”中的“导入配方”。按原样粘贴配方（或上传文件），即可转换为技术配方表，自动匹配你食材库中的食材，并把数量换算为对应单位。",
          "你也可以用手机相机给配方拍照：应用会识别文字、标出不确定的行供你修正，并转换为技术配方表。照片在你自己的设备上识别。",
          "菜单会逐步完善：创建最初的几个配方后会出现高级模块，仪表盘会显示“你的 Gastrometrics 之路”。想看到全部，可以点击按钮显示所有模块。",
          "食材引导教程现在结束时会打开批量导入，让你一次性导入整份清单（仍可逐个添加）。",
          "登录时新增“在此设备上记住我”选项。",
        ],
      },
    },
  },
  {
    version: "2026-10-04",
    content: {
      es: {
        title: "Correos que te avisan lo importante",
        items: [
          "Resumen semanal: cada lunes recibes tus números clave (food cost promedio, valor del inventario, productos bajo mínimo y platos con margen bajo).",
          "Alertas útiles: te avisamos cuando un producto llega a su mínimo o cuando un plato deja de cubrir su meta de food cost.",
          "También te escribimos si tu invitado no ha entrado al equipo, si un negocio nuevo sigue sin recetas o cuando alcanzas un logro.",
          "Los correos llegan con textos distintos, para que no recibas siempre el mismo. Puedes desactivarlos en Configuración → Notificaciones.",
        ],
      },
      en: {
        title: "Emails that tell you what matters",
        items: [
          "Weekly summary: every Monday you get your key numbers (average food cost, inventory value, items below minimum and dishes with low margin).",
          "Useful alerts: we let you know when an item reaches its minimum or when a dish stops meeting its food cost target.",
          "We also email you if your invitee hasn't joined the team, if a new business still has no recipes, or when you reach a milestone.",
          "Emails come with different wording so you don't always get the same one. You can turn them off in Settings → Notifications.",
        ],
      },
      da: {
        title: "E-mails, der fortæller dig det vigtige",
        items: [
          "Ugentlig oversigt: hver mandag får du dine nøgletal (gennemsnitlig food cost, lagerværdi, varer under minimum og retter med lav margin).",
          "Nyttige advarsler: vi giver besked, når en vare når sit minimum, eller når en ret ikke længere når sit food cost-mål.",
          "Vi skriver også, hvis din inviterede ikke er kommet ind i teamet, hvis en ny virksomhed stadig ikke har opskrifter, eller når du når en milepæl.",
          "E-mailene kommer med forskellige tekster, så du ikke altid får den samme. Du kan slå dem fra under Indstillinger → Notifikationer.",
        ],
      },
      fr: {
        title: "Des e-mails qui vous signalent l'essentiel",
        items: [
          "Résumé hebdomadaire : chaque lundi, vos chiffres clés (food cost moyen, valeur du stock, produits sous le minimum et plats à faible marge).",
          "Alertes utiles : nous vous prévenons quand un produit atteint son minimum ou quand un plat ne respecte plus son objectif de food cost.",
          "Nous vous écrivons aussi si votre invité n'a pas rejoint l'équipe, si un nouvel établissement n'a toujours pas de recettes ou quand vous franchissez une étape.",
          "Les e-mails arrivent avec des textes différents pour ne pas recevoir toujours le même. Vous pouvez les désactiver dans Configuration → Notifications.",
        ],
      },
      pt: {
        title: "E-mails que avisam o que importa",
        items: [
          "Resumo semanal: toda segunda você recebe seus números principais (food cost médio, valor do estoque, produtos abaixo do mínimo e pratos com margem baixa).",
          "Alertas úteis: avisamos quando um produto chega ao mínimo ou quando um prato deixa de cumprir sua meta de food cost.",
          "Também escrevemos se seu convidado não entrou na equipe, se um negócio novo continua sem receitas ou quando você alcança uma conquista.",
          "Os e-mails chegam com textos diferentes, para você não receber sempre o mesmo. Você pode desativá-los em Configurações → Notificações.",
        ],
      },
      zh: {
        title: "告诉你重要事项的邮件",
        items: [
          "每周摘要：每周一你会收到关键数字（平均食材成本率、库存价值、低于最低库存的产品以及毛利偏低的菜品）。",
          "实用提醒：当某个产品达到最低库存，或某道菜不再达到食材成本率目标时，我们会通知你。",
          "当你邀请的人还没加入团队、新商户仍没有配方，或你达成某个里程碑时，我们也会发邮件给你。",
          "邮件会使用不同的文字，你不会总是收到同一封。你可以在“设置 → 通知”中关闭它们。",
        ],
      },
    },
  },
  {
    version: "2026-09-29-d",
    content: {
      es: {
        title: "PDF en chino y mejor traducidos",
        items: [
          "Con la app en chino, todos los PDF (fichas técnicas, menús, inventario, órdenes de compra, facturas e historial de ventas) ya se ven con caracteres chinos correctos.",
          "Las unidades, categorías y clasificaciones de los PDF salen en tu idioma, en lugar de siempre en español.",
          "Corregidos los dos puntos dobles en la ficha rápida y las tildes que faltaban en los PDF en español.",
        ],
      },
      en: {
        title: "Chinese PDFs and better translations",
        items: [
          "With the app in Chinese, every PDF (recipe sheets, menus, inventory, purchase orders, invoices and sales history) now shows proper Chinese characters.",
          "Units, categories and classifications in PDFs now appear in your language instead of always in Spanish.",
          "Fixed the double colons on the quick sheet and the missing accents in Spanish PDFs.",
        ],
      },
      da: {
        title: "PDF på kinesisk og bedre oversættelser",
        items: [
          "Med appen på kinesisk viser alle PDF'er (opskriftsark, menuer, lager, indkøbsordrer, fakturaer og salgshistorik) nu korrekte kinesiske tegn.",
          "Enheder, kategorier og klassificeringer i PDF'er vises nu på dit sprog i stedet for altid på spansk.",
          "Rettet de dobbelte koloner på hurtigarket og de manglende accenter i spanske PDF'er.",
        ],
      },
      fr: {
        title: "PDF en chinois et meilleures traductions",
        items: [
          "Avec l'application en chinois, tous les PDF (fiches techniques, menus, inventaire, bons de commande, factures et historique des ventes) affichent désormais correctement les caractères chinois.",
          "Les unités, catégories et classifications des PDF apparaissent dans votre langue au lieu de toujours en espagnol.",
          "Corrigé : les doubles deux-points de la fiche rapide et les accents manquants dans les PDF en espagnol.",
        ],
      },
      pt: {
        title: "PDFs em chinês e melhor traduzidos",
        items: [
          "Com o app em chinês, todos os PDFs (fichas técnicas, cardápios, estoque, pedidos de compra, faturas e histórico de vendas) agora mostram os caracteres chineses corretamente.",
          "Unidades, categorias e classificações nos PDFs aparecem no seu idioma, em vez de sempre em espanhol.",
          "Corrigidos os dois-pontos duplicados na ficha rápida e os acentos que faltavam nos PDFs em espanhol.",
        ],
      },
      zh: {
        title: "中文 PDF 与更完善的翻译",
        items: [
          "应用设为中文时，所有 PDF（技术配方表、菜单、库存、采购单、发票和销售记录）现在都能正确显示中文字符。",
          "PDF 中的单位、分类和类别现在以你的语言显示，而不再总是西班牙语。",
          "修复了快速单据中的双冒号，以及西班牙语 PDF 中缺失的重音符号。",
        ],
      },
    },
  },
  {
    version: "2026-09-29-c",
    content: {
      es: {
        title: "Correos más variados y cambios de plan más claros",
        items: [
          "Los recordatorios por correo ya no llegan siempre con el mismo texto: cada uno tiene tres versiones distintas y nunca recibes la misma dos veces seguidas.",
          "Cuando tu plan cambia, el correo y la ventana del Dashboard te muestran exactamente qué ganas, qué pierdes y qué incluye tu plan ahora. Tus datos nunca se borran al bajar de plan.",
          "Si un plan asignado por el equipo de Gastrometrics vence, tu cuenta pasa sola al plan gratis y te avisamos con la misma lista.",
          "Corregido: el correo de cambio de plan mostraba solo la primera función del plan.",
        ],
      },
      en: {
        title: "More varied emails and clearer plan changes",
        items: [
          "Reminder emails no longer arrive with the same text every time: each one has three different versions and you never get the same one twice in a row.",
          "When your plan changes, the email and the Dashboard window show exactly what you gain, what you lose and what your plan includes now. Your data is never deleted when you downgrade.",
          "If a plan assigned by the Gastrometrics team expires, your account moves to the free plan automatically and we let you know with the same list.",
          "Fixed: the plan-change email only showed the first feature of the plan.",
        ],
      },
      da: {
        title: "Mere varierede e-mails og tydeligere planskift",
        items: [
          "Påmindelser på e-mail kommer ikke længere med den samme tekst hver gang: hver har tre forskellige versioner, og du får aldrig den samme to gange i træk.",
          "Når din plan ændres, viser e-mailen og vinduet i Dashboardet præcis, hvad du får, hvad du mister, og hvad din plan nu omfatter. Dine data slettes aldrig, når du nedgraderer.",
          "Hvis en plan tildelt af Gastrometrics-teamet udløber, går din konto automatisk over til gratisplanen, og vi giver dig besked med den samme liste.",
          "Rettet: e-mailen om planskift viste kun planens første funktion.",
        ],
      },
      fr: {
        title: "Des e-mails plus variés et des changements de forfait plus clairs",
        items: [
          "Les rappels par e-mail n'arrivent plus toujours avec le même texte : chacun a trois versions différentes et vous ne recevez jamais la même deux fois de suite.",
          "Quand votre forfait change, l'e-mail et la fenêtre du Dashboard indiquent exactement ce que vous gagnez, ce que vous perdez et ce que comprend votre forfait. Vos données ne sont jamais supprimées en cas de rétrogradation.",
          "Si un forfait attribué par l'équipe Gastrometrics expire, votre compte passe automatiquement au forfait gratuit et nous vous prévenons avec la même liste.",
          "Corrigé : l'e-mail de changement de forfait n'affichait que la première fonctionnalité du forfait.",
        ],
      },
      pt: {
        title: "E-mails mais variados e mudanças de plano mais claras",
        items: [
          "Os lembretes por e-mail não chegam mais sempre com o mesmo texto: cada um tem três versões diferentes e você nunca recebe a mesma duas vezes seguidas.",
          "Quando seu plano muda, o e-mail e a janela do Dashboard mostram exatamente o que você ganha, o que perde e o que seu plano inclui agora. Seus dados nunca são apagados ao baixar de plano.",
          "Se um plano atribuído pela equipe da Gastrometrics vencer, sua conta passa sozinha para o plano grátis e avisamos com a mesma lista.",
          "Corrigido: o e-mail de mudança de plano mostrava só a primeira função do plano.",
        ],
      },
      zh: {
        title: "更多样的邮件和更清晰的套餐变更",
        items: [
          "提醒邮件不再每次都是同样的文字：每种提醒有三个不同版本，你不会连续两次收到同一封。",
          "当你的套餐变化时，邮件和仪表盘弹窗会准确列出你获得了什么、失去了什么以及套餐现在包含的内容。降级时你的数据永远不会被删除。",
          "如果 Gastrometrics 团队分配的套餐到期，你的账户会自动转为免费套餐，我们会用同样的清单通知你。",
          "已修复：套餐变更邮件只显示套餐的第一项功能。",
        ],
      },
    },
  },
  {
    version: "2026-09-29-b",
    content: {
      es: {
        title: "Más novedades en Gastrometrics",
        items: [
          "Migrar recetas a otro negocio ahora te pregunta: llevar también sus ingredientes y subrecetas, o solo la receta. Si eliges solo la receta, se abre su ficha en ese negocio para que elijas los ingredientes de su propia base de datos.",
          "Corregido: al migrar una receta con sus ingredientes, los ingredientes no se guardaban en el negocio destino. Ahora sí, y sin duplicar los que ya existían.",
          "PDF: la foto del plato sale más grande y sin deformarse en las tres fichas técnicas (la administrativa ahora también la incluye), y el logo de tu negocio aparece en todos los PDF, incluida la carta para tus clientes.",
          "Las fotos que subes a una receta se optimizan solas: pesan mucho menos y siempre se ven en el PDF.",
        ],
      },
      en: {
        title: "More news in Gastrometrics",
        items: [
          "Migrating recipes to another business now asks you: bring its ingredients and sub-recipes too, or just the recipe. If you choose just the recipe, its sheet opens in that business so you pick the ingredients from its own database.",
          "Fixed: when migrating a recipe with its ingredients, the ingredients weren't saved in the target business. Now they are, without duplicating the ones that already existed.",
          "PDFs: the dish photo is bigger and no longer distorted in all three recipe sheets (the administrative one now includes it too), and your business logo appears on every PDF, including the customer menu.",
          "Photos you upload to a recipe are optimized automatically: they're much lighter and always show up in the PDF.",
        ],
      },
      da: {
        title: "Flere nyheder i Gastrometrics",
        items: [
          "Når du flytter opskrifter til en anden virksomhed, bliver du nu spurgt: skal ingredienser og underopskrifter med, eller kun opskriften? Vælger du kun opskriften, åbnes arket i virksomheden, så du vælger ingredienserne fra dens egen database.",
          "Rettet: når en opskrift blev flyttet med ingredienser, blev ingredienserne ikke gemt i den nye virksomhed. Nu gør de, uden at dem, der allerede fandtes, bliver dubleret.",
          "PDF'er: fotoet af retten er større og ikke længere forvrænget i alle tre opskriftsark (det administrative har det nu også), og din virksomheds logo vises på alle PDF'er, også gæstemenuen.",
          "Fotos, du uploader til en opskrift, optimeres automatisk: de fylder meget mindre og vises altid i PDF'en.",
        ],
      },
      fr: {
        title: "Encore des nouveautés dans Gastrometrics",
        items: [
          "Migrer une recette vers un autre établissement vous demande désormais : emporter aussi ses ingrédients et sous-recettes, ou seulement la recette. Si vous choisissez seulement la recette, sa fiche s'ouvre dans cet établissement pour que vous choisissiez les ingrédients dans sa propre base.",
          "Corrigé : en migrant une recette avec ses ingrédients, ceux-ci n'étaient pas enregistrés dans l'établissement de destination. C'est désormais le cas, sans dupliquer ceux qui existaient déjà.",
          "PDF : la photo du plat est plus grande et n'est plus déformée dans les trois fiches techniques (l'administrative l'inclut désormais), et le logo de votre établissement apparaît sur tous les PDF, y compris la carte client.",
          "Les photos que vous ajoutez à une recette sont optimisées automatiquement : elles sont bien plus légères et s'affichent toujours dans le PDF.",
        ],
      },
      pt: {
        title: "Mais novidades na Gastrometrics",
        items: [
          "Migrar receitas para outro negócio agora pergunta: levar também os ingredientes e sub-receitas, ou só a receita. Se escolher só a receita, a ficha abre nesse negócio para você escolher os ingredientes da base dele.",
          "Corrigido: ao migrar uma receita com os ingredientes, eles não eram salvos no negócio de destino. Agora são, sem duplicar os que já existiam.",
          "PDFs: a foto do prato sai maior e sem distorção nas três fichas técnicas (a administrativa agora também a inclui), e o logo do seu negócio aparece em todos os PDFs, inclusive no cardápio para clientes.",
          "As fotos que você envia para uma receita são otimizadas sozinhas: ficam muito mais leves e sempre aparecem no PDF.",
        ],
      },
      zh: {
        title: "Gastrometrics 更多新功能",
        items: [
          "把配方迁移到另一个商户时，现在会询问：是否同时带上食材和子配方，还是只迁移配方。若只迁移配方，会在该商户中打开配方表，由你从该商户自己的数据库选择食材。",
          "已修复：连同食材迁移配方时，食材没有保存到目标商户。现在会正确保存，且不会重复已有的食材。",
          "PDF：三种技术配方表中的菜品照片更大且不再变形（管理版现在也包含照片），你的商户标志会出现在所有 PDF 上，包括给客人的菜单。",
          "上传到配方的照片会自动优化：体积小得多，并且始终能在 PDF 中显示。",
        ],
      },
    },
  },
  {
    version: "2026-09-29",
    content: {
      es: {
        title: "Novedades en Gastrometrics: bebidas y barra",
        items: [
          "Costea tu barra como costeas tu cocina: nuevas categorías de ingrediente (destilados, vinos, cerveza de barril y embotellada, refrescos y mixers) con su merma típica, y clasificaciones «Barra · Cócteles / Vinos / Cervezas / Sin alcohol / Café y té» en Ficha Técnica.",
          "Al elegir una clasificación de barra, el precio se calcula con pour cost (lo típico: tragos 20 %, vino 30 %, cerveza 24 %), sin tocar el objetivo de tus platos.",
          "Nuevo botón «Vender por copa o botella» en Ingredientes: crea en segundos la ficha de una copa de vino, un shot o una botella con el costo por servicio ya calculado.",
          "Inventario de barra: cuenta en botellas con decimales (2.3 = 2 enteras y 3 décimos de la abierta) o con báscula, y mira stock, mínimo y faltantes en botellas.",
          "Reportes → Finanzas: cocina y barra por separado (ventas, costo teórico y costo real de cada una) y Menu Engineering por área.",
          "El precio sugerido ahora se redondea según tu moneda (por ejemplo, al 0.50 en dólares o euros, en vez de siempre al 5).",
          "Corregido el valor del inventario y el costo real: ahora se calcula con el precio de cada envase dividido entre su contenido.",
          "Comisión de delivery o tarjeta en Ficha Técnica: escribe el % que se queda la app o el banco y el precio sugerido la cubre; ves la comisión por plato y lo que te queda.",
          "Alérgenos: márcalos en cada ingrediente y aparecen solos en tus recetas, en los PDF de la ficha y bajo cada plato en la carta del cliente.",
          "Nuevo tipo de menú «Carta de bebidas», con tiempos de Cócteles, Vinos, Cervezas y Bebidas sin alcohol.",
          "Correcciones: un conteo de inventario ahora actualiza también los productos agregados a mano; los precios por gramo o mililitro muestran hasta 4 decimales (antes salían en 0.00); el Paso, la clasificación, el tipo de menú y los tiempos de menú aparecen siempre en tu idioma.",
        ],
      },
      en: {
        title: "What's new in Gastrometrics: drinks and bar",
        items: [
          "Cost your bar the way you cost your kitchen: new ingredient categories (spirits, wine, draft and bottled beer, soft drinks and mixers) with their typical loss, and “Bar · Cocktails / Wine / Beer / Non-alcoholic / Coffee & tea” classifications in the Recipe Sheet.",
          "When you pick a bar classification, the price is calculated with pour cost (typical: cocktails 20%, wine 30%, beer 24%), without touching your dishes' target.",
          "New “Sell by the glass or bottle” button in Ingredients: create a glass of wine, a shot or a bottle in seconds, with the cost per serving already calculated.",
          "Bar inventory: count bottles with decimals (2.3 = 2 full and 3 tenths of the open one) or with a scale, and see stock, minimum and shortfalls in bottles.",
          "Reports → Finance: kitchen and bar separately (sales, theoretical cost and actual cost for each) and Menu Engineering by area.",
          "The suggested price is now rounded to suit your currency (for example, to the next 0.50 in dollars or euros, instead of always to 5).",
          "Fixed inventory value and actual cost: they're now calculated with each container's price divided by its content.",
          "Delivery or card commission in the Recipe Sheet: enter the % the app or bank keeps and the suggested price covers it; you see the commission per dish and what you keep.",
          "Allergens: tick them on each ingredient and they show up automatically in your recipes, in the recipe PDFs and under each dish on the customer menu.",
          "New “Drinks menu” type, with Cocktails, Wines, Beers and Non-alcoholic drinks courses.",
          "Fixes: an inventory count now also updates products added by hand; prices per gram or milliliter show up to 4 decimals (they used to show 0.00); the course, classification, menu type and menu courses always appear in your language.",
        ],
      },
      da: {
        title: "Nyt i Gastrometrics: drikkevarer og bar",
        items: [
          "Kalkulér din bar, som du kalkulerer dit køkken: nye ingredienskategorier (spiritus, vin, fadøl og flaskeøl, sodavand og mixere) med deres typiske svind, og klassifikationerne “Bar · Cocktails / Vin / Øl / Alkoholfri / Kaffe og te” i Opskriftsarket.",
          "Når du vælger en barklassifikation, beregnes prisen med pour cost (typisk: cocktails 20 %, vin 30 %, øl 24 %), uden at ændre målet for dine retter.",
          "Ny knap “Sælg pr. glas eller flaske” i Ingredienser: opret et glas vin, en shot eller en flaske på sekunder med prisen pr. servering allerede beregnet.",
          "Barlager: tæl flasker med decimaler (2.3 = 2 hele og 3 tiendedele af den åbne) eller med vægt, og se lager, minimum og mangler i flasker.",
          "Rapporter → Økonomi: køkken og bar hver for sig (salg, teoretisk og faktisk omkostning for hver) og Menu Engineering pr. område.",
          "Den foreslåede pris afrundes nu efter din valuta (f.eks. til nærmeste 0.50 i dollar eller euro i stedet for altid til 5).",
          "Rettet lagerværdi og faktisk omkostning: de beregnes nu med hver beholders pris divideret med dens indhold.",
          "Provision til levering eller kort i Opskriftsarket: skriv den %, appen eller banken tager, og den foreslåede pris dækker den; du ser provisionen pr. ret, og hvad du har tilbage.",
          "Allergener: markér dem på hver ingrediens, så vises de automatisk i dine opskrifter, i opskriftens PDF'er og under hver ret på gæstemenuen.",
          "Ny menutype »Drikkekort« med serveringerne Cocktails, Vine, Øl og Alkoholfri drikke.",
          "Rettelser: en lageroptælling opdaterer nu også varer, der er tilføjet manuelt; priser pr. gram eller milliliter vises med op til 4 decimaler (før stod der 0.00); trin, klassifikation, menutype og serveringer vises altid på dit sprog.",
        ],
      },
      fr: {
        title: "Nouveautés de Gastrometrics : boissons et bar",
        items: [
          "Calculez les coûts de votre bar comme ceux de votre cuisine : nouvelles catégories d'ingrédients (spiritueux, vins, bière pression et en bouteille, sodas et mixers) avec leur perte typique, et classifications « Bar · Cocktails / Vins / Bières / Sans alcool / Café et thé » dans la Fiche technique.",
          "Quand vous choisissez une classification de bar, le prix est calculé avec le pour cost (typique : cocktails 20 %, vin 30 %, bière 24 %), sans toucher à l'objectif de vos plats.",
          "Nouveau bouton « Vendre au verre ou à la bouteille » dans Ingrédients : créez en quelques secondes la fiche d'un verre de vin, d'un shot ou d'une bouteille avec le coût par service déjà calculé.",
          "Inventaire du bar : comptez les bouteilles avec des décimales (2.3 = 2 pleines et 3 dixièmes de celle ouverte) ou à la balance, et voyez stock, minimum et manques en bouteilles.",
          "Rapports → Finances : cuisine et bar séparés (ventes, coût théorique et coût réel de chacun) et Menu Engineering par zone.",
          "Le prix suggéré est maintenant arrondi selon votre devise (par exemple au 0.50 supérieur en dollars ou en euros, au lieu de toujours à 5).",
          "Valeur d'inventaire et coût réel corrigés : ils sont désormais calculés avec le prix de chaque contenant divisé par son contenu.",
          "Commission de livraison ou de carte dans la Fiche Technique : indiquez le % que garde l'application ou la banque et le prix suggéré la couvre ; vous voyez la commission par plat et ce qu'il vous reste.",
          "Allergènes : cochez-les sur chaque ingrédient et ils apparaissent automatiquement dans vos recettes, dans les PDF de la fiche et sous chaque plat sur la carte client.",
          "Nouveau type de menu « Carte des boissons », avec les étapes Cocktails, Vins, Bières et Boissons sans alcool.",
          "Corrections : un comptage d'inventaire met désormais à jour aussi les produits ajoutés à la main ; les prix au gramme ou au millilitre affichent jusqu'à 4 décimales (avant : 0.00) ; l'étape, la classification, le type de menu et les étapes du menu s'affichent toujours dans votre langue.",
        ],
      },
      pt: {
        title: "Novidades no Gastrometrics: bebidas e bar",
        items: [
          "Custeie seu bar como custeia sua cozinha: novas categorias de ingrediente (destilados, vinhos, chope e cerveja engarrafada, refrigerantes e mixers) com sua perda típica, e classificações “Bar · Coquetéis / Vinhos / Cervejas / Sem álcool / Café e chá” na Ficha Técnica.",
          "Ao escolher uma classificação de bar, o preço é calculado com pour cost (o típico: drinks 20%, vinho 30%, cerveja 24%), sem mexer no objetivo dos seus pratos.",
          "Novo botão “Vender por taça ou garrafa” em Ingredientes: crie em segundos a ficha de uma taça de vinho, uma dose ou uma garrafa com o custo por dose já calculado.",
          "Inventário de bar: conte garrafas com decimais (2.3 = 2 inteiras e 3 décimos da aberta) ou com balança, e veja estoque, mínimo e faltas em garrafas.",
          "Relatórios → Finanças: cozinha e bar separados (vendas, custo teórico e custo real de cada um) e Menu Engineering por área.",
          "O preço sugerido agora é arredondado de acordo com sua moeda (por exemplo, para o próximo 0.50 em dólares ou euros, em vez de sempre para 5).",
          "Corrigidos o valor do inventário e o custo real: agora são calculados com o preço de cada embalagem dividido pelo seu conteúdo.",
          "Comissão de delivery ou cartão na Ficha Técnica: informe o % que o app ou o banco fica e o preço sugerido a cobre; você vê a comissão por prato e quanto sobra.",
          "Alergênicos: marque-os em cada ingrediente e eles aparecem sozinhos nas suas receitas, nos PDFs da ficha e embaixo de cada prato no cardápio do cliente.",
          "Novo tipo de cardápio «Carta de bebidas», com as etapas Coquetéis, Vinhos, Cervejas e Bebidas sem álcool.",
          "Correções: uma contagem de estoque agora também atualiza os produtos adicionados à mão; os preços por grama ou mililitro mostram até 4 casas decimais (antes apareciam como 0.00); a etapa, a classificação, o tipo de cardápio e as etapas do cardápio aparecem sempre no seu idioma.",
        ],
      },
      zh: {
        title: "Gastrometrics 新功能：饮品与酒吧",
        items: [
          "像核算厨房一样核算酒吧：新增食材分类（烈酒、葡萄酒、生啤与瓶装啤酒、软饮与调酒辅料）并带有典型损耗，配方表中新增“酒吧 · 鸡尾酒 / 葡萄酒 / 啤酒 / 无酒精饮品 / 咖啡与茶”分类。",
          "选择酒吧分类后，售价按酒水成本率计算（常见值：鸡尾酒 20%、葡萄酒 30%、啤酒 24%），不会改变菜品的目标值。",
          "食材页新增“按杯或按瓶销售”按钮：几秒内创建一杯葡萄酒、一口杯或一整瓶的配方，每份成本已自动计算。",
          "酒吧库存：可用小数按瓶盘点（2.3 = 2 瓶整瓶加开封那瓶的十分之三）或用秤称重，并以瓶为单位查看库存、最低量和短缺。",
          "报表 → 财务：厨房与酒吧分开显示（各自的销售额、理论成本和实际成本），菜单工程也可按区域查看。",
          "建议售价现在会按你的货币取整（例如美元或欧元取到下一个 0.50，而不再总是取到 5）。",
          "已修正库存价值和实际成本：现在按每个包装的价格除以其容量计算。",
          "技术配方表新增外卖或刷卡佣金：填写平台或银行抽取的百分比，建议售价会将其覆盖；你可以看到每道菜的佣金和实得金额。",
          "过敏原：在每种食材上勾选，它们会自动显示在你的配方、配方 PDF 以及客人菜单上每道菜的下方。",
          "新增“饮品单”菜单类型，包含 鸡尾酒、葡萄酒、啤酒 和 无酒精饮品 阶段。",
          "修复：库存盘点现在也会更新手动添加的产品；每克或每毫升的价格最多显示 4 位小数（以前显示为 0.00）；阶段、分类、菜单类型和菜单阶段始终以你的语言显示。",
        ],
      },
    },
  },
  {
    version: "2026-09-28",
    content: {
      es: {
        title: "Novedades en Gastrometrics",
        items: [
          "Tu receta ya no se pierde: mientras creas una receta en Ficha Técnica, se guarda sola por 24 horas. Si cierras la pestaña o te vas a otro módulo, al volver la encuentras tal como la dejaste, incluso desde otro dispositivo.",
          "Nuevo botón «Limpiar ficha» para dejar la Ficha Técnica en blanco y empezar una receta desde cero.",
          "Manual de usuario completamente rediseñado y reescrito en los 6 idiomas, con capturas nuevas, índice por capítulos y ejemplos paso a paso. Ábrelo desde Configuración → Manual de usuario (PDF).",
          "Recordatorios útiles por correo (opcionales): si llevas unos días sin entrar, te avisamos de una receta sin terminar, de tu próximo conteo de inventario, de revisar tus reportes o de actualizar precios. Nunca más de uno cada pocos días y con baja en un clic.",
          "Todos los correos y las fechas de la app ahora respetan siempre el idioma que tienes seleccionado.",
          "El plan Sous Chef ahora incluye Equipo: invita a 1 persona con permisos por función (Chef Ejecutivo, hasta 4).",
          "Nuevo en Inventario: stock teórico. Cada producto muestra cuánto debería quedar según tus ventas registradas y, al contar de nuevo, la diferencia con lo esperado para detectar mermas o faltantes.",
          "Las órdenes de compra generadas desde un menú o una receta ahora descuentan lo que ya tienes en inventario y calculan bien las cantidades de las subrecetas.",
        ],
      },
      en: {
        title: "What's new in Gastrometrics",
        items: [
          "Your recipe is never lost: while you create a recipe in the Recipe Sheet, it's saved automatically for 24 hours. If you close the tab or go to another module, it's waiting for you exactly as you left it, even on another device.",
          "New “Clear sheet” button to reset the Recipe Sheet and start a recipe from scratch.",
          "The user manual has been completely redesigned and rewritten in all 6 languages, with new screenshots, chapter index and step-by-step examples. Open it from Settings → User manual (PDF).",
          "Helpful email reminders (optional): if you haven't signed in for a few days, we'll remind you about an unfinished recipe, your next inventory count, checking your reports or updating prices. Never more than one every few days, with one-click unsubscribe.",
          "All emails and dates in the app now always follow the language you have selected.",
          "The Sous Chef plan now includes Team: invite 1 person with per-tool permissions (Chef Ejecutivo, up to 4).",
          "New in Inventory: theoretical stock. Each item shows how much should be left based on your recorded sales and, when you count again, the difference from what was expected, so you can spot waste or missing stock.",
          "Purchase orders generated from a menu or recipe now subtract what you already have in inventory and calculate sub-recipe quantities correctly.",
        ],
      },
      da: {
        title: "Nyheder i Gastrometrics",
        items: [
          "Din opskrift går aldrig tabt: mens du opretter en opskrift i Opskriftsark, gemmes den automatisk i 24 timer. Lukker du fanen eller går til et andet modul, venter den på dig præcis som du forlod den, også på en anden enhed.",
          "Ny knap »Ryd arket« til at nulstille Opskriftsark og starte en opskrift forfra.",
          "Brugermanualen er fuldstændig redesignet og omskrevet på alle 6 sprog med nye skærmbilleder, kapitelindeks og eksempler trin for trin. Åbn den fra Indstillinger → Brugermanual (PDF).",
          "Nyttige påmindelser via e-mail (valgfrit): har du ikke været logget ind i nogle dage, minder vi dig om en ufærdig opskrift, din næste lageroptælling, at se dine rapporter eller at opdatere priser. Aldrig mere end én med få dages mellemrum og med afmelding med ét klik.",
          "Alle e-mails og datoer i appen følger nu altid det sprog, du har valgt.",
          "Sous Chef-planen inkluderer nu Team: invitér 1 person med rettigheder pr. værktøj (Chef Ejecutivo: op til 4).",
          "Nyt i Lager: teoretisk lager. Hver vare viser, hvor meget der burde være tilbage ud fra dine registrerede salg, og ved næste optælling afvigelsen fra det forventede, så du kan opdage svind eller manko.",
          "Indkøbsordrer genereret fra en menu eller opskrift trækker nu det fra, du allerede har på lager, og beregner mængderne for underopskrifter korrekt.",
        ],
      },
      fr: {
        title: "Nouveautés de Gastrometrics",
        items: [
          "Votre recette n'est plus jamais perdue : pendant que vous créez une recette dans la Fiche Technique, elle est enregistrée automatiquement pendant 24 heures. Si vous fermez l'onglet ou passez à un autre module, vous la retrouvez telle quelle, même sur un autre appareil.",
          "Nouveau bouton « Vider la fiche » pour remettre la Fiche Technique à blanc et repartir de zéro.",
          "Le manuel utilisateur a été entièrement repensé et réécrit dans les 6 langues, avec de nouvelles captures, un sommaire par chapitres et des exemples pas à pas. Ouvrez-le depuis Paramètres → Manuel utilisateur (PDF).",
          "Des rappels utiles par e-mail (facultatifs) : si vous ne vous êtes pas connecté depuis quelques jours, nous vous rappelons une recette inachevée, votre prochain inventaire, la consultation de vos rapports ou la mise à jour de vos prix. Jamais plus d'un tous les quelques jours, avec désabonnement en un clic.",
          "Tous les e-mails et les dates de l'application respectent désormais toujours la langue que vous avez choisie.",
          "Le forfait Sous Chef inclut désormais l'Équipe : invitez 1 personne avec des droits par outil (Chef Ejecutivo : jusqu'à 4).",
          "Nouveau dans Inventaire : le stock théorique. Chaque produit indique ce qu'il devrait rester d'après vos ventes enregistrées et, au comptage suivant, l'écart avec ce qui était attendu pour repérer pertes ou manquants.",
          "Les commandes d'achat générées depuis un menu ou une recette déduisent désormais ce que vous avez déjà en stock et calculent correctement les quantités des sous-recettes.",
        ],
      },
      pt: {
        title: "Novidades na Gastrometrics",
        items: [
          "Sua receita não se perde mais: enquanto você cria uma receita na Ficha Técnica, ela é salva automaticamente por 24 horas. Se fechar a aba ou for para outro módulo, ela espera por você do jeito que deixou, até em outro dispositivo.",
          "Novo botão «Limpar ficha» para deixar a Ficha Técnica em branco e começar uma receita do zero.",
          "O manual do usuário foi totalmente redesenhado e reescrito nos 6 idiomas, com novas capturas de tela, sumário por capítulos e exemplos passo a passo. Abra em Configurações → Manual do usuário (PDF).",
          "Lembretes úteis por e-mail (opcionais): se você passar alguns dias sem entrar, avisamos sobre uma receita não finalizada, sua próxima contagem de estoque, revisar seus relatórios ou atualizar preços. Nunca mais de um a cada poucos dias, com cancelamento em um clique.",
          "Todos os e-mails e datas do app agora seguem sempre o idioma que você selecionou.",
          "O plano Sous Chef agora inclui Equipe: convide 1 pessoa com permissões por ferramenta (Chef Ejecutivo: até 4).",
          "Novo no Estoque: estoque teórico. Cada produto mostra quanto deveria sobrar segundo as vendas registradas e, na próxima contagem, a diferença em relação ao esperado, para detectar perdas ou faltas.",
          "Os pedidos de compra gerados a partir de um cardápio ou receita agora descontam o que você já tem em estoque e calculam corretamente as quantidades das sub-receitas.",
        ],
      },
      zh: {
        title: "Gastrometrics 新功能",
        items: [
          "配方不再丢失：在技术配方表中创建配方时，内容会自动保存 24 小时。即使你关闭标签页或切换到其他模块，回来时也会原样恢复，在其他设备上同样可以找到。",
          "新增“清空技术配方表”按钮，可一键清空并从头开始新配方。",
          "用户手册已全面重新设计，并用 6 种语言重写，配有全新截图、章节目录和分步示例。可在 设置 → 用户手册（PDF）中打开。",
          "实用的邮件提醒（可选）：如果你几天没有登录，我们会提醒你未完成的配方、下一次库存盘点、查看报表或更新价格。每隔几天最多一封，并可一键退订。",
          "应用中的所有邮件和日期现在都会始终使用你所选择的语言。",
          "Sous Chef 套餐现已包含团队功能：可邀请 1 人并按工具分配权限（Chef Ejecutivo 套餐最多 4 人）。",
          "库存新功能：理论库存。每个产品会根据已登记的销售显示应剩数量，再次盘点时显示与预期的差异，帮助发现损耗或短缺。",
          "从菜单或配方生成的采购订单现在会扣除已有库存，并正确计算子配方的用量。",
        ],
      },
    },
  },
  {
    version: "2026-09-22",
    content: {
      es: {
        title: "Novedades en GastroMetrics",
        items: [
          "En la ventana de Ventas ahora hay un historial completo de tus ventas — agrupado por día, semana, mes o año, con un rango de fechas personalizable, y con un botón para exportarlo a PDF.",
          "Facturación a clientes ahora vive dentro de Ventas (pestaña \"Facturas\"), junto al registro manual y la importación de tu POS — antes era una pantalla aparte.",
          "Los números siempre se muestran con punto decimal en toda la app, sin importar la moneda que uses.",
          "Nuevo en Configuración: puedes descargar un respaldo completo de todo tu contenido (recetas, ingredientes, menús, y más) como un solo archivo, o borrar todo el contenido de tu cuenta si lo necesitas.",
          "Las facturas ahora incluyen un aviso claro de que no son un comprobante fiscal oficial, para que sepas exactamente qué es y qué no es este documento.",
        ],
      },
      en: {
        title: "What's new in GastroMetrics",
        items: [
          "The Sales screen now has a full history of your sales — grouped by day, week, month or year, with a customizable date range, and a button to export it to PDF.",
          "Customer invoicing now lives inside Sales (the \"Invoices\" tab), next to manual entry and POS import — it used to be a separate screen.",
          "Numbers always show a decimal point throughout the app, no matter which currency you use.",
          "New in Settings: you can download a complete backup of all your content (recipes, ingredients, menus, and more) as a single file, or delete all your account's content if you need to.",
          "Invoices now include a clear notice that they're not an official tax document, so you know exactly what this document is and isn't.",
        ],
      },
      da: {
        title: "Nyheder i GastroMetrics",
        items: [
          "Salg-skærmen har nu en fuld historik over dine salg — grupperet efter dag, uge, måned eller år, med et brugerdefinerbart datointerval, og en knap til at eksportere det til PDF.",
          "Fakturering til kunder findes nu inde i Salg (fanen \"Fakturering\"), ved siden af manuel registrering og POS-import — det var tidligere en separat skærm.",
          "Tal viser altid punktum som decimaltegn i hele appen, uanset hvilken valuta du bruger.",
          "Nyt i Indstillinger: du kan downloade en komplet sikkerhedskopi af alt dit indhold (opskrifter, ingredienser, menuer og mere) som én fil, eller slette alt indhold på din konto, hvis du har brug for det.",
          "Fakturaer indeholder nu en tydelig besked om, at de ikke er et officielt skattebilag, så du ved præcis, hvad dokumentet er — og ikke er.",
        ],
      },
      fr: {
        title: "Nouveautés de GastroMetrics",
        items: [
          "L'écran Ventes affiche maintenant un historique complet de vos ventes — regroupé par jour, semaine, mois ou année, avec une période personnalisable, et un bouton pour l'exporter en PDF.",
          "La facturation aux clients vit maintenant dans Ventes (onglet \"Factures\"), à côté de la saisie manuelle et de l'import POS — c'était auparavant un écran séparé.",
          "Les nombres affichent toujours un point comme séparateur décimal dans toute l'application, quelle que soit la devise utilisée.",
          "Nouveau dans Paramètres : vous pouvez télécharger une sauvegarde complète de tout votre contenu (recettes, ingrédients, menus, et plus) en un seul fichier, ou supprimer tout le contenu de votre compte si besoin.",
          "Les factures incluent désormais un avis clair indiquant qu'elles ne sont pas un document fiscal officiel, pour que vous sachiez exactement ce qu'est ce document — et ce qu'il n'est pas.",
        ],
      },
      pt: {
        title: "Novidades no GastroMetrics",
        items: [
          "A tela de Vendas agora tem um histórico completo das suas vendas — agrupado por dia, semana, mês ou ano, com um período personalizável, e um botão para exportar em PDF.",
          "O faturamento a clientes agora vive dentro de Vendas (aba \"Faturas\"), junto ao registro manual e à importação do seu PDV — antes era uma tela separada.",
          "Os números sempre mostram ponto decimal em todo o app, não importa qual moeda você use.",
          "Novo em Configurações: você pode baixar um backup completo de todo o seu conteúdo (receitas, ingredientes, cardápios e mais) em um único arquivo, ou apagar todo o conteúdo da sua conta se precisar.",
          "As faturas agora incluem um aviso claro de que não são um comprovante fiscal oficial, para que você saiba exatamente o que este documento é — e o que não é.",
        ],
      },
      zh: {
        title: "GastroMetrics 更新内容",
        items: [
          "销售界面现在有完整的销售历史记录——可以按日、周、月或年分组，支持自定义日期范围，还可以一键导出为PDF。",
          "客户开票功能现已并入销售模块（“发票”标签页），和手动登记、POS导入放在一起——以前是单独的一个页面。",
          "无论使用哪种货币，全应用的数字始终使用小数点显示。",
          "设置中的新功能：你可以将全部内容（配方、食材、菜单等）一键下载为一个完整的备份文件，也可以在需要时删除账户中的全部内容。",
          "发票现在会清楚提示这不是官方税务凭证，让你准确了解这份文件是什么、不是什么。",
        ],
      },
    },
  },
  {
    version: "2026-09-21b",
    content: {
      es: {
        title: "Novedades en GastroMetrics",
        items: [
          "El manual de usuario (Configuración → Manual de usuario) se rehízo por completo, con capturas reales de la app tal como se ve hoy — antes tenía pantallas viejas de hace varias actualizaciones.",
          "El manual ahora también explica el candado por plan en el menú y cómo instalar GastroMetrics como app en tu celular, dos cosas que no existían cuando se escribió la versión anterior.",
        ],
      },
      en: {
        title: "What's new in GastroMetrics",
        items: [
          "The user manual (Settings → User manual) was completely rebuilt, with real screenshots of the app as it looks today — the old version had screens from several updates ago.",
          "The manual now also explains the plan lock in the menu and how to install GastroMetrics as an app on your phone, two things that didn't exist when the previous version was written.",
        ],
      },
      da: {
        title: "Nyheder i GastroMetrics",
        items: [
          "Brugermanualen (Indstillinger → Brugermanual) blev bygget helt om, med rigtige skærmbilleder af appen, som den ser ud i dag — den gamle version havde skærme fra flere opdateringer siden.",
          "Manualen forklarer nu også hængelåsen pr. plan i menuen, og hvordan du installerer GastroMetrics som en app på din telefon — to ting, der ikke fandtes, da den forrige version blev skrevet.",
        ],
      },
      fr: {
        title: "Nouveautés de GastroMetrics",
        items: [
          "Le manuel de l'utilisateur (Paramètres → Manuel utilisateur) a été entièrement refait, avec de vraies captures d'écran de l'application telle qu'elle est aujourd'hui — l'ancienne version montrait des écrans datant de plusieurs mises à jour.",
          "Le manuel explique maintenant aussi le cadenas par forfait dans le menu et comment installer GastroMetrics comme application sur votre téléphone, deux choses qui n'existaient pas quand la version précédente a été écrite.",
        ],
      },
      pt: {
        title: "Novidades no GastroMetrics",
        items: [
          "O manual do usuário (Configurações → Manual do usuário) foi totalmente refeito, com capturas reais do app como ele é hoje — a versão antiga tinha telas de várias atualizações atrás.",
          "O manual agora também explica o cadeado por plano no menu e como instalar o GastroMetrics como app no seu celular, duas coisas que não existiam quando a versão anterior foi escrita.",
        ],
      },
      zh: {
        title: "GastroMetrics 更新内容",
        items: [
          "用户手册（设置 → 用户手册）已经完全重做，使用了应用当前真实界面的截图——旧版本里的截图还是好几次更新之前的。",
          "手册现在还说明了菜单中按套餐显示的锁定状态，以及如何将 GastroMetrics 安装到手机上作为应用使用——这两项功能在上一版手册编写时还不存在。",
        ],
      },
    },
  },
  {
    version: "2026-09-21",
    content: {
      es: {
        title: "Novedades en GastroMetrics",
        items: [
          "Ahora se ve claramente qué partes de la app están disponibles en tu plan: los módulos que tu plan no incluye aparecen \"apagados\" en el menú, con un mensaje que explica desde qué plan se desbloquean — en vez de descubrirlo recién al entrar.",
          "El tutorial de bienvenida ahora te guía paso a paso la primera vez: te lleva a cargar tus ingredientes y, al terminar, un botón te lleva directo a crear tu primera Ficha Técnica.",
          "Corregimos un error real en Inventario: editar un producto directo en la tabla (categoría, nombre, stock mínimo, precio) parecía guardarse pero el cambio se perdía en silencio. Ahora sí se guarda.",
          "Los campos de precio y cantidad de Ingredientes, Órdenes de Compra y Menús ya no aceptan números negativos por error.",
          "Si usas la app en otro idioma, el nombre de tu país en Configuración → Regional ahora se traduce de verdad (antes siempre aparecía en español).",
          "Corregimos la pantalla negra al abrir la app instalada en tu celular — ahora abre en blanco, como el resto de la marca. También aclaramos en la portada que GastroMetrics se puede instalar como app en tu celular.",
        ],
      },
      en: {
        title: "What's new in GastroMetrics",
        items: [
          "It's now clear which parts of the app your plan includes: modules your plan doesn't cover show up \"dimmed\" in the menu, with a message explaining which plan unlocks them — instead of finding out only after clicking in.",
          "The welcome tutorial now guides you step by step the first time: it takes you to load your ingredients, and when you finish, a button takes you straight to creating your first Recipe Sheet.",
          "Fixed a real bug in Inventory: editing a product directly in the table (category, name, minimum stock, price) looked like it saved, but the change was silently lost. It now saves correctly.",
          "Price and quantity fields in Ingredients, Purchase Orders, and Menus no longer accept negative numbers by mistake.",
          "If you use the app in another language, your country's name in Settings → Regional is now actually translated (it used to always show in Spanish).",
          "Fixed the black screen when opening the installed app on your phone — it now opens on white, matching the rest of the brand. We also made it clearer on the homepage that GastroMetrics can be installed as an app on your phone.",
        ],
      },
      da: {
        title: "Nyheder i GastroMetrics",
        items: [
          "Det er nu tydeligt, hvilke dele af appen din plan inkluderer: moduler din plan ikke dækker, vises \"nedtonet\" i menuen, med en besked, der forklarer hvilken plan der låser dem op — i stedet for først at opdage det efter at have klikket ind.",
          "Velkomst-tutorialen guider dig nu trin for trin første gang: den fører dig til at indlæse dine ingredienser, og når du er færdig, fører en knap dig direkte til at oprette dit første Opskriftsark.",
          "Rettet en reel fejl i Lager: at redigere et produkt direkte i tabellen (kategori, navn, minimumslager, pris) så ud til at gemme, men ændringen gik tabt i stilhed. Det gemmes nu korrekt.",
          "Pris- og mængdefelter i Ingredienser, Indkøbsordrer og Menuer accepterer ikke længere negative tal ved en fejl.",
          "Hvis du bruger appen på et andet sprog, bliver dit lands navn i Indstillinger → Regional nu rent faktisk oversat (det viste tidligere altid på spansk).",
          "Rettet den sorte skærm, når du åbner den installerede app på din telefon — den åbner nu i hvidt, ligesom resten af brandet. Vi har også gjort det tydeligere på forsiden, at GastroMetrics kan installeres som en app på din telefon.",
        ],
      },
      fr: {
        title: "Nouveautés de GastroMetrics",
        items: [
          "On voit désormais clairement quelles parties de l'application votre plan inclut : les modules que votre plan ne couvre pas apparaissent \"grisés\" dans le menu, avec un message expliquant à partir de quel plan ils se débloquent — au lieu de le découvrir seulement en cliquant dessus.",
          "Le tutoriel de bienvenue vous guide maintenant pas à pas la première fois : il vous amène à charger vos ingrédients, puis, à la fin, un bouton vous mène directement à la création de votre première Fiche Technique.",
          "Correction d'un vrai bug dans Inventaire : modifier un produit directement dans le tableau (catégorie, nom, stock minimum, prix) semblait s'enregistrer, mais le changement était perdu silencieusement. Cela s'enregistre maintenant correctement.",
          "Les champs de prix et de quantité dans Ingrédients, Commandes d'achat et Menus n'acceptent plus les nombres négatifs par erreur.",
          "Si vous utilisez l'application dans une autre langue, le nom de votre pays dans Paramètres → Régional est maintenant vraiment traduit (il s'affichait toujours en espagnol auparavant).",
          "Correction de l'écran noir à l'ouverture de l'application installée sur votre téléphone — elle s'ouvre maintenant en blanc, comme le reste de la marque. Nous avons aussi précisé sur la page d'accueil que GastroMetrics peut être installée comme application sur votre téléphone.",
        ],
      },
      pt: {
        title: "Novidades no GastroMetrics",
        items: [
          "Agora fica claro quais partes do app o seu plano inclui: os módulos que seu plano não cobre aparecem \"apagados\" no menu, com uma mensagem explicando a partir de qual plano eles são desbloqueados — em vez de descobrir isso só depois de clicar.",
          "O tutorial de boas-vindas agora te guia passo a passo na primeira vez: ele te leva a cadastrar seus ingredientes e, ao terminar, um botão te leva direto para criar sua primeira Ficha Técnica.",
          "Corrigimos um bug real no Inventário: editar um produto direto na tabela (categoria, nome, estoque mínimo, preço) parecia salvar, mas a mudança era perdida em silêncio. Agora salva corretamente.",
          "Os campos de preço e quantidade em Ingredientes, Ordens de Compra e Menus não aceitam mais números negativos por engano.",
          "Se você usa o app em outro idioma, o nome do seu país em Configurações → Regional agora é traduzido de verdade (antes sempre aparecia em espanhol).",
          "Corrigimos a tela preta ao abrir o app instalado no seu celular — agora ele abre em branco, como o resto da marca. Também deixamos mais claro na página inicial que o GastroMetrics pode ser instalado como app no seu celular.",
        ],
      },
      zh: {
        title: "GastroMetrics 更新内容",
        items: [
          "现在可以清楚地看到你的套餐包含哪些功能：套餐未包含的模块会在菜单中显示为“变暗”状态，并提示需要升级到哪个套餐才能解锁——不用点进去才发现打不开。",
          "首次使用时，欢迎教程现在会一步步引导你：先带你去录入食材，完成后有一个按钮直接带你创建第一份技术配方表。",
          "修复了库存模块的一个真实问题：直接在表格中编辑产品（分类、名称、最低库存、价格）看起来保存了，但改动其实被悄悄丢失了。现在可以正确保存。",
          "食材、采购订单和菜单中的价格与数量字段，不再会因误操作而接受负数。",
          "如果你使用其他语言，现在“设置 → 地区”中的国家名称会真正被翻译（以前一直显示西班牙语）。",
          "修复了打开手机上已安装的应用时出现黑屏的问题——现在会以白色背景打开，与品牌其余部分保持一致。我们还在首页更清楚地说明了 GastroMetrics 可以作为应用安装到手机上。",
        ],
      },
    },
  },
  {
    version: "2026-09-15",
    content: {
      es: {
        title: "Novedades en GastroMetrics",
        items: [
          "La app está más traducida que nunca: se corrigieron textos que quedaban en español sin importar el idioma elegido (menú inferior en el celular, actividad reciente, plantilla de importación de ingredientes, y más).",
          "El manual de usuario completo ahora se puede ver y descargar en PDF directo desde Configuración, sin salir de tu cuenta.",
          "Si tu cuenta ya existía antes de que pudieras elegir recibir novedades por correo, ahora las recibes por default — puedes desactivarlo en cualquier momento desde Configuración → Notificaciones.",
          "Se quitó el interruptor de \"Notificaciones SMS\" de Configuración: nunca hizo nada, así que no tenía sentido dejarlo.",
        ],
      },
      en: {
        title: "What's new in GastroMetrics",
        items: [
          "The app is more translated than ever: fixed text that stayed in Spanish no matter which language you picked (mobile bottom navigation, recent activity, ingredient import template, and more).",
          "The full user manual can now be viewed and downloaded as a PDF right from Settings, without leaving your account.",
          "If your account existed before you could choose to receive product updates by email, you now receive them by default — you can turn it off anytime from Settings → Notifications.",
          "Removed the \"SMS notifications\" toggle from Settings: it never actually did anything, so there was no point keeping it.",
        ],
      },
      da: {
        title: "Nyheder i GastroMetrics",
        items: [
          "Appen er mere oversat end nogensinde: rettet tekst, der blev på spansk uanset hvilket sprog du valgte (bundnavigation på mobil, seneste aktivitet, skabelon til import af ingredienser, og mere).",
          "Hele brugermanualen kan nu ses og downloades som PDF direkte fra Indstillinger, uden at forlade din konto.",
          "Hvis din konto eksisterede, før du kunne vælge at få produktnyheder via e-mail, får du dem nu som standard — du kan slå det fra når som helst fra Indstillinger → Notifikationer.",
          "Fjernet \"SMS-notifikationer\"-kontakten fra Indstillinger: den gjorde faktisk aldrig noget, så der var ingen grund til at beholde den.",
        ],
      },
      fr: {
        title: "Nouveautés de GastroMetrics",
        items: [
          "L'application est plus traduite que jamais : correction de textes qui restaient en espagnol quelle que soit la langue choisie (navigation mobile en bas d'écran, activité récente, modèle d'importation d'ingrédients, et plus encore).",
          "Le manuel utilisateur complet peut désormais être consulté et téléchargé en PDF directement depuis Paramètres, sans quitter votre compte.",
          "Si votre compte existait avant que vous puissiez choisir de recevoir les nouveautés par e-mail, vous les recevez maintenant par défaut — vous pouvez désactiver cela à tout moment depuis Paramètres → Notifications.",
          "Suppression du bouton \"Notifications SMS\" dans Paramètres : il ne faisait en réalité rien, donc il n'y avait aucune raison de le garder.",
        ],
      },
      pt: {
        title: "Novidades no GastroMetrics",
        items: [
          "O app está mais traduzido do que nunca: corrigimos textos que ficavam em espanhol independente do idioma escolhido (navegação inferior no celular, atividade recente, modelo de importação de ingredientes, e mais).",
          "O manual do usuário completo agora pode ser visualizado e baixado em PDF direto em Configurações, sem sair da sua conta.",
          "Se sua conta já existia antes de você poder escolher receber novidades por e-mail, agora você as recebe por padrão — pode desativar isso a qualquer momento em Configurações → Notificações.",
          "Removemos o botão \"Notificações por SMS\" de Configurações: ele nunca fazia nada de fato, então não fazia sentido mantê-lo.",
        ],
      },
      zh: {
        title: "GastroMetrics 更新内容",
        items: [
          "应用的多语言支持比以往更完善：修复了之前无论选择哪种语言都仍显示西班牙语的文字（手机底部导航栏、最近活动记录、食材导入模板等）。",
          "现在可以直接在“设置”中在线查看并下载完整的PDF用户手册，无需离开你的账户。",
          "如果你的账户是在可以选择接收产品更新邮件功能上线之前创建的，现在会默认为你开启此功能——你可以随时在“设置 → 通知”中关闭。",
          "移除了“设置”中的“短信通知”开关：它其实从未真正起作用，留着也没有意义。",
        ],
      },
    },
  },
  {
    version: "2026-09-14",
    content: {
      es: {
        title: "Novedades en GastroMetrics",
        items: [
          "El Dashboard ahora te dice qué hacer hoy: ingredientes bajo mínimo, recetas sin precio de venta y tu margen promedio — un clic te lleva directo a cada uno.",
          "Las subrecetas ya no muestran precio de venta ni desglose de ganancia en su ficha — solo el costo real, que es lo único que les aplica.",
          "La Ficha Técnica avisa cuando un dato parece un error (por ejemplo, una cantidad muy alta comparada con el rendimiento) antes de que llegue a un PDF.",
          "Nueva variante \"Ficha Rápida\" para compartir con un proveedor o socio, sin costos ni precios.",
          "Puedes elegir si quieres recibir estas novedades por correo desde Configuración → Notificaciones.",
        ],
      },
      en: {
        title: "What's new in GastroMetrics",
        items: [
          "The Dashboard now tells you what to do today: ingredients below minimum, recipes with no sale price, and your average margin — one click takes you to each.",
          "Sub-recipes no longer show a sale price or profit breakdown on their sheet — just the real cost, which is the only thing that applies to them.",
          "The recipe sheet warns you when a number looks like a mistake (for example, a quantity far too high for the declared yield) before it reaches a PDF.",
          "New \"Quick Sheet\" variant for sharing with a supplier or partner, with no costs or prices.",
          "You can choose whether to receive these updates by email from Settings → Notifications.",
        ],
      },
      da: {
        title: "Nyheder i GastroMetrics",
        items: [
          "Dashboardet fortæller dig nu, hvad du skal gøre i dag: ingredienser under minimum, opskrifter uden salgspris og din gennemsnitlige avance — et klik fører dig direkte til hver.",
          "Delopskrifter viser ikke længere salgspris eller avancefordeling på deres blad — kun den rigtige omkostning, som er det eneste, der gælder for dem.",
          "Det tekniske blad advarer, når et tal ser ud som en fejl (for eksempel en mængde, der er alt for høj i forhold til det angivne udbytte), inden det når en PDF.",
          "Ny variant \"Hurtigt Ark\" til at dele med en leverandør eller partner, uden omkostninger eller priser.",
          "Du kan vælge, om du vil have disse nyheder via e-mail, fra Indstillinger → Notifikationer.",
        ],
      },
      fr: {
        title: "Nouveautés de GastroMetrics",
        items: [
          "Le tableau de bord vous dit maintenant quoi faire aujourd'hui : ingrédients sous le minimum, recettes sans prix de vente et votre marge moyenne — un clic vous mène directement à chacun.",
          "Les sous-recettes n'affichent plus de prix de vente ni de répartition du profit sur leur fiche — seulement le coût réel, la seule chose qui les concerne.",
          "La fiche technique vous alerte quand un chiffre semble être une erreur (par exemple, une quantité bien trop élevée par rapport au rendement déclaré) avant qu'il n'arrive dans un PDF.",
          "Nouvelle variante \"Fiche Rapide\" pour partager avec un fournisseur ou un partenaire, sans coûts ni prix.",
          "Vous pouvez choisir de recevoir ou non ces nouveautés par e-mail depuis Paramètres → Notifications.",
        ],
      },
      pt: {
        title: "Novidades no GastroMetrics",
        items: [
          "O Dashboard agora te diz o que fazer hoje: ingredientes abaixo do mínimo, receitas sem preço de venda e sua margem média — um clique leva direto a cada um.",
          "As sub-receitas não mostram mais preço de venda nem detalhamento de lucro na sua ficha — só o custo real, que é o único que se aplica a elas.",
          "A Ficha Técnica avisa quando um dado parece um erro (por exemplo, uma quantidade muito alta comparada com o rendimento) antes de chegar a um PDF.",
          "Nova variante \"Ficha Rápida\" para compartilhar com um fornecedor ou sócio, sem custos nem preços.",
          "Você pode escolher se quer receber essas novidades por e-mail em Configurações → Notificações.",
        ],
      },
      zh: {
        title: "GastroMetrics 更新内容",
        items: [
          "仪表盘现在会告诉你今天该做什么：低于最低库存的食材、没有销售价格的配方，以及你的平均利润率——点击即可直达每一项。",
          "子配方的页面不再显示销售价格或利润明细——只显示真实成本，这才是唯一适用于它们的信息。",
          "技术配方表会在数据看起来像错误时提前提醒你（例如某个用量相对产量明显过高），避免它出现在 PDF 里。",
          "新增“快速单据”版本，用于与供应商或合伙人分享，不含成本和价格。",
          "你可以在“设置 → 通知”中选择是否要通过邮件接收这些更新。",
        ],
      },
    },
  },
]

export const LATEST_CHANGELOG_VERSION = CHANGELOG[0].version

export function getChangelogContent(language: LanguageCode) {
  const entry = CHANGELOG[0]
  return entry.content[language] || entry.content.es
}

/** Una novedad por versión (la última si no existe). */
export function getChangelogEntry(version?: string | null): ChangelogEntry {
  return CHANGELOG.find((e) => e.version === version) ?? CHANGELOG[0]
}

/** Fecha (YYYY-MM-DD) de una versión como «2026-10-26c». */
export function changelogDate(version: string): string {
  return version.slice(0, 10)
}

/** Novedades de los últimos `days` días (como mucho `max`), para «Notificaciones» (docs/208). */
export function getRecentChangelog(now = new Date(), days = 30, max = 3): ChangelogEntry[] {
  const limit = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10)
  return CHANGELOG.filter((e) => changelogDate(e.version) >= limit).slice(0, max)
}

/** Novedades de la cuenta: omite lo que ya existía al registrarse. Las cuentas antiguas
 * sin marca siguen viendo las novedades habituales; no se adivina la fecha. */
export function getAccountRecentChangelog(metadata: Record<string, unknown> | null | undefined, now = new Date(), days = 30, max = 3): ChangelogEntry[] {
  const limit = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10)
  return newerChangelogEntries(CHANGELOG, metadata).filter((entry) => changelogDate(entry.version) >= limit).slice(0, max)
}

export function latestChangelogApplies(metadata: Record<string, unknown> | null | undefined): boolean {
  return newerChangelogEntries(CHANGELOG, metadata).length > 0
}

/** Enlace al tutorial de la última novedad (docs/167). */
export function getLatestTutorialHref(): string | null {
  return CHANGELOG[0].tutorialHref ?? null
}

/**
 * Entradas para el correo de novedades (docs/142): de la más reciente hasta
 * `sinceVersion` incluida. Antes el correo llevaba solo la última entrada, así que si
 * se publicaban varias antes de enviar, las anteriores nunca llegaban a nadie.
 * Versión desconocida o vacía → solo la última.
 */
export function getChangelogEntriesSince(sinceVersion?: string | null): ChangelogEntry[] {
  const index = sinceVersion ? CHANGELOG.findIndex((e) => e.version === sinceVersion) : -1
  return index >= 0 ? CHANGELOG.slice(0, index + 1) : CHANGELOG.slice(0, 1)
}

/** Por defecto el correo incluye todas las entradas del mismo día que la última. */
export function getDefaultEmailSinceVersion(): string {
  const day = CHANGELOG[0].version.slice(0, 10)
  let since = CHANGELOG[0].version
  for (const entry of CHANGELOG) {
    if (entry.version.slice(0, 10) !== day) break
    since = entry.version
  }
  return since
}
