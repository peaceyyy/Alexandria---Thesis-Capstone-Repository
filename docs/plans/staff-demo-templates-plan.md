# Plan: Staff Presentation Demo Templates

**Status:** Draft for human review. This document proposes only frontend presentation work. It does not authorize implementation, test execution, database work, Supabase work, Storage access, or deployment.

**Feature branch:** `codex/staff-demo-templates`

## Purpose

Alexandria needs a safe way for an administrator or moderator to demonstrate the submission and resulting-record experience to a professor, alumnus, student, investor, or other visitor. The demonstration must resemble the real thesis and capstone workflow without creating false research records or interacting with production data.

The existing **Sample fields** helper is not suitable for this role. It injects realistic sample metadata into the live upload wizard. It does not submit automatically, but a staff user can attach a PDF and submit the populated form through the normal staff publication path. This plan replaces that convenience helper entirely.

## Approved product decision

Create a staff-only **Presentation demo** experience with two templates:

| Template | Demonstrates | Demo-only differences |
| --- | --- | --- |
| Thesis | The full standard thesis submission journey and an example thesis detail view. | No deployment field; simulated PDF attachment. |
| Capstone | The same journey with capstone-specific metadata and an example capstone detail view. | Includes the deployment field; simulated PDF attachment. |

The user may walk through the same visible stages as the real wizard and may edit template values during the current browser session. The final action is **View sample record**, not **Submit** or **Publish**. It opens an in-memory preview; it never creates a record.

### Non-negotiable boundary

The demo flow must make **no call** to `submitThesis`, a submission RPC, Supabase Storage, a database table, an API route that writes data, or the public `/theses/:id` route. It must not create a fake PDF, a storage object, an audit event, a tag, a search result, or a metric contribution.

This is a frontend-only presentation feature. It deliberately does not introduce a `demo_mode` column, an onboarding-completion field, a draft thesis row, or a new backend contract.

## Information architecture and access model

### Entry points

1. Add a compact **Presentation demo** card to the existing staff dashboard.
2. The card offers **Explore Thesis demo** and **Explore Capstone demo**.
3. Both destinations live beneath `/admin/demo`, which inherits the existing administrator/moderator route protection from the `/admin` layout.

The route is not secret. Normal role-based access determines who can open it. Members and unauthenticated visitors retain their existing redirect behavior and never receive a client-side role selector.

### Proposed routes

| Route | Responsibility |
| --- | --- |
| `/admin/demo` | Template chooser and a concise explanation that presentation data is local only. |
| `/admin/demo/thesis` | Thesis walkthrough with the thesis fixture. |
| `/admin/demo/capstone` | Capstone walkthrough with the capstone fixture. |
| `/admin/demo/thesis/preview` | Thesis record preview. |
| `/admin/demo/capstone/preview` | Capstone record preview. |

The preview routes must not use `/theses/:id`. That route represents an actual repository record and fetches from the data layer. The demo preview is a protected presentation surface with no thesis ID.

## Component strategy

Reuse the existing **presentational** upload components, but keep live submission orchestration and demo orchestration separate.

| Reuse | Add for the demo | Do not do |
| --- | --- | --- |
| Stepper, field steps, people editor, tag input, research-area controls, review-summary styling, upload header, and design tokens. | Immutable thesis/capstone fixtures, demo banner, demo wizard shell, simulated-PDF step, demo preview, and template chooser/card. | Clone the entire live upload page; add a broad `isDemo` branch through the real submission path; create a record-backed draft or a fake `File`. |

The current `/upload` page owns real form submission, file validation, unsaved-work warnings, and `submitThesis`. The demo wizard must be a separate wrapper that never imports the submission service. This keeps the no-write rule structural rather than relying on one conditional at the final button.

Small shared-component extensions are appropriate where visual parity requires them. For example, the review summary can accept an attachment-display union: a real file for `/upload`, or a simulated attachment descriptor for `/admin/demo`. The real upload validation rule that requires a PDF must remain unchanged.

## Demo data and browser state

### Fixtures

Define two clearly fictional, immutable fixtures in one frontend-only module:

