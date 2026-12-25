import type { LanguageCode } from "@/lib/i18n/translations"
import type { Guide } from "./catalog"
import type { HelpEntry } from "@/lib/support/core"
type Copy={title:string;body:string}
// Fixed localized wording for new contextual triggers; full localized manual
// section is the authority for deeper explanations. No runtime translation or AI.
const localized:Record<string,Record<Exclude<LanguageCode,"es">,readonly [string,string]>>={
 "reportes-10":{
 en:["Take your reports with you","Select authorized sections and generate a PDF with charts."],da:["Tag rapporterne med dig","Vælg tilladte afsnit og generér en PDF med grafer."],fr:["Emportez vos rapports","Sélectionnez les sections autorisées et générez un PDF avec graphiques."],pt:["Leve seus relatórios com você","Selecione seções autorizadas e gere um PDF com gráficos."],zh:["随身携带报表","选择有权限的部分，并生成带图表的 PDF。"]},
 "pdfs-02":{
 en:["Choose the right document","Use the kitchen, customer or administrative copy according to access."],da:["Vælg det rigtige dokument","Brug køkken-, kunde- eller administrationskopien efter adgang."],fr:["Choisissez le bon document","Utilisez la version cuisine, client ou administrative selon l’accès."],pt:["Escolha o documento certo","Use a cópia de cozinha, cliente ou administrativa conforme o acesso."],zh:["选择合适的文档","按权限使用厨房版、顾客版或管理版。"]},
 "equipo-02":{
 en:["Do you work with other people?","Invite your team and choose the tools they need."],da:["Arbejder du med andre?","Invitér dit team og vælg de værktøjer, de har brug for."],fr:["Travaillez-vous avec d’autres personnes ?","Invitez votre équipe et choisissez les outils dont elle a besoin."],pt:["Trabalha com outras pessoas?","Convide sua equipe e escolha as ferramentas necessárias."],zh:["与其他人员一起工作吗？","邀请团队，并选择他们需要的工具。"]},
 "equipo-04":{
 en:["Review your team activity","See changes and exports that the system actually records."],da:["Gennemgå teamets aktivitet","Se ændringer og eksporter, som systemet faktisk registrerer."],fr:["Consultez l’activité de votre équipe","Retrouvez les changements et exports réellement enregistrés."],pt:["Revise a atividade da sua equipe","Veja as alterações e exportações realmente registradas."],zh:["查看团队活动","查看系统实际记录的更改与导出。"]},
 "ingredientes-16":{
 en:["Identify ingredients faster","Link a barcode or internal code to recognize the ingredient later."],da:["Identificér ingredienser hurtigere","Tilknyt en stregkode eller intern kode for at genkende ingrediensen senere."],fr:["Identifiez plus vite vos ingrédients","Associez un code-barres ou code interne pour les reconnaître."],pt:["Identifique ingredientes mais rápido","Vincule um código de barras ou interno para reconhecê-los depois."],zh:["更快识别食材","关联条码或内部编码，便于以后识别。"]},
 "ingredientes-17":{
 en:["Scanned a new product?","Enter its name, contents, supplier and purchase price in quick entry."],da:["Scannede du et nyt produkt?","Indtast navn, indhold, leverandør og indkøbspris i hurtigformularen."],fr:["Vous avez scanné un nouveau produit ?","Indiquez nom, contenu, fournisseur et prix d’achat dans la saisie rapide."],pt:["Escaneou um produto novo?","Registre nome, conteúdo, fornecedor e preço no cadastro rápido."],zh:["扫描了新商品？","在快速登记中填写名称、含量、供应商和采购价格。"]},
 "reportes-03":{
 en:["How profitable is your operation?","Review revenue, costs and results without treating incomplete data as final."],da:["Hvor rentabel er driften?","Gennemgå omsætning, omkostninger og resultater uden at antage, at ufuldstændige data er endelige."],fr:["Votre activité est-elle rentable ?","Consultez recettes, coûts et résultats sans confondre données incomplètes et définitives."],pt:["Como está a rentabilidade?","Revise receitas, custos e resultados sem tratar dados incompletos como finais."],zh:["经营盈利情况如何？","查看收入、成本与结果，注意数据是否完整。"]},
 "reportes-05":{
 en:["Plan from your sales history","See the available forecast as an estimate, not a guarantee."],da:["Planlæg ud fra salgshistorikken","Se prognosen som et skøn, ikke en garanti."],fr:["Planifiez à partir de votre historique","Consultez la prévision comme une estimation, pas une garantie."],pt:["Planeje com seu histórico de vendas","Considere a previsão como estimativa, não garantia."],zh:["利用销售历史规划","查看可用预测；它是估算，不是保证。"]},
 "reportes-08":{
 en:["Review your suppliers","Use the available supplier data to organize purchasing."],da:["Gennemgå dine leverandører","Brug tilgængelige leverandørdata til at organisere indkøb."],fr:["Consultez vos fournisseurs","Utilisez les données disponibles pour organiser les achats."],pt:["Revise seus fornecedores","Use os dados disponíveis para organizar compras."],zh:["查看供应商","利用现有供应商数据安排采购。"]},
 "reportes-09":{
 en:["What is the impact of waste?","Distinguish configured waste from actual recorded losses."],da:["Hvad betyder svindet?","Skeln mellem indstillet svind og faktiske registrerede tab."],fr:["Quel est l’impact des pertes ?","Distinguez le taux paramétré des pertes réellement enregistrées."],pt:["Qual o impacto das perdas?","Diferencie perdas configuradas de perdas realmente registradas."],zh:["损耗带来什么影响？","区分已设置的损耗率与实际记录的损失。"]},
 "ingredientes-02":{
 en:["Complete only what you need","Correct units, package content and prices make costs more precise."],da:["Udfyld kun det, du har brug for","Korrekte enheder, indhold og priser giver præcis kostpris."],fr:["Complétez seulement ce qui est utile","Unités, contenu et prix corrects rendent le calcul plus précis."],pt:["Preencha só o que precisa","Unidades, conteúdo e preços corretos tornam os custos mais precisos."],zh:["只需填写必要信息","正确的单位、包装含量和价格可提高成本计算精度。"]},
 "ingredientes-08":{
 en:["Have you checked the allergens?","Confirm each product’s allergens before informing customers."],da:["Har du tjekket allergener?","Bekræft varens allergener, før du informerer kunderne."],fr:["Avez-vous vérifié les allergènes ?","Confirmez ceux du produit avant d’informer vos clients."],pt:["Já revisou os alergênicos?","Confirme os alergênicos de cada produto antes de informar clientes."],zh:["核对过敏原了吗？","向顾客提供信息前，确认每件商品的过敏原。"]},
 "barra-02":{
 en:["Do you sell it by the glass or bottle?","Record the package content to calculate the actual serving cost."],da:["Sælger du den pr. glas eller flaske?","Registrér emballagens indhold for at beregne serveringens kostpris."],fr:["Vendez-vous au verre ou à la bouteille ?","Indiquez le contenu du conditionnement pour calculer le coût réel."],pt:["Vende por taça ou garrafa?","Registre o conteúdo da embalagem para calcular o custo real."],zh:["按杯还是按瓶销售？","记录包装含量以计算实际每份成本。"]},
 "menus-05":{
 en:["What needs preparing today?","Distribute your preparations over the service days."],da:["Hvad skal forberedes i dag?","Fordel tilberedningerne over servicedagene."],fr:["Que faut-il préparer aujourd’hui ?","Répartissez les préparations entre les jours de service."],pt:["O que preparar hoje?","Distribua as preparações pelos dias de serviço."],zh:["今天需要准备什么？","按服务日期安排备料。"]},
 "menus-06":{
 en:["Organize production by area","Switch between menu courses and kitchen stations."],da:["Organisér produktionen efter område","Skift mellem menutrin og køkkenstationer."],fr:["Organisez la production par zone","Alternez étapes du menu et postes de cuisine."],pt:["Organize a produção por área","Alterne entre etapas do cardápio e estações."],zh:["按区域组织生产","在菜单步骤与厨房工位之间切换。"]},
 "menus-03":{
 en:["Everything for your menu in one place","Review the documents and purchase options available in your plan."],da:["Alt om din menu ét sted","Se dokumenter og indkøbsmuligheder i dit abonnement."],fr:["Tout votre menu au même endroit","Consultez les documents et options d’achat de votre offre."],pt:["Tudo do cardápio em um só lugar","Confira os documentos e opções de compra do seu plano."],zh:["菜单相关内容集中在一处","查看方案内的文档和采购选项。"]},
 "menus-08":{
 en:["Prepare a service card","See the dishes, courses and pass organization in one document."],da:["Forbered et servicekort","Se retter, serveringer og organisering i ét dokument."],fr:["Préparez une fiche de service","Retrouvez plats, étapes et organisation du passe dans un document."],pt:["Prepare uma ficha de serviço","Veja pratos, etapas e organização do passe em um documento."],zh:["准备出餐服务卡","在一份文档中查看菜品、步骤与出餐组织。"]},
 "ventas-02":{
 en:["Have you recorded your sales?","Connect sales to your recipes and reports."],da:["Har du registreret dit salg?","Forbind salg med opskrifter og rapporter."],fr:["Avez-vous enregistré vos ventes ?","Reliez les ventes à vos recettes et rapports."],pt:["Já registrou suas vendas?","Relacione as vendas às receitas e relatórios."],zh:["记录销售了吗？","将销售与配方和报表关联。"]},
 "ingredientes-07":{
 en:["How much remains after trimming?","Measure the actual yield before adjusting the ingredient’s waste."],da:["Hvor meget er tilbage efter rensning?","Mål det faktiske udbytte, før du justerer råvarens svind."],fr:["Combien reste-t-il après parage ?","Mesurez le rendement réel avant d’ajuster les pertes."],pt:["Quanto sobra depois da limpeza?","Meça o rendimento real antes de ajustar a perda."],zh:["修整后还剩多少？","先测量实际出成率，再调整食材损耗。"]},
 "inventario-02":{
 en:["What needs replenishing?","Filter items that are out of stock or close to their minimum."],da:["Hvad skal genbestilles?","Filtrér udsolgte varer eller varer tæt på minimum."],fr:["Que faut-il réapprovisionner ?","Filtrez les produits épuisés ou proches du minimum."],pt:["O que precisa repor?","Filtre produtos esgotados ou próximos do mínimo."],zh:["哪些商品需要补货？","筛选缺货或接近最低库存的商品。"]},
 "inventario-06":{
 en:["What is your stock worth?","See the inventory value and check products without a confirmed cost."],da:["Hvad er dit lager værd?","Se lagerværdien og varer uden bekræftet omkostning."],fr:["Quelle est la valeur de votre stock ?","Consultez sa valeur et les produits sans coût confirmé."],pt:["Quanto vale seu estoque?","Veja seu valor e os produtos sem custo confirmado."],zh:["库存价值是多少？","查看库存价值及成本尚未确认的商品。"]},
 "ficha-04":{
 en:["You can now see the production cost","Changing ingredients and quantities recalculates the cost."],da:["Se hvad det koster at producere","Ændringer i ingredienser og mængder genberegner prisen."],fr:["Vous connaissez le coût de production","Les modifications des ingrédients et quantités recalculent le coût."],pt:["Já pode conhecer o custo de produção","Alterar ingredientes e quantidades recalcula o custo."],zh:["现在可以了解制作成本","更改食材和用量会重新计算成本。"]},
 "ficha-09":{
 en:["You have set your sale price","Compare it with the real cost to understand the margin."],da:["Du har fastsat salgsprisen","Sammenlign med den reelle kostpris for at forstå marginen."],fr:["Vous avez défini votre prix de vente","Comparez-le au coût réel pour comprendre la marge."],pt:["Você definiu o preço de venda","Compare com o custo real para entender a margem."],zh:["已设置销售价格","与实际成本比较，了解利润率。"]},
 "subrecetas-03":{
 en:["Your base preparation is ready","Use it within another recipe without recalculating it manually."],da:["Din grundtilberedning er klar","Brug den i en anden opskrift uden at beregne den manuelt igen."],fr:["Votre préparation de base est prête","Utilisez-la dans une autre recette sans recalcul manuel."],pt:["Sua preparação base está pronta","Use-a em outra ficha sem recalcular manualmente."],zh:["基础备料已保存","可在其他配方中复用，无需手动重新计算。"]},
 "subrecetas-04":{
 en:["One preparation, several dishes","Updating its cost recalculates linked recipes."],da:["Én tilberedning, flere retter","Opdatering af prisen genberegner tilknyttede opskrifter."],fr:["Une préparation, plusieurs plats","Modifier son coût recalcule les recettes liées."],pt:["Uma preparação, vários pratos","Alterar o custo recalcula as receitas vinculadas."],zh:["一种备料，多道菜品","更新其成本会重新计算关联配方。"]},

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
