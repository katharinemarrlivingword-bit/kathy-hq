# Tiny: isolated AI connection test

Status: local proof of concept only. No production deployment, real-record access,
app configuration changes, live assistant connections, or paid AI calls.
The existing Tiny app stores data locally and synchronises paired devices via
`worker.js`, `sync-worker.js`, and `public/sync-data.js`. Do not reuse the
device cookie or expose the whole private sync state to an AI client.

## Run the verified local tests

From the repository root, using Node.js 24:

```sh
node --test connection-test/prototype.test.mjs
```

No install, external API, network service or credentials are required.
The harness starts and stops an ephemeral loopback-only HTTP listener. It generates
two distinct random test credentials in memory, simulating separate assistant
identities. The server implements only a narrow subset of MCP JSON-RPC for this
test; its protocol shape has not been validated against an external MCP SDK.
It accepts only fixed synthetic tasks and inbox samples. Authentication,
identity attribution, duplicate handling, concurrent submissions, input bounds,
and round-trip compatibility with Tiny's actual sync serializer are tested.
The in-memory inbox is intentionally discarded when the test ends.

## Next milestone: remote authenticated dummy-only connection

1. Confirm authorised Cloudflare deployment access and the available free-tier
   capacity, without upgrading the plan. Use a separate test Worker and separate
   test storage, not the live Tiny origin, production routing or private sync.
2. Use Cloudflare's documented remote MCP pattern and a supported OAuth 2.1
   provider. Configure owner-only authorisation, PKCE S256, protected-resource
   metadata, issuer discovery, resource/audience binding, token expiry and
   revocation. Keep credentials in server-side secret storage, never in Git,
   client JS, a query parameter or chat.
3. Replace the loopback transport with an official MCP SDK; reuse the narrow
   fixture contract, not the local test's raw bearer credential scheme. Add
   persistent atomic uniqueness (including concurrent submissions), bounds,
   a request-rate limit and audit records. Verify that arbitrary text, real IDs,
   unknown tools and unauthorised access fail closed.
4. Register the authenticated test server as a custom ChatGPT connection and
   verify discovery, read, and write using the actual ChatGPT client. Test
   whether the dot can access that same connection separately. Do not claim
   separate identity attribution unless the client provides independently
   verified identity or separate authorisations; a caller-supplied label is
   not proof of identity.
5. Verify restricted scopes, denial, replay/deduplication, revocation and no
   production access. Only then consider explicitly scoped live-data read
   and pending-inbox insertion, with a paired-space authorisation design,
   version/conflict handling and approval for significant actions.

No deployment or real data hookup until these gates pass. No secrets or personal
records in this public repository. Keep the existing app design and data intact.

Official reference:
- https://developers.openai.com/plugins/build/auth
- https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/
