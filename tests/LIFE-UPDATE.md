# Lightweight daily workflows (staged, not deployed)

Based on the isolated Home and Notes branch. The live source, user data, original
design assets, Worker configuration, sync protocol, and food/grocery code were
not changed. Meal planning is intentionally paused: the Meal Plans and Groceries
markup and food.js are byte-for-byte unchanged relative to the preceding branch.

- Home is the initial screen, with one optional next-step suggestion based on
  already-rendered tasks, a ten-minute option, and an overwhelmed/brain-dump option.
- Inbox reviews one item at a time, due-dated items first. Existing filing actions
  are reused; skipping does not delete or file anything. No external email or
  WhatsApp integration and no automatic spam classification.
- Brain dump makes one existing-format Inbox note per nonempty line in a single
  save. Failed saves retain the input.
- Fitness is a flexible 2027 activity chooser with a ten-minute timer,
  optional continuation, permission to stop/rest, and an explicit Notes log.
  No fixed schedule or calorie/weight targets. The timer uses the device clock
  and updates on return; it does not promise a background alarm.
- Literary activities open writable personal note drafts for audiobook logs,
  reading and writing. Writing prompts are fixed, local suggestions.
- Greek offers everyday written standard Greek cards and the alphabet.
  Optional speech uses a device/browser Greek voice if available, not a
  verified Cypriot dialect voice or pronunciation assessment. Alphabet reference:
  https://hellenic-center.uoi.gr/wp-content/uploads/2024/02/siontis-vivlio.pdf#page=16

No model/API fees. Fitness and literary history use the existing private note
records, so the existing backup and sync format stays intact.

Verified: all twelve automated tests (`node --test tests/home-smoke.test.mjs tests/life-tools.test.mjs`),
JavaScript syntax, unique markup IDs, new element references, and exact
meal/grocery preservation. These are structural, pure-function and mock-runtime
checks. Live browser, real speech recognition/playback, layouts, and account
interactions remain unverified. Preview with synthetic data before production
deployment, with a fresh private backup first.
