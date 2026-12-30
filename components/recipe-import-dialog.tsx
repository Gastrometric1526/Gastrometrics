"use client"

import { ImportIngredientPicker } from "@/components/import-ingredient-picker"
import { documentKind, documentText } from "@/lib/file-text"
import { recordSavedRecipeBatch } from "@/lib/recipe-import/saved-activity"
import { recipeFileOrigin, isFullTextReplacement, type RecipeImportFormat } from "@/lib/recipe-import/provenance"
import { useAuth } from "@/contexts/auth-context"
import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { useIngredients, addIngredient } from "@/lib/storage/ingredients"
import { getUnitLabel, getCategoryLabel } from "@/lib/ingredient-labels"
import { SUPPORTED_LANGUAGES, type TranslationKey } from "@/lib/i18n/translations"
import { categories, units, unitAbbreviations, type Category, type Unit } from "@/types/ingredient"
import { parseRecipeText, type ParsedRecipe } from "@/lib/recipe-import/parse-recipe"
import { convertToUnit, defaultUnitFor, findBestMatch } from "@/lib/recipe-import/match-ingredients"
import { guessCategory } from "@/lib/recipe-import/guess-category"
import { setPendingImport } from "@/lib/recipe-import/pending-import"
// Lo liviano del OCR; el motor (`@/lib/recipe-import/ocr`) se carga al leer (docs/374).
import { detectRecipeLanguage, OCR_AVAILABLE, OCR_LANG, LOW_CONFIDENCE, type OcrLine } from "@/lib/recipe-import/ocr-constants"
import { spreadsheetToRecipeText, hasRecipeTable } from "@/lib/recipe-import/spreadsheet"
import { useOcrUsage } from "@/lib/ocr-usage"
import { classifyWorkbook } from "@/lib/workbook-kind"
import { setPendingFile } from "@/lib/pending-file"
import type { PdfDocumentInfo } from "@/lib/recipe-import/pdf"
import { RECIPE_URL_ERROR_CODES, type RecipeUrlErrorCode } from "@/lib/recipe-import/url-recipe"
import { formatDate, toIsoDate } from "@/lib/date-format"
import { getTaxProfile } from "@/lib/storage/tax-profile"
import { newRecipeTax } from "@/lib/tax"
import { collectRecipes } from "@/lib/recipe-import/split-recipes"
// Guardar varias recetas (docs/415) se carga al tocar «Traer»: no pesa al abrir Mis Recetas.
import type { BulkImportResult } from "@/lib/recipe-import/bulk-import"
import { priceFromSheet } from "@/lib/recipe-import/price-from-sheet"
import { useRecipes, saveRecipe } from "@/lib/storage/recipes"
import { DEFAULT_PRICING_METHOD, DEFAULT_TARGET_FOOD_COST_PERCENT } from "@/types/business"
import { formatCurrency } from "@/lib/currency"
import { trackEvent } from "@/lib/analytics/track-event"
import { Checkbox } from "@/components/ui/checkbox"
import { CostOnly } from "@/components/cost-gate"

/** Una de las recetas de un documento con varias (docs/415). */
type MultiRecipe = { text: string; parsed: ParsedRecipe; selected: boolean }

/** Una receta de la página leída (docs/398). */
type UrlRecipeChoice = { name: string; yield: string; author: string; image: string; text: string }
type UrlImportResponse = {
  code?: string
  charged?: boolean | null
  recipes?: UrlRecipeChoice[]
  url?: string
  quota?: { used: number | null; limit: number | null }
  limit?: number | null
  used?: number | null
  resetsAt?: string
}

/** Llave de una lectura: si el pedido se repite, el servidor no la cuenta dos veces. */
const newImportKey = (): string =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16))
import { Camera, FileText, ImageIcon, Link2, Loader2, Upload, AlertTriangle, ScanText, ArrowLeft, PlusCircle } from "lucide-react"

const CREATE = "__create__"
/** Páginas escaneadas que se leen de una vez al buscar varias recetas (docs/415). */
const MAX_SCAN_PAGES = 20
const SKIP = "__skip__"

interface Row {
  raw: string
  name: string
  choice: string // id de ingrediente, CREATE o SKIP
  quantity: string // en la unidad del ingrediente elegido (o de newUnit al crear)
  needsReview: boolean
  note: string
  dimension: ParsedRecipe["ingredients"][number]["dimension"]
  baseAmount: number | null
  rawQuantity: number
  // Solo al crear un ingrediente nuevo: cómo entra a la base de datos.
  newUnit: Unit
  category: Category
  price: string // precio por newUnit (opcional)
  /** El ingrediente que la app eligió sola al leer (docs/348), o null si propuso crear. */
  autoId: string | null
  /** La persona eligió en la lista: corregir el nombre ya no cambia su elección. */
  manual: boolean
}

type ImportMode = "menu" | "photo" | "file" | "text" | "url"

interface OcrState {
  imageUrl: string
  lines: OcrLine[]
  confidence: number
}

/**
 * Las otras formas de traer una receta (docs/412), debajo de la zona para soltar o elegir el
 * archivo (docs/421). Sin «Desde cero» (pedido del dueño, docs/421): la Ficha Técnica vacía se
 * abre con «Nueva receta».
 */
const IMPORT_OPTIONS = [
  { mode: "photo", icon: Camera, title: "recipe_import_menu_photo", desc: "recipe_import_menu_photo_desc" },
  { mode: "text", icon: FileText, title: "recipe_import_menu_text", desc: "recipe_import_menu_text_desc" },
  { mode: "url", icon: Link2, title: "recipe_url_button", desc: "recipe_import_menu_url_desc" },
] as const satisfies readonly { mode: ImportMode; icon: typeof Camera; title: TranslationKey; desc: TranslationKey }[]

/**
 * Importar una receta escrita (docs/145, OCR en docs/146): texto pegado, archivo
 * (.txt/.csv/.md) o foto (tomada con la cámara del celular o subida). Tres pasos, todo
 * editable:
 *  1. Texto: con OCR se ve la foto al lado del texto leído, la confianza de lectura y las
 *     líneas dudosas marcadas (al tocarlas se seleccionan en el texto para corregirlas).
 *  2. Revisión: nombre, porciones, pasos e ingredientes — a cuál de la base corresponde
 *     cada uno, la cantidad convertida a su unidad y, para los nuevos, la categoría, la
 *     unidad y el precio con que entran a la base de datos.
 *  3. Se crean los ingredientes nuevos y se abre la Ficha Técnica ya rellenada (nada se
 *     guarda como receta hasta pulsar Guardar ahí).
 */
