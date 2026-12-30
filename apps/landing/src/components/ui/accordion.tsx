"use client"

import * as React from "react"
import { Accordion as AccordionPrimitive } from "radix-ui"
import { Minus, Plus } from "lucide-react"
import { cn } from "@/lib/utils"

function Accordion({ ...props }: React.ComponentProps<typeof AccordionPrimitive.Root>) {
  return <AccordionPrimitive.Root data-slot="accordion" {...props} />
}

function AccordionItem({ className, ...props }: React.ComponentProps<typeof AccordionPrimitive.Item>) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      className={cn("border-b border-border last:border-b-0", className)}
      {...props}
    />
  )
}

function AccordionTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Trigger>) {
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        className={cn(
          "group flex min-h-12 flex-1 items-center justify-between gap-4 rounded-sm py-3 text-left text-sm font-medium outline-none transition-colors duration-[var(--motion-micro)] ease-[var(--motion-ease)] hover:bg-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          className
        )}
        {...props}
      >
        {children}
        <span aria-hidden className="relative flex size-4 shrink-0 items-center justify-center text-muted-foreground">
          <Plus className="size-4 transition-[opacity,transform] duration-[var(--motion-micro)] ease-[var(--motion-ease)] group-data-[state=open]:scale-75 group-data-[state=open]:opacity-0" />
          <Minus className="absolute size-4 scale-75 opacity-0 transition-[opacity,transform] duration-[var(--motion-micro)] ease-[var(--motion-ease)] group-data-[state=open]:scale-100 group-data-[state=open]:opacity-100" />
        </span>
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  )
}

function AccordionContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Content>) {
  return (
    <AccordionPrimitive.Content
      data-slot="accordion-content"
      className="accordion-content overflow-hidden text-sm"
      {...props}
    >
      <div className={cn("max-w-3xl pb-4 text-muted-foreground", className)}>{children}</div>
    </AccordionPrimitive.Content>
  )
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent }
