# SecureShift – progress log

Read this after CLAUDE.md when a session starts (or after a context reset).

## CURRENT STATUS 2026-12-02 (faculty changes) – read this part first

Branch `faculty-changes`. Faculty review requests, all done:

- **Login page:** the "Remember Me" checkbox is gone; "Forgot Password?" is alone on the right. `SS.store` now only keeps the
  sidebar collapsed / open.
- **Book an Appointment is saved** (it was only a popup before). Landing page form (Full Name, Work Email, Product, Preferred
  Date) is checked in the browser AND on the server, then `POST /api/appointments` (anonymous: the landing page is public)
  -> `AppointmentsController.Book` -> `AppointmentService.CreateAsync` -> new table `dev."Appointments"` + audit row
  "Appointment Booked". The success popup shows only after the server saved it; server errors show under the fields.
  Rules: all fields required; name 3-100 letters / spaces / . ' -; valid email, max 150; product one of the 3; date
  yyyy-MM-dd, not in the past, at most 12 months ahead (India time). Status New / Contacted / Closed.
- **Audit row under the Admin:** `AuditLogs.UserId` is NOT NULL (FK to Users) and a visitor has no login, so "Appointment
  Booked" is written under the first active Admin (else Super Admin), with the detail "Booked by a visitor on the public
  landing page (no login) · ...". "Appointment Updated" when the Admin changes the status.
