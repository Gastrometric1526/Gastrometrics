/**
 * Libros de Excel sintéticos con los formatos de ficha y costeo más comunes (docs/394).
 * Datos inventados: nunca un archivo real de una persona. Cada libro se escribe con SheetJS
 * (con formatos de número, celdas combinadas y, la ficha de escuela, como .xlsm) y se vuelve
 * a leer, igual que un archivo subido.
 */
import * as XLSX from "xlsx"
import { workbookSheets } from "../../sheet-matrix" // relativo: también lo usa Playwright (e2e/local)

type Cell = string | number | null | { v: number | string; z?: string; f?: string }
export type Sheet = { name: string; rows: Cell[][]; merges?: string[] }

function toSheet(rows: Cell[][]): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(rows.map((r) => r.map((c) => (c && typeof c === "object" ? c.v : c ?? null))))
  rows.forEach((r, ri) =>
    r.forEach((c, ci) => {
      if (!c || typeof c !== "object") return
      const cell = ws[XLSX.utils.encode_cell({ r: ri, c: ci })]
      if (c.z) cell.z = c.z
      if (c.f) cell.f = c.f
    }),
  )
  return ws
}

/** Bytes del libro (.xlsx o .xlsm), para subirlo como archivo. */
export function writeWorkbook(sheets: Sheet[], bookType: XLSX.BookType = "xlsx"): Uint8Array {
  const wb = XLSX.utils.book_new()
  for (const s of sheets) {
    const ws = toSheet(s.rows)
    if (s.merges) ws["!merges"] = s.merges.map((m) => XLSX.utils.decode_range(m))
    XLSX.utils.book_append_sheet(wb, ws, s.name)
  }
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType }))
}

/** Escribe y vuelve a leer el libro como lo haría la app (parseWorkbookSheets). */
export function roundTrip(sheets: Sheet[], bookType: XLSX.BookType = "xlsx"): { name: string; rows: string[][] }[] {
  return workbookSheets(XLSX.read(writeWorkbook(sheets, bookType), { type: "array", bookVBA: false, cellNF: true }))
}

const L = (v: number) => ({ v, z: '"L"#,##0.00' }) // moneda a 2 decimales, como la ficha real
const usd = (v: number) => ({ v, z: '"$"#,##0.00' })

/**
 * 1. Ficha de escuela (estructura del libro real de docs/152 y docs/394, datos inventados):
 * membrete combinado, listas de opciones en la columna P, «Nombre», «Rendimiento», tabla
 * «# | Categoría | Ingredientes | Cantidad | Medida | Costo | Costo / Medida | Extensión»,
 * tabla de ganancias a la derecha (J–O), filas sin usar, Total y «Procedimiento y
 * Observaciones» con los pasos numerados en otra celda. Costos con 4+ decimales mostrados
 * a 2 («L0.02»). Una hoja «Ingredientes» con la base.
 */
