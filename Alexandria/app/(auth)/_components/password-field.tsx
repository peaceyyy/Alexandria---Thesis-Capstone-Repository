"use client";

import { Eye, EyeOff } from "lucide-react";
import type { ComponentProps } from "react";
import { useState } from "react";
import { ActionTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  AuthFieldWrapper,
  getAuthControlClassName,
  getAuthDescribedBy,
} from "./auth-field";

type PasswordFieldProps = Omit<ComponentProps<"input">, "type"> & {
  label: string;
  error?: string;
  describedByIds?: string[];
};

export function PasswordField({
  label,
  error,
  id,
  className,
  describedByIds,
  ...inputProps
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const toggleLabel = `${visible ? "Hide" : "Show"} ${label.toLowerCase()}`;

  return (
    <AuthFieldWrapper id={id} label={label} error={error}>
      <input
        id={id}
        type={visible ? "text" : "password"}
        aria-invalid={Boolean(error)}
        aria-describedby={getAuthDescribedBy(id, error, undefined, describedByIds)}
        className={getAuthControlClassName(Boolean(error), cn("pr-12", className))}
        {...inputProps}
      />
      <ActionTooltip label={toggleLabel} side="top" align="end">
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={toggleLabel}
          aria-pressed={visible}
          className="absolute top-1/2 right-0.5 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-[var(--color-placeholder)] transition-colors duration-150 ease-out motion-reduce:transition-none hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]"
        >
          {visible ? (
            <EyeOff aria-hidden size={18} />
          ) : (
            <Eye aria-hidden size={18} />
          )}
        </button>
      </ActionTooltip>
    </AuthFieldWrapper>
  );
}
