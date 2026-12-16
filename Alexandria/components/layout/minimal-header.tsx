/**
 * MinimalHeader — used only on the landing page (/).
 *
 * Shows theme toggle and GitHub repo link without duplicating the hero
 * ALEXANDRIA wordmark.
 */
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { GitHubRepoLink } from "@/components/ui/github-repo-link";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function MinimalHeader({ className }: { className?: string }) {
  return (
    <TooltipProvider>
      <header className={cn("relative z-10 flex shrink-0 items-center justify-end", className)}>
        <div className="flex items-center gap-3 sm:gap-4">
          <ThemeToggle />
          <GitHubRepoLink />
        </div>
      </header>
    </TooltipProvider>
  );
}
