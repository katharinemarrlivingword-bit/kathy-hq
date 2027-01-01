# Tiny's isolated AI connection test

This is **not** the live Tiny app. The test contains exactly two fictional tasks and two fixed fictional inbox suggestions. It has no binding to real Tiny storage, clients, appointments, notes, artwork, or messages. It does not call any paid AI model. The live Worker and its deployment workflow must remain unchanged.

## Local verification

Use Node 22+ and run `npm ci` and `npm test` in this directory. The unit tests check the permission gates; the local Workers integration tests run the pinned OAuth provider and MCP SDK, with simulated ChatGPT metadata and simulated GitHub sign-in. No actual accounts, AI calls or production data are involved. The actual ChatGPT and GitHub sign-in flow still needs a separate hosted test.

## Before any hosted test

Only proceed when the owner authorises a hosted sample connection, confirms the existing Cloudflare plan and its allowances, and verifies a separate Worker with the exact name `tiny-ai-connection-test`. Do not upgrade a plan or spend money. Do not change the existing `kathy-hq` Worker or its bindings.

1. Create a dedicated GitHub OAuth app for test identity only, with homepage `https://tiny-ai-connection-test.katharinemarrlivingword.workers.dev` and callback `https://tiny-ai-connection-test.katharinemarrlivingword.workers.dev/github/callback`. The upstream request must have no repository, email or organisation scopes. Use the owner's verified numeric GitHub account ID for the allowlist.
2. Create a **new empty KV namespace** for test OAuth state. Copy `wrangler.example.jsonc` to a local `wrangler.jsonc` and insert only that new namespace ID. Check that the name and bindings are separate from any production resource. Never commit local configuration or secrets. The SQLite Durable Object is also separate.
3. Dry-run the deployment in this directory, inspect the name and bindings. A real test deployment is disabled without all required Worker secrets. Configure `GITHUB_OWNER_ID`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and a strong random `AUTH_EPOCH` privately using Cloudflare's secret store. Do not paste them into chat, source control, URLs or logs. Enable only when ready for the controlled test with secret `TINY_TEST_ENABLED=true`.
4. In the authorised workspace's custom ChatGPT connection setup, choose OAuth for the exact MCP URL `https://tiny-ai-connection-test.katharinemarrlivingword.workers.dev/mcp`. This prototype targets ChatGPT's CIMD client metadata and redirect paths; actual workspace support and compatibility must be verified. Use the real owner's GitHub sign-in, not a shared account or static token. Read-only access is the default; only explicitly selecting the write permission allows adding fictional suggestions.
5. Verify that the real connection discovers the narrow tools, reads the sample tasks, and appends a fixed suggestion only with consent. Try duplicate submissions and deny/revoke access. Verify the second actual assistant connection independently; the sample labels identify authenticated access, not distinct confirmed assistant identities. No genuine Tiny data until this review is passed and a separate scoped integration is tested.

## Pause or reset

Set `TINY_TEST_ENABLED=false` to disable the sample service. Rotate `AUTH_EPOCH` to invalidate prior grants and tokens before enabling it again. The sample database contains no personal content. OAuth grants and secrets remain private. Remove test resources when no longer required, verifying their names first. Do not destroy or restore production Tiny data as part of this test.
