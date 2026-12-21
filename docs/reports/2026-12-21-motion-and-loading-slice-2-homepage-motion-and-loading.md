# Slice 2 — Homepage (`/home`) Motion, Popovers, Sheet & Fast Loading

> **Archive note:** Historical implementation slice. See the [implementation record](2026-12-21-motion-and-loading-implementation.md) for context and outstanding manual review.

> **Status**: Verified (CLI checks passed; manual browser feel-checks pending)  
> **Dependencies**: Slice 1 (requires `--ease-out`, `--ease-drawer`, and updated `WorkspaceSidebar`)  
> **Branch**: `main` (sequential execution)  
> **References**: `docs/reports/2026-12-21-motion-and-loading-implementation.md`, `.agent/skills/jmo/animate/SKILL.md`, `.agent/skills/jmo/animate/RECIPES.md`, `.agent/skills/core-engineering/nextjs-react-expert/1-async-eliminating-waterfalls.md`, `.agent/skills/core-engineering/nextjs-react-expert/3-server-server-side-performance.md`, `docs/design-guide.md`

---

## 1. Goal

Make the entire homepage (`/home`) feel fast, responsive, and cohesive in one slice:

1. **Faster loading & streaming**: Remove sequential awaits, avoid fetching full submission lists just to count flagged items, add a `<Suspense>` boundary so the search/filter shell renders immediately, and add `app/home/loading.tsx`.
2. **Smooth homepage motion**: Fix popover origin animations, fix the broken mobile filter bottom sheet, refine card hover gating, tighten the submission banner toast, and clean up the FAQ modal disclosure.
3. **Zero wasted animation**: Explicitly skip daily browse card entrance staggers and landing page scroll reveals.

---

## 2. Exact Problems Fixed

- `Alexandria/app/home/page.tsx` waits for `getCurrentUser()` and `isSchoolThesisUploadEnabled()` **before** calling `isSchoolThesisBrowseEnabled()` (unnecessary waterfall).
- `app/home/page.tsx` calls `listOwnSchoolSubmissions()` (fetching every author, title, status, PDF flag, and timestamp) solely to compute `.filter((item) => item.reviewStatus === "flagged").length`.
- No `app/home/loading.tsx` and no `<Suspense>` boundary around the thesis query — users stare at a frozen screen until Postgres finishes.
- `Alexandria/components/layout/theses-browser.tsx` has a dead `motion-safe:xl:transition-[grid-template-columns]` on `auto`, uses bare `transition` on comfortable cards without hover-pointer gating, and has an off-screen positioning bug on the mobile filter sheet (`!left-1/2 !translate-x-1/2` instead of bottom-anchored `inset-x-0 bottom-0 translate-x-0`).
- `filter-bar.tsx` and `submission-status-filter.tsx` use `data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95` instead of Base UI's `origin-(--transform-origin)` + `data-starting-style`/`data-ending-style` transition.
- `submission-banner.tsx` mixes mismatched `duration-500` enter / `duration-300` exit keyframe utilities and puts `opacity-90` / `opacity-80` on live text.
- `faq-modal.tsx` puts `opacity-90 hover:opacity-100` on clickable buttons and omits `--ease-out` and `prefers-reduced-motion` on the chevron.

---

## 3. Files to Change (Strict Ownership)

1. `Alexandria/lib/services/school-submission-service.ts`
2. `Alexandria/app/home/page.tsx`
3. `Alexandria/app/home/loading.tsx` *(new file)*
4. `Alexandria/components/layout/theses-browser.tsx`
5. `Alexandria/components/layout/filter-bar.tsx`
6. `Alexandria/components/layout/submission-status-filter.tsx`
7. `Alexandria/app/home/_components/submission-banner.tsx`
8. `Alexandria/components/layout/faq-modal.tsx`

Do **not** edit `dialog.tsx` or move `app/home/` into `app/(workspace)/` in this slice (those happen in Slices 3 and 4).

---

## 4. Detailed Implementation Steps

