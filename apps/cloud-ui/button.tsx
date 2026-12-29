import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "./utils"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "hit-area relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control border border-transparent text-sm font-medium whitespace-nowrap transition-[background-color,border-color,color,transform] duration-[var(--motion-micro)] ease-[var(--motion-ease)] active:scale-[0.985] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:border-transparent disabled:bg-disabled disabled:text-disabled-foreground aria-disabled:pointer-events-none aria-disabled:bg-disabled aria-disabled:text-disabled-foreground aria-invalid:border-destructive aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive-hover",
        outline: "border-input bg-background text-foreground hover:border-muted-foreground hover:bg-card",
        secondary: "border-input bg-secondary text-secondary-foreground hover:bg-surface-hover",
        ghost: "bg-transparent text-foreground hover:bg-secondary",
        link: "ui-link border-0",
      },
      size: {
        default: "h-8 px-3 py-1",
        xs: "h-8 gap-1 px-2 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 px-2 py-1",
        lg: "min-h-10 px-4 py-1 text-base whitespace-normal",
        icon: "size-8",
        "icon-xs": "size-8 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-12",
      },
    },
    compoundVariants: [
      { variant: "link", size: ["default", "sm", "xs"], className: "h-auto px-0 py-0" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