export function RecipeImportDialog({
  open,
  onOpenChange,
  businessId,
  initialFile,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  businessId?: string | null
  /** Archivo que llega de Ingredientes → Importar (un libro con receta y lista, docs/394). */
  initialFile?: File | null
}) {
  const { user } = useAuth()
  const confirmingImport = useRef(false)
  const loggedBulk = useRef(new Set<string>())
  const lastImport = useRef<{ format: RecipeImportFormat; source: "archivo" | "pegado" | "foto" | "enlace"; name: string }>({ format: "texto", source: "pegado", name: "" })
  const { t, language } = useLanguage()
  // Solo se registra el uso del OCR para medirlo (docs/153); no hay límite.
  const logOcrRead = useOcrUsage()
  const { toast } = useToast()
  const router = useRouter()
  const ingredients = useIngredients(businessId)
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const photoPickRef = useRef<HTMLInputElement>(null)
  const [text, setText] = useState("")
  const [parsed, setParsed] = useState<ParsedRecipe | null>(null)
  const [name, setName] = useState("")
  const [servings, setServings] = useState("1")
  const [steps, setSteps] = useState("")
  const [rows, setRows] = useState<Row[]>([])
  // Idioma con que se emparejan los nombres (el de la receta, si se nota): también para los sugeridos.
  const [matchLang, setMatchLang] = useState<string>(language)
  const [busy, setBusy] = useState<null | "ocr" | "save" | "url" | "bulk">(null)
  // Varias recetas en el mismo documento (docs/415): se eligen y se guardan juntas.
  const [multi, setMulti] = useState<MultiRecipe[] | null>(null)
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null)
  const [bulkResult, setBulkResult] = useState<BulkImportResult | null>(null)
  const recipes = useRecipes(businessId)
  // Desde un enlace (docs/393): el servidor baja la página y devuelve la receta como texto
  // docs/412: primero se elige cómo traer la receta (foto, archivo, texto, enlace o desde cero)
  const [mode, setMode] = useState<ImportMode>("menu")
  const showUrl = mode === "url"
  const [url, setUrl] = useState("")
  // Varias recetas en la misma página (docs/398): la persona elige una
  const [urlChoices, setUrlChoices] = useState<UrlRecipeChoice[]>([])
  const [urlQuota, setUrlQuota] = useState<{ used: number | null; limit: number | null } | null>(null)
  const urlOrigin = useRef<{ url: string; author: string } | null>(null)
  const urlAttempt = useRef<{ target: string; key: string } | null>(null)
  const [ocrProgress, setOcrProgress] = useState(0)
  const [ocrLang, setOcrLang] = useState(OCR_LANG[language] || "spa")
  const [ocr, setOcr] = useState<OcrState | null>(null)
  // Idioma con el que se leyó la foto (puede diferir del elegido si la app lo corrigió sola)
  const [ocrLangUsed, setOcrLangUsed] = useState<string | null>(null)
  const photoRef = useRef<File | null>(null)
  const pdfRef = useRef<File | null>(null)
  // PDF de varias páginas (docs/151): qué página se está leyendo
  const [pdfInfo, setPdfInfo] = useState<PdfDocumentInfo | null>(null)
  const [pdfPage, setPdfPage] = useState(1)
  // El idioma se detecta solo y por defecto se asume el de la app; el selector queda
  // escondido detrás de "Cambiar" (docs/149).
  const [showLangPicker, setShowLangPicker] = useState(false)
  // Lista de ingredientes con precios dentro del libro de Excel (docs/394): se ofrece
  // llevarla a Ingredientes → Importar. listOnly: el libro no trae ninguna receta.
  const [workbookList, setWorkbookList] = useState<{ file: File; count: number; sheet: string; listOnly: boolean } | null>(null)
  const handledInitial = useRef<File | null>(null)

  const byId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients])

  useEffect(() => setOcrLang(OCR_LANG[language] || "spa"), [language])
  useEffect(
    () => () => {
      if (ocr?.imageUrl) URL.revokeObjectURL(ocr.imageUrl)
    },
    [ocr],
  )

  const reset = () => {
    lastImport.current = { format: "texto", source: "pegado", name: "" }
    setText("")
    setParsed(null)
    setRows([])
    setSteps("")
    setBusy(null)
    setOcr(null)
    setOcrLangUsed(null)
    photoRef.current = null
    pdfRef.current = null
    setPdfInfo(null)
    setShowLangPicker(false)
    setMode("menu")
    setUrl("")
    setUrlChoices([])
    urlOrigin.current = null
    urlAttempt.current = null
    setWorkbookList(null)
    setMulti(null)
    setBulkProgress(null)
    setBulkResult(null)
  }

  const convert = (row: Pick<Row, "dimension" | "baseAmount" | "rawQuantity">, unit: Unit) => {
    const converted = convertToUnit(row, unit)
    return { quantity: converted === null ? String(row.rawQuantity || "") : String(converted), needsReview: converted === null && row.rawQuantity > 0 }
  }

  const latinFallback = OCR_LANG[language] && OCR_LANG[language] !== "chi_sim" ? OCR_LANG[language] : "eng"

  /** Si el documento trae 2 o más recetas, se ofrecen para elegir (docs/415). */
  const offerMulti = (texts: string[]): boolean => {
    if (texts.length < 2) return false
    setParsed(null)
    setMulti(texts.map((text) => ({ text, parsed: parseRecipeText(text), selected: true })))
    return true
  }

  /** `single`: la persona eligió revisar una sola receta del documento (camino de siempre). */
  const analyze = (source: string, single = false) => {
    if (!single && offerMulti(collectRecipes([source]))) return
    // Revisar una sola del documento deja la lista para volver a ella (docs/415).
    if (!single) setMulti(null)
    const result = parseRecipeText(source)
    // El emparejamiento con la base usa el idioma en que está escrita la receta (la
    // palabra principal va primero en español y al final en inglés); si no se nota, el de la app.
    const detected = detectRecipeLanguage(source)
    const matchLang = (detected && SUPPORTED_LANGUAGES.find((l) => OCR_LANG[l.code] === detected)?.code) || language
    setMatchLang(matchLang)
    setParsed(result)
    setName(result.name)
    setServings(String(result.servings ?? 1))
    setSteps(result.procedure.join("\n"))
    setRows(
      result.ingredients.map((p) => {
        const match = findBestMatch(p.name, ingredients, matchLang)
        const base = { dimension: p.dimension, baseAmount: p.baseAmount, rawQuantity: p.quantity }
        const newUnit = defaultUnitFor(p.dimension)
        return {
          raw: p.raw.trim(),
          name: p.name,
          choice: match ? match.id : CREATE,
          ...convert(base, match ? match.unit : newUnit),
          note: [p.section, p.note].filter(Boolean).join(" · "),
          ...base,
          newUnit,
          category: guessCategory(p.name),
          price: priceFromSheet(p, newUnit),
          autoId: match ? match.id : null,
          manual: false,
        }
      }),
    )
  }

  /**
   * Lee la foto. La primera vez, si la foto está en otro idioma del elegido, la app relee
   * sola con el correcto (docs/148). "Leer de nuevo" respeta el idioma elegido.
   */
  const readPhoto = async (file: File, lang: string, checkLanguage: boolean) => {
    // Se registra la primera lectura; "Leer de nuevo" la misma foto no.
    if (checkLanguage) logOcrRead("recipe")
    setBusy("ocr")
    setOcrProgress(0)
    try {
      const { recognizeRecipeImage, recognizeWithLanguageCheck } = await import("@/lib/recipe-import/ocr")
      const result = checkLanguage
        ? await recognizeWithLanguageCheck(file, lang, latinFallback, setOcrProgress)
        : { ...(await recognizeRecipeImage(file, lang, setOcrProgress)), lang }
      photoRef.current = file
      setOcrLangUsed(result.lang)
      if (result.lang !== lang) setOcrLang(result.lang)
      setOcr((prev) => {
        if (prev?.imageUrl) URL.revokeObjectURL(prev.imageUrl)
        return { imageUrl: URL.createObjectURL(file), lines: result.lines, confidence: result.confidence }
      })
      setText(result.text)
      // docs/412 (pedido del dueño): con foto se muestra primero lo que se leyó, al lado de la foto,
      // para revisarlo; «Analizar receta» sigue. Antes (docs/152) iba directo a la receta entendida.
      if (!result.text.trim()) toast({ title: t("recipe_import_ocr_empty"), variant: "destructive" })
    } catch (error) {
      console.error("[recipe-import] OCR:", error)
      toast({ title: t("recipe_import_ocr_error"), variant: "destructive" })
    } finally {
      setBusy(null)
    }
  }

  /**
   * PDF (docs/149): las páginas con texto se leen tal cual; las escaneadas pasan por el OCR
   * (con detección de idioma) y se muestran para revisar como una foto.
   */
  /** Lee una página del PDF: con texto, se analiza directo; escaneada, pasa por el OCR. */
  const loadPdfPage = async (file: File, info: PdfDocumentInfo, number: number, lang: string) => {
    const page = info.pages.find((pg) => pg.number === number)
    setPdfPage(number)
    if (page?.text) {
      setOcr(null)
      setOcrLangUsed(null)
      setText(page.text)
      analyze(page.text)
      return
    }
    logOcrRead("recipe")
    setBusy("ocr")
    setOcrProgress(0)
    try {
      const { ocrPdfPage } = await import("@/lib/recipe-import/pdf")
      const result = await ocrPdfPage(file, number, lang, latinFallback, setOcrProgress)
      photoRef.current = null
      setParsed(null)
      setOcrLangUsed(result.lang)
      if (result.lang !== lang) setOcrLang(result.lang)
      setOcr((prev) => {
        if (prev?.imageUrl) URL.revokeObjectURL(prev.imageUrl)
        return { imageUrl: URL.createObjectURL(result.preview), lines: result.lines, confidence: result.confidence }
      })
      setText(result.text)
      // Página escaneada: igual que una foto, primero el texto leído (docs/412).
      if (!result.text.trim()) toast({ title: t("recipe_import_ocr_empty"), variant: "destructive" })
    } catch (error) {
      console.error("[recipe-import] PDF OCR:", error)
      toast({ title: t("recipe_import_pdf_error"), variant: "destructive" })
    } finally {
      setBusy(null)
    }
  }

  /**
   * PDF (docs/149, docs/151): se lee el texto de todas las páginas, se sugiere la primera
   * con una receta y se puede cambiar de página. Las escaneadas pasan por el OCR.
   */
  const readPdf = async (file: File, lang: string) => {
    setBusy("ocr")
    setOcrProgress(0)
    let info: PdfDocumentInfo
    try {
      const { openRecipePdf } = await import("@/lib/recipe-import/pdf")
      info = await openRecipePdf(file, setOcrProgress)
    } catch (error) {
      console.error("[recipe-import] PDF:", error)
      toast({ title: t("recipe_import_pdf_error"), variant: "destructive" })
      setBusy(null)
      return
    }
    setBusy(null)
    pdfRef.current = file
    setPdfInfo(info)
    // Varias recetas en las páginas con texto (docs/415): una receta puede seguir en la página siguiente.
    const pageTexts = info.pages.map((pg) => pg.text).filter((x): x is string => Boolean(x))
    if (offerMulti(collectRecipes(pageTexts))) {
      setOcr(null)
      setText(pageTexts.join("\n\n"))
      return
    }
    await loadPdfPage(file, info, info.suggested, lang)
  }

  /**
   * PDF escaneado de varias páginas (docs/415): se leen todas con el OCR (hasta
   * MAX_SCAN_PAGES) y se buscan las recetas en el texto de todas juntas.
   */
  const scannedPages = pdfInfo && pdfInfo.kind !== "sheet" ? pdfInfo.pages.filter((pg) => !pg.text) : []
  const readAllPdfPages = async () => {
    const file = pdfRef.current
    if (!file || !pdfInfo) return
    const pages = pdfInfo.pages.slice(0, MAX_SCAN_PAGES)
    setBusy("ocr")
    setOcrProgress(0)
    const texts: string[] = []
    try {
      const { ocrPdfPage } = await import("@/lib/recipe-import/pdf")
      for (const [i, pg] of pages.entries()) {
        if (pg.text) {
          texts.push(pg.text)
        } else {
          logOcrRead("recipe")
          const result = await ocrPdfPage(file, pg.number, ocrLang, latinFallback, (p) => setOcrProgress((i + p) / pages.length))
          texts.push(result.text)
        }
        setOcrProgress((i + 1) / pages.length)
      }
    } catch (error) {
      console.error("[recipe-import] PDF OCR (todas):", error)
      toast({ title: t("recipe_import_pdf_error"), variant: "destructive" })
      setBusy(null)
      return
    }
    setBusy(null)
    if (offerMulti(collectRecipes(texts))) {
      setOcr(null)
      setText(texts.join("\n\n"))
      return
    }
    toast({ title: t("recipe_import_multi_none") })
  }

  /** Selector de página de un PDF de varias páginas (en la lectura y en la revisión). */
  const pdfPagePicker =
    pdfInfo && pdfInfo.pages.length > 1 && pdfRef.current ? (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2">
        <span className="text-xs text-muted-foreground">
          {pdfInfo.kind === "sheet"
            ? t("recipe_import_sheets").replace("{n}", String(pdfInfo.totalPages))
            : t("recipe_import_pdf_pages").replace("{n}", String(pdfInfo.totalPages))}
        </span>
        <Select
          value={String(pdfPage)}
          onValueChange={(v) => pdfRef.current && loadPdfPage(pdfRef.current, pdfInfo, Number(v), ocrLang)}
        >
          <SelectTrigger className="h-8 w-full sm:w-[360px]" aria-label={t("recipe_import_pdf_page")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {pdfInfo.pages.map((pg) => (
              <SelectItem key={pg.number} value={String(pg.number)}>
                {pdfInfo.kind === "sheet" ? t("recipe_import_sheet") : t("recipe_import_pdf_page")} {pg.number}
                {pg.text ? ` · ${pg.title}` : ` · ${t("recipe_import_pdf_scanned")}`}
                {pg.ingredientCount >= 2 ? ` · ${t("recipe_import_pdf_ingredients").replace("{n}", String(pg.ingredientCount))}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    ) : null

  const onFile = async (file: File) => {
    lastImport.current = { ...recipeFileOrigin(file), name: file.name }
    const kind = documentKind(file)
    if (kind === "image") {
      if (!OCR_AVAILABLE) {
        toast({ title: t("file_unreadable_title"), description: t("file_unreadable_desc"), variant: "destructive" })
        return
      }
      await readPhoto(file, ocrLang, true)
      return
    }
    if (kind === "pdf") {
      await readPdf(file, ocrLang)
      return
    }
    let content: string
    if (kind === "spreadsheet" && !/\.(csv|tsv)$/i.test(file.name)) {
      // Excel (docs/149, docs/152): se elige la hoja con la tabla de la ficha técnica; si
      // el libro trae varias recetas (una por hoja), se puede cambiar de hoja.
      try {
        const { parseWorkbookSheets } = await import("@/lib/excel-utils")
        const sheets = await parseWorkbookSheets(file)
        // Qué trae cada hoja (docs/394): una lista de precios no se lee como receta.
        const kinds = classifyWorkbook(sheets)
        const pages = sheets.map((sh, i) => {
          const text = spreadsheetToRecipeText(sh.rows)
          const parsed = parseRecipeText(text)
          const real = parsed.ingredients.filter((ing) => ing.quantity > 0 && ing.dimension && ing.unitLabel).length
          const isRecipe = kinds.sheets[i].kind === "recipe" && hasRecipeTable(sh.rows)
          return { number: i + 1, text, title: parsed.name || sh.name, ingredientCount: isRecipe ? real : 0 }
        })
        const recipeSheets = pages.filter((pg) => pg.ingredientCount > 0)
        if (kinds.ingredientSheet >= 0) {
          const list = { file, count: kinds.sheets[kinds.ingredientSheet].count, sheet: sheets[kinds.ingredientSheet].name, listOnly: !recipeSheets.length }
          setWorkbookList(list)
          if (list.listOnly) return
        }
        const chosen = recipeSheets[0] ?? pages[0]
        // Una receta por hoja (docs/415): con 2 o más, se eligen y se traen juntas.
        if (offerMulti(recipeSheets.map((pg) => pg.text))) {
          setOcr(null)
          return
        }
        if (recipeSheets.length > 1) {
          pdfRef.current = file
          setPdfInfo({ pages: recipeSheets, totalPages: sheets.length, suggested: chosen.number, kind: "sheet" })
          setPdfPage(chosen.number)
        }
        content = chosen?.text ?? ""
      } catch (error) {
        console.error("[recipe-import] Excel:", error)
        toast({ title: t("recipe_import_excel_error"), variant: "destructive" })
        return
      }
    } else {
      // Word, OpenDocument, RTF, HTML, texto… (docs/345)
      try {
        content = await documentText(file)
      } catch {
        toast({ title: t("file_unreadable_title"), description: t("file_unreadable_desc"), variant: "destructive" })
        return
      }
    }
    setOcr(null)
    setText(content)
    analyze(content)
  }

  /**
   * Receta desde un enlace (docs/393, docs/398): la página se lee en el servidor (JSON-LD,
   * microdata o texto) y vuelven todas sus recetas como texto; si hay varias, la persona elige.
   * Desde aquí sigue el mismo camino que el texto pegado. Cuota mensual por plan: el servidor
   * solo descuenta si se leyó una receta; cada clic lleva su llave para no contar dos veces.
   */
  const readUrl = async () => {
    const link = url.trim()
    if (!link || busy) return
    setBusy("url")
    setUrlChoices([])
    const notCharged = t("recipe_url_not_charged")
    // Reutiliza la llave si la respuesta se perdió o la cuota no se pudo comprobar.
    const target = JSON.stringify([link, language, businessId ?? null])
    if (urlAttempt.current?.target !== target) urlAttempt.current = { target, key: newImportKey() }
    const key = urlAttempt.current.key
    try {
      const res = await fetch("/api/recipe-import/url", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: link, language, businessId: businessId ?? null, key }),
      })
      const data = (await res.json().catch(() => ({}))) as UrlImportResponse
      if (!res.ok || !data.recipes?.length) {
        const code = (RECIPE_URL_ERROR_CODES as string[]).includes(data.code ?? "") ? (data.code as RecipeUrlErrorCode) : "unreachable"
        let description = t(`recipe_url_error_${code}` as never) as string
        if (code === "quota_reached") {
          description = description
            .replace("{limit}", String(data.limit ?? ""))
            .replace("{date}", data.resetsAt ? formatDate(data.resetsAt) : "")
          setUrlQuota({ used: data.used ?? data.limit ?? null, limit: data.limit ?? null })
        }
        // El conflicto pide una llave nueva; un fallo de transporte o una lectura en curso no.
        if (code !== "quota_unavailable" && code !== "unreachable" && code !== "busy" && code !== "rate_limited") urlAttempt.current = null
        toast({ title: t("recipe_url_error_title"), description: data.charged === false ? `${description} ${notCharged}` : description, variant: "destructive" })
        return
      }
      urlAttempt.current = null
      logOcrRead("url")
      if (data.quota) setUrlQuota(data.quota)
      let host = link
      try {
        host = new URL(data.url || (/^https?:/i.test(link) ? link : `https://${link}`)).hostname
      } catch {
        /* se guarda tal cual */
      }
      lastImport.current = { format: "enlace", source: "enlace", name: host }
      urlOrigin.current = { url: data.url || link, author: "" }
      setOcr(null)
      if (data.recipes.length > 1) {
        setUrlChoices(data.recipes)
        return
      }
      pickUrlRecipe(data.recipes[0])
    } catch {
      toast({ title: t("recipe_url_error_title"), description: t("recipe_url_error_unreachable"), variant: "destructive" })
    } finally {
      setBusy(null)
    }
  }

  /** Una de las recetas de la página (docs/398): entra al lector como texto pegado. */
  const pickUrlRecipe = (choice: UrlRecipeChoice) => {
    urlOrigin.current = { url: urlOrigin.current?.url ?? "", author: choice.author || "" }
    setUrlChoices([])
    setText(choice.text)
    analyze(choice.text)
  }

  // Cuántas lleva este mes, al abrir «Desde un enlace» (docs/398)
  useEffect(() => {
    if (!showUrl) return
    let cancelled = false
    const business = businessId && businessId !== "main" ? `?business=${encodeURIComponent(businessId)}` : ""
    fetch(`/api/recipe-import/url${business}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((q: { used: number | null; limit: number | null } | null) => {
        if (!cancelled && q) setUrlQuota(q)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [showUrl, businessId])

  // Un libro que llega desde Ingredientes → Importar (docs/394) se lee al abrir.
  useEffect(() => {
    if (!open || !initialFile || handledInitial.current === initialFile) return
    handledInitial.current = initialFile
    setMode("file")
    void onFile(initialFile)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile])

  /** Lleva el mismo libro a Ingredientes → Importar, que elige la hoja de la lista (docs/394). */
  const sendListToIngredients = () => {
    if (!workbookList) return
    setPendingFile("ingredients", workbookList.file)
    onOpenChange(false)
    reset()
    const business = businessId && businessId !== "main" ? `&business=${encodeURIComponent(businessId)}` : ""
    router.push(`/ingredientes?import=file${business}`)
  }

  const workbookListBanner = workbookList ? (
    <div className="rounded-lg border border-primary/40 bg-primary-soft/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">
          {t(workbookList.listOnly ? "recipe_import_list_only_title" : "recipe_import_list_also_title").replace("{n}", String(workbookList.count))}
        </p>
        <p className="text-xs text-text-3">
          {t(workbookList.listOnly ? "recipe_import_list_only_desc" : "recipe_import_list_also_desc").replace("{sheet}", workbookList.sheet)}
        </p>
      </div>
      <Button size="sm" className="shrink-0" onClick={sendListToIngredients}>
        {t("recipe_import_list_cta")}
      </Button>
    </div>
  ) : null

  /** Selecciona una línea dudosa dentro del texto para corregirla. */
  const focusLine = (line: string) => {
    const area = textRef.current
    if (!area) return
    const start = area.value.indexOf(line)
    if (start < 0) return
    area.focus()
    area.setSelectionRange(start, start + line.length)
  }

  const updateRow = (index: number, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)))

  const changeChoice = (index: number, choice: string) => {
    const row = rows[index]
    if (choice === SKIP) return updateRow(index, { choice, needsReview: false, manual: true })
    const unit = choice === CREATE ? row.newUnit : byId.get(choice)?.unit
    updateRow(index, { choice, manual: true, ...(unit ? convert(row, unit) : {}) })
  }

  /**
   * Corregir el nombre leído («tomte» → «tomate», docs/348): mientras la persona no haya
   * elegido en la lista, la app vuelve a buscar el ingrediente de su base con el nombre nuevo.
   */
  const changeName = (index: number, value: string) => {
    const row = rows[index]
    if (row.manual || row.choice === SKIP) return updateRow(index, { name: value })
    const match = findBestMatch(value, ingredients, matchLang)
    const choice = match ? match.id : CREATE
    const unit = match ? match.unit : row.newUnit
    updateRow(index, { name: value, choice, autoId: match ? match.id : null, ...(row.category === guessCategory(row.name) ? { category: guessCategory(value) } : {}), ...(choice !== row.choice && unit !== (byId.get(row.choice)?.unit ?? row.newUnit) ? convert(row, unit) : {}) })
  }

  const changeNewUnit = (index: number, unit: Unit) => updateRow(index, { newUnit: unit, ...convert(rows[index], unit) })

  const unitShown = (row: Row) => {
    if (row.choice === SKIP) return ""
    const unit = row.choice === CREATE ? row.newUnit : (byId.get(row.choice)?.unit ?? row.newUnit)
    return unitAbbreviations[unit] || getUnitLabel(unit, language)
  }

  const confirm = async () => {
    if (!parsed || !user || confirmingImport.current) return
    const source = { ...lastImport.current }
    const webOrigin = urlOrigin.current
    confirmingImport.current = true
    setBusy("save")
    try {
      const now = new Date().toISOString()
      const items = []
      // El mismo ingrediente dos veces en la ficha (chispas en la masa y encima, docs/394):
      // se crea una sola vez y las dos líneas lo usan.
      const createdByName = new Map<string, string>()
      for (const row of rows) {
        if (row.choice === SKIP || !row.name.trim()) continue
        let id = row.choice
        const createKey = `${row.name.trim().toLowerCase()}::${row.newUnit}`
        if (row.choice === CREATE && createdByName.has(createKey)) id = createdByName.get(createKey)!
        else if (row.choice === CREATE) {
          const price = Math.max(0, Number(row.price.replace(",", ".")) || 0)
          const created = await addIngredient(
            {
              id: crypto.randomUUID(),
              name: row.name.charAt(0).toUpperCase() + row.name.slice(1),
              category: row.category,
              unit: row.newUnit,
              pricing: { purchasePrice: price, netContent: 1, pricePerUnit: price, lastUpdated: now },
              supplier: "",
              metadata: { createdAt: now, updatedAt: now, version: 1 },
            },
            businessId,
          )
          id = created.id
          createdByName.set(createKey, id)
        }
        items.push({ ingredientId: id, quantity: Number(row.quantity.replace(",", ".")) || 0, note: row.note })
      }
      const portions = Math.max(1, Number(servings) || 1)
      setPendingImport(businessId, {
        accountId: user.id,
        name: name.trim(),
        servings: portions,
        yieldAmount: parsed.yieldAmount ?? portions,
        yieldUnit: parsed.yieldUnitHint === "unidades" ? "un" : "porciones",
        procedure: steps.split("\n").map((s) => s.trim()).filter(Boolean),
        observations: parsed.notes,
        ingredients: items,
        origin: {
          method: source.format,
          source: source.source,
          newIngredients: createdByName.size,
          importedAt: new Date().toISOString(),
          ...(source.format === "enlace" && webOrigin
            ? { url: webOrigin.url, ...(webOrigin.author ? { author: webOrigin.author } : {}) }
            : source.name
              ? { file: source.name }
              : {}),
        },
      })
      // Only a successful save of the technical sheet confirms an imported recipe.
      onOpenChange(false)
      reset()
      router.push(businessId && businessId !== "main" ? `/ficha-tecnica?business=${encodeURIComponent(businessId)}` : "/ficha-tecnica")
    } catch (error) {
      console.error("[recipe-import] Error creando ingredientes:", error)
      toast({ title: t("recipe_import_save_error"), variant: "destructive" })
      setBusy(null)
    } finally {
      confirmingImport.current = false
    }
  }

  const created = rows.filter((r) => r.choice === CREATE)

  const recipeLink = (id?: string) => {
    const business = businessId && businessId !== "main" ? businessId : null
    if (id) return `/ficha-tecnica/${id}?business=${encodeURIComponent(business ?? "main")}&mode=edit`
    return business ? `/mis-recetas?business=${encodeURIComponent(business)}` : "/mis-recetas"
  }
  const goTo = (href: string) => {
    onOpenChange(false)
    reset()
    router.push(href)
  }
  const multiName = (m: MultiRecipe, i: number) => m.parsed.name.trim() || t("recipe_import_multi_untitled").replace("{n}", String(i + 1))
  const selectedMulti = multi?.filter((m) => m.selected) ?? []

  /**
   * Varias recetas de una vez (docs/415): se guardan directo en Mis Recetas, cada una con su
   * costo y su precio sugerido; los ingredientes nuevos se crean una sola vez. Con una sola
   * elegida, sigue el camino de siempre (revisar y abrir en la Ficha).
   */
  const confirmMulti = async () => {
    if (!multi || !user || busy || confirmingImport.current) return
    const chosen = multi.map((m, i) => ({ ...m, name: multiName(m, i) })).filter((m) => m.selected)
    if (!chosen.length) return
    if (chosen.length === 1) return analyze(chosen[0].text, true)
    confirmingImport.current = true
    setBusy("bulk")
    setBulkProgress({ done: 0, total: chosen.length })
    try {
      const business = businessId || "main"
      const detected = detectRecipeLanguage(chosen.map((c) => c.text).join("\n"))
      const lang = (detected && SUPPORTED_LANGUAGES.find((l) => OCR_LANG[l.code] === detected)?.code) || language
      const origin = {
        method: lastImport.current.format,
        source: lastImport.current.source,
        importedAt: new Date().toISOString(),
        ...(lastImport.current.name ? { file: lastImport.current.name } : {}),
      }
      const [{ planBulkImport, saveBulkImport }, { getDefaultPricingPercentages }, { getEffectivePricingDefaults }, { pricingContextFor }] = await Promise.all([
        import("@/lib/recipe-import/bulk-import"),
        import("@/lib/pricing-percentages"),
        import("@/lib/storage/businesses"),
        import("@/lib/recalculate"),
      ])
      const plan = planBulkImport(chosen.map((c) => ({ ...c.parsed, name: c.name })), ingredients, lang, origin)
      const defaults = getEffectivePricingDefaults(business)
      const result = await saveBulkImport({
        plan,
        businessId,
        existingRecipes: recipes,
        base: ingredients,
        pricing: {
          pricingMethod: defaults.pricingMethod || DEFAULT_PRICING_METHOD,
          targetFoodCostPercent: defaults.targetFoodCostPercent || DEFAULT_TARGET_FOOD_COST_PERCENT,
          percentages: getDefaultPricingPercentages(business),
          ctx: pricingContextFor(business),
          tax: newRecipeTax(getTaxProfile(business), {}, toIsoDate(new Date())),
        },
        addIngredient,
        saveRecipe,
        onProgress: (done, total) => setBulkProgress({ done, total }),
      })
      if (result.saved.length) {
        trackEvent("first_recipe_created", business)
        recordSavedRecipeBatch({ user, businessId: business, saved: result.saved, origin, newIngredients: result.newIngredients, loggedCreation: loggedBulk.current })
      }
      setBulkResult(result)
      setMulti(null)
    } catch (error) {
      console.error("[recipe-import] Varias recetas:", error)
      toast({ title: t("recipe_import_save_error"), variant: "destructive" })
    } finally {
      confirmingImport.current = false
      setBusy(null)
      setBulkProgress(null)
    }
  }
  const [photoZoom, setPhotoZoom] = useState(false)
  /** Línea leída con poca confianza por el OCR: conviene compararla con la foto. */
  const isDoubtful = (row: Row) => {
    if (!ocr) return false
    const raw = row.raw.replace(/\s+/g, " ").trim()
    return ocr.lines.some((l) => {
      const line = l.text.replace(/\s+/g, " ").trim()
      return l.confidence < LOW_CONFIDENCE && line.length > 2 && (raw.includes(line) || line.includes(raw))
    })
  }
  const statusOf = (row: Row): "skip" | "review" | "base" | "new" =>
    row.choice === SKIP ? "skip" : isDoubtful(row) || row.needsReview ? "review" : row.choice === CREATE ? "new" : "base"
  const summary = {
    base: rows.filter((r) => statusOf(r) === "base").length,
    created: created.length,
    review: rows.filter((r) => statusOf(r) === "review").length,
  }
  const lowLines = ocr?.lines.filter((l) => l.confidence < LOW_CONFIDENCE) ?? []
  const pickFile = (input: HTMLInputElement | null) => input?.click()
  const chooseMode = (next: ImportMode) => setMode(next)
  const startNewTextSource = () => {
    if (lastImport.current.source === "pegado") return
    lastImport.current = { format: "texto", source: "pegado", name: "" }
    urlOrigin.current = null
    photoRef.current = null
    pdfRef.current = null
    setOcr(null)
    setOcrLangUsed(null)
    setPdfInfo(null)
    setMulti(null)
    setWorkbookList(null)
    setMode("text")
  }
  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file || busy !== null) return
    // Elegido o soltado desde el menú o la revisión (docs/421): se pasa a la forma que le toca.
    if (mode === "menu" || mode === "text" || mode === "url" || parsed) {
      reset()
      setMode(documentKind(file) === "image" ? "photo" : "file")
    }
    onFile(file)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && confirmingImport.current) return
        if (!o) reset()
        onOpenChange(o)
      }}
    >
      <DialogContent className="sm:max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("recipe_import_title")}</DialogTitle>
          <DialogDescription>{t("recipe_import_desc")}</DialogDescription>
        </DialogHeader>

        {!multi && !bulkResult && pdfPagePicker}
        {!bulkResult && workbookListBanner}

        {/* Siempre montados: el menú y cada forma los usan. */}
        <input
          ref={fileRef}
          type="file"
          data-file-drop
          data-testid="recipe-import-file-input"
          // Cualquier formato (docs/345): lo que no se pueda leer avisa al elegirlo.
          className="hidden"
          onChange={onInputChange}
        />
        {/* capture="environment": en el celular abre directo la cámara trasera
            (en computadora abre el selector de archivos). */}
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onInputChange} />
        <input ref={photoPickRef} type="file" accept="image/*" className="hidden" onChange={onInputChange} />

        {bulkResult ? (
          <div className="space-y-3" data-testid="recipe-import-multi-result">
            <p className="text-sm font-semibold text-foreground">
              {t("recipe_import_multi_done_title").replace("{n}", String(bulkResult.saved.length))}
            </p>
            {bulkResult.saved.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {bulkResult.saved.map((r) => (
                  <li key={r.id} className="space-y-0.5 px-3 py-2">
                    <button type="button" onClick={() => goTo(recipeLink(r.id))} className="block text-left text-sm font-medium text-primary hover:underline break-words">
                      {r.name}
                    </button>
                    <CostOnly>
                      <p className="text-xs text-muted-foreground">
                        {t("recipe_import_multi_cost").replace("{cost}", formatCurrency(r.costPerServing)).replace("{price}", formatCurrency(r.unitPrice))}
                      </p>
                    </CostOnly>
                    {r.toReview > 0 && (
                      <p className="flex items-center gap-1.5 text-xs text-warning">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        {t("recipe_import_multi_review_qty").replace("{n}", String(r.toReview))}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {bulkResult.newIngredients > 0 && (
              <p className="text-xs text-muted-foreground">{t("recipe_import_multi_new_ingredients").replace("{n}", String(bulkResult.newIngredients))}</p>
            )}
            {bulkResult.withoutPrice > 0 && (
              <p className="text-xs text-warning">{t("recipe_import_multi_without_price").replace("{n}", String(bulkResult.withoutPrice))}</p>
            )}
            {bulkResult.skipped.length > 0 && (
              <p className="text-xs text-muted-foreground">{t("recipe_import_multi_skipped").replace("{names}", bulkResult.skipped.join(", "))}</p>
            )}
            {bulkResult.failed.length > 0 && (
              <p className="text-xs text-destructive">{t("recipe_import_multi_failed").replace("{names}", bulkResult.failed.join(", "))}</p>
            )}
          </div>
        ) : multi && !parsed ? (
          <div className="space-y-3" data-testid="recipe-import-multi">
            {!initialFile && (
              <button type="button" onClick={() => { reset(); setMode("menu") }} className="flex items-center gap-1.5 text-sm text-primary hover:underline" disabled={busy !== null}>
                <ArrowLeft className="h-4 w-4" />
                {t("recipe_import_menu_back")}
              </button>
            )}
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">{t("recipe_import_multi_title").replace("{n}", String(multi.length))}</p>
              <p className="text-xs text-muted-foreground">{t("recipe_import_multi_desc")}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => {
                const all = selectedMulti.length === multi.length
                setMulti((prev) => prev && prev.map((m) => ({ ...m, selected: !all })))
              }}
            >
              {selectedMulti.length === multi.length ? t("recipe_import_multi_clear") : t("recipe_import_multi_all")}
            </Button>
            <ul className="space-y-2">
              {multi.map((m, i) => (
                <li key={i} className="flex items-start gap-3 rounded-lg border p-3">
                  <Checkbox
                    id={`recipe-import-multi-${i}`}
                    checked={m.selected}
                    disabled={busy !== null}
                    className="mt-0.5"
                    onCheckedChange={(v) => setMulti((prev) => prev && prev.map((x, j) => (j === i ? { ...x, selected: v === true } : x)))}
                  />
                  <label htmlFor={`recipe-import-multi-${i}`} className="min-w-0 flex-1 cursor-pointer">
                    <span className="block text-sm font-medium text-foreground break-words">{multiName(m, i)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {t("recipe_import_multi_ingredients").replace("{n}", String(m.parsed.ingredients.filter((x) => x.quantity > 0).length))}
                    </span>
                  </label>
                  <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={() => analyze(m.text, true)} disabled={busy !== null}>
                    {t("recipe_import_multi_review_one")}
                  </Button>
                </li>
              ))}
            </ul>
            {busy === "bulk" && bulkProgress && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t("recipe_import_multi_saving").replace("{done}", String(bulkProgress.done)).replace("{total}", String(bulkProgress.total))}
              </p>
            )}
          </div>
        ) : !parsed && mode === "menu" ? (
          <div className="space-y-3" data-testid="recipe-import-menu">
            {/* docs/421: lo principal es soltar o elegir el archivo (foto, PDF, Excel, Word…). */}
            <button
              type="button"
              onClick={() => pickFile(fileRef.current)}
              disabled={busy !== null}
              data-testid="recipe-import-drop-zone"
              className="group flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/40 bg-primary-soft/30 px-4 py-8 text-center transition-colors hover:border-primary hover:bg-primary-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Upload className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className="text-base font-semibold text-foreground">{t("recipe_import_drop_title")}</span>
              <span className="max-w-md text-sm text-muted-foreground">{t("recipe_import_drop_desc")}</span>
              <span className="mt-1 inline-flex items-center rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">
                {t("recipe_import_drop_button")}
              </span>
            </button>
            <p className="text-center text-xs text-muted-foreground">{t("recipe_import_or_also")}</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {IMPORT_OPTIONS.filter((o) => o.mode !== "photo" || OCR_AVAILABLE).map((o) => (
                <button
                  key={o.mode}
                  type="button"
                  onClick={() => chooseMode(o.mode)}
                  data-tour={o.mode === "url" ? "recipe-import-url" : undefined}
                  className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-3 py-3 text-left transition-colors hover:border-primary/50 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-col sm:items-center sm:text-center"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <o.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground">{t(o.title)}</span>
                    <span className="block text-xs text-muted-foreground">{t(o.desc)}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : !parsed ? (
          <div className="space-y-3">
            {!initialFile && (
              <button type="button" onClick={() => { reset(); setMode("menu") }} className="flex items-center gap-1.5 text-sm text-primary hover:underline" disabled={busy !== null}>
                <ArrowLeft className="h-4 w-4" />
                {t("recipe_import_menu_back")}
              </button>
            )}
            {(mode === "photo" || mode === "file") && (
            <div className="flex flex-wrap items-center gap-2">
              {mode === "photo" && (
                <>
                  <Button type="button" size="sm" onClick={() => pickFile(cameraRef.current)} disabled={busy !== null}>
                    <Camera className="h-4 w-4 mr-2" />
                    {t("recipe_import_take_photo")}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => pickFile(photoPickRef.current)} disabled={busy !== null}>
                    <ImageIcon className="h-4 w-4 mr-2" />
                    {t("recipe_import_menu_pick_photo")}
                  </Button>
                </>
              )}
              {mode === "file" && (
                <Button type="button" size="sm" onClick={() => pickFile(fileRef.current)} disabled={busy !== null}>
                  <Upload className="h-4 w-4 mr-2" />
                  {t("recipe_import_upload")}
                </Button>
              )}
              {OCR_AVAILABLE && mode === "photo" &&
                (showLangPicker ? (
                  <Select value={ocrLang} onValueChange={setOcrLang}>
                    <SelectTrigger className="h-9 w-full sm:w-[230px]" aria-label={t("recipe_import_ocr_language")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_LANGUAGES.map((l) => (
                        <SelectItem key={l.code} value={OCR_LANG[l.code]}>
                          {t("recipe_import_ocr_language")}: {l.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {t("recipe_import_lang_auto").replace(
                      "{lang}",
                      SUPPORTED_LANGUAGES.find((l) => OCR_LANG[l.code] === ocrLang)?.name ?? "",
                    )}{" "}
                    <button type="button" className="text-primary hover:underline" onClick={() => setShowLangPicker(true)}>
                      {t("recipe_import_lang_change")}
                    </button>
                  </span>
                ))}
              {mode === "file" && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <FileText className="h-3.5 w-3.5" /> .xlsx .xlsm .csv .pdf .docx .txt
                </span>
              )}
            </div>
            )}

            {showUrl && (
              <form
                className="space-y-1.5 rounded-lg border p-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  readUrl()
                }}
              >
                <Label htmlFor="recipe-import-url">{t("recipe_url_label")}</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="recipe-import-url"
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://"
                    disabled={busy !== null}
                    autoFocus
                  />
                  <Button type="submit" size="sm" className="h-9 shrink-0" disabled={busy !== null || !url.trim()}>
                    {busy === "url" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    {busy === "url" ? t("recipe_url_reading") : t("recipe_url_read")}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">{t("recipe_url_hint")}</p>
                {urlQuota && urlQuota.limit !== null && urlQuota.used !== null && (
                  <p className="text-xs text-muted-foreground" data-testid="recipe-url-quota">
                    {t("recipe_url_quota_left")
                      .replace("{left}", String(Math.max(0, urlQuota.limit - urlQuota.used)))
                      .replace("{limit}", String(urlQuota.limit))}{" "}
                    {urlQuota.used >= urlQuota.limit && (
                      <a href="/mi-plan" className="text-primary hover:underline">
                        {t("recipe_url_quota_upgrade")}
                      </a>
                    )}
                  </p>
                )}
              </form>
            )}

            {urlChoices.length > 1 && (
              <div className="space-y-2 rounded-lg border p-3" data-testid="recipe-url-choices">
                <p className="text-sm font-medium text-foreground">{t("recipe_url_choose_title").replace("{n}", String(urlChoices.length))}</p>
                <p className="text-xs text-muted-foreground">{t("recipe_url_choose_desc")}</p>
                <ul className="space-y-2">
                  {urlChoices.map((choice, i) => (
                    <li key={i}>
                      <Button type="button" variant="outline" className="h-auto min-h-9 w-full justify-start whitespace-normal py-2 text-left" onClick={() => pickUrlRecipe(choice)}>
                        <span className="block">
                          <span className="block text-sm text-foreground">{choice.name || t("recipe_url_choice_untitled").replace("{n}", String(i + 1))}</span>
                          {(choice.yield || choice.author) && (
                            <span className="block text-xs text-muted-foreground">{[choice.yield, choice.author].filter(Boolean).join(" · ")}</span>
                          )}
                        </span>
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {busy === "ocr" && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t("recipe_import_ocr_running").replace("{p}", String(Math.round(ocrProgress * 100)))}
                </p>
                <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-primary transition-all" style={{ width: `${Math.round(ocrProgress * 100)}%` }} />
                </div>
              </div>
            )}

            {ocr && (
              <div className="rounded-lg border p-3 space-y-2">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <ScanText className="h-4 w-4 text-primary" />
                  {t("recipe_import_ocr_done").replace("{c}", String(ocr.confidence))}
                </p>
                <p className="text-xs text-muted-foreground">{t("recipe_import_ocr_review_hint")}</p>
                {scannedPages.length >= 2 && (
                  // PDF escaneado de varias páginas (docs/415): buscar varias recetas en todas.
                  <Button type="button" size="sm" variant="outline" onClick={readAllPdfPages} disabled={busy !== null}>
                    <ScanText className="h-4 w-4 mr-2" />
                    {t("recipe_import_multi_scan_all").replace("{n}", String(Math.min(scannedPages.length, MAX_SCAN_PAGES)))}
                  </Button>
                )}
                {ocrLangUsed && (photoRef.current || pdfRef.current) && ocrLang !== ocrLangUsed ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      photoRef.current
                        ? readPhoto(photoRef.current, ocrLang, false)
                        : pdfRef.current && pdfInfo && loadPdfPage(pdfRef.current, pdfInfo, pdfPage, ocrLang)
                    }
                    disabled={busy !== null}
                  >
                    <ScanText className="h-4 w-4 mr-2" />
                    {t("recipe_import_ocr_reread").replace("{lang}", SUPPORTED_LANGUAGES.find((l) => OCR_LANG[l.code] === ocrLang)?.name ?? "")}
                  </Button>
                ) : (
                  ocrLangUsed &&
                  ocr.confidence < LOW_CONFIDENCE && (
                    <p className="text-xs text-warning">{t("recipe_import_ocr_wrong_lang_hint")}</p>
                  )
                )}
                {lowLines.length > 0 && (
                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-warning">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {t("recipe_import_ocr_low_lines").replace("{count}", String(lowLines.length))}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {lowLines.slice(0, 12).map((l, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => focusLine(l.text)}
                          className="max-w-full truncate rounded-md border border-warning/40 bg-warning-soft px-2 py-0.5 text-left text-xs text-warning hover:bg-warning/20"
                          title={`${l.confidence} %`}
                        >
                          {l.text}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {(mode === "text" || ((mode === "photo" || mode === "file") && (ocr || text))) && (
            <>
            <div className={ocr ? "grid grid-cols-1 md:grid-cols-2 gap-3" : ""}>
              {ocr && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ocr.imageUrl} alt={t("recipe_import_photo_alt")} className="w-full max-h-[420px] object-contain rounded-lg border bg-muted" />
              )}
              <Textarea
                ref={textRef}
                value={text}
                onPaste={(e) => {
                  const field = e.currentTarget
                  const pasted = e.clipboardData.getData("text/plain")
                  if (lastImport.current.source !== "pegado" && isFullTextReplacement(text,pasted,field.selectionStart,field.selectionEnd)) {
                    e.preventDefault()
                    startNewTextSource()
                    setText(pasted)
                  }
                }}
                onChange={(e) => {
                  if (text.trim() && !e.target.value.trim()) startNewTextSource()
                  setText(e.target.value)
                }}
                rows={ocr ? 16 : 12}
                autoFocus={mode === "text"}
                placeholder={t("recipe_import_placeholder")}
                className="font-mono text-sm"
              />
            </div>
            {mode === "text" && <p className="text-xs text-muted-foreground">{t("recipe_import_manual_hint")}</p>}
            </>
            )}
          </div>
        ) : (
          <div className={ocr ? "grid grid-cols-1 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 items-start" : ""}>
            {ocr && (
              // Foto al lado de lo entendido, para comparar (docs/152)
              <aside className="space-y-2 md:sticky md:top-0">
                <button
                  type="button"
                  onClick={() => setPhotoZoom((z) => !z)}
                  className={`block w-full rounded-lg border bg-muted ${photoZoom ? "max-h-[70vh] overflow-auto" : ""}`}
                  title={photoZoom ? t("recipe_import_photo_zoom_out") : t("recipe_import_photo_zoom_in")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={ocr.imageUrl}
                    alt={t("recipe_import_photo_alt")}
                    className={photoZoom ? "max-w-none w-[200%]" : "w-full max-h-[28vh] md:max-h-[60vh] object-contain"}
                  />
                </button>
                <p className="text-xs text-muted-foreground">
                  {t("recipe_import_ocr_done").replace("{c}", String(ocr.confidence))} ·{" "}
                  {photoZoom ? t("recipe_import_photo_zoom_out") : t("recipe_import_photo_zoom_in")}
                </p>
                <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => setParsed(null)} disabled={busy !== null}>
                  <ScanText className="h-4 w-4 mr-2" />
                  {t("recipe_import_edit_text")}
                </Button>
              </aside>
            )}
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/30 px-3 py-2 text-sm">
              {t("recipe_import_summary")
                .replace("{total}", String(rows.length))
                .replace("{base}", String(summary.base))
                .replace("{new}", String(summary.created))
                .replace("{review}", String(summary.review))}
            </div>
            {created.length > 0 && (
              // docs/421: los ingredientes que no están en la lista se ven de un vistazo.
              <div className="rounded-lg border border-info/40 bg-info-soft/60 p-3 space-y-2" data-testid="recipe-import-new-banner">
                <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <PlusCircle className="h-4 w-4 shrink-0 text-info" aria-hidden="true" />
                  {(created.length === 1 ? t("recipe_import_new_banner_one") : t("recipe_import_new_banner")).replace("{n}", String(created.length))}
                </p>
                <p className="text-xs text-muted-foreground">{t("recipe_import_new_banner_desc")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {rows.map((r, i) =>
                    r.choice === CREATE ? (
                      <button
                        key={i}
                        type="button"
                        onClick={() => document.getElementById(`recipe-import-row-${i}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-card ${r.price.trim() ? "border-info/40 text-info" : "border-warning/50 text-warning"}`}
                      >
                        {!r.price.trim() && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
                        {r.name || r.raw}
                      </button>
                    ) : null,
                  )}
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3">
              <div className="space-y-1.5">
                <Label>{t("recipe_import_name")}</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>{t("recipe_import_servings")}</Label>
                <Input type="number" min={1} value={servings} onChange={(e) => setServings(e.target.value)} />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">{t("recipe_import_ingredients").replace("{count}", String(rows.length))}</p>
              {rows.length === 0 && <p className="text-sm text-muted-foreground">{t("recipe_import_no_ingredients")}</p>}
              {rows.map((row, i) => (
                <div
                  key={i}
                  id={`recipe-import-row-${i}`}
                  data-status={statusOf(row)}
                  className={`rounded-lg border p-3 space-y-2 scroll-mt-4 ${
                    statusOf(row) === "review"
                      ? "border-warning/40 bg-warning-soft/50"
                      : statusOf(row) === "new"
                        ? "border-l-4 border-info/50 border-l-info bg-info-soft/40"
                        : statusOf(row) === "skip"
                          ? "opacity-60"
                          : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground truncate" title={row.raw}>
                      {t("recipe_import_read_as")} {row.raw}
                    </p>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                        statusOf(row) === "review"
                          ? "bg-warning-soft text-warning"
                          : statusOf(row) === "base"
                            ? "bg-success-soft text-success"
                            : statusOf(row) === "new"
                              ? "bg-info text-white dark:text-background"
                              : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {statusOf(row) === "new" && <PlusCircle className="h-3 w-3" aria-hidden="true" />}
                      {statusOf(row) === "review"
                        ? t("recipe_import_status_review")
                        : statusOf(row) === "base"
                          ? t("recipe_import_status_base")
                          : statusOf(row) === "new"
                            ? t("recipe_import_status_new")
                            : t("recipe_import_status_skip")}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_130px] gap-2 items-center">
                    <Input value={row.name} onChange={(e) => changeName(i, e.target.value)} aria-label={t("recipe_import_name")} />
                    {/* docs/348: lista plegable con buscador; arriba los sugeridos de tu base. */}
                    <ImportIngredientPicker
                      value={row.choice}
                      readName={row.name}
                      autoId={row.autoId}
                      ingredients={ingredients}
                      language={matchLang}
                      createValue={CREATE}
                      skipValue={SKIP}
                      onChange={(v) => changeChoice(i, v)}
                      ariaLabel={t("recipe_import_pick_aria").replace("{name}", row.name)}
                    />
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={row.quantity}
                        onChange={(e) => updateRow(i, { quantity: e.target.value, needsReview: false })}
                        disabled={row.choice === SKIP}
                        inputMode="decimal"
                        aria-label={t("recipe_import_quantity")}
                      />
                      <span className="text-xs text-muted-foreground w-8">{unitShown(row)}</span>
                    </div>
                  </div>
                  {row.choice === CREATE && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-md bg-muted/40 p-2">
                      <div className="space-y-1">
                        <Label className="text-xs">{t("recipe_import_new_category")}</Label>
                        <Select value={row.category} onValueChange={(v) => updateRow(i, { category: v as Category })}>
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {categories.map((c) => (
                              <SelectItem key={c} value={c}>
                                {getCategoryLabel(c, language)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">{t("recipe_import_new_unit")}</Label>
                        <Select value={row.newUnit} onValueChange={(v) => changeNewUnit(i, v as Unit)}>
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {units.map((u) => (
                              <SelectItem key={u} value={u}>
                                {getUnitLabel(u, language)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">
                          {t("recipe_import_new_price").replace("{unit}", unitAbbreviations[row.newUnit] || getUnitLabel(row.newUnit, language))}
                        </Label>
                        <Input
                          className={`h-8 text-xs ${row.price.trim() ? "" : "border-warning focus-visible:ring-warning"}`}
                          value={row.price}
                          onChange={(e) => updateRow(i, { price: e.target.value })}
                          inputMode="decimal"
                          placeholder="0.00"
                        />
                      </div>
                      <p className="sm:col-span-3 flex items-start gap-1.5 text-xs text-info">
                        <PlusCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {row.price.trim() ? t("recipe_import_new_row_hint") : t("recipe_import_new_row_no_price")}
                      </p>
                    </div>
                  )}
                  {row.needsReview && (
                    <p className="flex items-center gap-1.5 text-xs text-warning">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {t("recipe_import_review_quantity")}
                    </p>
                  )}
                  {isDoubtful(row) && (
                    <p className="flex items-center gap-1.5 text-xs text-warning">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {t("recipe_import_doubtful_line")}
                    </p>
                  )}
                  {row.note && <p className="text-xs text-muted-foreground">{row.note}</p>}
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label>{t("recipe_import_steps_edit")}</Label>
              <Textarea value={steps} onChange={(e) => setSteps(e.target.value)} rows={Math.min(10, Math.max(3, steps.split("\n").length + 1))} />
            </div>
            {created.length > 0 && (
              <p className="text-xs text-muted-foreground">{t("recipe_import_created_hint").replace("{count}", String(created.length))}</p>
            )}
          </div>
          </div>
        )}

        <DialogFooter>
          {bulkResult ? (
            <Button onClick={() => goTo(recipeLink())}>{t("recipe_import_multi_go")}</Button>
          ) : multi && !parsed ? (
            <Button onClick={confirmMulti} disabled={busy !== null || selectedMulti.length === 0} data-testid="recipe-import-multi-confirm">
              {busy === "bulk" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {selectedMulti.length === 1
                ? t("recipe_import_multi_confirm_one")
                : t("recipe_import_multi_confirm").replace("{n}", String(selectedMulti.length))}
            </Button>
          ) : parsed ? (
            <>
              <Button variant="ghost" onClick={() => setParsed(null)} disabled={busy !== null}>
                {t("recipe_import_back")}
              </Button>
              <Button onClick={confirm} disabled={busy !== null || !name.trim()}>
                {busy === "save" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {t("recipe_import_confirm")}
              </Button>
            </>
          ) : mode === "text" || ((mode === "photo" || mode === "file") && text.trim()) ? (
            <Button onClick={() => analyze(text)} disabled={!text.trim() || busy !== null}>
              {t("recipe_import_analyze")}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
