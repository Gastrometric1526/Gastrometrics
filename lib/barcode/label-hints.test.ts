import {describe,expect,it} from "vitest"
import {labelHints} from "./label-hints"
describe("local label OCR suggestions",()=>{
 it("extracts explicit physical amount and possible names, never a nutrition serving",()=>{
  const text=(text:string,confidence=95)=>({text,confidence})
  const hints=labelHints([text("Cranberry juice"),text("2 x 500 ml"),text("Serving 100 ml"),text("1234567890123"),text("250 g",45),text("Net weight 1,5 kg")])
  expect(hints.names).toEqual(["Cranberry juice"])
  expect(hints.quantities).toEqual([{label:"2 x 500 ml",amount:1000,unit:"mililitros"},{label:"Net weight 1,5 kg",amount:1.5,unit:"kilogramos"}])
 })
})
