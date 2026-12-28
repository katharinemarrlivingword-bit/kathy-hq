# Assistant suggestions: isolated development batch

This includes the previously tested Home, Notes and daily-workflow changes.
The new page is a private review queue with a manual intake form.

- Pick Email, Calendar, WhatsApp or Other, enter the source/sender, a short
  title and pasted information. No account is fetched or modified.
- Simple local keyword rules suggest prompt review, Inbox, Brain Bank or
  possible ignore. They are not an AI model and are not authoritative.
- Explicit Add to Inbox and Save to Brain Bank choices release the single
  pending note to the existing lists. Skip keeps it available. Ignored
  suggestions stay recoverable in the collapsed ignored list.
- Remembering an exact individual email address (never a domain or display
  name) only changes the suggestion on future matching emails. Urgency cues
  take precedence. It never blocks an actual message or auto-dismisses one.
  Forget sender and Review again are reversible.
- Identical original source/sender/title/body entries are detected while the
  original note text remains intact. Edited notes are not fuzzy-deduplicated.

Records use the existing note data structure, are backed up and synced by
the existing serializer, and are marked filed until explicitly accepted.
The optional assistantReview metadata is stored with the original note;
existing app versions do not show pending or ignored records in the Inbox.
No production Worker, storage key, schema migration, permissions, account
connections, recipes, meals, groceries or design assets changed.

The browser test uses a local fake backend, synthetic addresses and notes.
Run `node --test tests/home-smoke.test.mjs tests/life-tools.test.mjs tests/preview-server.test.cjs tests/assistant-review.test.mjs`.
The actual assistant-to-Tiny connection, ingestion of real account data,
provider authentication and automatic AI-based analysis are not enabled.
Do not place real messages or secret credentials in the public repository.

Before production release, inspect the test version and verify a fresh
private device backup. The live app remains unchanged.
