# Motion & Loading Improvements — Master Plan & Orchestration Guide

> **Archive note:** Implementation record. The linked slice reports retain the original tasks and recorded verification. The manual browser feel-check remains pending.

> **Status**: Implemented & CLI-Verified (awaiting manual browser feel-check).  
> **Scope**: Smooth out sidebar and homepage animations, fix mobile drawers and sheets, eliminate unnecessary server waterfalls, and make switching between workspace tabs feel immediate.  
> **Stack**: Next.js `16.5.2` (App Router), React `19.2.4`, `@base-ui/react` `^1.6.0`, Tailwind CSS `^4` (`bun@1.4.5`). **Zero new animation libraries.**

---

## 1. Design Direction

- **Authority**: `docs/design-guide.md`, dual-theme OKLCH tokens in `Alexandria/app/globals.css`, and `.agent/skills/jmo/animate/SKILL.md` (with `RECIPES.md`).
- **Human Character**: Calm, precise academic research workspace — controls stay anchored and quiet so reading and research stay front and center.
- **Personal Preferences**: Not applicable.
- **Slop Signals**: Corrected — removing unclipped text reflow, `display: none` snaps, weak built-in `ease` curves, `transition: all` / bare `transition`, ungated hover motion on touch devices, `opacity-*` on live clickable controls/text, and centered zoom animations on edge-anchored drawers and bottom sheets.
- **Motion Intent**: State indication, spatial continuity, and immediate navigation feedback.

---

## 2. Git & Branch Policy

- All work happens directly on **`main`**. Do **not** create feature branches or git worktrees.
- Because the slices share foundational files (`globals.css`, `workspace-sidebar.tsx`, `dialog.tsx`, and route layouts), **slices must run sequentially on `main`**.
- Inside a single slice, only strictly non-overlapping subtasks (separate files with no shared CSS/types) may run in parallel.

---

## 3. `/animate` Frequency & Purpose Gate Matrix

Every proposed motion must pass the frequency and purpose gate in `.agent/skills/jmo/animate/SKILL.md`.

| Interaction | Frequency Tier | Named Purpose | Tool & Approach | Decision |
| --- | --- | --- | --- | --- |
| Sidebar rail collapse / expand | Tens of times/day (occasional) | Spatial consistency + state indication | CSS transition (`width` + `opacity` + `transform`, inner clip, fixed icon slot) | **Build (Slice 1)** |
| Sidebar label fade on collapse/expand | Tens of times/day | Preventing a jarring change | CSS transition (`opacity` + subtle `translateX`, asymmetric timing) | **Build (Slice 1)** |
| Mobile sidebar drawer open / close | Occasional | Spatial consistency | CSS transition (`translateX(-100%) → 0`, `--ease-drawer`) | **Build (Slice 1, refined Slice 4)** |
| Toolbar / utility tooltips | Tens of times/day | Feedback / orientation | CSS transition (`opacity` + `scale(0.97)`, `data-instant` neighbor skip) | **Build (Slice 1)** |
| Sidebar nav click active highlight + pending cue | Tens of times/day | Feedback (immediate click response) | Optimistic state + Next.js 16 `useLinkStatus()` | **Build (Slice 1)** |
| Homepage filter popovers & status selector | Occasional | Spatial consistency (origin at trigger) | CSS transition via Base UI `data-starting-style` / `data-ending-style` | **Build (Slice 2)** |
| Homepage mobile filter bottom sheet | Occasional | Spatial consistency | CSS transition (`translateY(100%) → 0`, `--ease-drawer`) | **Build (Slice 2, refined Slice 4)** |
| Homepage comfortable card hover lift | Tens of times/day | Affordance / feedback | CSS transition gated to `@media (hover: hover) and (pointer: fine)` | **Build (Slice 2)** |
| Submission banner toast & FAQ disclosure | Occasional | State indication / feedback | CSS transition (symmetric enter/exit; chevron rotate) | **Build (Slice 2)** |
| Route-level loading skeletons (`loading.tsx`) | On navigation | Preventing a jarring change (frozen screen) | React `Suspense` + Next.js `loading.tsx` skeletons matching layout | **Build (Slices 2 & 3)** |
| Centered modals (`Dialog`) & feedback toasts | Occasional | Spatial consistency / state indication | CSS transition (`scale(0.96)`, backdrop opacity sync) | **Build (Slice 4)** |
| Keyboard shortcuts / search typing | 100+ times/day | — | None | **DO NOT ANIMATE** |
| Daily browse card entrance stagger on `/home` | High frequency | — | None (cards render immediately) | **DO NOT ANIMATE** |
| Admin table row entrances | High frequency | — | None | **DO NOT ANIMATE** |
| Landing hero scroll reveals / wave motion | Decorative | — | None (`app/page.tsx` keeps existing press feedback only) | **DO NOT ANIMATE** |
| Decorative pulses on static badges/status | Decorative | — | None | **DO NOT ANIMATE** |

---

## 4. Shared Motion Token Contract

Added once to `:root` in `Alexandria/app/globals.css` during **Slice 1** (motion curves do not change between dark and light themes):

```css
/* ─── Motion Curves ───────────────────────────────── */
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
```

Standard duration targets across all slices:

