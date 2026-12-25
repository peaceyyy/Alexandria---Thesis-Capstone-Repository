"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AlignLeft, List, Plus, WrapText, X } from "lucide-react";
import {
  cleanPastedProse,
  hasBulletFormat,
  inspectPastedText,
  parseBulletItems,
  parseStoredBullets,
  serializeBulletItems,
} from "@/lib/text/format-pasted-text";
import { cn } from "@/lib/utils";

export type FormattedTextMode = "prose" | "list";

interface FormattedTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  formatMode?: FormattedTextMode;
  addItemLabel?: string;
  placeholder?: string;
  rows?: number;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  textareaClassName?: string;
}

function AutoSizeTextarea({
  value,
  onChange,
  placeholder,
  ariaLabel,
  disabled,
  shouldFocus,
  onFocused,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  disabled?: boolean;
  shouldFocus?: boolean;
  onFocused?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    if (el.scrollHeight > 0) {
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [value]);

  useEffect(() => {
    if (shouldFocus && ref.current) {
      ref.current.focus();
      onFocused?.();
    }
  }, [shouldFocus, onFocused]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(event) => onChange(event.target.value)}
      className="min-w-0 flex-1 resize-none bg-transparent text-sm leading-6 text-[var(--color-text)] placeholder-[var(--color-placeholder)] outline-none focus-visible:shadow-none disabled:cursor-not-allowed"
    />
  );
}

/**
 * Integrated document-sheet editor with a quiet contextual bar that appears
 * only when fixable PDF wraps, bullet markers, or list-mode actions apply.
 */