export function schoolWorkbook(): Sheet[] {
  const P = ["Barismo", "Bebidas", "Chocolateria", "Cocina Fria", "Cocteleria", "Guarnición", "Molecular", "Panaderia", "Pasteleria", "Plato Fuerte", "Reposteria", "Salsas"]
  const line = (n: number, cat: string, name: string, qty: number, unit: string, perUnit: number, side: Cell[] = []): Cell[] => [
    n, cat, name, qty, unit, L(perUnit), L(perUnit), L(qty * perUnit), "", ...side,
  ]
  const rows: Cell[][] = [
    ["", "", "", "", "", "", "", "", "", "", "", "", "", "", "", P[0]],
    ["", "", "", "", "", "", "", "", "", "", "", "", "", "", "", P[1]],
    ["", "", "", "", "", "", "", "", "", "", "", "", "", "", "", P[2]],
    ["", "", "", "", "", "", "", "", "", "", "", "", "", "", "", P[3]],
    ["Escuela de Cocina Ejemplo", "", "", "", "", "", "", "", "", "", "", "", "", "", "", P[4]],
    ["Ficha Técnica - Plato", "", "", "", "", "", "", "", "", "", "", "", "", "", "", P[5]],
    ["Nombre", "", "Galletas de avena ", "", "", "", "", "", "", "", "", "", "", "", "", P[6]],
    ["Classificacion", "", "Reposteria", "", "", "", "", "", "", "", "", "", "", "", "", P[7]],
    ["Plato", "", "", "", "", "", "", "", "", "", "", "", "", "", "", P[8]],
    ["Rendimiento", "", 24, "Ultima Revisión:05/03/2025", "", "Precio de Venta:", "", L(480), "", "", "", "", "", "", "", P[9]],
    ["Rendimiento por gramo", "", 1210, "", "", "Costo %:", "", 40.5, "", "", "", "", "", "", "", P[10]],
    ["#", "Categoria", "Ingredientes", "Cantidad", "Medida", "Costo", "Costo / Medida", "Extensión", "", "costo de produccion", "Rendimiento", "Costo unitario", "Ganancia unitaria", "Precio de venta Unitario", "precio por venta total", P[11]],
    line(1, "HARINA", "Harina - Integral", 300, "g", 0.0209440243, [L(194.4), 24, L(8.1), L(11.9), L(20), L(480)]),
    line(2, "DULCE", "Dulce - Azucar Morena", 180, "g", 0.0237098380),
    line(3, "LACTEOS Y DERIVADOS", "Mantequilla - Sin Sal", 200, "g", 0.2771225115),
    line(4, "SECOS Y ABARROTES", "Huevo", 2, "un", 6.5, ["Servicios publicos", L(0.81)]),
    line(5, "SAL", "Sal - Fina", 4, "g", 0.01225),
    line(6, "GRANOS", "Avena - Hojuelas", 250, "g", 0.0772727272),
    [7, "", "", "", "", "", "", "-"],
    line(8, "LACTEOS Y DERIVADOS", "Leche - Entera", 60, "ml", 0.03296),
    line(9, "DULCE", "Dulce - Azucar Morena", 20, "g", 0.0237098380),
    [10, "", "", "", "", "", "", "-", "", "Total", L(195)],
    ["", "", "", "", "", "", "Total:", L(194.4)],
    ["Procedimiento y Observaciones"],
    [1, "precalentar el horno a 180 grados"],
    [2, "cremar mantequilla con el azucar y agregar el huevo"],
    [3, "incorporar harina, avena y sal; hornear 12 minutos"],
    [4, "espolvorear el azucar restante al sacar del horno"],
    [5],
  ]
  return [
    { name: "Instrucciones", rows: [["Descripción de la Ficha Técnica de Recetas Automatizada"], ["Habilita los macros antes de empezar."]] },
    { name: "ficha tecnica base", rows, merges: ["A1:C4", "D1:H9", "A5:C5", "A6:C6", "A7:B7", "B30:H30", "B31:H31"] },
    {
      name: "Ingredientes",
      rows: [
        ["CATEGORIA", "INGREDIENTES", "UNIDAD", "PRECIO DE COMPRA", "CONTENIDO NETO", "PRECIO POR UNIDAD", "CONVERSION"],
        ["ACEITES", "Aceites - Girasol", "LITRO", L(145), 1000, { v: 0.145, f: "D2/E2" }, "ml"],
        ["DULCE", "Dulce - Azucar Morena", "GRAMOS", L(10.7545454545), 453.59, 0.02371, "g"],
        ["SECOS Y ABARROTES", "Huevo", "UNIDAD", L(6.5), 1, 6.5, "un"],
        ["BEBIDAS", "Agua - Soda Lata", "LITRO", L(13.9), 1, 13.9, "ml"],
        ["ALCOHOL", "Vino - Tinto De Cocina", "LITRO", L(495), "", "N/A", "ml"],
        ["ACEITES", "Aceites - Coco", "LITRO", "", 1000, 0, "ml"],
      ],
    },
  ]
}

