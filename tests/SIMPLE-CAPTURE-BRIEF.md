# Tiny: one note, one clear destination

Kathy's requested changes, 29 December 2026. Build and test in an isolated branch. Preserve approved art, existing data, record identities, links, backups and sync. No live deployment until reviewed. No paid AI. Meal-plan development remains paused; the new dedicated Grocery and Recipe filing operations below are explicitly approved narrow exceptions.

## Calendar and tasks
- Google Calendar is the sole appointment source; show calendar appointments, not a competing Tiny appointment store. Any appointment creation must go through Google Calendar.
- Create new tasks through the Note capture entry point, rather than multiple separate creation forms. Preserve previously saved and imported tasks; never delete or silently recategorise them.
- Personal (formerly Home) and Work each have their own dated tasks and Undated tasks tab. A task with no chosen date remains undated. Existing date and completion workflows remain functional.
- Rename visible Home labels to Personal throughout Tiny. Preserve internal IDs, keys, data and literal names of connected Google Calendars/TickTick lists.

## One note composer
- One obvious New note action. Open a large, immediately focused freestyle writing area by default. A simple bullet-list toggle; support typed and existing one-tap text-only voice transcription without requiring audio storage. Keep typing and legacy checklist content intact.
- Display exactly the nine primary filing choices after the writing space: Work Task; Personal Task (renamed Home Task); Brain Bank; Reference; Client Note; Groceries; My Writing; Contractor Note; Recipe. An unfiled draft must be recoverable, even if Kathy leaves before choosing. Do not discard legacy categories, original notes, genuine linked records or history.
- Work Task and Personal Task: directly visible optional date field in the composer (no hidden dialog/menu); offer simple date entry and save the full note as the task, routing by selected area and optional date. Repeated filing or editing updates the original task, not duplicates. No date is required.
- Brain Bank: no date; save in Personal > Brain Bank. Freeform thoughts.
- Reference: one filing choice, select Personal or Work inline; store in the matching reference view, including legacy personal/work references.
- Client Note: dropdown of every client, attach the original note to the selected account. Contractor Note: equivalent dropdown of every contractor, attach to the existing account. Avoid copies; missing record must be resolved before filing.
- Groceries: add items to the main groceries list. Combine equivalent items with compatible quantities/units (e.g. 2 onions + Onion becomes 3 onions); preserve unrelated items and incompatible units, avoid guessing unclear quantities or destructive overwrites. Idempotent retry and correct editing/quantity delta. Respect the existing shopping source, sync, user-owned lists and meal-plan pause.
- My Writing: automatically date at capture, use up to the first seven words of the first nonblank line as title, preserve full text; typed writing, not audio recording.
- Recipe: same composer exposes ingredient list and freeform instructions; save to an existing/dedicated Recipes area with editable ingredients and full instructions. Do not generate meals or change meal plans.
- File immediately on choosing a valid destination and required details. If required information is missing or saving fails, retain draft and clearly say what is needed. No silent or partial success. Tapping saved content opens it for editing immediately (no Edit button); Save only appears when changed. Distinguish original creation and subsequent updates. Preserve notes and task attachments when editing/filing. Remove redundant creation and filing UI only after all paths have been safely replaced, including Thought, voice, inbox review, LifeFlow, and account links. Previously saved records remain accessible and editable.
- Preserve the existing optional Focus/Rescue brain dump and one-item triage; do not make this a second conflicting note-entry system.

## CRM accounts
- Clients, properties, contractors: correct the randomly generated long public account numbers. Existing legitimate sequential numbers are authoritative, including their actual prefixes/zero padding. Inspect real existing patterns before any repair; do not invent numbers or silently re-key records. New public numbers follow the existing sequence. Account identity keys and client/property/contractor relationships, linked notes, task history and backups must stay intact. Avoid collisions across devices; ambiguous patterns or concurrent allocations require safe resolution, not overwrites.
- For all three record types, the add form and existing-account edit form use the full union of fields with at least one nonempty value in that record group (including false/zero values). Existing accounts expose missing fields as empty. Omit fields with no populated value anywhere in that group, except the essential identity/name/link controls needed to create a record. Keep ID controls managed/read-only; preserve value types, and all untouched/hidden fields. Existing relation selectors remain functional.
- Repair previously generated long public numbers only after validating a reversible mapping with synthetic data, then reviewing the actual format. Don't move personal CRM records into development fixtures or a public repository.

## Date presentation
- Clear, horizontal, single-line dates on all applicable task, note, diary and record views. Responsive layouts must allow room for the date instead of wrapping characters or causing page overflow.
- Keep existing visual identity, context tabs, agenda, LifeFlow, maintenance footer on Personal only.

## Staging order
1. Visible Personal rename, separate dated/undated task tabs, improved date layout, preserved original task data.
2. Single composer and routing to all nine choices, autosave with a safe draft, existing-note editing, new-task entry paths; test failure and duplicate prevention.
3. CRM field union/edit/create and sequential-number repair with verified links and concurrency safeguards.
4. Quantity-aware grocery filing and recipe capture, without resuming meal planning.
5. Full isolated regression and device/account verification before release.