export function FormattedTextEditor({
  value,
  onChange,
  formatMode = "prose",
  addItemLabel = "Add recommendation",
  placeholder,
  rows = 12,
  ariaLabel,
  ariaInvalid,
  autoFocus,
  disabled = false,
  textareaClassName,
}: FormattedTextEditorProps) {
  const isInitialList = formatMode === "list" && hasBulletFormat(value);

  const [viewMode, setViewMode] = useState<"text" | "list">(
    isInitialList ? "list" : "text",
  );
  const [items, setItems] = useState<string[]>(() =>
    isInitialList ? parseStoredBullets(value) : [],
  );
  const [focusIndex, setFocusIndex] = useState<number | null>(null);
  const [status, setStatus] = useState<{
    message: string;
    tone: "muted" | "success";
  } | null>(null);

  const issues = useMemo(() => inspectPastedText(value), [value]);
  const hasText = value.trim().length > 0;

  const detectedBullets = formatMode === "list" && issues.hasListMarkers;
  const showFixBreaksAction =
    !disabled &&
    viewMode === "text" &&
    issues.hasFixableBreaks &&
    !(formatMode === "list" && detectedBullets);
  const showBulletsAction =
    !disabled && formatMode === "list" && viewMode === "text" && hasText;
  const showPlainAction = !disabled && viewMode === "list";

  const showContextualBar =
    showFixBreaksAction || showBulletsAction || showPlainAction || status !== null;

  const detectedLabel = useMemo(() => {
    if (detectedBullets) {
      return `${issues.bulletLines} PDF bullet${issues.bulletLines === 1 ? "" : "s"} detected`;
    }
    const parts: string[] = [];
    if (issues.singleLineBreaks > 0) {
      parts.push(
        `${issues.singleLineBreaks} break${issues.singleLineBreaks === 1 ? "" : "s"}`,
      );
    }
    if (issues.hyphenWraps > 0) {
      parts.push(
        `${issues.hyphenWraps} hyphen wrap${issues.hyphenWraps === 1 ? "" : "s"}`,
      );
    }
    return parts.join(" · ");
  }, [detectedBullets, issues]);

  function updateItems(nextItems: string[]) {
    setItems(nextItems);
    onChange(serializeBulletItems(nextItems));
  }

  function handleFixLineBreaks() {
    const result = cleanPastedProse(value);
    if (!result.changed) {
      setStatus({ message: "Already clean", tone: "muted" });
      return;
    }

    onChange(result.text);
    const parts: string[] = [];
    if (result.joinedBreaks > 0) {
      parts.push(
        `Fixed ${result.joinedBreaks} break${result.joinedBreaks === 1 ? "" : "s"}`,
      );
    }
    if (result.rejoinedHyphens > 0) {
      parts.push(
        `rejoined ${result.rejoinedHyphens} hyphen${result.rejoinedHyphens === 1 ? "" : "s"}`,
      );
    }
    setStatus({
      message: parts.length > 0 ? parts.join(" · ") : "Formatting cleaned",
      tone: "success",
    });
  }

  function handleToBullets() {
    const parsed = parseBulletItems(value);
    if (parsed.items.length === 0) {
      setStatus({ message: "Add text first", tone: "muted" });
      return;
    }

    setFocusIndex(null);
    setViewMode("list");
    updateItems(parsed.items);
    setStatus({
      message:
        parsed.mode === "list"
          ? `Split into ${parsed.items.length} item${parsed.items.length === 1 ? "" : "s"}`
          : `Converted into ${parsed.items.length} bullet${parsed.items.length === 1 ? "" : "s"}`,
      tone: "success",
    });
  }

  function handleEditAsPlainText() {
    setViewMode("text");
    onChange(serializeBulletItems(items));
    setStatus(null);
  }

  function handleAddItem() {
    const nextItems = [...items, ""];
    setFocusIndex(nextItems.length - 1);
    updateItems(nextItems);
    setStatus(null);
  }

  function handleRemoveItem(index: number) {
    const nextItems = items.filter((_, i) => i !== index);
    setFocusIndex(null);
    updateItems(nextItems);
    setStatus(null);
  }

  function handleItemChange(index: number, nextText: string) {
    const nextItems = items.map((item, i) => (i === index ? nextText : item));
    updateItems(nextItems);
    setStatus(null);
  }

  return (
    <div className="space-y-2">
      <div
        className={cn(
          "overflow-hidden rounded-lg border border-[var(--color-separator-mid)] bg-[var(--color-surface-alt)] transition-[border-color,box-shadow,background-color] duration-150 focus-within:border-[color-mix(in_oklch,var(--color-brand-bright)_35%,transparent)] focus-within:bg-[var(--color-surface)] focus-within:ring-2 focus-within:ring-[color-mix(in_oklch,var(--color-brand-bright)_16%,transparent)] motion-reduce:transition-none",
          ariaInvalid && "border-[var(--color-danger)]/50",
        )}
      >
        {showContextualBar && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-[var(--color-separator)] bg-[var(--color-surface)] px-3.5 py-2 text-xs">
            <span
              role={status ? "status" : undefined}
              className={cn(
                status?.tone === "success"
                  ? "font-medium text-[var(--color-success)]"
                  : "text-[var(--color-text-muted)]",
              )}
            >
              {status ? status.message : detectedLabel}
            </span>

            <div className="flex flex-wrap items-center gap-3.5">
              {showFixBreaksAction && (
                <button
                  type="button"
                  onClick={handleFixLineBreaks}
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--color-brand-text)] transition-colors hover:underline focus-visible:outline-none focus-visible:underline"
                >
                  <WrapText size={13} aria-hidden="true" />
                  Fix line breaks
                </button>
              )}

              {showBulletsAction && (
                <button
                  type="button"
                  onClick={handleToBullets}
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--color-brand-text)] transition-colors hover:underline focus-visible:outline-none focus-visible:underline"
                >
                  <List size={13} aria-hidden="true" />
                  {detectedBullets ? "Split into bullet items" : "Convert to bullets"}
                </button>
              )}

              {showPlainAction && (
                <button
                  type="button"
                  onClick={handleEditAsPlainText}
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--color-brand-text)] transition-colors hover:underline focus-visible:outline-none focus-visible:underline"
                >
                  <AlignLeft size={13} aria-hidden="true" />
                  Edit as plain text
                </button>
              )}
            </div>
          </div>
        )}

        {viewMode === "list" ? (
          <div className="space-y-1 p-3">
            {items.map((item, index) => (
              <div
                key={index}
                className="flex items-start gap-2.5 rounded-md px-2 py-1.5 transition-colors focus-within:bg-[var(--color-surface-alt)]"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 select-none text-sm font-bold leading-6 text-[var(--color-brand-text)]"
                >
                  •
                </span>
                <AutoSizeTextarea
                  value={item}
                  onChange={(nextText) => handleItemChange(index, nextText)}
                  placeholder="Write a recommendation…"
                  ariaLabel={`Bullet item ${index + 1}`}
                  disabled={disabled}
                  shouldFocus={focusIndex === index}
                  onFocused={() => setFocusIndex(null)}
                />
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(index)}
                    aria-label={`Remove bullet item ${index + 1}`}
                    className="mt-0.5 rounded p-1 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface)] hover:text-[var(--color-danger-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_oklch,var(--color-brand-bright)_25%,transparent)]"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}

            {!disabled && (
              <button
                type="button"
                onClick={handleAddItem}
                className="mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-[var(--color-separator-mid)] px-3 py-2 text-xs font-medium text-[var(--color-text-muted)] transition-colors hover:border-[color-mix(in_oklch,var(--color-brand-bright)_35%,transparent)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_oklch,var(--color-brand-bright)_25%,transparent)]"
              >
                <Plus size={13} aria-hidden="true" />
                {addItemLabel}
              </button>
            )}
          </div>
        ) : (
          <textarea
            autoFocus={autoFocus}
            value={value}
            onChange={(event) => {
              onChange(event.target.value);
              if (status) setStatus(null);
            }}
            placeholder={placeholder}
            rows={rows}
            disabled={disabled}
            aria-label={ariaLabel}
            aria-invalid={ariaInvalid}
            className={cn(
              "block w-full resize-y bg-transparent px-4 py-3 text-[15px] leading-7 text-[var(--color-text)] outline-none placeholder-[var(--color-placeholder)] focus-visible:shadow-none disabled:cursor-not-allowed",
              textareaClassName ?? "min-h-56",
            )}
          />
        )}
      </div>

      {!disabled && (
        <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
          {showContextualBar
            ? "Rule-based formatting may not be perfect — please review your text before saving."
            : formatMode === "list"
              ? "Paste bullets or prose — formatting options appear automatically. Rule-based; review before saving."
              : "Line-break cleanup appears automatically when pasting from a PDF. Rule-based; review before saving."}
        </p>
      )}
    </div>
  );
}
