"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Maximize2 } from "lucide-react";
import {
  hasBulletFormat,
  parseStoredBullets,
} from "@/lib/text/format-pasted-text";

type RecommendationsPreviewProps = {
  recommendations: string;
};

export function RecommendationsPreview({
  recommendations,
}: RecommendationsPreviewProps) {
  const isBulletList = hasBulletFormat(recommendations);
  const bulletItems = isBulletList ? parseStoredBullets(recommendations) : [];
  const previewBullets = bulletItems.slice(0, 3);
  const hiddenCount = Math.max(0, bulletItems.length - previewBullets.length);

  return (
    <div className="max-w-7xl">
      <Dialog>
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold leading-snug text-[var(--color-text)]">
            Recommendations
          </h2>
          <DialogTrigger
            title="View full recommendations"
            aria-label="View full recommendations"
            className="rounded p-1.5 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand)]"
          >
            <Maximize2 size={16} aria-hidden="true" />
          </DialogTrigger>
        </div>

        <div className="mt-2">
          {isBulletList ? (
            <>
              <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-[var(--color-text-muted)]">
                {previewBullets.map((item, index) => (
                  <li key={index} className="line-clamp-1">
                    {item}
                  </li>
                ))}
              </ul>
              {hiddenCount > 0 && (
                <p className="mt-1 pl-5 text-xs text-[var(--color-text-muted)]">
                  +{hiddenCount} more — open full recommendations to view all
                </p>
              )}
            </>
          ) : (
            <p className="line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-[var(--color-text-muted)]">
              {recommendations}
            </p>
          )}
        </div>

        <DialogContent className="max-h-[82vh] max-w-3xl border border-[var(--color-separator)] bg-[var(--color-surface)] text-[var(--color-text)] sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl text-[var(--color-text)]">
              Recommendations
            </DialogTitle>
            <DialogDescription className="sr-only">
              Full thesis recommendations
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[calc(82vh-6rem)] overflow-y-auto pr-2">
            {isBulletList ? (
              <ul className="list-disc space-y-2 pl-5 text-sm leading-6 text-[var(--color-text-muted)]">
                {bulletItems.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="whitespace-pre-wrap text-sm leading-6 text-[var(--color-text-muted)]">
                {recommendations}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
