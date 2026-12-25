import Link from "next/link";
import type { ThesisDetail } from "@/lib/services/types";
import { parseLessonEntries } from "@/lib/domain/lessons";
import { buildThesisPath } from "@/lib/navigation/thesis-slug";

type SelectedRightRailProps = {
  thesis: ThesisDetail;
  showLessons?: boolean;
  showRelated?: boolean;
  relatedHrefBase?: string;
};

export default function DetailsSidebar({
  thesis,
  showLessons = true,
  showRelated = true,
  relatedHrefBase = "/theses",
}: SelectedRightRailProps) {
  if (!showLessons && !showRelated) {
    return null;
  }

  const lessons = showLessons ? parseLessonEntries(thesis.lessons_learned) : [];

  return (
    <aside className="border-t border-[var(--color-separator)] px-4 py-6 sm:px-6 xl:overflow-y-auto xl:border-l xl:border-t-0 xl:px-6 xl:pt-[92px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {showLessons && (
        <div className="rounded-xl border border-[var(--color-separator-mid)] bg-[var(--color-surface-alt)] p-4">
          <h3 className="text-lg font-semibold leading-snug text-[var(--color-text)]">
            Lessons Learned
          </h3>
          <p className="mt-1.5 border-b border-[var(--color-separator-mid)] pb-3 text-xs leading-5 text-[var(--color-text-muted)]">
            Practical notes left by the authors for anyone replicating or
            building on this study or capstone — what they would do differently
            if they had the chance to do it all over again.
          </p>

          {lessons.length > 0 ? (
            <ul className="mt-3 space-y-3 text-sm leading-6 text-[var(--color-text-muted)]">
              {lessons.map((lesson, index) => (
                <li key={index} className="break-words">
                  {lesson}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">
              No lessons recorded
            </p>
          )}
        </div>
      )}

      {showRelated && (
        <div className={showLessons ? "mt-6" : undefined}>
          <h3 className="text-lg font-semibold leading-snug text-[var(--color-text)]">
            Recommended Articles
          </h3>
          <div className="mt-4 space-y-4">
            {thesis.related_theses.length > 0 ? (
              thesis.related_theses.map((item) => (
                <Link
                  key={item.id}
                  href={buildThesisPath(relatedHrefBase, item.id, item.title)}
                  className="block"
                >
                  <article className="border-b border-[var(--color-separator)] pb-4 transition-opacity hover:opacity-75">
                    <h4 className="text-sm font-semibold leading-snug text-[var(--color-text)]">
                      {item.title}
                    </h4>
                    <p className="mt-1 text-xs leading-5 text-[var(--color-text-muted)]">
                      {item.authors
                        .map((author) => author.display_name)
                        .join(" • ")}
                    </p>
                  </article>
                </Link>
              ))
            ) : (
              <p className="text-sm leading-6 text-[var(--color-text-muted)]">
                No related articles found
              </p>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