- `Title of Sample Thesis` / `Title of Sample Capstone`
- clearly labelled sample abstract, recommendations, lessons, people, tags, and dates
- all supported research areas where showing the range is valuable to the presentation
- capstone-only placeholder deployment value using the reserved `example.invalid` domain

Do not name a real student, adviser, professor, organization, URL, thesis, PDF, or research result. The fixture should be deep-cloned when a demo starts so one walkthrough cannot alter the next one.

### Edited walkthrough state

The wizard keeps edits in client memory. When the user chooses **View sample record**, it may store the sanitized demo view model in `sessionStorage` under a namespaced demo key before navigating to the preview route. The preview reads that state only in the browser.

If the preview is refreshed, opened directly, or has no temporary state, it falls back to the immutable template fixture. No user-entered values go into the URL, database, cookies, analytics, or server logs.

## Presentation-flow UX requirements

### Persistent safety cues

Every demo page displays a textual banner:

> **Presentation demo** — Changes stay in this browser and will not be saved, submitted, or published.

The banner cannot rely on color alone. It should include an icon, concise text, and an **Exit demo** action returning to the staff dashboard.

### Template selection

The dashboard card and chooser should make the distinction understandable before the wizard begins:

- **Thesis demo:** research metadata and a simulated PDF.
- **Capstone demo:** the same, plus a deployment link.

Each choice must state that it creates no record. Avoid a generic “Load sample fields” control hidden inside the regular upload flow.

### Simulated PDF stage

Replace the real dropzone only in demo mode with a document card such as:

> **Sample document preview**  
> `sample-thesis.pdf` · Demonstration only · No file uploaded

It must look intentional, remain keyboard-readable, and never construct a browser `File`, upload a blob, or call file-validation/storage helpers. The demo review step treats this state as complete; the live review step continues to require a real selected PDF.

### Completion and preview

The final demo action says **View sample record**. The preview must show:

- a prominent **Demo only — not a published Alexandria record** label;
- the chosen thesis or capstone fields using the same visual vocabulary as the real detail surface;
- the simulated attachment as an unavailable illustrative item, never an “Open PDF” action;
- **Restart this demo**, **Switch template**, and **Exit to dashboard** actions.

Do not use `Published`, `Accepted`, a database ID, a public URL, or an ordinary repository result card in a way that suggests the sample exists in the catalog.

## Sequential implementation slices

Each slice ends with human review. Do not begin the next slice or run verification until the user explicitly says: **“Human review approved; run verification.”** Browser and end-to-end checks need separate explicit approval even after that statement.

### Slice 1 — Retire the unsafe live sample helper

**Goal:** remove the existing staff convenience behavior without changing real member or staff submission behavior.

**Expected surfaces:**

- `Alexandria/app/upload/page.tsx`
- `Alexandria/app/upload/_components/staff-sample-confirm-dialog.tsx` (remove)
- `Alexandria/app/upload/_components/submit-confirm-dialog.tsx`
- `Alexandria/app/upload/actions.ts` if its remaining capability only served the sample helper

**Work:**

1. Remove the hardcoded `STAFF_SAMPLE_FIELDS` fixture and the **Sample fields** control.
2. Remove loaded-sample banners, overwrite confirmation, and submission-dialog sample warning.
3. Remove now-unused state, imports, capability calls, and dead component files.
4. Preserve the live form’s empty defaults, actual PDF requirement, and current authorization boundary.

**Review checklist:**

- No production upload screen has a sample-fill control or embedded sample thesis values.
- No live submission behavior is intentionally changed beyond removal of the helper.
- No database, Storage, Supabase, or test command has been run.

### Slice 2 — Establish protected demo routes and fixtures

**Goal:** make the two templates reachable only through normal staff access, with no data-layer dependency.

**Expected surfaces:**

- `Alexandria/app/admin/_components/admin-dashboard-view.tsx`
- new `Alexandria/app/admin/demo/...` route files
- new frontend-only demo fixture module

**Work:**

