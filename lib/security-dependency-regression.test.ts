// @vitest-environment node
import { describe, expect, it } from "vitest"
import ExcelJS from "exceljs"
import { createIngredientsExcelTemplate } from "./excel-utils"
import { fullRegistrationSchema, passwordSchema, userAuthSchema } from "./validations/auth"

describe("compatibilidad de dependencias de seguridad", () => {
  it("conserva los datos y las validaciones de la plantilla de ingredientes", async () => {
    const template = await createIngredientsExcelTemplate(["HARINA", "BEBIDAS"], ["gramos", "litros"])
    expect(template.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await template.arrayBuffer())
    const ingredients = workbook.getWorksheet("Ingredientes")!
    const categories = workbook.getWorksheet("Categorías válidas")!
    expect(ingredients.getCell("B2").value).toBe("Harina de trigo")
    expect(ingredients.getCell("A2").dataValidation.formulae).toEqual(["'Categorías válidas'!$A$2:$A$3"])
    expect(ingredients.getCell("C500").dataValidation.formulae).toEqual(['"gramos,litros"'])
    expect(categories.state).toBe("veryHidden")
    expect(categories.getCell("A3").value).toBe("BEBIDAS")
  })

  it("acepta correos y contraseñas válidos y rechaza entradas inválidas", () => {
    expect(userAuthSchema.safeParse({ email: "chef@example.com", password: "Password1" }).success).toBe(true)
    expect(userAuthSchema.safeParse({ email: "no-email", password: "123" }).success).toBe(false)
    expect(passwordSchema.safeParse("Password1").success).toBe(true)
    for (const password of ["lowercase1", "UPPERCASE1", "NoNumbers", "Ab1"]) {
      expect(passwordSchema.safeParse(password).success).toBe(false)
    }
  })

  it("conserva la validación cruzada de las contraseñas en registro", () => {
    const registration = {
      fullName: "Chef Demo",
      email: "chef@example.com",
      password: "Password1",
      confirmPassword: "Password1",
      nationality: "HN",
      currency: "USD",
      businessType: "restaurant",
      businessSize: "small",
      industryExperience: "professional",
    }
    expect(fullRegistrationSchema.safeParse(registration).success).toBe(true)
    const result = fullRegistrationSchema.safeParse({ ...registration, confirmPassword: "Different1" })
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["confirmPassword"])
  })
})
