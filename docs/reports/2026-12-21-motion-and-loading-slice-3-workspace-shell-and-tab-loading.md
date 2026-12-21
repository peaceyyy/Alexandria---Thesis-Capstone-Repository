# Slice 3 — Persistent Workspace Shell & Cross-Tab Loading Architecture

> **Archive note:** Historical implementation slice. See the [implementation record](2026-12-21-motion-and-loading-implementation.md) for context and outstanding manual review.

> **Status**: Verified (CLI checks passed including `bun run build`; manual browser feel-checks pending)  
> **Dependencies**: Slice 1 & Slice 2  
> **Branch**: `main` (sequential execution)  
> **References**: `docs/reports/2026-12-21-motion-and-loading-implementation.md`, `.agent/skills/core-engineering/nextjs-react-expert/1-async-eliminating-waterfalls.md`, `.agent/skills/core-engineering/nextjs-react-expert/3-server-server-side-performance.md`, `docs/design-guide.md`

---

## 1. Goal

1. Keep `<WorkspaceSidebar>` mounted across route switches (`/home`, `/school/submissions`, `/school/review`, `/school/theses/[thesisId]`, `/theses/[thesisId]`, `/profile`, `/admin/*`) using a Next.js App Router route group `app/(workspace)/layout.tsx` — **without changing a single URL**.
2. Eliminate the "frozen screen while waiting for Postgres" feeling across every workspace tab by adding route-level `loading.tsx` skeletons that match each page's layout.
3. Parallelize sequential server awaits in `/school/submissions` and `/school/review`.

---

## 2. Why This Matters

- Right now, only `/admin/*` has a persistent `layout.tsx`. Every other workspace route mounts its own `<WorkspaceSidebar>`, so clicking a tab unmounts and remounts the sidebar (losing React state like `faqOpen`, `drawerOpen`, and interrupting active collapse/expand transitions).
- `app/admin/loading.tsx` is currently the **only** `loading.tsx` in the entire app.
- `getCurrentUser()` in `Alexandria/lib/services/auth-service.ts` is already wrapped in `React.cache()`, so calling it in both `app/(workspace)/layout.tsx` and child Server Component pages incurs **zero duplicate auth lookups** within the same request.

---

## 3. Architecture & Route Boundaries

### Inside `Alexandria/app/(workspace)/` (URLs stay 100% identical)
- `layout.tsx` *(new)* — fetches shell data in parallel and renders `<WorkspaceShell>` (which mounts `<WorkspaceSidebar>` once).
- `home/` — `page.tsx`, `loading.tsx` (from Slice 2), `_components/`
- `school/submissions/page.tsx` + new `loading.tsx`
- `school/review/page.tsx` + new `loading.tsx`
- `school/theses/[thesisId]/page.tsx` + new `loading.tsx`
- `theses/[thesisId]/page.tsx` + new `loading.tsx`
- `profile/` — `page.tsx`, `_components/` + new `loading.tsx`
- `admin/` — keeps `admin/layout.tsx` **strictly as the admin/moderator role guard** (no duplicate sidebar inside `AdminLayoutWrapper`), preserves `admin/loading.tsx`.

### Intentionally OUTSIDE `app/(workspace)/` (focused task / public routes)
- `app/page.tsx` (`/`)
- `app/(auth)/*` (`/login`, `/sign-up`, `/verify-email`, `/verify-error`)
- `app/credits/page.tsx` (`/credits`)
- `app/upload/page.tsx` (`/upload`)
- `app/school/upload/page.tsx` (`/school/upload`)
- `app/submissions/[thesisId]/corrections/page.tsx`
- `app/school/submissions/[thesisId]/corrections/page.tsx`
- `app/school/review/[thesisId]/page.tsx`

### Focus-mode exception inside `(workspace)`
- `/admin/review/[id]` (where `pathname.startsWith("/admin/review/") && pathname !== "/admin/review"`) hides the sidebar just like `AdminLayoutWrapper` currently does. Handle that cleanly inside `<WorkspaceShell>` via `usePathname()`.

