# Interview Scheduler for Google Sheets

A lightweight, configurable Google Apps Script that turns a Google Sheet into an
interview-scheduling console. Tick the rows you want, click one menu item, and the
tool creates Google Calendar invitations — with optional guests and a Meet link —
then writes a per-row status back to the sheet.

> **100% AI-generated, 100% human-directed.**
> Directed and iterated by **Yordhan Fitrians Akhmad B.** based on real HR pain points,
> refined repeatedly for business fit, user experience, and workflow comfort.
> Published as a generic, reusable template — configure everything via the **⚙️ Setup** menu.

---

## What it does

- **📅 One-click invitations** — creates a Google Calendar event per selected row and emails all guests.
- **✅ Tick-to-select, with a safety net** — only rows whose *Process?* checkbox is ticked are scheduled; nothing runs across "all rows" automatically. Successful rows auto-untick and show `✅ Created (date)` in a *Status* column; failures show `❌ Error: …` and stay ticked so you can retry.
- **👥 Optional guests** — write `- optional` after an interviewer's email and they're added as an *optional* attendee. A Google Meet link is attached automatically.
- **🏷️ Editable title template** — the event title is built from a template with `{{STAGE}}`, `{{POSITION}}`, `{{NAME}}` placeholders; a matching live formula previews it in the sheet.
- **📝 Editable description template (rich text)** — bold / italic supported, rendered inside the calendar event.
- **🔗 Editable feedback-form link** — swap it any time without touching code.
- **🔍 CV auto-fill (optional)** — best-effort extraction of Candidate Name / Email / Profile URL from a linked CV/Resume file via OCR, into blank cells only.
- **🧭 Reorder-proof** — columns are located by their **header text**, not their position, so you can rearrange columns freely.

## Requirements

Two Advanced Google Services (enable in **Extensions → Apps Script → Services (+)**):

| Service | Why |
|---|---|
| **Calendar API** | Create events with optional guests and a Meet link |
| **Drive API** | CV parsing (OCR) |

## Setup

1. Open your Google Sheet → **Extensions → Apps Script**.
2. Paste `InterviewScheduler.gs` into the editor and **Save**.
3. Add the two Advanced Services listed above.
4. Reload the sheet. A **🎯 Interview Scheduler** menu appears.
5. Run **⚙️ Setup — Configure Settings** and enter:
   - **Organization name** (shown in titles & descriptions)
   - **Coordinator / HR email** (contact point in invitations)
   - **Scheduler tab name** and **Sources tab name**
   - **OCR language code** (e.g. `en`, `id`, `es`)
   These are stored privately in **Script Properties** — never written into the code.
6. Run **🔧 Install / Repair Columns** to add the management columns
   (*Calendar Title (Automated)*, *Process? ☑*, *Status*, *Event ID*), install the
   title formula, and add checkboxes.
7. Fill in your interview rows, tick **Process?**, and run
   **📅 Create Interview Invitation(s)**.

### Sheet layout

The **Scheduler** tab needs these headers somewhere in row 1 (order doesn't matter;
matching is by header text): `Interview Date`, `Interview Time`, `Duration (minutes)`,
`Interview Stage`, `Role`, `Interviewers`, `CV / Resume Link`, `Candidate Name`,
`Email`, `LinkedIn / Profile`, plus the four management columns added by Setup.

The **Sources** tab holds Drive **folder links** (e.g. a CV database folder, an
assignment folder) as plain URLs — the tool reads them from the sheet, so **no file
IDs live in the code**.

## A note on the CV parser (important)

The CV-extraction logic in this repository is **deliberately simplified / example-only**.
The author works with confidential HR data and cannot publish production specifics, so
the field-detection heuristics here use generic label patterns and standard
email / profile-URL matching as a **demonstration**. Anyone adapting this should supply
their own mapping and patterns for their real CV format and language. Always verify the
extracted values before relying on them.

## Configuration & privacy

- No secrets, file IDs, organization names, emails, or role-specific vocabulary are
  hardcoded. Everything environment-specific is entered through **⚙️ Setup** and stored
  in `PropertiesService` (Script Properties), read at runtime via a `getConfig_()` helper.
- Event times use the **spreadsheet's own timezone** (File → Settings), read from each
  cell's displayed text to avoid a well-known time-drift bug.

## License

MIT (or your preferred license — add a `LICENSE` file).

## Attribution

**100% AI-generated, 100% human-directed.** Directed and iterated by
**Yordhan Fitrians Akhmad B.** Published as a generic, reusable template.
