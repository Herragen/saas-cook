# Visual DXP source

This directory contains the tracked files from [Visual DXP](https://github.com/dani-beltran/visual-dxp) at `386a03c5e791ff723c7b3b3ff0d702c2b3f33934`. The project has permission to host the builder and distribute its runtime. Retain `LICENSE` and `COPYRIGHT` with the source. The workspace manifest uses pinned Bun dependencies for the integrated library and preview server. The upstream standalone editor, AI server, pnpm lockfile, and test tooling are retained for reference and upstream verification.

## Local changes

| Files | Change |
| --- | --- |
| `package.json`, `src/workflow.ts` | Private workspace manifest with source exports for the builder, workflow validation, runtime, and preview server. |
| `src/components/VisualDXPBuilder/VisualDXPBuilder.tsx` | The optional `websitePath` configuration fixes the origin, validates the path, and hides descendant matching. Graph imports retain the current Page target. |
| `src/lib/previewTransport.tsx` and the isolated preview, element picker, and website connection components | The transport can opt into the direct handshake before resolving a signed hosted-preview URL. The default upstream proxy behavior is preserved. |
| `src/server/preview/http.ts` | Session creation accepts host configuration and a target authorization callback. Content serving accepts the same configuration. The SaaS host records status through its logging boundary. Standalone failures keep the upstream diagnostic envelope with request details omitted. |
| `src/lib/export.ts` | The runtime graph projection is available separately from standalone script generation. |

SaaS authorization, domain and Page persistence, the deployed loader, and the website build entries live outside this package.

## Upgrade

1. Export the next upstream commit's tracked tree to a temporary directory with `git archive`. Compare it with the previous upstream commit and with this directory. Reapply the changes above, keeping the upstream tests and license notices. Record the new commit and update the immutable runtime filename in `apps/web/src/dxp/assets.mts` if the runtime bundle changes.
2. Update the pinned workspace manifest and `bun.lock`. Run the root source and type checks, build the standalone app, and run the Page integration and Playwright tests. Check that runtime, bridge, and loader are served by the image.
3. To exercise upstream tests, use a disposable checkout of the recorded upstream commit with its original manifest and lockfile. Copy the changed source files from the workspace into that checkout and run its `pnpm run build:bridge` and `pnpm test`. Include export/runtime, serialization, picker, preview transport, and preview proxy coverage when reviewing failures.
