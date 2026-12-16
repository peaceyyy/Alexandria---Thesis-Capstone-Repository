# Sign off before importing real theses

Local work can prove how Alexandria is supposed to behave. The real pilot also depends on who can access the DCISM host, whether it can recover, and which theses the department can publish. You, IT, and the department each have a part of that decision.

Use this handoff for the pilot sign-off after the break. It can be shared with IT as a checklist for the exact reviewed release and harmless test data.

| Owner | Evidence to record before real files are copied |
| --- | --- |
| IT administrator | A department-owned account runs the service. Ordinary student shell and database accounts cannot read service secrets, private PDFs, the thesis database, or backups. The app listener, HTTPS proxy, private storage, and scoped database credentials match the release plan. Confirm rotation of any previously shared staging credentials. |
| IT administrator | Demonstrate service recovery after a crash and confirm the reboot procedure. Restore PostgreSQL and its matching PDFs to an isolated location. Compare checksums and record observed recovery time and potential data loss against targets agreed with the department. |
| You and IT | Record the release commit and exercise access with approved guest, member, owner, moderator, admin, and deactivated-user cases. Check current and retained legacy file paths. Rehearse an overlapping edit, approval during new feedback, and an interrupted PDF replacement. |
| You and IT | Use representative synthetic records to measure browse and search latency, concurrent PDF downloads, and storage use. Verify space for the archive, temporary work, and retention. Test that a batch can be resumed safely. Choose performance changes based on the measured bottleneck. |
| Department | Approve the cohort, who can join the pilot, and which records can become public. Assign a person who can pause publication or writes if something goes wrong. |

Once each item has an owner and evidence, copy only the approved cohort. Reconcile the rows and PDF checksums before release. If the pilot has an access or file integrity problem, pause publication and writes and keep the records and audit history available for recovery.

Use the [pilot release handoff](dcism-release-routing.md) and the [archive import handoff](archive-import.md) as inputs. The verification approval in the [overview](README.md) also applies to this rehearsal.