### A. Lightweight flagged count (`Alexandria/lib/services/school-submission-service.ts`)
- Add `countFlaggedSchoolSubmissions(): Promise<ServiceResult<number>>` using the same auth guard (`requireSession()`) and `getSchoolTableIdentifier("theses")` pattern as `listOwnSchoolSubmissions()`:
  - Query: `SELECT COUNT(*)::int AS count FROM theses WHERE submitted_by_user_id = $1 AND review_status = 'flagged'`.
  - Return `err(makeError("NOT_FOUND", ...))` if school uploads are disabled; normalize errors with `normalizeServiceError` just like sibling functions.
- Leave `listOwnSchoolSubmissions()` untouched for callers that need the full list.

### B. Waterfall elimination & streaming (`Alexandria/app/home/page.tsx`)
1. Start `isSchoolThesisBrowseEnabled()` **in parallel** with `getCurrentUser()` and `isSchoolThesisUploadEnabled()` using `Promise.all` (only ignore the browse flag when `showOwnSubmissions` is true).
2. Replace `listOwnSchoolSubmissions()` with `countFlaggedSchoolSubmissions()` when `user && isSchoolUploadEnabled` (keep `listOwnSubmissions({ status: "flagged" })` fallback when `!isSchoolUploadEnabled`).
3. Introduce a strategic `<Suspense>` boundary around the thesis results query so the shell (`WorkspaceSidebar`, search bar, filters, heading) does not wait on the heaviest Postgres query before painting:
   - Keep `getCurrentUser()` / `isSchoolThesisUploadEnabled()` / `countFlaggedSchoolSubmissions()` fast for the shell (or stream the badge/results carefully so there is no layout shift).
   - Match the `<Suspense>` fallback grid geometry (`1` / `2` / `3` responsive columns, identical card height & padding) to the real `ThesesBrowser` grid so content does not jump when streamed in.
   - Keep `SubmissionBanner` inside its existing `<Suspense fallback={null}>`.

### C. Route-level loading skeleton (`Alexandria/app/home/loading.tsx`)
- Create a clean Server Component matching `/home`'s layout geometry:
  - Uses existing tokens only (`--color-bg`, `--color-surface`, `--color-surface-alt`, `--color-separator`).
  - Skeleton placeholders for search bar, filter chip row, heading/count row, and a 6-card responsive grid (`grid-cols-1 gap-5 sm:grid-cols-2 2xl:grid-cols-3`, `aspect-[3/2]` thumbnail block + 3 text lines).
  - Respect reduced motion: `motion-safe:animate-pulse motion-reduce:animate-none`.
  - Include `aria-busy="true"` and `<span className="sr-only">Loading research studies</span>`.

### D. Browser shell, card hover & mobile filter sheet (`Alexandria/components/layout/theses-browser.tsx`)
1. **Remove dead grid transition**: Drop `motion-safe:xl:transition-[grid-template-columns] motion-safe:xl:duration-200` from the outer `grid-cols-[auto_minmax(0,1fr)]` container (`WorkspaceSidebar` owns its width transition).
2. **Card hover polish**:
   - On comfortable view `<article>`, replace broad `transition hover:-translate-y-0.5` with explicit `transition-[transform,border-color,background-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none`.
   - Gate the lift (`-translate-y-0.5`) to fine-pointer hover devices only (`[@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5`) so touch taps do not trigger sticky lifts.
   - On compact view `<article>`, keep `transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none`.
3. **Fix broken mobile filter bottom sheet**:
   - Replace `!left-1/2 !top-auto !bottom-0 w-full max-w-none !translate-x-1/2 !translate-y-0` (which currently pushes the sheet off-screen right) with full-width bottom anchoring (`!inset-x-0 !left-0 !top-auto !bottom-0 w-full max-w-none !translate-x-0 !translate-y-0`) and a bottom-edge slide transition (`translateY(100%) → translateY(0)` over `320ms var(--ease-drawer)`), removing centered zoom classes. Add a short comment pointing to Slice 4's `DialogContent variant="sheet-bottom"` cleanup.
