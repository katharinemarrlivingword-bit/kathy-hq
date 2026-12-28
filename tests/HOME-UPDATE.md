# Home and Notes cleanup (isolated branch)

This branch is based on the unchanged live source. No app records, credentials,
design assets, Worker configuration, sync protocol, or paid AI services were
changed. The previous pin property remains in saved note records for compatibility;
there is no pin button, pinned section, label, or pin-based sorting.

Home: smaller shortcuts immediately after the greeting; the prior redundant
weekly displays are no longer navigable; backup/restore and sync are reached
from the compact Home footer; calendar management is physically in that footer.
The ordinary calendar viewing screen and the private sync/restore internals remain.

Notes: a dedicated Home shortcut opens text notes. Newly created personal notes
use a prefixed record ID with the existing note structure and sync machinery.
Existing Inbox and Brain Bank notes stay in their original lists. Voice notes
request browser speech recognition only after a deliberate button press, save
final text through the existing note saver, and stop on leaving the view.
Browser speech services may process audio online, and not all devices support
this interface. Tiny does not store audio. Keyboard dictation/typing remains
available when the browser service is unavailable.

Verified locally:
- JS syntax checks for the five changed external scripts and inline scripts.
- HTML structure, unique IDs, removal of obsolete ID references.
- Six automated tests (layout structure, navigation/access points, old pin
  preservation, sync round-trip, injected speech session, cancellation/fallback):
  `node --test tests/home-smoke.test.mjs`

Not verified: real browser layout/interactions, actual microphone recognition on
MacBook or iPhone, connected-calendar and sync behaviours against real accounts.
The local Chromium executable was missing, so the end-to-end harness could not
start. The branch is not approved for production deployment until that check is
completed (with a new verified private backup first).

Optional local browser check, using a local installation of Playwright and its
Chromium browser: `node tests/home-browser-check.cjs`. Set `CHROMIUM_PATH` to an
existing Chromium executable if needed. The test serves localhost only, uses
synthetic records, mocks speech recognition and account endpoints, blocks
external requests, and writes a local screenshot. It does not need a real
account, microphone, production URL or production data.
