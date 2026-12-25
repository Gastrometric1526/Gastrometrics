import type { LanguageCode } from "@/lib/i18n/translations"
import type { Guide } from "./catalog"
import type { HelpEntry } from "@/lib/support/core"
type Copy={title:string;body:string}
// Fixed localized wording for new contextual triggers; full localized manual
// section is the authority for deeper explanations. No runtime translation or AI.
const localized:Record<string,Record<Exclude<LanguageCode,"es">,readonly [string,string]>>={
 "bienvenida-03":{
 en:["You have your first recipe cost","Connect your ingredients and recipes with the tools in your plan."],da:["Du har din første opskriftspris","Forbind ingredienser og opskrifter med værktøjerne i dit abonnement."],fr:["Vous avez votre premier coût de recette","Reliez ingrédients et recettes aux outils de votre offre."],pt:["Você já tem o primeiro custo","Conecte ingredientes e receitas às ferramentas do seu plano."],zh:["已算出第一个配方成本","将食材和配方与方案内的工具连接起来。"]},
 "compras-02":{
 en:["Have you made a shopping list?","Create a purchase order with the options included in your plan."],da:["Har du lavet din indkøbsliste?","Opret en indkøbsordre med mulighederne i dit abonnement."],fr:["Avez-vous votre liste d’achats ?","Créez une commande avec les options incluses dans votre offre."],pt:["Já tem sua lista de compras?","Crie um pedido com as opções incluídas no seu plano."],zh:["准备好采购清单了吗？","使用方案内的选项创建采购订单。"]},
 "extra-11":{
 en:["Your control center","Review the available administration areas and indicators."],da:["Dit kontrolcenter","Se de tilgængelige administrationsområder og indikatorer."],fr:["Votre centre de contrôle","Consultez les sections de gestion et leurs indicateurs."],pt:["Seu centro de controle","Consulte as seções de gestão e seus indicadores."],zh:["控制中心","查看可用的管理区域及指标。"]},
 "extra-12":{
 en:["Review system health","Distinguish confirmed states from unknown data."],da:["Gennemgå systemets tilstand","Skeln mellem bekræftede tilstande og ukendte data."],fr:["Vérifiez la santé du système","Distinguez les états confirmés des données inconnues."],pt:["Revise a saúde do sistema","Diferencie estados confirmados de dados desconhecidos."],zh:["检查系统健康状态","区分已确认状态和未知数据。"]},
 "extra-13":{
 en:["Review platform accounts","Use filters and consult only the records needed."],da:["Se platformens konti","Brug filtre og se kun de nødvendige oplysninger."],fr:["Consultez les comptes","Utilisez les filtres et uniquement les données nécessaires."],pt:["Consulte as contas","Use filtros e consulte só os dados necessários."],zh:["查看平台账户","使用筛选器，仅查看所需记录。"]},
 "extra-14":{
 en:["Manage the support inbox","Organize conversations and review case status."],da:["Administrér supportindbakken","Organisér samtaler og gennemgå sagers status."],fr:["Gérez la boîte de support","Organisez les échanges et vérifiez l’état des dossiers."],pt:["Gerencie a caixa de suporte","Organize conversas e revise o andamento."],zh:["管理支持收件箱","整理对话并查看各事项状态。"]},
 "extra-15":{
 en:["Manage product announcements","Review audience, language and wording before publishing."],da:["Administrér meddelelser","Gennemgå målgruppe, sprog og tekst før offentliggørelse."],fr:["Gérez les annonces","Vérifiez public, langue et contenu avant publication."],pt:["Gerencie os avisos","Revise público, idioma e conteúdo antes de publicar."],zh:["管理产品公告","发布前检查受众、语言和内容。"]},
 "extra-16":{
 en:["Find system documentation","Open authorized manuals and maintenance references."],da:["Find systemdokumentation","Åbn godkendte manualer og vedligeholdelsesreferencer."],fr:["Retrouvez la documentation système","Ouvrez les manuels et références autorisés."],pt:["Encontre a documentação do sistema","Abra manuais e referências autorizadas."],zh:["查找系统文档","打开已授权的手册和维护参考。"]},
 "extra-17":{
 en:["Review actions and access","Check audit records without changing permissions automatically."],da:["Gennemgå handlinger og adgang","Kontrollér revisionsregistreringer uden automatiske rettighedsændringer."],fr:["Vérifiez actions et accès","Consultez les journaux sans modifier les permissions."],pt:["Revise ações e acessos","Consulte registros sem alterar permissões automaticamente."],zh:["查看操作与权限","检查审计记录，不自动更改权限。"]},
 "extra-18":{
 en:["Review sensitive operations","Consult checks and restrictions before taking action."],da:["Gennemgå følsomme handlinger","Læs kontroltrin og begrænsninger, før du handler."],fr:["Consultez les opérations sensibles","Vérifiez les contrôles et restrictions avant d’agir."],pt:["Consulte operações sensíveis","Revise verificações e restrições antes de agir."],zh:["查看敏感操作","操作前阅读检查事项与限制。"]},

 "menus-04":{
 en:["Have you planned your mise en place?","Organize the preparations for your menu by station."],da:["Har du planlagt din mise en place?","Organisér menuens forberedelser efter station."],fr:["Avez-vous préparé votre mise en place ?","Organisez les préparations du menu par poste."],pt:["Já preparou sua mise en place?","Organize as preparações do cardápio por estação."],zh:["准备好备料了吗？","按工位组织菜单所需的备料。"]},
 "ingredientes-06":{
 en:["Have you accounted for waste?","Include what is lost during trimming in the true recipe cost."],da:["Har du medregnet svind?","Medregn det, der går tabt ved rensning, i opskriftens reelle omkostning."],fr:["Avez-vous pris en compte les pertes ?","Incluez les pertes de parage dans le coût réel de la recette."],pt:["Já considerou as perdas?","Inclua as perdas da limpeza no custo real das receitas."],zh:["考虑损耗了吗？","将清理食材时的损耗计入配方的真实成本。"]},
 "inventario-11":{
 en:["Use the QR on your count sheet","Link the correct sheet and check the quantities before saving."],da:["Brug QR-koden på optællingsarket","Tilknyt det rigtige ark og tjek mængderne, før du gemmer."],fr:["Utilisez le QR de votre feuille de comptage","Associez la bonne feuille et vérifiez les quantités avant d’enregistrer."],pt:["Aproveite o QR da folha de contagem","Vincule a folha correta e confira as quantidades antes de salvar."],zh:["使用盘点表上的二维码","关联正确的盘点表，核对数量后再保存。"]},
 "inventario-12":{
 en:["What if you counted by scanning?","Scan linked products and confirm their quantities."],da:["Hvad med at tælle ved at scanne?","Scan de registrerede varer og bekræft mængderne."],fr:["Et si vous comptiez en scannant ?","Scannez les produits associés et confirmez les quantités."],pt:["Que tal contar escaneando?","Escaneie os produtos vinculados e confirme as quantidades."],zh:["试试扫码盘点？","扫描已关联的商品并确认数量。"]},
 "invita-01":{
 en:["Know a chef who could save time?","Give a month and earn one when their account meets the conditions."],da:["Kender du en kok, der kan spare tid?","Giv en måned og få en, når deres konto opfylder vilkårene."],fr:["Vous connaissez un cuisinier qui gagnerait du temps ?","Offrez un mois et gagnez-en un lorsque son compte remplit les conditions."],pt:["Conhece alguém que ganharia tempo?","Ofereça um mês e ganhe outro quando a conta cumprir as condições."],zh:["认识也想节省时间的厨师吗？","赠送一个月，对方账户满足条件后您也可获得一个月。"]},
 "inventario-03":{
 en:["How much is really in your storeroom?","Start with a physical count to know your stock."],da:["Hvor meget har du egentlig på lager?","Start med en fysisk optælling for at kende lagerbeholdningen."],fr:["Que contient vraiment votre réserve ?","Commencez par un comptage physique pour connaître votre stock."],pt:["Quanto você tem realmente no estoque?","Comece com uma contagem física para conhecer seu estoque."],zh:["仓库里实际有多少库存？","先进行实物盘点，了解真实库存。"]},
 "inventario-05":{
 en:["Organize counts by station","Count the products in each area without duplicating them."],da:["Organisér optællingen efter station","Tæl varerne i hvert område uden at tælle dem dobbelt."],fr:["Organisez le comptage par poste","Comptez les produits de chaque zone sans les dupliquer."],pt:["Organize a contagem por estação","Conte os produtos de cada área sem duplicá-los."],zh:["按工位组织盘点","盘点各区域的商品，避免重复计数。"]},
 "ingredientes-05":{
 en:["Already have an ingredient list?","Import your list rather than typing each item again."],da:["Har du allerede en ingrediensliste?","Importér listen i stedet for at skrive hver vare igen."],fr:["Vous avez déjà une liste d’ingrédients ?","Importez-la plutôt que de tout saisir de nouveau."],pt:["Já tem uma lista de ingredientes?","Importe a lista em vez de digitar cada item novamente."],zh:["已有食材清单？","导入清单，不必逐个重新输入。"]},
 "menus-02":{
 en:["Have you made your first menu?","Combine your recipes, servings and courses into one plan."],da:["Har du lavet din første menu?","Saml opskrifter, portioner og serveringer i én plan."],fr:["Avez-vous créé votre premier menu ?","Réunissez recettes, portions et services dans un plan."],pt:["Já criou seu primeiro cardápio?","Combine receitas, porções e etapas em um plano."],zh:["创建第一个菜单了吗？","组合配方、份数和菜品步骤。"]},
 "ingredientes-09":{
 en:["Review suggested allergens","Check suggestions against the actual product label."],da:["Gennemgå foreslåede allergener","Bekræft forslagene med produktets faktiske etiket."],fr:["Vérifiez les allergènes suggérés","Confirmez les suggestions avec l’étiquette réelle."],pt:["Revise os alérgenos sugeridos","Confirme as sugestões com o rótulo real."],zh:["检查建议的过敏原","依据商品实际标签确认建议。"]},
 "ficha-11":{
 en:["Have recipes on paper or Excel?","Import your recipes and review the data before saving."],da:["Har du opskrifter på papir eller i Excel?","Importér opskrifterne og gennemgå dataene, før du gemmer."],fr:["Des recettes sur papier ou Excel ?","Importez-les et vérifiez les données avant d’enregistrer."],pt:["Tem receitas em papel ou Excel?","Importe as receitas e confira os dados antes de salvar."],zh:["配方在纸上或 Excel 里？","导入配方并在保存前核对数据。"]},
 "reportes-02":{
 en:["See your operation in numbers","Review your overview and check which data is complete."],da:["Se driften i tal","Gennemgå overblikket og kontrollér, hvilke data der er komplette."],fr:["Votre activité en chiffres","Consultez la vue d’ensemble et les données complètes."],pt:["Sua operação em números","Veja o panorama e confirme quais dados estão completos."],zh:["用数字了解经营情况","查看概况并核实哪些数据完整。"]},
 "extra-01":{
 en:["Has the purchase price changed?","Review detected prices before confirming updates to recipe costs."],da:["Har indkøbsprisen ændret sig?","Gennemgå priserne, før du bekræfter opdateringen."],fr:["Le prix d’achat a changé ?","Vérifiez les prix avant de confirmer la mise à jour des coûts."],pt:["O preço de compra mudou?","Revise os preços antes de confirmar a atualização dos custos."],zh:["采购价格变了吗？","确认检测到的价格后再更新配方成本。"]},
 "extra-02":{
 en:["Camera blocked?","Check browser camera permissions or enter the code manually."],da:["Er kameraet blokeret?","Tjek browserens kameratilladelse eller indtast koden manuelt."],fr:["Caméra bloquée ?","Vérifiez les permissions du navigateur ou saisissez le code manuellement."],pt:["Câmera bloqueada?","Confira a permissão no navegador ou digite o código manualmente."],zh:["相机被阻止了吗？","检查浏览器相机权限，或手动输入代码。"]},
 "extra-03":{
 en:["Identify your own products","Use their internal code or a compatible printed label."],da:["Identificér dine egne varer","Brug den interne kode eller en kompatibel etiket."],fr:["Identifiez vos propres produits","Utilisez un code interne ou une étiquette compatible."],pt:["Identifique seus próprios produtos","Use o código interno ou uma etiqueta compatível."],zh:["识别自制商品","使用内部代码或兼容的打印标签。"]},
 "extra-04":{
 en:["Organize codes in Excel","Export your catalogue while retaining leading zeros."],da:["Organisér koder i Excel","Eksportér kataloget og behold de indledende nuller."],fr:["Organisez les codes dans Excel","Exportez le catalogue en conservant les zéros initiaux."],pt:["Organize os códigos no Excel","Exporte o catálogo e preserve os zeros à esquerda."],zh:["在 Excel 中整理代码","导出目录并保留前导零。"]},
 "extra-05":{
 en:["Count boxes, bottles or packs?","Use the saved presentation to convert quantities."],da:["Tæller du kasser, flasker eller pakker?","Brug den gemte emballage til at omregne mængder."],fr:["Vous comptez des cartons, bouteilles ou paquets ?","Utilisez le conditionnement enregistré pour convertir les quantités."],pt:["Conta caixas, garrafas ou pacotes?","Use a apresentação cadastrada para converter as quantidades."],zh:["盘点箱、瓶或包？","用已保存的包装规格换算数量。"]},
 "extra-06":{
 en:["If the connection drops","Check supported operations and synchronization before resuming."],da:["Hvis forbindelsen afbrydes","Tjek understøttede handlinger og synkronisering."],fr:["Si la connexion est coupée","Vérifiez les opérations compatibles et la synchronisation."],pt:["Se a conexão cair","Confira as operações compatíveis e a sincronização."],zh:["如果网络中断","查看支持的操作并核对同步状态。"]},
 "extra-07":{
 en:["Give documents your identity","Use your business logo and colors where your plan allows."],da:["Giv dokumenterne din identitet","Brug virksomhedens logo og farver, hvor dit abonnement tillader det."],fr:["Personnalisez vos documents","Utilisez le logo et les couleurs de votre entreprise selon votre offre."],pt:["Dê identidade aos documentos","Use seu logotipo e cores onde o plano permitir."],zh:["为文档添加品牌标识","在方案允许时使用商家标志和颜色。"]},
 "extra-08":{
 en:["Choose the report contents","Select the permitted sections you need."],da:["Vælg rapportens indhold","Vælg de tilladte afsnit, du har brug for."],fr:["Choisissez le contenu du rapport","Sélectionnez les sections autorisées dont vous avez besoin."],pt:["Escolha o conteúdo do relatório","Selecione as seções autorizadas que precisa."],zh:["选择报告内容","选取所需且有权限查看的部分。"]},
 "extra-09":{
 en:["Review team-generated documents","See recorded exports without treating them as confirmed sends."],da:["Gennemgå teamets dokumenter","Se registrerede eksporter uden at antage, at de er sendt."],fr:["Consultez les documents de l’équipe","Vérifiez les exports sans les confondre avec des envois confirmés."],pt:["Revise os documentos da equipe","Consulte exportações sem confundi-las com envios confirmados."],zh:["查看团队生成的文档","查看已记录的导出，勿将其视为已确认发送。"]},
 "extra-10":{
 en:["Adapt the app to your work","Choose your display mode and available accent color."],da:["Tilpas appen til dit arbejde","Vælg visning og en tilgængelig farve."],fr:["Adaptez l’application à votre travail","Choisissez le mode d’affichage et la couleur disponible."],pt:["Adapte o app ao seu trabalho","Escolha o modo de tela e a cor disponível."],zh:["调整应用外观","选择显示模式与可用的主题色。"]},
}
export function guideCopy(g:Guide,lang:LanguageCode,manual?:HelpEntry,legacy?:Copy):Copy|undefined {
 if(lang==="es")return {title:g.title,body:g.body}
 const exact=localized[g.id]?.[lang]
 if(exact)return {title:exact[0],body:exact[1]}
 if(legacy?.title&&legacy.body)return legacy
 if(manual)return {title:manual.section,body:manual.text}
 return undefined
}