/** 2. Hoja de costeo de EE. UU.: «Ingredient | Qty | Unit | Unit Cost | Total Cost», campos abajo. */
export function usCostingSheet(): Sheet[] {
  return [
    {
      name: "Recipe Costing",
      rows: [
        ["Recipe Costing Template"],
        ["Recipe name:", "Chocolate chip cookies"],
        ["Ingredient", "Qty", "Unit", "Unit Cost", "Total Cost"],
        ["All-purpose flour", 2.25, "cups", usd(0.12), usd(0.27)],
        ["Butter, unsalted", 1, "cup", usd(1.875), usd(1.875)],
        ["Eggs", 2, "ea", usd(0.33), usd(0.66)],
        ["Chocolate chips", 12, "oz", usd(0.25), usd(3)],
        ["Vanilla extract", 1, "tsp", usd(0.4), usd(0.4)],
        ["Salt", "", "", "", ""],
        ["", "", "", "Total recipe cost", usd(6.205)],
        ["Yield:", "48 cookies"],
        ["Cost per portion", usd(0.13)],
        ["Method"],
        ["1. Cream the butter and sugar until fluffy."],
        ["2. Beat in eggs and vanilla, then fold in the chips."],
      ],
    },
  ]
}

/** 3. Costeo con AP/EP (libros de matemática culinaria): se usa la cantidad neta (EP). */
export function apEpSheet(): Sheet[] {
  return [
    {
      name: "Costing",
      rows: [
        ["Standard Recipe Costing Sheet"],
        ["Menu item", "Carrot soup", "", "Portions", 10],
        ["Ingredient", "AP Qty", "Unit", "APC/Unit", "Yield %", "EP Qty", "EPC/Unit", "Total Cost"],
        ["Carrots", 2.5, "lb", usd(0.8), { v: 0.82, z: "0%" }, 2, usd(0.9756), usd(1.95)],
        ["Onion", 0.5, "lb", usd(1.1), { v: 0.9, z: "0%" }, 0.45, usd(1.2222), usd(0.55)],
        ["Vegetable stock", 2, "qt", usd(1.5), { v: 1, z: "0%" }, 2, usd(1.5), usd(3)],
        ["Total", "", "", "", "", "", "", usd(5.5)],
      ],
    },
  ]
}

/** 4. Por paquete: el costo sale del precio y tamaño del paquete (sin columna de costo de la línea). */
export function packageSheet(): Sheet[] {
  return [
    {
      name: "Pancakes",
      rows: [
        ["Pancakes"],
        ["Servings", 6],
        ["Ingredient", "Package description", "Package weight", "Weight unit", "Price per package", "Recipe quantity", "Recipe unit"],
        ["Flour", "5 lb bag", 5, "lb", usd(4.99), 250, "g"],
        ["Milk", "1 gallon jug", 1, "gal", usd(3.79), 300, "ml"],
        ["Eggs", "dozen", 12, "ea", usd(3.6), 2, "ea"],
      ],
    },
  ]
}

/** 5. Unidad en el encabezado y precio por kilo: «Cantidad (g) | Precio por kg». */
export function gramsHeaderSheet(): Sheet[] {
  return [
    {
      name: "Masa de pizza",
      rows: [
        ["MASA DE PIZZA NAPOLITANA"],
        ["Rinde: 6 bollos"],
        ["Ingrediente", "Cantidad (g)", "Precio por kg", "%"],
        ["Harina 00", 1000, 32, { v: 1, z: "0%" }],
        ["Agua", 650, 0, { v: 0.65, z: "0%" }],
        ["Sal", 28, 12, { v: 0.028, z: "0.0%" }],
        ["Levadura fresca", 2, 180, { v: 0.002, z: "0.0%" }],
      ],
    },
  ]
}

/** 6. Una sola columna «Costo» que es el total de la línea (la fila Total es su suma). */
export function lineTotalCostSheet(): Sheet[] {
  return [
    {
      name: "Receta",
      rows: [
        ["Arroz con pollo"],
        ["Porciones", 8],
        ["Ingrediente", "Cantidad", "Unidad", "Costo"],
        ["Arroz", 1, "kg", 28],
        ["Pollo en piezas", 1.5, "kg", 120],
        ["Caldo de pollo", 2, "l", 40],
        ["Total", "", "", 188],
      ],
    },
  ]
}

