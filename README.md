# Resero Site

Defect registers and facility management for Resero projects. Each project has:
- **Dashboard**: open defects, maintenance due, warranties expiring, BWoF countdown, Form 12A status, documents outstanding, key dates.
- **Defects**: floor plans with pins, room boundaries that recognise the room you tap,
dictation with a Gemini helper, photos with markup, and branded exports (PDF schedule, Excel, Procore CSV, zip).
- **Assets & warranties**: element-by-element register with warranty periods (expiry calculated from practical completion), document status and linked documents.
- **Maintenance**: planned and compliance tasks with frequencies, "mark done" with notes and attached reports, next due dates, Outlook calendar (.ics).
- **Compliance**: specified systems from the compliance schedule, inspection tasks, Form 12A record for each year, BWoF due date.
- **Documents**: upload files or a whole handover pack folder (filed by building system and type from the folder names), or add SharePoint links.
- **Handover pack** (Dashboard): a Facility Management Manual and a Home User Guide for residents, both branded for the client and Resero, plus a zip with every document filed by system and linked from the manuals.
- **Contract** (project admins only): the contract administrator's control layer. Notices of delay and extension of time claims with the contract's Working Day clocks (notice period, Instruction after agreement, Independent Certifier Decision), information owed to the contractor by who holds it (from Procore RFI and Correspondence CSV exports), client decisions tracked from "awaiting decision" to "confirmed on site", actions reviewed meeting by meeting, and one run sheet for each of the PCG, client weekly and design and contractor meetings with a link to the recording. Also a delay event log that shows concurrent delay on each claim, programme tracking (Microsoft Project exports compared with the baseline), weather against the programme allowance, variation price requests, a contract obligations register with monthly checks, document and email intake with approval of each proposed entry, letters from the register and an evidence pack for each claim. Outputs: weekly client update, chase list by consultant, PCG report section. Grouped as This week, Time, Information and variations, Decisions and actions, and Contract. Meetings take a dropped summary file (TicNote Word, PDF or text): the AI helper, or Claude through the hand-over, proposes action updates, new actions, decisions, decision updates and a list of points to check, and each meeting and the Actions tab give an action schedule by owner (text and Excel). Site walk (Time, Programme, or the button on This week) is a phone screen for assessing each activity on today's line (0, 25, 50, 75, Done, with a note) against the latest programme; cards sit under the programme's own headings and show each activity's predecessors, successors, float and a straight-line estimate of the effect of what you assess (from the links and total slack in the Microsoft Project XML); it saves one `walk` item per programme and day and writes a summary of what is late, behind or over-reported. Programmes load from Microsoft Project XML (File, Save As, XML), Excel or CSV. Forwarded emails (to the helper's Gmail with +tag, or [tag] in the subject) are listed in Intake through helper version 4 (admin key needed; read-only Gmail access). Kept in the `contract` collection, which the rules open to admins only. Working Day arithmetic is in `js/workdays.js` (tests: `node test/workdays.test.mjs`).
- **FM register (Excel)**: key dates, assets and warranties, maintenance schedule, compliance schedule, document index and open defects in one workbook for the client.

**App:** https://tony-aria-reyna.github.io/defect-tool/
**New version:** https://tony-aria-reyna.github.io/defect-tool/next.html (same sign-in, same records; `index.html?classic` always opens the current one)
**Try it without signing in:** https://tony-aria-reyna.github.io/defect-tool/?demo (data stays in that browser only)

## How it works
- Static web app on GitHub Pages; no build step. Install on a phone with "Add to Home Screen".
- Sign-in, data and files are in Firebase project `resero-site-tools` (Sydney): Authentication (Google and email link),
  Firestore (projects, plans, room boundaries, defects) and Storage (plan images and photos).
- Firestore keeps an offline copy, so the register works with no signal. Photos taken offline wait on the device and upload when back online.
- Libraries are kept in `/lib` (Firebase 12.6.0, pdf.js, pdf-lib, JSZip, SheetJS), so nothing loads from other sites.

## The new version (`next.html`, `next/`)
- A second front end on the same modules and the same Firebase project. `next/boot.js` brings in the pop-ups and tool screens from `index.html`, so both versions share one copy of everything in `js/`.
- The current app calls `S.hook` at a few points (opening a project, drawing the list, opening an item). `index.html` leaves the hooks empty and behaves as before; `next/shell.js` fills them in.
- Every change to a defect from the new screens goes through `next/moves.js` and is written exactly as the current app writes it.
- `js/which.js` sends a device that has switched (`localStorage rs-app = next`) from `index.html` to `next.html`, keeping the link. "Use the current version" under More tools switches back.
- Money page: one record per project, `contract/_money` (project admins only), brought in from a file with `"schema": "resero-money/1"`. Never commit such a file here: this repository is public. Pairs in the file are stored as `{ k, v }`, because Firestore does not hold a list inside a list. The practice store refuses what Firestore refuses (`fits` in `js/store.js`), so such a fault shows in practice first.

## Roles (per project)
| Role | Can do |
|---|---|
| Admin | Project settings, plans, room boundaries, users, everything below |
| Editor | Raise, edit and close defects, import registers, export |
| Contractor | View, add photos and comments, set In progress / Ready for review |
| Viewer | View and export |

System administrators (listed in Firestore `system/admins`) can create projects and see every project.

## One-off Firebase setup
1. **Authentication**: enable Google, and Email/Password with "Email link (passwordless sign-in)". Under Settings > Authorised domains add `tony-aria-reyna.github.io`.
2. **Firestore**: create the database in `australia-southeast1`, production mode. Rules: paste `firestore.rules` and Publish.
3. **Blaze plan** with a budget alert, then **Storage** in `australia-southeast1`. Rules: paste `storage.rules` and Publish.
4. **System administrator**: sign in to the app once, copy your user ID from the projects page, then in Firestore create
   collection `system`, document `admins`, field `uids` (array) containing that ID. Reload the app.
5. **Gemini helper** (optional but recommended): see `helper/Code.gs`, then enter its address and key in the app under ☰ > Gemini.
6. **Storage CORS** (so photos and plans can go into PDF exports and be marked up): in the Google Cloud console open Cloud Shell and run
   ```
   echo '[{"origin":["https://tony-aria-reyna.github.io"],"method":["GET"],"maxAgeSeconds":3600}]' > cors.json
   gcloud storage buckets update gs://resero-site-tools.firebasestorage.app --cors-file=cors.json
   ```

## Starting a project
☰ > New project (system admin) > fill in details and client logo > upload plan PDFs > set block and level for each plan >
☰ > Room boundaries (draw unit outlines and rooms, then "Duplicate unit with its rooms") > ☰ > Users and access (invite people) >
☰ > Import register (Excel/CSV, or a v1 backup file).

## Files
- `index.html`, `css/app.css`: layout
- `js/app.js`: screens, register, defect editor, exports menu
- `js/admin.js`: project settings, users, plans, room boundaries, import, Gemini settings
- `js/planview.js`: plan viewer (pan, zoom, pins, boundary drawing)
- `js/store.js`: data layer (Firebase, and the local demo store)
- `js/exports.js`: PDF / Excel / CSV / zip
- `js/ai.js`, `js/photos.js`, `js/util.js`, `js/state.js`, `js/config.js`
- `firestore.rules`, `storage.rules`: security rules (paste into the Firebase console)
- `helper/Code.gs`: Google Apps Script Gemini helper

Prepared by Resero Property.
