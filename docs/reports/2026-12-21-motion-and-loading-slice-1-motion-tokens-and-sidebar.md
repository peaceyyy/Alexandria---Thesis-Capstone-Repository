# Slice 1 — Motion Tokens & Collapsible Sidebar Rail

> **Archive note:** Historical implementation slice. See the [implementation record](2026-12-21-motion-and-loading-implementation.md) for context and outstanding manual review.

> **Status**: Verified (CLI checks passed; manual browser feel-checks pending)  
> **Dependencies**: None (foundation slice — unblocks Slices 2, 3, and 4)  
> **Branch**: `main` (sequential execution)  
> **References**: `docs/reports/2026-12-21-motion-and-loading-implementation.md`, `.agent/skills/jmo/animate/SKILL.md`, `.agent/skills/jmo/animate/RECIPES.md`, `docs/design-guide.md`

---

## 1. Goal

1. Add the shared motion curve tokens to `Alexandria/app/globals.css`.
2. Eliminate the sidebar text wrapping, squeezing, reflow, and footer snapping during collapse and expand (`240px ↔ 72px`).
3. Replace the mobile sidebar's centered zoom animation with a real left-edge sliding drawer.
4. Upgrade `ActionTooltip` to the `RECIPES.md` Tooltip spec (including instant neighbor tooltips).
5. Add immediate optimistic active-tab highlighting and a quiet Next.js 16 `useLinkStatus()` pending indicator on sidebar links.

---

## 2. Exact Problems Fixed

- In `filter-sidebar.module.css`, `.sidebar` transitions `width` with `overflow: visible` and built-in `ease` while `.workspaceAction` lacks `white-space: nowrap` and `overflow: hidden` — labels wrap onto two lines and crush mid-transition.
- `.collapsed .brandName`, `.workspaceLabel`, `.workspaceNavLabel`, `.revisionBadge`, and `.accountName` jump straight to `display: none`, and `workspace-sidebar.tsx` unmounts *"Contribute"* and *"Coming later"* immediately on click — on expand, text pops back at `72px` wide and squeezes until the rail finishes widening.
- `.utilityRow` snaps from `3` columns to `1` column and `.accountPill` flips `row ↔ column` mid-transition.
- `@media (prefers-reduced-motion: reduce)` references a dead `.contributeButton` class and omits `.ctaButton`, `.ctaButtonIcon`, `.utilityTile`, `.accountPill`, and `.logoutBtn`.
- Mobile drawer `<DialogContent>` inherits centered `zoom-in-95` / `zoom-out-95` instead of sliding from the left edge.
- Active nav highlight waits for the destination server route to finish loading before moving.

---

## 3. Files to Change (Strict Ownership)

1. `Alexandria/app/globals.css`
2. `Alexandria/components/layout/filter-sidebar.module.css`
3. `Alexandria/components/layout/workspace-sidebar.tsx`
4. `Alexandria/components/ui/tooltip.tsx`
5. `Alexandria/components/layout/workspace-sidebar.test.tsx`

Do **not** edit `dialog.tsx`, `theses-browser.tsx`, or route files in this slice (those belong to Slices 2–4).

---

## 4. Detailed Implementation Steps

### A. Motion tokens (`Alexandria/app/globals.css`)
Add to `:root` (no duplicate block needed in `:root[data-theme="light"]`):
```css
/* ─── Motion Curves ───────────────────────────────── */
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
```

### B. Sidebar CSS (`Alexandria/components/layout/filter-sidebar.module.css`)
1. **Outer rail vs. inner clip wrapper**:
   - Keep `.sidebar` `overflow: visible` **only** so `.collapseButton` can overhang at `right: -16px`.
   - Change `.sidebar` transition to `width 220ms var(--ease-out)`.
   - Add `.sidebarInner` with `display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden;` and horizontal padding matching the existing rail (`px-3 py-4` moved inside or coordinated cleanly so `72px` collapsed width centers icons accurately).
2. **Anchored icons & single-line text**:
   - Give `.brand`, `.workspaceAction`, `.ctaButton`, and `.accountLink` consistent left padding / fixed icon slot widths so icons stay in one steady vertical column instead of jumping sideways when collapsing or expanding.
   - Add `white-space: nowrap; overflow: hidden;` to `.brandName`, `.workspaceAction`, `.workspaceLabel`, `.workspaceNavLabel`, `.accountName`, `.ctaLabel`, and `.comingLater`.
3. **Fade & clip instead of `display: none`**:
   - Remove `display: none` from `.collapsed .brandName`, `.collapsed .workspaceLabel`, `.collapsed .workspaceNavLabel`, `.collapsed .revisionBadge`, `.collapsed .accountName`.
   - Use `opacity` + subtle `transform: translateX(-4px)` with asymmetric timing:
     - **Collapsing**: fade out fast (`opacity 100ms var(--ease-out), transform 100ms var(--ease-out)`) so text disappears before the rail gets narrow.
     - **Expanding**: delay briefly (`transition-delay: 60ms`), then fade in (`opacity 160ms var(--ease-out), transform 160ms var(--ease-out)`) so text never appears squeezed.
   - Keep `.workspaceNavLabel` and the "Coming later" block from causing abrupt vertical jumps (e.g., collapsible `max-height` / `grid-template-rows` or opacity + fixed vertical rhythm — avoid hard snapping while keeping layout compact when collapsed).
