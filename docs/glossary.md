# Alexandria glossary and metadata conventions

Updated for the December 2026 Migration Backend decisions. The academic program codes were approved on 2026-07-15.

Use this glossary for product language, stored values, validation, filters, and review copy. The [repository access policy](decisions/repository-access-and-progress-policy.md) and the [school review policy](decisions/school-review-role-and-approval-policy.md) define the detailed rules.

## Academic program

Alexandria serves the Department of Computer Information Science and Mathematics (DCISM). The academic unit is DCISM (code `dcism` in the shared domain definitions). The database field `department` classifies each study by its academic program.

| Stored value | Display label | Program |
| --- | --- | --- |
| `CS` | CS | Computer Science |
| `IT` | IT | Information Technology |
| `IS` | IS | Information Systems |

Use the same three values in submission, corrections, admin edits, review, filters, and service/SQL validation. The shared code source is [departments.ts](../Alexandria/lib/domain/departments.ts). Filters offer controlled options independently of existing rows. A reader's program does not restrict them to studies from that program.

Legacy codes such as `BSCS`, `BSIT`, `BSIS` and spelled-out program names must be reviewed and manually corrected or removed in the relevant legacy dataset. The July decision did not authorize an automated cleanup.

Expansion to other programs (including CpE, CE, Biology, and Psychology) requires confirmation of official names and a deliberate product and schema decision. A separate course-code field is still an open question.

## Study type

| Stored value | Display label |
| --- | --- |
| `thesis` | Thesis |
| `capstone` | Capstone |

Use **study** for the shared product concept. A thesis and capstone have distinct academic requirements and share the same repository workflow.

## Academic progress and repository access

The following vocabulary is the approved public-release model for DCISM staging (`alexandria_scratch`). Production (`alexandria_prod_db`) and legacy Supabase retain their earlier behavior until their respective reviewed migrations and cutovers.

| Display state | Academic milestone | Access after repository review |
| --- | --- | --- |
| Work in progress | Thesis 1 or Capstone 1 proposal defense passed. Research or implementation continues. | University only |
| Completed | Thesis 2 or Capstone 2 final departmental defense passed and final study document completed. | University only |
| Public | Completed study with release requirements verified and staff approval recorded. | Everyone, including guests |

**University only** means approved, active, signed-in USC accounts, including eligible students, alumni, and faculty. The department's approved account-admission process determines eligibility.

The stored academic progress field `project_progress` has two values, `in_progress` and `completed`. **Public** is derived from the recorded public release of an accepted, completed study. Unclassified progress is shown to staff as **Progress unverified** and held out of general browse.

A thesis becomes eligible for public release after verified actual conference presentation. Conference submission or acceptance alone does not fulfill that milestone. Journal publication is optional. A capstone becomes eligible when staff verify actual deployment following its final defense. Both require a final PDF and staff confirmation that it may be shared publicly.

| Field | Meaning and requirement on staging |
| --- | --- |
| `proposal_approved_on` | Proposal approval date, required for both progress values. |
| `completed_on` | Final Defense Date, required for Completed and Public. |
| `conference_presented_on` | Actual conference presentation date, required for public release of a thesis. |
| `conference` | Conference name, required for public release of a thesis. |
| `publication_date`, `publication_link` | Optional formal publication metadata, separate from conference presentation. |
| `deployment_link` | Optional evidence of capstone deployment. Staff verify deployment even when a public URL is unavailable. |
| `public_released_at`, `public_released_by` | Staff release timestamp and approving staff ID. Set or cleared together. |

On staging, derive the repository year from proposal approval for WIP and final defense for Completed/Public. Preserve separate publication and presentation dates. The legacy contract requires publication date, link and conference for Completed records and makes accepted Completed records guest-visible. Keep that distinction explicit while both contracts operate.

A public release may be withdrawn, returning the eligible accepted study to University-only access. Release-critical edits trigger renewed staff verification. See the [access policy](decisions/repository-access-and-progress-policy.md) for the authoritative rules and [public-release plan](plans/study-public-release-plan.md) for rollout and acceptance evidence.

## Repository review

Review status records the staff workflow separately from study progress and public release.

| Stored value | Staff meaning | Member-facing wording |
| --- | --- | --- |
| `for_review` | Pending | Under review |
| `flagged` | Flagged | Needs revision |
| `accepted` | Approved for repository inclusion | Accepted on staging, Published in the legacy interface |
| `trashed` | Trashed | Archived, excluded from normal My Submissions |

Use **Make public** for the explicit staff action and **Withdraw public access** for its reversal. The review role policy defines who may accept studies, comment, and release them. Administrator self-release is audited and remains pending final department policy confirmation.

## Research area and tags

Research areas are curated, reusable discovery categories. A study may have several of them. Tags are flexible contributor-defined keywords.

| Stored ID | Display label |
| --- | --- |
| `ai_engineering` | AI Engineering |
| `machine_learning` | Machine Learning |
| `web_development` | Web Development |
| `mobile_development` | Mobile Development |
| `cybersecurity` | Cybersecurity |
| `iot` | IoT |
| `data_science` | Data Science |
| `networking` | Networking |
| `algorithms` | Algorithms |
| `mathematics` | Mathematics |

The established nullable `theses.research_area` representation uses comma-delimited IDs, for example `web_development,algorithms`. Use the shared [research-area definitions](../Alexandria/lib/domain/research-areas.ts) in controlled multi-selects, filters and validation. Adding an area requires coordinated code and applicable database changes. Tags use their existing separate representation.

The legacy normalization change mapped Artificial Intelligence to `ai_engineering`, Web Development and Algorithms to `web_development,algorithms`, and IoT/Networking to their canonical IDs.

## Users

| Role key | Display label |
| --- | --- |
| `member` | Member |
| `moderator` | Moderator |
| `admin` | Admin |

Affiliation describes university identity, independently of role.

| Affiliation key | Display label |
| --- | --- |
| `student` | Student |
| `alumni` | Alumni |
| `professor` | Professor |

Authentication, profiles, roles, and deactivation are currently owned by Supabase. See the [user management decision](decisions/user-management-ownership.md).

## Consistency rules

- Reuse domain constants and validators in forms, corrections, filters, services, and mock or fixture data.
- Store canonical keys and render controlled labels. A label change alone should not require a stored-value migration.
- Keep required and optional field rules consistent across submission, review, detail, and the applicable backend contract.
- Use the terms and access labels consistently across current UI documentation. Historical reports retain the wording used when they were written.