---

## 4. Files to Create, Move, and Update (Strict Ownership)

### New files
1. `Alexandria/app/(workspace)/layout.tsx`
2. `Alexandria/components/layout/workspace-shell.tsx` (`"use client"`)
3. `Alexandria/app/(workspace)/school/submissions/loading.tsx`
4. `Alexandria/app/(workspace)/school/review/loading.tsx`
5. `Alexandria/app/(workspace)/school/theses/[thesisId]/loading.tsx`
6. `Alexandria/app/(workspace)/theses/[thesisId]/loading.tsx`
7. `Alexandria/app/(workspace)/profile/loading.tsx`

### Moved into `Alexandria/app/(workspace)/`
- `app/home/` → `app/(workspace)/home/`
- `app/school/submissions/page.tsx` → `app/(workspace)/school/submissions/page.tsx`
- `app/school/review/page.tsx` → `app/(workspace)/school/review/page.tsx`
- `app/school/theses/[thesisId]/page.tsx` → `app/(workspace)/school/theses/[thesisId]/page.tsx`
- `app/theses/[thesisId]/page.tsx` → `app/(workspace)/theses/[thesisId]/page.tsx`
- `app/profile/` → `app/(workspace)/profile/`
- `app/admin/` → `app/(workspace)/admin/`

> **Important:** Verify `school/submissions/[thesisId]/corrections/` and `school/review/[thesisId]/` stay at their original paths outside `(workspace)` so focus-mode task headers are unaffected. Confirm Next.js App Router has zero duplicate route conflicts when building.

### Updated components (remove duplicate `<WorkspaceSidebar>` & `grid-cols-[auto_minmax(0,1fr)]` wrappers)
1. `Alexandria/components/layout/theses-browser.tsx`
2. `Alexandria/components/layout/thesis-detail-view.tsx`
3. `Alexandria/components/admin/admin-layout-wrapper.tsx`
4. `Alexandria/app/(workspace)/profile/_components/profile-page.tsx`
5. `Alexandria/app/(workspace)/school/submissions/page.tsx`
6. `Alexandria/app/(workspace)/school/review/page.tsx`
7. `Alexandria/app/(workspace)/home/page.tsx` (if `SubmissionBanner` or wrapper needs adjustment after shell owns height/scroll)

---

## 5. Detailed Implementation Steps

### A. Pre-move import safety check (do this FIRST)
Search across `Alexandria/` (source, unit tests, E2E specs, config) for any import paths referencing:
- `@/app/home`, `@/app/admin`, `@/app/profile`, `@/app/school/submissions`, `@/app/school/review`, `@/app/school/theses`, `@/app/theses`
- relative imports climbing into `app/home`, `app/admin`, etc.
Update every affected import path when moving files. Also double-check `Alexandria/components/layout/workspace-sidebar.tsx` (it imports `AuthInterceptModal` from `@/app/(auth)/_components/auth-intercept-modal`, which is not moving).

### B. Workspace shell layout (`app/(workspace)/layout.tsx` + `workspace-shell.tsx`)
- `app/(workspace)/layout.tsx` (Server Component):
  - Fetches `Promise.all([getCurrentUser(), isSchoolThesisUploadEnabled()])`.
  - If `user` exists, computes `flaggedSubmissionCount` using `countFlaggedSchoolSubmissions()` (from Slice 2) when `isSchoolUploadEnabled`, or `listOwnSubmissions({ status: "flagged" })` length fallback otherwise.
  - Passes only minimal serialized props to `<WorkspaceShell>`: `role`, `profileName`, `isSchoolUploadEnabled`, `flaggedSubmissionCount` (follows `nextjs-react-expert` Rule 3.4: minimize serialization at RSC boundaries).
