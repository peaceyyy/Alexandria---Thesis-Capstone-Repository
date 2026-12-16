# Prepare the archive import

The upload form takes one PDF at a time and has a 10 MiB limit. The historical archive needs a staff process that can stop and resume while keeping track of every file. The archive inventory should guide how much tooling the department needs.

Suggested branch is `codex/dcism-pilot-archive-import` once the import contract is agreed. During the break, start with a small manifest and harmless sample files.

## Prepare locally

- Give each record a stable source ID. Record its PDF size and checksum, assigned visibility, and any missing metadata. Use a private holding area for files before validation and approval. Keep exceptions visible for staff to resolve.
- Sketch a repeatable staff import, then choose the simplest tool that can resume safely. Reuse the PDF storage rules and private file locations. Keep historical file sizes as an input to that decision.

## Finish with the department

- Get archive counts, total size, largest files, and publication decisions. Run a representative synthetic batch before copying real files. A rerun must create no duplicates and report any missing or changed files.
- After [pre-import sign-off](pre-import-signoff.md), import one approved cohort with restricted visibility. Match database rows and PDF checksums to the manifest. Release records only once the department approves their visibility.

Start with the [PDF workflow plan](../school-postgres-thesis-pdf-and-submission-plan.md) and the [media transfer policy](../../decisions/repository-access-and-progress-policy.md).
