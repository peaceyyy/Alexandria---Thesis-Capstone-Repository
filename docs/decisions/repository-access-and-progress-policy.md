# Repository Access and Progress Policy

**Status:** Updated for the `study-public-release` model on DCISM staging (`alexandria_scratch`). Production (`alexandria_prod_db`) and legacy Supabase remain on the prior contract until their own reviewed migrations and cutovers.

See the [glossary](../glossary.md) for the agreed display vocabulary and metadata terms.

## Purpose

This decision separates academic progress, staff review, and repository access.
They are different facts and must not be represented by one overloaded status or
by topic tags.

## Record classification

| Concept | Stored purpose | Values or rule |
| --- | --- | --- |
| Study type | Academic work category | `thesis` or `capstone` |
| Project progress | Academic completion | `in_progress` or `completed` |
| Review status | Staff workflow | `for_review`, `flagged`, `accepted`, or `trashed` |
| Public release | Staff-approved public visibility on staging | Paired `public_released_at` and `public_released_by` |

The user-facing label for `project_progress` is **Progress**. Do not call it
paper status: a capstone is not necessarily a paper, and status is already used
for the review workflow.

## Academic requirements

### Work in progress

A Work in progress record represents a Thesis 1- or Capstone 1-passed project
whose Thesis 2 or Capstone 2 requirements are still underway. Its manuscript
may already be finished while the final defense or other course requirements
remain pending.

- `proposal_approved_on` is required.
- A WIP PDF is allowed and expected when a document is available.
- On staging, a proposal, current draft or full manuscript is appropriate for Work in progress. Prefer the conference-format paper if it has already been submitted to a conference.
- Final defense date, conference presentation date, publication link,
  publication date, conference, and deployment link are not required and are
  cleared on save under the `study-public-release` model.
- One optional uploaded cover image is supported by the current media model.

### Completed

Under the `study-public-release` model (active on staging `alexandria_scratch`),
a **Completed** record represents work that has passed its final departmental
defense (Thesis 2 or Capstone 2). Academic completion is separate from public
release:

- Final PDF is required.
- On staging, prefer the formatted conference submission for a completed thesis, including while conference acceptance or presentation is pending. For a completed capstone, the final capstone paper or report is appropriate, preferably in a conference format when available. This is document guidance for contributors and reviewers.
- `proposal_approved_on` and `completed_on` (Final Defense Date) are required.
- `conference`, `conference_presented_on`, `publication_date`,
  `publication_link`, and `deployment_link` are optional when saving a
  Completed record for University-only access.
- Staff separately verify **Public** release requirements:
  - **Thesis:** nonempty `conference` and actual past `conference_presented_on`
    date (journal `publication_date` and `publication_link` remain optional).
  - **Capstone:** human verification of the actual deployment after the final
    defense (`deployment_link` documents it when available; conference fields
    are cleared and not used).
  - Both require staff confirmation that the primary PDF may be shared
    publicly.

> **Production & legacy Supabase note:** While `isSchoolPublicReleaseEnabled()`
> is `false` (on `alexandria_prod_db` and legacy Supabase), Completed still
> follows the previous contract requiring `proposal_approved_on`,
> `publication_date`, `publication_link`, and `conference`, and accepted
> Completed records are visible to guests immediately.

## Access policy

| Viewer | Work in progress (accepted) | Completed, accepted, not yet released | Completed, accepted, and Public |
| --- | --- | --- | --- |
| Guest | No access | No access (staging `study-public-release`) | Public record page and public PDF |
| Approved, active USC account | Browse and open available WIP documents | Browse and open University-only completed documents | Public-record access plus community features |
| Submitter and staff | Own/review material allowed by role | Review and administration actions allowed by role | Review and administration actions allowed by role |

Accepted records with unverified academic progress (`project_progress IS NULL`)
are held back as **Progress unverified** and excluded from general browse until
staff set a valid progress value.

> **Legacy transition note:** On environments where `isSchoolPublicReleaseEnabled()`
> is `false`, accepted Completed records collapse into the Public column until
> that environment completes its reviewed `study-public-release` migration.

**University only** describes access for approved, active, signed-in USC accounts. The department's approved roster decides who may receive an active
account. The first roster may be based on current USC student accounts. Alumni
access is an explicit future account-administration process; it must not rely
solely on a current `usc.edu.ph` email address.

Before a completed record is made public, the submitter and staff must address
any journal, conference, co-author, adviser, or other publication-rights concern.
Staff confirm the primary final PDF may be shared publicly and record the evidence reviewed. Public release may be withdrawn by authorized staff. Release-critical edits, PDF replacement or a change out of accepted review invalidate the existing release. The [school review policy](school-review-role-and-approval-policy.md) defines the staff actions.

## Media and future hosting

The current media contract supports one optional uploaded cover image. A future
MP4 teaser is a separate media asset, not a replacement for the image contract
and not a new thesis-status field. Video playback, hover behavior, and video
frame extraction are deferred.

For a school-server migration, transfer media as files plus a manifest rather
than treating Supabase bucket paths as permanent public identifiers. The manifest
must carry each asset's thesis ID, logical kind, MIME type, byte size, checksum,
and storage key; the target storage provider receives copied bytes and a verified
mapping before traffic is switched.

## Explicit non-decisions

- The staff-only onboarding/template experience is designed in its own task.
- The method for issuing alumni accounts is a separate account-administration
  decision.
- Production (`alexandria_prod_db`) and legacy Supabase schema migrations and
  cutovers require separate approvals outside this policy document.