- `components/layout/workspace-shell.tsx` (`"use client"`):
  - Owns the single outer shell grid: `grid min-h-screen grid-cols-1 xl:h-screen xl:grid-cols-[auto_minmax(0,1fr)]` (no `transition-[grid-template-columns]` on `auto`).
  - Renders `<WorkspaceSidebar>` once and puts `{children}` inside the right column (`min-w-0 flex-1 overflow-y-auto` container with consistent scrollbar behavior).
  - Detects `/admin/review/[id]` focus mode via `usePathname()` and renders the distraction-free shell with `<ThemeToggle />` only (matching the current `AdminLayoutWrapper` behavior).
  - Keeps skip-to-content accessibility link targeting `#workspace-main-content` (and checks that `#admin-main-content` anchor tests/styles aren't broken — keep or update consistently).

### C. Clean up child pages & components
- Remove `<WorkspaceSidebar>` and duplicate outer `grid-cols-[auto_minmax(0,1fr)]` from `ThesesBrowser`, `ThesisDetailView`, `ProfilePage`, `SchoolSubmissionsPage`, `SchoolReviewQueuePage`, and `AdminLayoutWrapper`.
- Note on `ThesisDetailView`: when `showRightSidebar` is true, its internal grid becomes `grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px]` inside the workspace shell's content column.
- Note on `ProfilePage`: keep `isStaffWorkspace` support for back-link label (`/admin/dashboard` vs `/home`) without rendering a second sidebar.

### D. Remove waterfalls in school routes
- In `school/submissions/page.tsx`: run `Promise.all([isSchoolThesisUploadEnabled(), getCurrentUser()])` first (check feature flag before redirecting if disabled), then fetch `listOwnSchoolSubmissions()`.
- In `school/review/page.tsx`: run `Promise.all([isSchoolThesisUploadEnabled(), getCurrentUser(), searchParams])` in parallel before calling `listSchoolReviewSubmissions()`.

### E. Route-level `loading.tsx` skeletons
Each skeleton uses only existing semantic tokens (`--color-bg`, `--color-surface`, `--color-surface-alt`, `--color-separator`), `motion-safe:animate-pulse motion-reduce:animate-none`, `aria-busy="true"`, and a concise `sr-only` loading label:
- `school/submissions/loading.tsx`: Heading + CTA button row + 5 horizontal row placeholders inside a bordered card.
- `school/review/loading.tsx`: Heading + tab pill row + search box + 5 row placeholders with right-side status/action blocks.
- `school/theses/[thesisId]/loading.tsx` & `theses/[thesisId]/loading.tsx`: Back pill + title + author/meta line + abstract paragraph lines + PDF preview rectangle + optional right-side lessons/related column skeleton matching `ThesisDetailView`.
- `profile/loading.tsx`: Centered card matching `ProfilePage` header + avatar circle + profile metadata grid.

---

## 6. Verification Plan (Wait for Human Approval)

> **Reminder (BALAI OS Rule 7):** Stop after editing files. Do **not** run these commands until the user explicitly approves verification.

**Commands** (from `Alexandria/`):
- `bun run typecheck`
- `bun run lint`
- `bun run build` *(critical — verifies Next.js route manifest and zero duplicate route collisions)*
- `bun run test:run`

**Manual feel-checks** (after approval):
- Collapse the sidebar, then click rapidly across `Browse research` → `My Submissions` → `All Submissions` → `Dashboard` → `User Management` → `Profile` → a thesis detail page:
  - Sidebar DOM stays mounted (open DevTools, inspect `<aside id="public-workspace-sidebar">`, add a temp attribute or check collapse state — it never resets or flashes).
  - Active highlight moves immediately on click.
  - Every route shows its matching skeleton instantly under network throttling before data fills in.
- Open `/admin/review/[id]` and verify focus mode still hides the sidebar cleanly.
- Open `/credits`, `/upload`, `/school/upload`, and `/login` to verify they still use their own focused shells (no accidental sidebar).