4. **Approved pending fade**:
   - Keep the `DESIGN.md`-approved `opacity-60 pointer-events-none select-none` wrapper on the result region during filter/search transitions.
   - Give the floating `"Updating results…"` pill a subtle `150ms var(--ease-out)` fade + `scale(0.97) → scale(1)` entrance (`motion-reduce:transition-none`).

### E. Filter popovers & status selector (`filter-bar.tsx`, `submission-status-filter.tsx`)
1. Replace `data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95` on `Popover.Popup` with the `RECIPES.md` Dropdown/Popover transition:
   ```text
   motion-safe:origin-(--transform-origin)
   motion-safe:transition-[opacity,transform] motion-safe:duration-200 motion-safe:ease-[var(--ease-out)]
   data-starting-style:opacity-0 motion-safe:data-starting-style:scale-95
   data-ending-style:opacity-0 motion-safe:data-ending-style:scale-95
   motion-reduce:transition-none
   ```
2. Rotate the trigger `<ChevronDown>` subtly (`180deg`, `150ms var(--ease-out)`) when open (`group-data-popup-open:rotate-180` or matching Base UI open attribute — verify the exact attribute rendered by `@base-ui/react` `1.6.0` on `Popover.Trigger`).
3. Keep explicit property transitions (`transition-[border-color,color,background-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none`) on triggers and checkbox rows.

### F. Submission banner toast (`Alexandria/app/home/_components/submission-banner.tsx`)
1. Align enter/exit with `RECIPES.md`: use symmetric `transition-[opacity,transform] duration-[250ms] ease-[var(--ease-out)]` (instead of mismatched `500ms` enter / `300ms` exit keyframe utilities) with a mount-ready state or `@starting-style` and clean exit timer matching the CSS duration (`250ms`).
2. Keep symmetric direction (top banner enters from top and exits up; bottom-right banner enters from right/bottom and exits the same way).
3. Remove `opacity-90` and `opacity-80` from live text nodes per `docs/design-guide.md`; rely on `--color-text` and `--color-text-muted`.
4. Ensure `motion-reduce` drops movement and keeps a quick opacity fade.

### G. FAQ modal disclosure (`Alexandria/components/layout/faq-modal.tsx`)
1. Remove `opacity-90 hover:opacity-100` on clickable FAQ trigger buttons — use `--color-text` / `--color-text-muted` instead.
2. Add `ease-[var(--ease-out)] duration-150 motion-reduce:transition-none` on the `<ChevronDown>` rotation.
3. Smoothly reveal FAQ answers without hard snapping (short `200ms var(--ease-out)` grid-row or opacity/max-height collapse, respecting `prefers-reduced-motion`).

---

## 5. Explicit Non-Goals / Rejected Animations

- **No card entrance stagger on `/home`**: Researchers visit the browse list constantly; delaying content visibility fails the `/animate` frequency gate.
- **No animation on `/` landing page scroll or decorative waves**: `app/page.tsx` already has clean press feedback.
- **No layout shift on streaming**: Never swap differently sized skeleton and card layouts.

---

## 6. Verification Plan (Wait for Human Approval)

> **Reminder (BALAI OS Rule 7):** Stop after editing files. Do **not** run these commands until the user explicitly approves verification.

**Commands** (from `Alexandria/`):
- `bun run typecheck`
- `bun run lint`
- `bun run test:run` (focus on homepage / browser / filter unit tests)

**Manual feel-checks** (after approval):
- Click every filter popover (`Research area`, `Program`, `Study type`, `Year`, `Tags`, and `Status` in My Submissions) — verify each scales out from its own trigger and chevrons rotate smoothly.
- Resize to `390px` mobile viewport and open `Filters` — verify the bottom sheet anchors full-width at the bottom and slides up smoothly (no off-screen shift).
- Throttle network in DevTools (Slow 3G / Fast 4G) and reload `/home` — verify `loading.tsx` and the `<Suspense>` shell appear immediately and cards swap in with zero layout jump.
- Confirm comfortable card hover lift works on desktop mouse and does not stick after tapping on touch/mobile emulation.
- Check `SubmissionBanner` (e.g. `?submitted=1` or `?verified=1`) and `FaqModal` in both dark and light themes and with `prefers-reduced-motion: reduce`.
