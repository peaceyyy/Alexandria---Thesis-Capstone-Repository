# Patch the web framework

The app uses a Next.js version affected by a Server Actions issue that can stall the process. The lockfile also contains an image-processing dependency flagged by Vercel for some Linux setups. Upgrade the affected versions in a focused patch.

Suggested branch is `codex/dcism-pilot-framework-update`. This can start locally in parallel with PDF work.

## Patch

- Pick a supported stable Next.js release that contains the relevant fixes when this patch is prepared. Align `eslint-config-next` and any required peer dependencies, and update `bun.lock` using the repo's Bun workflow. Record the selected versions for review.
- Review the resolved image-processing dependency against the advisory. Keep package changes tied to the upgrade.

## Evidence after approval

- Confirm the release can be installed from the lockfile and built. Check sign-in, a simple form action, and streamed PDF delivery on the same patched release that will run behind the DCISM proxy.

Start with the [app package](../../../Alexandria/package.json), [lockfile](../../../Alexandria/bun.lock), [Server Actions advisory](https://github.com/vercel/next.js/security/advisories/GHSA-p3m5-59mp-jv5r), and [image-processing advisory](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw).
