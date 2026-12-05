"use client"

import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  // Identidad «Oficio de cocina» (docs/371): rectángulo de 4 px (antes píldora, docs/79), sin
  // sombra. Botones que se ven como botones (NN/g): el principal sólido del color del tema, el
  // secundario con borde marcado de tinta. 44 px de alto por defecto (Apple HIG, WCAG 2.5.5).
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-sm font-semibold ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/85",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: "border-[1.5px] border-foreground/75 bg-transparent text-foreground hover:border-foreground hover:bg-accent",
        secondary: "border border-border bg-secondary text-secondary-foreground hover:bg-secondary/70",
        ghost: "font-medium hover:bg-accent hover:text-accent-foreground",
        // Opción elegida en un grupo de opciones (silla, forma de pago, categoría…), docs/371:
        // tinta y fondo suave, para que el naranja quede solo en la acción principal.
        selected: "border-2 border-foreground bg-secondary text-foreground hover:bg-secondary/70",
        link: "h-auto px-0 font-medium text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 px-4",
        sm: "h-10 px-3",
        lg: "h-12 px-6 text-base",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    // Force button element if onClick is present to ensure event handling works
    const shouldUseButton = !asChild || props.onClick
    const Comp = shouldUseButton ? "button" : Slot
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
  },
)
Button.displayName = "Button"

export { Button, buttonVariants }