- **Admin Appointments page** (`modernization/appointments.html`, Admin only; sidebar "Appointments" above "Profile &
  Settings"): table with search + status filter and a "Mark As" dropdown. API: `GET /api/appointments` and
  `PUT /api/appointments/{id}/status` (policy Admin; other roles 403). 21 controllers now.
- **Migration `V003__appointments.sql`** (idempotent). `01` also creates the table: a fresh `db setup` = **29 tables**
  (28 baseline + Appointments), 4 views, 46 FKs, 569 rows; `03_verify` expects these. Re-scaffolded with the scaffold
  workflow: 33 classes (29 tables + 4 views). `db migrate` now records the baseline by itself when `__SchemaMigrations` is
  missing, works after the old V002, and refuses a schema without the baseline. Next migration file: **V004**.
- **Faculty DB: ONE command, once** (agreed with the team): `run\db-migrate.bat` in the zip (= `db status` -> `db migrate`
  (type YES) -> `db status`, which must end `[OK] All 29 tables, 4 views and 46 foreign keys are present.`). Until then
  everything works except appointments (API 503 "The database is not up to date ... Run 'db migrate' once").
  This replaces "no command has to be run on the faculty DB" from the entry below; `db-migrate.bat` is back in the package.
- **Executive:** "View Breakdown (calculation snapshot)" removed from `review-plan.html` (the Architect's create-plan page
  keeps it).
- **Super Admin > Add User:** "User created successfully. Login credentials have been sent to the user's email." There is
  still no email; the temporary password stays visible in a small "Demo only: temporary password" box. Reset Password is
  unchanged (share in person).
- **Responsive clean-up** ("v8" blocks in base / layout / emdt / governance / landing CSS, shell.js, ui.js): every table in a
  bordered card that scrolls inside the card, one line per cell with "..." + tooltip, sticky headers on long tables (13+
  rows), tablet = icon sidebar, phone = menu drawer, grids stack, modals fit.
- **Tests:** xUnit `Api/ApiAppointmentsTests.cs`, `AppointmentsMigrationTests.cs`; Playwright `05-public`, `60-appointments`,
  `90-responsive` (`SHOTS=1` saves screenshots); `20-superadmin` and `50-executive` updated.
- Logins unchanged (5 roles).

## STATUS (2026-12-02) – Company Reviewer removed

- **Team decision 2026-12-02:** the Company Reviewer role is removed completely (branch `remove-company-reviewer`).
  Governance is back to exactly how it was in the console app and the original prototype: **only the Cloud Admin** works in
  Governance. Modernization is unchanged.
- Migration `V002__company_reviewer.sql` is **deleted**; the migrations folder is empty. The app runs on the baseline schema
  (28 tables, 4 views, 46 foreign keys; fresh `db setup` = 569 rows: Roles 5, Users 25, Notifications 3) that the faculty DB
  already has, so **no command has to be run on the faculty DB**. `db migrate` stays for future files; the next one is
  `V003__...` (version 2 may already be recorded on databases where the old V002 was applied - such a database still works,
  its extra columns are simply unused).
- Reports: Generate -> list -> View / Open Full Report / Print / Download (no send, no accept / reject, no report status).
  Companies: list + add company + its analysis / report history (no company logins).
- Removed: CompanyPortalService, the CompanyReviewer policy, the company-dashboard / company-reports / company-report pages,
  the console Company Reviewer menu and the Cloud Admin "company logins" / "send report" options, e2e
  `phase7-company-reviewer.sh`, the Company Reviewer xUnit tests; `db-migrate.bat` is gone from the offline package.
- Logins: the 5 roles only (see CLAUDE.md section 1).
- The full-stack section below is **history**: everything it says about the Company Reviewer, V002, the 572 rows / 49 FKs,
  report sending and the faculty-DB migration no longer applies. The `fullstack-demo` videos were recorded on 2026-11-30,
  before the removal.

## FULL-STACK RUN (started 2026-11-29) – history (Company Reviewer parts superseded on 2026-12-02)

Owner task (2026-11-29): new role Company Reviewer + easy-to-explain data flow + full-stack app (Web API + the
prototype pages on top of it), tests (API + Playwright), docs, offline package, web recording, PR merged.
Work fully alone, write every decision here.

- Branch `fullstack` from `origin/main`, worked in a separate git worktree **C:\SecureShiftWork\fullstack**
  (the OneDrive checkout stays on `demo-full-recording`, which has 3 uncommitted files from the earlier demo
  session and open PR #3 - not touched).
- Local DB: the **portable PostgreSQL 16** in C:\SecureShiftTools (port 5434, ~100 MB RAM) instead of Docker
  Desktop (Docker Desktop was not running and its VM alone needs ~2 GB of the 4 GB budget).
  Databases used by this run: `fs_ci` (seeded, read-only tests), `fs_dev` (manual / API play), test classes
  create and drop their own `ss_t_*` databases. Start: see "Environment notes" below.
  Env var for tests: `ConnectionStrings__SecureShiftDb=Host=127.0.0.1;Port=5434;Database=fs_ci;Username=postgres;Password=<C:\SecureShiftTools\postgres-password.txt>`.

### Full-stack complete (2026-11-30)

All 10 steps done: PR #4 squash-merged into `main`, demo videos in release
[`fullstack-demo`](https://github.com/Yashvardhandhondge/Minrole/releases/tag/fullstack-demo) (chapters: docs/demo/fullstack/CHAPTERS.md).
Paused once (2026-11-29 ~15:20 IST) by the owner to free memory; resumed and finished 2026-11-30.
Re-record: fresh database, then `powershell -File tests\web\record\record-all.ps1 -Database <db> -Steps start` (then `web`,
`console`, `assemble` - one step per call: `-File` passes "a,b" as ONE string). `node record/record-web-demo.js <dir> --dry`
checks all web steps in ~2 minutes without video. (2026-12-02: the Company Reviewer chapters / steps were taken out of the
recording scripts; a new recording would not have them.)

### Checklist

- [x] 1. Services moved Console -> SecureShift.Application (namespaces SecureShift.Application.Services[.Governance|.Modernization]),
        `services.AddSecureShiftApplication(configuration)`; console unchanged; 165/165 tests green locally
- [x] 2. Migration V002__company_reviewer.sql + scaffold workflow (run 46241073512) + generated classes + seed/verify/count updates (CI green)
- [x] 3. Company Reviewer logic in services (company logins, send report, decide, company-scoped reads) + console menus + tests (177 tests, e2e phase7)
- [x] 4. SecureShift.Api (21 controllers, 84+ operations, JWT, policies, ProblemDetails, Swagger, static files on :5080) + 44 API integration tests (221 tests total)
- [x] 5. Frontend: every page of every role on the API (js/api.js); new Company Reviewer pages; Cloud Admin company logins + send / re-send
- [x] 6. Playwright: 37 tests, one spec per role + the CareWell onboarding flow; CI green run 46246865592 (all .NET tests, console e2e, 37/37 web)
- [x] 7. CareWell Hospitals sample files + docs (README, DATA_FLOW, FULLSTACK_FLOW, FACULTY_QA, ONBOARD_NEW_COMPANY, RUNNING 5a-2 faculty V002)
- [x] 8. Offline package rebuilt (web/ + app/ + run-web.ps1) -> C:\Demo\pendrive\SecureShift-offline.zip (7.8 MB), tested from a fresh
        folder with its own PostgreSQL: setup, web app, console app, V001 -> V002 migration
- [x] 9. Recording (F26): FULL video 10:46 / 39.7 MB (no split needed) + one video and .srt per chapter / role, CHAPTERS.md;
        every chapter checked on a 12-frame contact sheet; release fullstack-demo
- [x] 10. PR green, squash-merged, "Full-stack complete", cleanup (PostgreSQL stopped, worktree removed, test databases dropped)

### Decisions (full-stack run)

(2026-12-02: F3-F10, the V002 / CI part of F6 and the reviewer part of F26 describe the removed Company Reviewer and are
kept only as history.)

F1. Worktree + portable PostgreSQL instead of Docker (see above).
F2. "Same folders": src/SecureShift.Application/Services/{.,Governance,Modernization}; ALL of the old Console/Services moved
    (also the db tooling: DbSettings, SqlScriptRunner, MigrationService, DatabaseInspector, SmokeService) - none of it uses Console.
    Files that use the entity `Application` put `using SecureShift.Data.Models.Generated;` INSIDE the namespace (CLAUDE.md gotcha).
F3. V002 role id is FIXED (6): the CHECK "reviewers must have a CompanyId, others must not" is written as
    (("RoleId" = 6) = ("CompanyId" IS NOT NULL)), because a CHECK cannot read dev."Roles". Ids 1-5 are the baseline roles.
    If id 6 were taken on some DB the migration fails and rolls back completely (nothing half-done).
F4. Extra report CHECKs besides the requested one: Sent/Accepted/Rejected need SentAt+SentBy; Accepted/Rejected need DecidedBy+DecidedAt.
F5. Demo data in V002: reviewer Rohan Iyer (Northwind Traders, MustChangePassword = false) AND RPT-1110 already Sent to him
    (+ 1 notification), so his first login shows a real report. Totals after V002: 572 rows (Roles 6, Users 26, Notifications 4), 49 FKs.
F6. 01 and 02 stay the baseline (version 1, = what the faculty DB has). db setup = 01 + 02 + 04 + all migrations; db seed stays 02 only.
    03 verify expects the NEWEST schema (49 FKs / 572 rows): before db migrate it says FAIL (fks=46, rows=569) - CI checks both.
    CI now follows the faculty path: psql 01 + 02 -> db baseline -> db migrate (V002) -> verify -> tests.
F7. A reviewer only sees reports with Status <> Draft (what was SENT). Draft reports, other companies and unknown ids all give
    the same "Report not found." (no hint that the id exists). The company is always read from Users.CompanyId of the logged-in user.
F8. Decision is final. "Re-send" after a rejection = a NEW report (next RPT number, latest analysis) sent at once; the rejected row
    stays Rejected as history. Send refuses when the company has no ACTIVE company login. Accept comment optional (stored NULL when empty).
F9. Notifications: on send -> every active reviewer of the company; on decision -> the Cloud Admin who sent it
    ("Northwind Traders accepted RPT-1111" / "... rejected RPT-1111: <reason>").
F11. Web API responses are small records (Contracts/*.cs). The EMDT records use the PROTOTYPE field names (ent, tech, support, age,
    loc ... and codes APP-001 / N-05 / DEP-001 as "id"), so the prototype pages + emdt-calc.js work unchanged on DB data (SS.EM adapter
    in js/api.js). Stored values (EMSI, assessments, simulations, plans) always come from the server.
F12. JWT: sub = user id, role = role code, name; 8 hours; key from Jwt:Key (env Jwt__Key / appsettings.Local.json). No key configured
    -> a random key per run (users log in again after a restart) - nothing secret in Git. Token + user in sessionStorage (tab closed =
    logged out). localStorage keeps only UI preferences (sidebar, remembered email, current enterprise).
F13. EVERY request re-reads the user (ActiveUserHandler): inactive / deleted -> 401 "Your account is no longer active...", role changed
    -> 401 "Your role was changed...", MustChangePassword -> 403 "You are using a temporary password..." except me / change-password /
    logout ([AllowTemporaryPassword]); wrong role -> 403 "You do not have access to this page.". The page turns 401 into the login page
    with that message and 403-temporary into profile.html?tab=password&forced=1.
F14. Errors: UserFacingException -> 400 (404 when the message ends with "not found."), ProblemDetails.detail = the console message,
    "errors" = one line per field (pages put each under its input). Mapped in an MVC exception filter, so business-rule refusals are
    not logged as crashes. GovernanceInputException -> 400 + "steps".
F15. Policy ModernizationRead = Admin, Architect, Executive for GET /api/enterprises (the approval pages show enterprise names).
F16. Analysis Wizard on the web: real multipart upload; step 2 = POST validateOnly=true (the 4 checks on the server), step 3 = the run;
    files are written to a temp folder with their own names (messages say "role-assignments.json record 2 ...") and deleted after.
    "Use sample" downloads GET /api/analyses/samples/<file> (Cloud Admin only, path-checked) and uploads it like a chosen file;
    a company named CareWell* gets the carewell-hospitals/ samples.
F17. Identity evidence on the web = the stored summary per action (first / last seen, events, resource group); raw events are not
    stored (decision 14) - the prototype's fake event rows are gone.
F18. Rules page: patterns are saved immediately (add / enable / disable / delete call the API); "Save Changes" saves weights + settings.
F19. Governance dashboard trend = the last 6 or 12 ANALYSES of the latest company (the prototype showed fake months).
F20. Notification preferences tab removed from profile.html (decision 25: skipped, no table). Activity tab = GET /api/auth/activity.
F21. Web login/logout audit rows say "Web session" (console: "Console session").
F23. Two helper agents converted the Super Admin/Admin and the Architect/Executive pages (+ specs 20/30/40/50) in parallel;
    reviewed, spot-checked in the browser and committed by the main session (they ran no git / dotnet).
F24. run.ps1 brings an older local database up to date (db migrate) before falling back to db setup; run-web.ps1 starts the
    published web app with Swagger on (App__Swagger=true) and opens the browser.
F25. 2026-11-29 ~15:05 IST: the system stopped 2 of my background processes (an idle test API and the packaged web-app test)
    because the laptop was low on memory; their checks had already finished. The recording (API + Chromium + ffmpeg for
    ~30 minutes) waits for the owner's OK; the PR stays open until then so any fix found while recording lands in it.
F22. CareWell Hospitals sample set (fictional): 12 identities, period 08/31/2026 - 11/28/2026, own subscription GUID, generated by
    make-samples.js with its own seed (the Northwind files stay byte-identical, CI checks that).
F26. Recording (tests/web/record): chapters 0 and 8 = VHS tapes (the connection string is set in a Hide block, the video shows
    Password=*****); chapters 1-7 = Playwright 1920x1080 video, typing 60 ms, an injected cursor (with click ripple) + caption bar;
    the captions become the .srt subtitles. A dry run (--dry) passed before recording. All on ONE fresh database in order, so the
    console chapter shows the reports the web chapters made (RPT-1111 Rejected, RPT-1112 Accepted, Anita Desai of CareWell).
    The Company Reviewer of the demo is created in the video itself (temporary password on screen, changed at first login).
F10. Cloud Admin can also reset a company login's password and activate / deactivate it (same temp-password box, no email).
    Company Reviewers are not in the Super Admin user list (that list is Modernization users only, decision 1).

## SPRINT 4 CONSOLE RUN (2026-11-22/23, finished)

- Sprint 4 was built on branch `sprint4-full` (from `main`, after PR #1) and squash-merged into `main` as PR #2.
- Owner instructions for this run: build Phases 2–6 fully, test, record videos, write docs. Don't ask questions;
  pick what is closest to the prototype + CLAUDE.md and write the choice down (section "Decisions" below).

## Status

**Sprint 4 console app complete** (2026-11-23). PR #2 squash-merged into main; branch sprint4-full deleted.

| Phase | What | Status |
|---|---|---|
| 1 | Foundation (scripts, solution, scaffold, db commands, CI) | DONE (PR #1 merged) |
| 2 | Login / logout / profile / change password, Super Admin (dashboard, users, audit logs) | DONE – CI green run 45055891860 (76 tests, e2e phase2 PASS) |
| 3 | Cloud Admin – Governance | DONE – CI green run 45057316072 (124 tests, e2e phase2+3 PASS) |
| 4 | Admin – Modernization | DONE – CI green run 45058221064 (143 tests, e2e phase2-4 PASS) |
| 5 | Architect + Executive | DONE – CI green run 45059083751 (152 tests, e2e phase2-5 + full workflow PASS) |
| 6 | Full e2e, manual run, Windows rehearsal, videos, docs | DONE |

## Phase 6 checklist

- [x] Full-workflow e2e (tests/e2e/phase6-full-workflow.sh + FullWorkflowTests) - CI green
- [x] Manual run on Docker Postgres: db setup / status / smoke, every menu of every role, live psql change (bugs 1-4 below fixed)
- [x] Windows rehearsal from a fresh clone (no Docker): setup-postgres-portable.ps1 -> run.ps1 -SetupOnly -> app (bug 5 fixed)
- [x] Docs: TCS_LAPTOP_SETUP.md, USER_GUIDE.md, DEMO_SCRIPT.md, RUNNING.md, README.md, CLAUDE.md
- [x] Videos 00-06 recorded with VHS (Windows PowerShell) and checked frame by frame: docs/demo/ + release sprint4-demo
- [x] Final CI green, PR description, cleanup (docker compose down -v, portable PostgreSQL stopped, no temporary images were pulled)

## Environment notes (this laptop)

- RAM: keep everything < 4 GB (another agent shares the laptop). `dotnet build -m:1`, `DOTNET_gcServer=0`.
- Docker Desktop is running (the owner switched it on). Local dev DB: `docker compose -f docker-compose.dev.yml up -d`
  (container secureshift-pg, 512 MB limit, port 5433, use Host=127.0.0.1). Databases: `secureshift` (manual play),
  `secureshift_ci` (pristine seed for the read-only tests). Portable PostgreSQL zip is in C:\SecureShiftTools (for the rehearsal).
- Tools allowed without asking: VHS, ttyd, ffmpeg, portable PostgreSQL 16 → all in `C:\SecureShiftTools\`.

## Decisions (prototype vs DB, and other choices)

See the list at the end of this file; it is copied into the final report.

1. Super Admin user management shows the **Modernization** users only (the 4 roles in the prototype's
   `ROLES` list). The Cloud Admin account is not listed there, so the dashboard numbers match the prototype
   (24 users, 20 active, 4 inactive).
2. A Super Admin can never be deactivated or have the role changed (prototype rule). This also covers
   "cannot deactivate yourself" and "keep at least one active Super Admin".
3. No lockout (the prototype has none).
4. Login also writes "Login Failed" (known email, wrong password) and "Login Blocked" (inactive) audit rows;
   the message on screen stays the generic "Invalid email or password." for unknown email and wrong password.
5. Times are stored in UTC and shown in the local time of the machine (seed times therefore show +5:30 in India).
6. Testing: tests that write data get their own fresh database (CREATE DATABASE + db setup); the shared seeded
   database stays untouched for the read-only checks (569 rows).
7. Docker Desktop on Windows: use Host=127.0.0.1, not localhost (localhost goes to IPv6 ::1 and times out).
8. Governance scoring: the prototype has no formula (it only shows 3 signals with weights 50/30/20). SecureShift:
   ratio = Math.round((1-used/granted)*100); high-risk = min(100, 10 x unused high-risk actions);
   scope = Subscription/MG 100, RG 40, Resource 10; score = Math.round(weighted sum / 100). Gives 91 for svc-webapp-deploy.
9. Findings: only the 4 DB categories (Delete, Network, Key Vault, Role Assignment); severity HIGH for Subscription /
   Management Group scope or Role Assignment, MEDIUM for Resource Group, LOW for Resource.
10. Generated roles only for identities that used something but not everything; actions used fewer than RareThreshold
    times are "rare" (note "used once, 85 days ago" counted from the period end) and are not in the role JSON.
11. Analysis code = "AN-<year>-" + (1111 + number of analyses) like analysis.js (next free number if taken);
    report code = RPT-(highest number + 1) like reports.js.
12. Rule Settings are saved as a NEW active row (old row IsActive = false) so the history is kept.
13. Analysis Wizard: the "Last N days" presets end yesterday (prototype); the sample files cover 08/12/2026-11/09/2026,
    so demos use "Custom range". Companies without an analysis show "Not analysed" / PENDING (no invented numbers).
14. Identity evidence rows (SS.GOV.evidence) are fake in the prototype and not stored in the DB: not shown.
15. Classification limits follow the DB where it is stricter: Total applications 1-10,000 (prototype 1-100,000).
    Cloud types are the prototype's 4; "Multi-Cloud" is stored as "Multi Cloud" (DB spelling); On-Premise scores 0.
16. Applications: age 0-50 (DB; prototype 0-60); status Active / Legacy (prototype list); description of a link max 200 (DB; prototype 500).
17. An application with assessments or simulations cannot be deleted (the DB keeps the history; the prototype deletes it).
18. Simulation uses the TD, GR AND DI of the latest assessment (the DB stores DI with the assessment); the prototype
    recalculates DI at simulation time. Same numbers unless the dependencies changed after the assessment (re-assess).
    Raw dependency points of a stored simulation are not stored, so the plan snapshot shows DI only.
19. Plan decisions lock the row (SELECT ... FOR UPDATE): two Executives cannot decide the same plan.
20. An approval without a comment stores "Approved." (review-plan.js does the same).

Owner decisions after the final report (2026-11-23):

21. Super Admin dashboard "Recent activity" hides the sign-in rows (Logged In, Logged Out, Login Failed,
    Login Blocked); the Audit Logs page still shows them.
22. Governance scoring formula kept; explained with a worked example in USER_GUIDE.md ("team to confirm").
23. Time zone: App:TimeZone = Asia/Kolkata (fallback "India Standard Time", then UTC). All times on screen and
    every date-only column (Submitted On, decision dates, report dates, "today") use the India date - at 01:00 IST
    it is already the next day (replaces decision 5).
24. Videos are only in the GitHub release sprint4-demo (docs/demo keeps the .tape files; *.mp4 / *.gif are ignored).
25. Notification preferences (profile tab of the prototype): SKIPPED by the owner - no table, no menu.
26. Offline package SecureShift-offline.zip (scripts/windows/make-offline-package.ps1): published app + scripts +
    database scripts + samples + docs; run.ps1 / setup-postgres-portable.ps1 work from it with no Git, no build and
    no internet when the PostgreSQL zip is next to run.ps1 (or in C:\SecureShiftTools).

27. The COMPLETE walkthrough video (docs/demo/full, release demo-full): every menu option of every role (287 options
    and error cases, docs/demo/full/COVERAGE.md), 29 clips recorded in order on one database, starting from the
    offline package. The clips are data (docs/demo/full/clips.js); a dry run types the same keys into the real app
    first and checks every expected text; scripts/windows/record-full-demo.ps1 records everything with one command.
28. The console wraps long lines and fits wide tables to the terminal width (text cells end with "..."), so nothing
    is cut off or wrapped mid-table on a ~120-column window. Piped output (e2e tests) is never wrapped.

## Bugs found in the manual run / rehearsal (all fixed, with a test)

1. Windows PowerShell 5.1 pipes input as UTF-8 WITH a byte-order mark: the first typed line ("1") was not recognised.
   Fix: input is read as UTF-8 and the BOM is stripped (SystemConsoleIO.StripBom, ConsoleIoTests).
2. Super Admin > Edit user: the role question was inside roles.First(...), so it was asked again for every role
   and pressing Enter could change the role (Executive -> Admin). Fix: ask once (ManualRunRegressionTests).
3. Same bug in the Analysis Wizard company question (company 2+ was asked twice). Fixed the same way.
4. A wrong number in a choice list said "Target is required"; now "Type a number from 1 to N" (the
   "required" text is only for an empty answer).
5. setup-postgres-portable.ps1 hung after "server started": the server kept the script's output pipe open.
   Fix: pg_ctl is started in its own hidden window (Start-Process + WaitForExit).
6. Docker Desktop: Host=localhost timed out (IPv6 ::1). Fix: docs and scripts use 127.0.0.1.
7. (videos) The live psql change failed: Windows PowerShell 5.1 drops embedded " quotes from native arguments.
   Fix: the SQL goes through a file (psql -f) in the tape and in DEMO_SCRIPT.md.
8. (videos) Expand-Archive drew a progress bar over the window (and is slow). Fix: System.IO.Compression.ZipFile.
9. Cosmetic: decision-history comment column wrapped; plan screens got a "Phases:" heading.
10. (full walkthrough) On a 131-column terminal long lines and wide tables wrapped in the middle of a row.
    Fix: ConsoleUi wraps text at spaces and narrows the widest text columns (ConsoleWidthTests).
11. (full walkthrough) A message with one error per line (password change with 3 field errors) was wrapped as one
    long line ("... number and" / "special character"). Fix: every line is wrapped on its own (ConsoleWidthTests).
12. (full walkthrough) A Super Admin trying to deactivate their own account got "a Super Admin cannot be deactivated";
    now the clearer "You cannot deactivate your own account" comes first (same order as the service).
13. (full walkthrough) The Architect's application list did not show the active search / assessment filter
    (the Admin's list did). It now shows "Search: ... · Assessment: ...".

## Known bugs

(none open)