| Element | Duration | Curve |
| --- | --- | --- |
| Button press feedback | `150ms` | `--ease-out` |
| Tooltips | `125ms` (`0ms` when `data-instant`) | `--ease-out` |
| Popovers, dropdowns, filter menus | `200ms` | `--ease-out` |
| Sidebar rail collapse / expand | `220ms` (label fade-out `100ms`, fade-in `160ms` after `60ms` delay) | `--ease-out` |
| Centered modals (`Dialog`) | `250ms` | `--ease-out` |
| Mobile drawer & bottom filter sheet | `320ms–400ms` | `--ease-drawer` |
| Toasts | `250ms–400ms` | `--ease-out` (or `ease` per Toast recipe) |

---

## 5. Slice Overview & Dependency Graph

```mermaid
flowchart LR
  S1["Slice 1: Motion Tokens & Sidebar Rail"]
  S2["Slice 2: Homepage Motion & Fast Loading"]
  S3["Slice 3: Persistent Workspace Shell & Tab Loading"]
  S4["Slice 4: Base Primitives & Secondary Surfaces Audit"]

  S1 --> S2
  S1 --> S3
  S1 --> S4
  S2 --> S3
  S3 --> S4
```

| Slice | Document | Focus | Depends On | Status |
| --- | --- | --- | --- | --- |
| **Slice 1** | [slice-1-motion-tokens-and-sidebar.md](2026-12-21-motion-and-loading-slice-1-motion-tokens-and-sidebar.md) | Motion tokens, sidebar reflow fix, mobile drawer slide, tooltips, optimistic nav state | None | Verified |
| **Slice 2** | [slice-2-homepage-motion-and-loading.md](2026-12-21-motion-and-loading-slice-2-homepage-motion-and-loading.md) | Everything for `/home`: waterfall fixes, `<Suspense>`, `loading.tsx`, popovers, bottom sheet, card hover, banner, FAQ | Slice 1 | Verified |
| **Slice 3** | [slice-3-workspace-shell-and-tab-loading.md](2026-12-21-motion-and-loading-slice-3-workspace-shell-and-tab-loading.md) | Shared `app/(workspace)/layout.tsx` shell, route-level `loading.tsx` skeletons, school route parallel fetches | Slices 1 & 2 | Verified |
| **Slice 4** | [slice-4-secondary-surfaces-and-audit.md](2026-12-21-motion-and-loading-slice-4-secondary-surfaces-and-audit.md) | `Dialog` variant prop (`modal` / `drawer-left` / `sheet-bottom`), `ToastProvider` check, `/admin/*` polish, final audit | Slice 1 (recommended after Slice 3) | Verified |

Why **Slice 2 before Slice 3**? Settling `app/home/page.tsx` streaming and `ThesesBrowser` cleanups first keeps the route-group move in Slice 3 mechanical and low-risk (fewer logic changes mixed with file moves).

---

## 6. Orchestrator & Sub-Agent Workflow Rules

When running this plan from an orchestrator session (e.g., Gemini Neon dispatching higher-end implementation sub-agents):

1. **One slice per implementation sub-agent on `main`.** Pass the full slice file verbatim in the sub-agent prompt along with this implementation record.
2. **Enforce strict file ownership.** A sub-agent may only edit the files listed in its slice's "Files to Change" section. If it discovers an unexpected dependency or blocker outside its slice, it stops and reports back instead of expanding scope.
3. **Human Review gate (BALAI OS Rule 7).** After a sub-agent completes code edits for a slice, it must **stop and present the changed files** without running tests, linters, type-checks, builds, Playwright, or dev servers.
4. **Explicit verification handoff.** Wait for user approval to run the slice's listed verification commands and record the manual feel-checks as pending until the user reviews them.
5. **Update slice status** in Section 5 above (`Pending` → `In Review` → `Verified`) only after each gate completes.
6. **Commit / checkpoint recommendation.** Consider asking the user if they want to checkpoint `main` between slices so Slice 3's file moves have a clean diff.

---

## 7. `/animate` Never-Ship Checklist (Release Gate per Slice)

Every slice must pass this checklist before moving on:

- [ ] No `transition: all` or bare Tailwind `transition` — list exact properties only.
- [ ] No `transform: scale(0)` entrances — use `scale(0.95–0.97)` + `opacity: 0`.
- [ ] No `ease-in` on UI elements — use `var(--ease-out)`, `var(--ease-in-out)`, or `var(--ease-drawer)`.
- [ ] No built-in weak `ease` / `ease-out` on deliberate animations (except Toast recipe if intentionally tuned).
- [ ] No animations on keyboard shortcuts or 100+/day actions.
- [ ] Routine UI transitions stay under `300ms` (drawers/sheets up to `320ms–400ms`).
- [ ] Popovers and tooltips use `origin-(--transform-origin)` (only centered modals stay centered).
- [ ] Rapidly triggered controls (toggles, tabs, toasts) use CSS transitions, not keyframes.
- [ ] No animating `height`/`margin`/`padding`/`top`/`left` (width is allowed only on the fixed-inner-content sidebar rail with clipping).
- [ ] Hover motion (lifts/scales) is gated behind `@media (hover: hover) and (pointer: fine)`.
- [ ] `prefers-reduced-motion: reduce` is shipped with every animation (gentle opacity fade or instant change, no movement).
- [ ] No `opacity-*` utilities used on live clickable text or controls to signal state (except the approved `ThesesBrowser` pending fade documented in `docs/design-guide.md`).
