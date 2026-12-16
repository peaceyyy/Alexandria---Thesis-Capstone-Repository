# Handle a sign-in service outage

The app checks Supabase for current access. When that service cannot be reached, a signed-in person can appear to be a guest. A temporary outage should give them a clear message and a way to keep their work.

Suggested branch is `codex/dcism-pilot-auth-outage`. Develop locally with simulated service failures. Coordinate any changes to the correction form with the edit-conflict branch.

## Patch

- Distinguish a missing session, a denied account, and a temporary service failure in the server checks. When current access cannot be verified, deny protected reads and writes and keep unsaved edits in the current form.
- Keep approved public records readable when DCISM is healthy. Apply the public visibility policy to that path, even when the sign-in check times out. Keep waiting times bounded so a slow sign-in check cannot stall every public request.

## Evidence after approval

- Simulate Supabase becoming unreachable. A public completed record remains readable, a private record stays private, and a failed review save preserves the draft. A DCISM database failure reports service trouble and leaves writes paused.

Start with the [auth service](../../../Alexandria/lib/services/auth-service.ts), [session refresh](../../../Alexandria/lib/supabase/proxy.ts), and [thesis access policy](../../../Alexandria/lib/auth/thesis-access.ts). Confirm the behavior through the proxy in the pilot rehearsal.
