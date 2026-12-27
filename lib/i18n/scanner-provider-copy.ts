import type { LanguageCode } from "@/lib/i18n/translations"

const es = {
  help: "Elige un proveedor de tus ingredientes antes de escanear. Los proveedores ya registrados en el catálogo también siguen disponibles.",
  ingredientSuppliers: "Proveedores de ingredientes",
  catalogSuppliers: "Otros proveedores del catálogo",
  empty: "Todavía no hay proveedores registrados. Añade uno al crear o editar un ingrediente.",
  apply: "Usar proveedor",
  invalidMarket: "Introduce las dos letras del país o deja el mercado vacío.",
  unavailable: "El proveedor ya no está disponible o tiene varias asociaciones. Revisa la selección.",
}
export const SCANNER_PROVIDER_COPY: Record<LanguageCode, typeof es> = {
  es,
  en: {help:"Choose a supplier from your ingredients before scanning. Suppliers already registered in the catalog remain available.",ingredientSuppliers:"Ingredient suppliers",catalogSuppliers:"Other catalog suppliers",empty:"No suppliers are registered yet. Add one when creating or editing an ingredient.",apply:"Use supplier",invalidMarket:"Enter the two country letters or leave the market blank.",unavailable:"The supplier is no longer available or has several associations. Review your selection."},
  da: {help:"Vælg en leverandør fra dine ingredienser før scanning. Leverandører, der allerede er registreret i kataloget, er stadig tilgængelige.",ingredientSuppliers:"Ingrediensleverandører",catalogSuppliers:"Andre leverandører i kataloget",empty:"Der er endnu ingen registrerede leverandører. Tilføj en ved oprettelse eller redigering af en ingrediens.",apply:"Brug leverandør",invalidMarket:"Angiv landets to bogstaver, eller lad markedet være tomt.",unavailable:"Leverandøren er ikke længere tilgængelig eller har flere tilknytninger. Gennemgå dit valg."},
  fr: {help:"Choisissez un fournisseur de vos ingrédients avant de scanner. Les fournisseurs déjà enregistrés dans le catalogue restent disponibles.",ingredientSuppliers:"Fournisseurs d’ingrédients",catalogSuppliers:"Autres fournisseurs du catalogue",empty:"Aucun fournisseur n’est encore enregistré. Ajoutez-en un en créant ou en modifiant un ingrédient.",apply:"Utiliser ce fournisseur",invalidMarket:"Saisissez les deux lettres du pays ou laissez le marché vide.",unavailable:"Le fournisseur n’est plus disponible ou comporte plusieurs associations. Vérifiez votre sélection."},
  pt: {help:"Escolha um fornecedor dos seus ingredientes antes de escanear. Os fornecedores já registrados no catálogo continuam disponíveis.",ingredientSuppliers:"Fornecedores de ingredientes",catalogSuppliers:"Outros fornecedores do catálogo",empty:"Ainda não há fornecedores registrados. Adicione um ao criar ou editar um ingrediente.",apply:"Usar fornecedor",invalidMarket:"Informe as duas letras do país ou deixe o mercado em branco.",unavailable:"O fornecedor não está mais disponível ou possui várias associações. Revise sua seleção."},
  zh: {help:"扫码前，请选择食材中登记的供应商。目录中已有的供应商仍可使用。",ingredientSuppliers:"食材供应商",catalogSuppliers:"目录中的其他供应商",empty:"尚未登记供应商。创建或编辑食材时可添加供应商。",apply:"使用供应商",invalidMarket:"请输入两个国家代码字母，或将市场留空。",unavailable:"供应商已不可用或存在多个关联，请检查选择。"},
}
