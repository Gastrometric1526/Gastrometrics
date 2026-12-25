/** Staged documentation. The build remains unchanged until all advertised
 * functionality and real integrated screenshots are approved. Do not generate
 * placeholder illustrations or claim that a mockup is a product screenshot. */
import fs from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"

const copies=JSON.parse(fs.readFileSync(new URL("../../lib/i18n/scanner-release-copy.json",import.meta.url),"utf8"))
export const quickScanTitles = {
  es: "Registro rápido al escanear", en: "Quick registration by scanning", da: "Hurtig registrering med scanning",
  fr: "Enregistrement rapide par scan", pt: "Cadastro rápido por leitura", zh: "扫描快速登记",
}
export const quickScanGuidance = {
  "es": "Al crear uno nuevo se abre un formulario rápido: verifica nombre, contenido total, unidad, proveedor y precio. Si está disponible, el catálogo abierto Open Food Facts sugiere datos de la etiqueta, nunca tu precio. Si no reconoce el código, lee la etiqueta localmente o escribe los datos; puedes añadir el precio después. Guarda y vincula, o guarda y escanea el siguiente. El formulario completo sigue disponible en Categoría y presentación. Gestionar mermas está visible junto a las acciones principales.",
  "en": "Creating a new item opens a quick form: verify name, total package content, unit, supplier and purchase price. When available, the Open Food Facts catalog suggests label information, never your price. If no product is recognized, read the label locally or enter the details; price can be added later. Save and link, or save and scan the next item. The complete form remains available under Category and presentation. Manage Waste is visible beside the main actions.",
  "da": "Når du opretter et nyt produkt, åbnes en hurtig formular: kontrollér navn, samlet pakkeindhold, enhed, leverandør og indkøbspris. Når Open Food Facts-kataloget er tilgængeligt, foreslår det etiketoplysninger, aldrig din pris. Hvis koden ikke genkendes, læs etiketten lokalt eller indtast oplysningerne; tilføj prisen senere. Gem og tilknyt, eller gem og scan det næste produkt. Hele formularen findes under Kategori og emballage. Administrer svind er synlig ved hovedhandlingerne.",
  "fr": "Créer un produit ouvre un formulaire rapide : vérifiez le nom, le contenu total, l’unité, le fournisseur et le prix d’achat. Lorsqu’il est disponible, le catalogue Open Food Facts suggère des données de l’étiquette, jamais votre prix. Si le code n’est pas reconnu, lisez l’étiquette localement ou saisissez les données ; le prix peut être ajouté plus tard. Enregistrez et associez, ou enregistrez et scannez le suivant. Le formulaire complet reste accessible dans Catégorie et conditionnement. Gérer les pertes est visible à côté des actions principales.",
  "pt": "Ao criar um produto, abre um formulário rápido: confira nome, conteúdo total da embalagem, unidade, fornecedor e preço de compra. Quando disponível, o catálogo Open Food Facts sugere dados do rótulo, nunca seu preço. Se o código não for reconhecido, leia o rótulo localmente ou digite os dados; o preço pode ser adicionado depois. Salve e vincule, ou salve e escaneie o próximo. O formulário completo fica disponível em Categoria e apresentação. Gerenciar perdas aparece junto às ações principais.",
  "zh": "新建产品时会打开快速表单：核对名称、包装总含量、单位、供应商和采购价格。开放目录 Open Food Facts 可用时会提供标签信息建议，不会提供您的采购价格。无法识别时，可在本地读取标签或手动填写；价格可稍后补充。保存并关联，或保存后继续扫描。完整表单仍位于分类与包装形式中。管理损耗按钮显示在主要操作旁。"
}
export const scannerGuideScreens={
  ingredientes:"scanner-catalog.jpg",
  inventario:"scanner-inventory.jpg",
  compras:"scanner-receiving.jpg",
  ventas:"scanner-sales.jpg",
  salon:"scanner-pos.jpg",
  ocr:"scanner-receipt-review.jpg",
}
export const scannerGuideEnabled=()=>process.env.NEXT_PUBLIC_SCANNER_RELEASE_READY==="true"
export function withScannerGuidance(manual,language,{ready=scannerGuideEnabled(),shotsRoot=fileURLToPath(new URL("../shots",import.meta.url))}={}){
  if(!ready)return manual
  const copy=copies[language]
  if(!copy)throw Error("Scanner guide language unavailable")
  const sections=Object.entries(scannerGuideScreens)
  for(const [,filename] of sections){
    const file=path.join(shotsRoot,language,filename)
    if(!fs.existsSync(file)||fs.statSync(file).size===0)throw Error("Capture verified integrated scanner UI first: "+file)
  }
  return {...manual,chapters:manual.chapters.map(chapter=>{
    const contexts=sections.filter(([context])=>context===chapter.id||(context==="ocr"&&chapter.id==="compras"))
    if(contexts.length===0)return chapter
    return {...chapter,blocks:[...chapter.blocks,...contexts.flatMap(([context,filename])=>{
      const guide=copy.contexts[context]
      return [["h3",guide.title],["p",guide.description],["steps",copy.steps],["info",copy.planGroup,copy.landingNote],["figure",filename,guide.title],...(context==="ingredientes"?[["h3",quickScanTitles[language]],["p",quickScanGuidance[language]]]:[])]
    })]}
  })}
}