/** 7. Sub-secciones dentro de la tabla y pasos en una columna «Method». */
export function sectionsMethodSheet(): Sheet[] {
  return [
    {
      name: "Lasagna",
      rows: [
        ["Recipe", "Beef lasagna"],
        ["Yield", 12, "portions"],
        ["Ingredient", "Amount", "Unit", "Method"],
        ["FOR THE SAUCE", "", "", ""],
        ["Ground beef", 1, "kg", "Brown the beef in a wide pan."],
        ["Crushed tomatoes", 800, "g", "Add tomatoes and simmer 30 minutes."],
        ["For the béchamel:", "", "", ""],
        ["Milk", 1, "l", "Make a béchamel with the milk."],
        ["Nutmeg", "to taste", "", ""],
      ],
    },
  ]
}

/** 8. Cantidad en columnas Peso / Volumen / Unidades (hojas de costeo de escuela). */
export function splitQuantitySheet(): Sheet[] {
  return [
    {
      name: "Vinagreta",
      rows: [
        ["Vinagreta de mostaza"],
        ["Ingrediente", "Peso", "Volumen", "Unidades", "Costo total"],
        ["Aceite de oliva", "", "250 ml", "", 30],
        ["Mostaza Dijon", "50 g", "", "", 12],
        ["Limón", "", "", 2, 6],
      ],
    },
  ]
}

/** 9. Portugués, con «Rendimento» y custo unitário. */
export function portugueseSheet(): Sheet[] {
  return [
    {
      name: "Ficha",
      rows: [
        ["Nome da receita:", "Brigadeiro"],
        ["Rendimento:", "30 unidades"],
        ["Ingrediente", "Quantidade", "Unidade", "Custo unitário", "Custo total"],
        ["Leite condensado", 395, "g", 0.0215, 8.49],
        ["Chocolate em pó", 40, "g", 0.05, 2],
        ["Manteiga", 20, "g", 0.06, 1.2],
        ["Modo de preparo"],
        ["Misture tudo e cozinhe em fogo baixo até desgrudar da panela."],
      ],
    },
  ]
}

/** 10. Dos recetas en la misma hoja: se lee la primera (una receta por importación, docs/245). */
export function stackedSheet(): Sheet[] {
  return [
    {
      name: "Salsas",
      rows: [
        ["Salsa roja"],
        ["Ingrediente", "Cantidad", "Unidad"],
        ["Tomate", 1, "kg"],
        ["Ajo", 3, "dientes"],
        ["Salsa verde"],
        ["Ingrediente", "Cantidad", "Unidad"],
        ["Tomatillo", 1, "kg"],
      ],
    },
  ]
}

/** 11. Lista de precios de un proveedor (sin receta): «Producto | Cantidad | Unidad | Precio | Proveedor». */
export function priceListSheet(): Sheet[] {
  return [
    {
      name: "Lista de precios",
      rows: [
        ["Lista de precios — diciembre"],
        ["Producto", "Cantidad", "Unidad", "Precio", "Proveedor"],
        ["Harina de trigo", 25, "kg", 520, "Molinos del Valle"],
        ["Azúcar blanca", 50, "kg", 1150, "Distribuidora Central"],
        ["Mantequilla sin sal", 1, "kg", 245, "Lácteos La Finca"],
        ["Huevos", 30, "unidad", 105, "Granja Ejemplo"],
        ["Leche entera", 1, "l", 32, "Lácteos La Finca"],
      ],
    },
  ]
}

/** 12. Receta corta con costo y categoría, sin «Nombre» ni «Rendimiento»: sigue siendo receta. */
export function shortCostedRecipeSheet(): Sheet[] {
  return [
    {
      name: "Hoja1",
      rows: [
        ["Pan de banano"],
        ["Ingrediente", "Cantidad", "Unidad", "Costo", "Categoría"],
        ["Harina", 500, "g", 0.02, "Harinas"],
        ["Banano maduro", 3, "unidad", 4, "Frutas"],
        ["Azúcar", 150, "g", 0.024, "Dulces"],
      ],
    },
  ]
}
