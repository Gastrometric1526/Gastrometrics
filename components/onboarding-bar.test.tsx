import { afterEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { OnboardingBar } from "./onboarding-bar"
import { setOnboardingActive } from "@/lib/onboarding"
const m=vi.hoisted(()=>({id:"me",query:"business=own"}))
vi.mock("next/navigation",()=>({usePathname:()=>"/ingredientes",useSearchParams:()=>new URLSearchParams(m.query)}))
vi.mock("@/contexts/auth-context",()=>({useAuth:()=>({user:{id:m.id}})}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({t:(k:string)=>k})}))
;(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
afterEach(()=>sessionStorage.clear())
describe("scoped welcome bar",()=>{
 it("only renders in same account/business and keeps business in both links",async()=>{
  setOnboardingActive(1,"own","me");m.id="me";m.query="business=own";const container=document.createElement("div"),root=createRoot(container)
  try {await act(async()=>root.render(<OnboardingBar/>));expect([...container.querySelectorAll("a")].map(a=>a.getAttribute("href"))).toEqual(["/bienvenida?paso=1&business=own","/bienvenida?paso=2&business=own"])
   m.query="business=other";await act(async()=>root.render(<OnboardingBar/>));expect(container.querySelector("[data-onboarding-bar]")).toBeNull()
   m.query="business=own";m.id="other";await act(async()=>root.render(<OnboardingBar/>));expect(container.querySelector("[data-onboarding-bar]")).toBeNull()
  }finally{act(()=>root.unmount())}
 })
})
