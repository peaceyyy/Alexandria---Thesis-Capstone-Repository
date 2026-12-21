# Slice 4 — Base Primitives & Secondary Surfaces Audit

> **Archive note:** Historical implementation slice. See the [implementation record](2026-12-21-motion-and-loading-implementation.md) for context and outstanding manual review.

> **Status**: Verified (CLI checks passed including `bun run build`; manual browser feel-checks pending)  
> **Dependencies**: Slice 1 (recommended after Slice 3 for a single clean final audit on `main`)  
> **Branch**: `main` (sequential execution)  
> **References**: `docs/reports/2026-12-21-motion-and-loading-implementation.md`, `.agent/skills/jmo/animate/SKILL.md`, `.agent/skills/jmo/animate/RECIPES.md`, `docs/design-guide.md`

---

## 1. Goal

1. Bring the shared overlay primitives (`Dialog` and `ToastProvider`) up to the `RECIPES.md` standard so modals, left drawers, bottom sheets, and toasts all share one clean motion contract — with zero `!left-0 !translate-x-0` class hacks.
2. Audit and polish `/admin/*` interactive controls (popovers, filter menus, press feedback) while respecting the `/animate` gate (no table row entrance animations).
3. Run a final Never-Ship check across every file touched in Slices 1–4.

---

## 2. Files to Change (Strict Ownership)

1. `Alexandria/components/ui/dialog.tsx`
2. `Alexandria/components/ui/toast-provider.tsx` *(inspect the full `FeedbackToast` implementation inside this file before editing)*
3. `Alexandria/components/layout/workspace-sidebar.tsx` *(switch mobile drawer to `variant="drawer-left"` and remove Slice 1 override classes)*
4. `Alexandria/components/layout/theses-browser.tsx` *(switch mobile filter sheet to `variant="sheet-bottom"` and remove Slice 2 override classes)*
5. `Alexandria/app/(workspace)/admin/_components/admin-dashboard-view.tsx` *(or `app/admin/_components/admin-dashboard-view.tsx` if Slice 3 hasn't run yet — plus any small filter/popover control files discovered in that directory)*

---

## 3. Detailed Implementation Steps

### A. Explicit `DialogContent` variants (`Alexandria/components/ui/dialog.tsx`)
1. Add `variant?: "modal" | "drawer-left" | "sheet-bottom"` (default `"modal"`).
2. **`DialogOverlay`**: Synchronize backdrop fade with the active variant (`250ms var(--ease-out)` for `modal`, `320ms var(--ease-drawer)` for `drawer-left` / `sheet-bottom`) via Base UI `data-starting-style:opacity-0` / `data-ending-style:opacity-0` + `motion-reduce:transition-none`.
3. **`modal` (default)**:
   - Centered, `transform-origin: center` (exempt from trigger-origin rule).
   - `transition-[opacity,transform] duration-[250ms] ease-[var(--ease-out)]`
   - `data-starting-style:opacity-0 data-starting-style:scale-[0.96]`
   - `data-ending-style:opacity-0 data-ending-style:scale-[0.96]`
   - Under `prefers-reduced-motion: reduce`, drop `scale` and keep quick opacity fade.
4. **`drawer-left`**:
   - Anchored `left-0 top-0 h-dvh w-[min(22rem,calc(100%-2rem))] max-w-none rounded-none border-r`.
   - `transition-[transform,opacity] duration-[320ms] ease-[var(--ease-drawer)]`
   - `data-starting-style:-translate-x-full data-ending-style:-translate-x-full` (under reduced motion: opacity fade only, no slide).
5. **`sheet-bottom`**:
   - Anchored `inset-x-0 bottom-0 top-auto w-full max-w-none rounded-t-xl border-t`.
   - `transition-[transform,opacity] duration-[320ms] ease-[var(--ease-drawer)]`
   - `data-starting-style:translate-y-full data-ending-style:translate-y-full` (under reduced motion: opacity fade only, no slide).
6. Remove temporary `!left-*` / `!translate-*` class overrides from `workspace-sidebar.tsx` and `theses-browser.tsx`.

### B. Toast primitive audit (`Alexandria/components/ui/toast-provider.tsx`)
- Inspect the full `FeedbackToast` component before editing.
- Ensure entrance and exit use symmetric `transition-[opacity,transform]` with `var(--ease-out)` (or `ease` per Toast recipe) and proper exit timing, no `scale(0)`, and a clean `prefers-reduced-motion` opacity-only fallback.
- Ensure dismiss button uses explicit color/background transitions (no `transition: all`) and no `opacity-*` on live text.

### C. Admin interactive surfaces audit
- Inspect `admin-dashboard-view.tsx` and its filter/action controls.
- Apply the `/animate` gate:
  - **Polish**: popover/menu origin transitions (`origin-(--transform-origin)`, `200ms var(--ease-out)`), button press feedback (`150ms var(--ease-out)`), and `motion-reduce` coverage.
  - **Skip explicitly**: table row entrance staggers, stat-card mount bounce/counters, or continuous pulses on static status badges.

### D. Final Never-Ship audit across Slices 1–4
Search modified files for:
- `transition: all` or bare Tailwind `transition`
- `scale(0)` / `scale-0`
- `ease-in` on UI elements
- `duration-500`+ on routine UI controls
- Missing `prefers-reduced-motion` / `motion-reduce:`
- Ungated `:hover` transform utilities
- `opacity-*` on live clickable text/controls

Log any intentional exceptions (e.g., the approved `ThesesBrowser` pending fade in `docs/design-guide.md`) right in the PR/review summary.

---

## 4. Verification Plan (Wait for Human Approval)

> **Reminder (BALAI OS Rule 7):** Stop after editing files. Do **not** run these commands until the user explicitly approves verification.

**Commands** (from `Alexandria/`):
- `bun run typecheck`
- `bun run lint`
- `bun run test:run`
- `bun run build` *(if not already run after final changes)*

**Manual feel-checks** (after approval):
- Test centered modals (`FaqModal`, `AuthInterceptModal`, confirm dialogs) — confirm smooth `scale(0.96) ↔ 1` synced with backdrop fade.
- Test mobile sidebar drawer (`drawer-left`) and mobile filter sheet (`sheet-bottom`) at `390px` viewport — confirm symmetric slide in/out from their anchored edges.
- Trigger a toast via `useToast()` (e.g. copy/action feedback) and check enter/exit timing in both themes and under `prefers-reduced-motion: reduce`.
- Walk through `/admin/dashboard` filters and action controls to verify quiet, crisp feedback without distracting row motion.