1. Add the dashboard card and the template chooser.
2. Create thesis/capstone fixtures with clearly fictional values and a deep-clone helper.
3. Place routes beneath `/admin` so the existing layout guard governs access.
4. Render route-level safety copy and fallback fixture content without fetching a thesis, file, or metric.

**Review checklist:**

- Both templates are visibly distinct and say that no record is created.
- There is no secret URL or client-side role picker.
- The new routes do not import a submission, Storage, thesis-detail data, or admin-metrics service.

### Slice 3 — Build the shared-looking, no-write walkthrough

**Goal:** let staff demonstrate the familiar wizard without contaminating the real upload controller.

**Expected surfaces:**

- new demo wizard/banner/simulated-PDF components
- narrowly extended shared field/review components only where necessary
- existing upload step components reused rather than copied

**Work:**

1. Connect a demo-local form state to the shared steps and preload a cloned fixture.
2. Preserve editable fields, conditional capstone controls, visible errors, logical keyboard order, and normal step navigation.
3. Replace only the demo attachment stage with the simulated-PDF card.
4. Ensure the review summary can represent the simulated attachment without weakening live PDF validation.
5. Provide an explicit exit/reset flow that discards local changes.

**Review checklist:**

- The demo UI visually matches the real wizard where the behavior is shared.
- The demo wrapper has no submission-service import or write-capable action.
- A simulated attachment cannot be mistaken for a real uploaded PDF.

### Slice 4 — Add local-only record previews

**Goal:** complete the presentation with an informative result without creating a repository record.

**Expected surfaces:**

- new protected demo preview routes/components
- a small browser-only demo-session helper if needed
- reusable presentational detail primitives only if they do not fetch data

**Work:**

1. Save the current demo view model to namespaced session storage only when entering preview.
2. Render the edited view model or fall back to the immutable fixture after refresh/direct navigation.
3. Add the persistent demo-only label, unavailable simulated-PDF item, and reset/switch/exit actions.
4. Keep preview navigation separate from actual thesis IDs, public search, and real detail services.

**Review checklist:**

- The preview does not show a public record URL, database ID, accepted status, or working PDF link.
- Refreshing the preview shows a safe fixture fallback rather than requesting backend data.
- Exiting or restarting clears temporary demo state.

### Slice 5 — Accessibility, copy, and regression hardening

**Goal:** make the presentation mode obvious, usable, and difficult to confuse with live publication.

**Work:**

1. Review focus movement between wizard steps, template selection, preview navigation, and reset/exit actions.
2. Confirm all demo-only meaning is available in text, not only color or iconography.
3. Make action labels unambiguous: **Explore**, **View sample record**, **Restart**, **Switch**, and **Exit**; never **Submit** or **Publish**.
4. Add focused tests covering role-protected entry, fixture fallback, local-only state, simulated attachment rendering, and absence of a real submission call.

**Review checklist:**

- The demo cannot visually be confused with a real live submission or published record.
- The live upload path still presents only real upload/submission controls.
- Test files may be reviewed, but are not executed until the explicit verification gate is granted.

## Verification sequence after approval

After the user approves a completed slice with the required phrase, verify only that slice’s focused checks first. Report results before moving to the next slice. Do not automatically run the full suite, start a development server, or perform browser automation.

If browser testing is later requested separately, test these scenarios in order:

1. Administrator opens both templates, walks through them, previews them, and exits without a real record.
2. Moderator completes the same safe presentation flow.
3. Member and unauthenticated visitors cannot access `/admin/demo` routes.
4. Live `/upload` has no sample-field helper and still requires an actual PDF.
5. No demo result appears in browse/search, staff metrics, review queue, Storage, or real thesis URLs.

## Explicit non-goals

- Editing or deleting existing fake/demo records.
- Creating demo records, draft records, fake PDFs, seed data, special storage buckets, or database flags.
- Changing the current staff publication/review policy; that is a separate intake-mode decision.
- Introducing a role selector, secret route, or a public demo catalog.
- Changing live thesis detail access or the actual PDF route.
- Verification, test execution, linting, builds, development servers, browser checks, or deployment before the stated human-review gates.
