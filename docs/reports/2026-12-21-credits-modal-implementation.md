# Credits Modal — Plan & Design Spec

> **Archive note:** Implementation and design record. Pending review and acknowledgment details are retained below.

> **Status**: Implemented (awaiting review, Fr. Peter Fillo's role/note, and verification).  
> **Direction**: Floating, scrollable credits modal with a blurred backdrop — replaces the temporary `MaintainersModal` **without** adding a dedicated `/credits` page.

---

## 1. Product Goal

Give Alexandria a more thoughtful, readable credits experience that honors the effort behind the repository and includes GitHub & LinkedIn links, while keeping it balanced and modest as a floating card rather than a dedicated "about us" page or a spotlight on one person.

### Key Decisions

- **Modal, not a route**: opens from the bottom-left utility tile in `WorkspaceSidebar` over a blurred backdrop (`bg-black/55 backdrop-blur-md`).
- **Equal 2×3 builder grid**: all 6 student builders sit side-by-side in equal compact cards (no oversized top card for Homer).
- **Special thanks row**: `Fr. Peter Fillo` sits in a slim acknowledgment row underneath so the 2×3 grid stays symmetrical. Role/note left blank until provided.
- **Transparent organization marks**:
  - `cisco-mark.png` (from `cisco-face-primary.png`, transparent 800×800) — marked clearly as `CISCO · Primary maintainer`.
  - `gdg-usc-mark.png` (cleanly cropped & alpha-extracted `< >` bracket mark from `GDG USC Branding White with Black BG.png`, zero opaque black box) — marked `GDG USC · Initial development`.
- **Label**: eyebrow reads simply `Colophon`.
- **Single repository link**: appears once in the footer colophon bar alongside the stack list.
- **Dual social icons (GitHub + LinkedIn)**: rendered on every builder card in theme-matching monochrome marks. Provided links open in a new tab; missing links appear as softly blurred, non-interactive placeholders with a crisp tooltip.
- **Mobile drawer safety**: `creditsOpen` state lives in `WorkspaceSidebar`, so tapping the credits button inside the mobile drawer closes the drawer cleanly without unmounting the modal.

---

## 2. Files

- `Alexandria/public/brand/cisco-mark.png` — transparent primary CISCO mark.
- `Alexandria/public/brand/gdg-usc-mark.png` — transparent cropped GDG USC bracket mark.
- `Alexandria/lib/credits.ts` — shared repo URL constant, origin paragraphs, equal contributors list, acknowledgments (`Fr. Peter Fillo`), organizations with logo metadata, and stack items.
- `Alexandria/components/ui/linkedin-mark.tsx` — monochrome theme-aware LinkedIn SVG mark matching `github-mark.tsx`.
- `Alexandria/components/ui/dialog.tsx` — adds optional `overlayClassName` prop on `DialogContent` for the stronger backdrop blur.
- `Alexandria/components/credits/social-links.tsx` — theme-aware GitHub and LinkedIn icon slots with blurred non-interactive fallback for missing links.
- `Alexandria/components/credits/credits-modal.tsx` — scrollable floating modal with fixed header, origin note, equal 2×3 grid, special thanks strip, org cards with transparent logos, and single-link footer.
- `Alexandria/components/layout/workspace-sidebar.tsx` — opens `CreditsModal` from the utility row (state lifted to `WorkspaceSidebar`).
- `Alexandria/components/layout/workspace-sidebar.test.tsx` — checks that the `Alexandria credits` button renders.
- Removed `Alexandria/components/layout/maintainers-modal.tsx` and the short-lived `Alexandria/app/credits/page.tsx`.