4. **Stabilize footer controls (`.utilityRow` & `.accountPill`)**:
   - Avoid violently flipping `grid-template-columns: repeat(3, ...)` → `36px` and `flex-direction: row` → `column` mid-width-animation. Choose one clean layout transition that stays inside `overflow: hidden` without overlapping or jumping (for example, keeping consistent vertical/icon sizing with smooth fade/clip transitions, or hiding secondary expanded tiles gracefully before stacking). Keep all utility tiles and the logout button reachable and clickable in both states.
5. **Hover gating & explicit transitions**:
   - Ensure every interactive class names its exact transitioned properties (never `transition: all`).
   - Wrap any hover transform or subtle lift (e.g. subtle icon/button hover shift if added) in `@media (hover: hover) and (pointer: fine)`.
   - Keep `.collapseButton` border/color/background transition at `150ms var(--ease-out)`.
6. **Reduced motion**:
   - Update `@media (prefers-reduced-motion: reduce)` to cover `.sidebar`, `.sidebarInner`, `.collapseButton`, `.brandName`, `.workspaceAction`, `.workspaceLabel`, `.workspaceNavLabel`, `.revisionBadge`, `.ctaButton`, `.ctaButtonIcon`, `.utilityTile`, `.accountPill`, `.accountLink`, `.accountName`, `.logoutBtn`, and `.comingLater`. Remove dead `.contributeButton`. Drop movement/transform/width motion while keeping quick gentle opacity feedback where helpful.

### C. Sidebar component (`Alexandria/components/layout/workspace-sidebar.tsx`)
1. Wrap aside contents (everything **except** `.collapseButton`) inside `<div className={styles.sidebarInner}>`.
2. Keep CTA label (`<span>Contribute</span>`), nav labels, brand wordmark, and "Coming later" block mounted in the DOM at all times rather than unmounting them with `{!isCollapsed && ...}`.
   - On collapsed hidden regions, set `aria-hidden={isCollapsed || undefined}` and `inert={isCollapsed || undefined}` (React 19 supports `inert`) so keyboard Tab order and screen readers skip hidden text while visual transitions finish cleanly.
   - Keep `title` / `aria-label` accessible names on icon-only links and CTA button when collapsed.
3. **Optimistic active state + `useLinkStatus()`**:
   - Track `pendingHref: string | null` in `SidebarContent`. On clicking a sidebar `<Link>`, set `pendingHref` to that link's target immediately (skip when `onNavigate` opens a modal, or if modifier keys / middle-click open a new tab).
   - Reset `pendingHref` when `pathname` + `searchParams` update (so the real route takes over cleanly, including browser Back/Forward).
   - Highlight the active link using `pendingHref ?? currentActiveHref` so the active pill responds on the very first frame after click.
   - Add a small client child component rendered inside each nav `<Link>` that calls `useLinkStatus()` from `"next/link"` to show a quiet pending indicator (e.g., subtle `Loader2` icon or edge accent only when `pending` is true). Note: keep it non-layout-shifting (reserve space or overlay subtly) and respect `motion-reduce`.
4. **Mobile drawer slide** (temporary class override until Slice 4 introduces `DialogContent variant="drawer-left"`):
   - Override the mobile `<DialogContent>` animation classes so it slides in/out from the left edge using `transform: translateX(-100%)` → `translateX(0)` over `320ms var(--ease-drawer)` (no `zoom-in-95` / `zoom-out-95`), keeping backdrop fade synchronized and respecting `prefers-reduced-motion`.
   - Note: leave a brief code comment referencing Slice 4's `variant="drawer-left"` cleanup.
5. Wrap the sidebar's tooltip buttons in `<TooltipProvider>` so moving between adjacent utility icons triggers instant neighbor tooltips.

### D. Tooltips (`Alexandria/components/ui/tooltip.tsx`)
- Align `TooltipContent` with `.agent/skills/jmo/animate/RECIPES.md`:
  - `motion-safe:duration-[125ms] motion-safe:ease-[var(--ease-out)]`
  - `motion-safe:data-starting-style:scale-[0.97] motion-safe:data-ending-style:scale-[0.97]`
  - `data-instant:duration-0` (so once one tooltip is open, neighboring tooltips open immediately with zero lag)
  - `motion-reduce:transition-none` (or opacity-only fade without scale).

### E. Unit tests (`Alexandria/components/layout/workspace-sidebar.test.tsx`)
- Keep all existing role-visibility assertions passing.
- Add assertions verifying:
  - Collapsed state marks hidden labels/sections `aria-hidden` / `inert` while keeping icon links accessible.
  - Clicking a navigation link updates the optimistic active indicator (`aria-current` or active class) before the mocked pathname changes.
  - Note: mock `useLinkStatus` in `vi.mock("next/navigation", ...)` / `vi.mock("next/link", ...)` if jsdom renders need it.

---

## 5. Verification Plan (Wait for Human Approval)

> **Reminder (BALAI OS Rule 7):** Stop after editing files. Do **not** run these commands until the user explicitly approves verification.

**Commands** (from `Alexandria/`):
- `bun run typecheck`
- `bun run lint`
- `bun run test:run components/layout/workspace-sidebar.test.tsx`

**Manual feel-checks** (after approval):
- Open Chrome DevTools → **Animations** panel at **25% speed** (or 2–5× duration) and toggle collapse/expand 5 times rapidly: confirm zero text wrapping, zero horizontal icon jump, no footer snapping, and smooth retargeting on rapid clicks.
- Tab through the collapsed sidebar with the keyboard to confirm hidden labels never receive focus.
- Toggle OS/DevTools `prefers-reduced-motion: reduce` and confirm movement drops cleanly.
- Test the mobile drawer at `390px` viewport width — confirm it slides smoothly from the left edge without zooming.
- Hover across the 3 bottom utility tiles to verify adjacent tooltips open instantly after the first one.
