"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

type DialogVariant = "modal" | "drawer-left" | "sheet-bottom"

const OVERLAY_VARIANT_CLASSES: Record<DialogVariant, string> = {
  modal: "duration-[250ms] ease-[var(--ease-out)]",
  "drawer-left": "duration-[320ms] ease-[var(--ease-drawer)]",
  "sheet-bottom": "duration-[320ms] ease-[var(--ease-drawer)]",
}

const CONTENT_VARIANT_CLASSES: Record<DialogVariant, string> = {
  modal:
    "top-1/2 left-1/2 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl p-4 ring-1 ring-foreground/10 sm:max-w-sm origin-center scale-100 transition-[opacity,transform,scale] duration-[250ms] ease-[var(--ease-out)] data-starting-style:opacity-0 motion-safe:data-starting-style:scale-[0.96] data-ending-style:opacity-0 motion-safe:data-ending-style:scale-[0.96]",
  "drawer-left":
    "left-0 top-0 h-dvh w-[min(22rem,calc(100%-2rem))] max-w-none translate-x-0 rounded-none border-r transition-[translate,transform,opacity] duration-[320ms] ease-[var(--ease-drawer)] data-starting-style:opacity-0 motion-safe:data-starting-style:-translate-x-full data-ending-style:opacity-0 motion-safe:data-ending-style:-translate-x-full",
  "sheet-bottom":
    "inset-x-0 left-0 right-0 top-auto bottom-0 max-h-[85dvh] w-full max-w-none translate-y-0 rounded-t-xl border-t transition-[translate,transform,opacity] duration-[320ms] ease-[var(--ease-drawer)] data-starting-style:opacity-0 motion-safe:data-starting-style:translate-y-full data-ending-style:opacity-0 motion-safe:data-ending-style:translate-y-full",
}

function DialogOverlay({
  className,
  variant = "modal",
  ...props
}: DialogPrimitive.Backdrop.Props & {
  variant?: DialogVariant
}) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/40 backdrop-blur-[2px] transition-opacity data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:duration-150 motion-reduce:ease-[var(--ease-out)]",
        OVERLAY_VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  overlayClassName,
  children,
  showCloseButton = true,
  variant = "modal",
  ...props
}: DialogPrimitive.Popup.Props & {
  overlayClassName?: string
  showCloseButton?: boolean
  variant?: DialogVariant
}) {
  return (
    <DialogPortal>
      <DialogOverlay variant={variant} className={overlayClassName} />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        data-variant={variant}
        className={cn(
          "fixed z-50 bg-popover text-sm text-popover-foreground outline-none motion-reduce:transition-opacity motion-reduce:duration-150 motion-reduce:ease-[var(--ease-out)]",
          CONTENT_VARIANT_CLASSES[variant],
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-2 right-2"
                size="icon-sm"
              />
            }
          >
            <XIcon
            />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-none font-medium",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
