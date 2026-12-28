# Test Tiny without touching the live application

Only the test files and optional test workflow in this branch are new relative
to the daily-workflows branch. The app code, artwork, Worker, account services,
meal planning and grocery code are unchanged.

Run the 13 local tests using Node 22 or later:
```sh
node --test tests/home-smoke.test.mjs tests/life-tools.test.mjs tests/preview-server.test.cjs
```

Open a **sample-data test copy** on your own Mac using Node (no npm install):
```sh
node tests/preview-server.cjs
```

The test server chooses a new local port, opens the test copy on a Mac, and
listens only on 127.0.0.1. The original source and design assets come from
the clone. Only synthetic notes are seeded in its separate browser origin.
External requests and account writes are rejected; real microphone recognition
is disabled. Use sample information only. No backups from the live app should
be imported. Close the preview and press Control-C when finished.

For browser regression checks, install Playwright separately in the test clone
and use its matching Chromium or installed Chrome via CHROMIUM_PATH. The test
uses a fresh browser context, mock recognition and local-only backend; no real
personal data, credentials, microphone or deployment. The branch-specific
GitHub Actions workflow uses a standard public-repository runner and no
secrets, paid AI calls, uploads or deployment commands. Passing local tests
does not establish that the real browser tests have passed.

Before a live release: verify the browser checks and actual mobile layout,
take a fresh private backup on the user's own device, verify its integrity,
and confirm the production deployment path and rollback. Do not copy real data
into this test clone or commit it to GitHub.
