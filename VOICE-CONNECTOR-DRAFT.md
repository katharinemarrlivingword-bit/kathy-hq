# Draft: direct Kathy HQ connector for ChatGPT

**Not deployed or connected.** All routes are disabled unless `HQ_VOICE_ENABLED=true` is set in the Worker environment. No live data, credentials, IDs or pairing codes are in this change. The existing private device-sync routes remain unchanged.

## Scope of this first implementation
- Native HQ Home and Work task records in the existing private sync space: list, add, edit, complete.
- Completion archives a task in Done, without deleting it. New tasks may have no date.
- Stable record keys and revision checking prevent editing the wrong task. Creation retries use an idempotency key.
- Tasks filed from an external system are shown as read-only; external-only tasks are not returned. This first version intentionally does not write to TickTick, calendars, notes, client records or any other HQ data.
- Browser changes that are not yet synced cannot be seen by the connector.

## Security / setup requirements (before production)
1. Use a staging Worker and a fresh, synthetic HQ sync space. Do not copy real client or personal data into staging. Review the OAuth implementation and MCP protocol compatibility; run the task tests and end-to-end Cloudflare Durable Object tests, including wrong-space tokens, missing/expired authentication, one-use codes, PKCE mismatch, refresh rotation, revocation, OAuth CSRF/redirect, stale revisions, simultaneous device writes and sync recovery.
2. Keep the existing device credentials private. Authorisation requires explicit approval in a browser linked to that HQ space. The OAuth flow pins the documented ChatGPT stable CIMD client and redirect, S256 PKCE, exact resource, scopes and token audience (the single MCP resource). The draft uses scoped, hashed opaque tokens, one-use codes, expiring rotating refresh tokens, and a paired-browser revocation page. It does not expose the general sync API to bearer tokens. Confirm support for the exact client metadata and callback mode during plugin creation; if the host requests a different callback, do not broaden the redirect allowlist.
3. Review with a security specialist or use a maintained OAuth provider before any production exposure. This implementation is an isolated prototype, not a production security certification. Add deployment rate limits and inspect unauthenticated/error responses and logs for sensitive data.
4. Only after backup and review, enable the staging flag and create a private custom MCP plugin in ChatGPT web: Plugins → plus → Add custom MCP server, HTTPS server URL ending /mcp, OAuth/CIMD (public client with S256). Admin/workspace restrictions apply. Approve access in the existing linked HQ browser. Do not publish the connection to other workspace members.
5. Verify in mobile Live Voice that the app is available and that a harmless test task can be listed, added, edited and completed. On-screen confirmation may be required. Do not say the connection works until this test passes.
6. Before enabling production, download HQ's existing backup and sync all linked devices. Deploy only the reviewed code; enable the feature flag only after testing. If necessary disable the flag immediately. Paired browsers can revoke all connector grants for their sync space at /oauth/manage; disabling the flag alone does not remove grants.

Run isolated tests with `node --test voice-task-data.test.js`. This branch does not include credentials or access to the user's account. No production settings have been changed.
