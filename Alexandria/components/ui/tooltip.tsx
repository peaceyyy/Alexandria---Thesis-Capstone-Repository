"use client";

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";
import { cn } from "@/lib/utils";

function TooltipProvider({
  delay = 200,
  closeDelay = 80,
  ...props
}: TooltipPrimitive.Provider.Props) {
  return (
    <TooltipPrimitive.Provider
      delay={delay}
      closeDelay={closeDelay}
      {...props}
    />
  );
}

function Tooltip({ ...props }: TooltipPrimitive.Root.Props) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />;
}

function TooltipTrigger({ ...props }: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}

function TooltipContent({
  className,
  side = "bottom",
  sideOffset = 8,
  align = "center",
  children,
  ...props
}: TooltipPrimitive.Popup.Props & {
  side?: TooltipPrimitive.Positioner.Props["side"];
  sideOffset?: TooltipPrimitive.Positioner.Props["sideOffset"];
  align?: TooltipPrimitive.Positioner.Props["align"];
}) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        className="z-[70]"
      >
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          className={cn(
            "max-w-[260px] rounded-md border border-[var(--color-border-interactive)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs font-medium leading-snug text-[var(--color-text)] shadow-md outline-none motion-safe:origin-(--transform-origin) motion-safe:transition-[opacity,transform,scale] motion-safe:duration-[125ms] motion-safe:ease-[var(--ease-out)] data-instant:duration-0 motion-reduce:transition-none data-starting-style:opacity-0 motion-safe:data-starting-style:scale-[0.97] data-ending-style:opacity-0 motion-safe:data-ending-style:scale-[0.97]",
            className,
          )}
          {...props}
        >
          {children}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}

/**
 * Attaches an accessible hover + keyboard-focus tooltip to an interactive
 * control without nesting interactive elements.
 */
function ActionTooltip({
  label,
  side = "bottom",
  align = "center",
  delay = 200,
  children,
}: {
  label: ReactNode;
  side?: TooltipPrimitive.Positioner.Props["side"];
  align?: TooltipPrimitive.Positioner.Props["align"];
  delay?: number;
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} delay={delay} />
      <TooltipContent side={side} align={align}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

export {
  ActionTooltip,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
};
