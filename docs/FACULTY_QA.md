# Faculty review - 29 likely questions, short answers

Each answer points to the file or table that proves it.

### The data

**1. What is SecureShift in one sentence?**
A platform with two products: **Cloud Governance** finds Azure identities that have more permissions than they use and
proposes least-privilege roles; **Application Modernization (EMDT)** plans and approves the modernization of a company's
applications.

**2. Whose data does Cloud Governance analyse?**
The data of our **customer companies**: their Azure role assignments, their activity log and their role definitions.
Every customer is a row in `dev."Companies"`. Northwind Traders, Contoso Retail, CareWell Hospitals ... are **fictional**
sample companies. See [DATA_FLOW.md](DATA_FLOW.md#1-whose-data-is-it).

**3. Where do the 3 JSON files come from?**
The customer's Azure admin runs three Azure CLI commands in **their** tenant and sends us the output:
`az role assignment list --all --include-inherited --output json`, `az monitor activity-log list --offset 90d --output json`,
`az role definition list --output json`. Our samples in `backend/samples/governance/` have exactly that format.

**4. Does SecureShift log in to the customer's Azure?**
No. It never stores an Azure password or key and never calls Azure. The analysis runs on the 3 files only ("offline analysis").

**5. Which fields of the files do you use, and where do they go?**
Who (`principalName`, `principalType`, `displayName`), which role and where (`roleDefinitionId`, `scope`), what was done
(`caller`, `operationName`, `eventTimestamp`, `status`), and what each role allows (`permissions.actions`). They end up in
`Identities`, `IdentityScores`, `PermissionUsage`, `Findings`, `GeneratedRoles`. Table: [DATA_FLOW.md section 2](DATA_FLOW.md#which-fields-we-read-and-where-they-end-up).

**6. What happens if a NEW company, for example a hospital, wants SecureShift?**
Cloud Admin adds the company, uploads the 3 files the company sent (Analysis Wizard), checks the identities, findings and
generated roles, generates the report and prints or downloads it for the company. Step by step (web and console):
[demo/ONBOARD_NEW_COMPANY.md](demo/ONBOARD_NEW_COMPANY.md); it is also a Playwright test (`tests/web/specs/15-onboard-carewell.spec.js`).

### Users and roles

**7. How do users get into the system?**
The seed creates the first Super Admin and the Cloud Admin. The **Super Admin** creates SecureShift staff (Admin, Architect,
Executive). No self sign-up. There are 5 roles; the customer companies have no login.

**8. How does a new user get a password? Is email used?**
No email at all. The server makes a temporary password `Temp@NNNNx`, shows it **once** to the creator, who gives it to the
person; at the first login the person must change it (`MustChangePassword`). The server refuses every other request until then.
(The web Add User popup says "Login credentials have been sent to the user's email", as the faculty asked, but nothing is
sent: the password stays visible under it in a small "Demo only: temporary password" box.)

**9. Who works in Cloud Governance? Does the customer company log in?**
Only the **Cloud Admin** - exactly like the console app and the original prototype. The customer company has no login: it
sends its 3 files, and the Cloud Admin gives it the finished report (printed or downloaded).

**10. How do you make sure only the Cloud Admin can use Governance?**
Every Governance controller has `[Authorize(Policy = Policies.CloudAdmin)]` (`backend/src/SecureShift.Api/Security/Security.cs`), and
on every request the server reads the user again from the database (still Active, still Cloud Admin). Any other role gets
`403` "You do not have access to this page."; the console shows each user only the menu of their own role. Tests try it:
`backend/tests/SecureShift.Tests/Api/*`.

**11. What happens when the Cloud Admin generates a report?**
Page `governance/reports.html` -> `POST /api/reports` `{companyId}` -> `ReportsController.Generate` ->
`GovernanceService.GenerateReportAsync`: it takes the company's **latest** analysis, gives the next code (`RPT-1111` ...)
and does `INSERT dev."Reports"` + `INSERT dev."AuditLogs"` ("Report Generated") in **one transaction**. The report can then be
viewed (top 3 identities to fix first + HIGH / MEDIUM / LOW counts), opened in full, printed or downloaded as HTML.
Every step with the real HTTP and SQL: [FULLSTACK_FLOW.md](FULLSTACK_FLOW.md).

**12. Can an Executive's decision be changed? What if two Executives click at the same time?**
No - it is final. The service locks the plan row with `SELECT ... FOR UPDATE` inside the transaction, so the second click
waits, then sees "... was already approved / rejected" (`Two_executives_cannot_both_decide_the_same_plan` in
`backend/tests/SecureShift.Tests/Phase5/PlanningDbTests.cs`). A reject needs a reason of at least 5 characters.

### Logic

**13. How is the over-privilege score calculated?**
`score = round((50 x unused% + 30 x high-risk + 20 x scope) / 100)`, weights from Rule Settings. Unused% = `1 - used/granted`;
high-risk = 10 points per unused granted action matching an enabled pattern (`*/delete`, ...), max 100; scope =
subscription 100, resource group 40, resource 10. Example: svc-webapp-deploy = **91** (HIGH).
Code: `Services/Governance/GovernanceScoring.cs`.

**14. What are findings and generated roles?**
A **finding** is a dangerous permission (delete, network, Key Vault, role assignment) that was granted but never used.
A **generated role** is an Azure custom role with only the actions the identity really used (rarely used ones are flagged),
ready for `az role definition create`.

**15. How do the Modernization formulas work?**
EMSI (12 weighted parameters -> category and price), Technical Debt, Governance Risk, Dependency Impact, simulation (risk,
effort, cost), plan phases 15/20/45/rest %. They are a line-by-line port of the prototype's `prototype/js/data/emdt-calc.js` to C#
(`Services/Modernization/EmdtCalc.cs`), and tests compare the C# results with the prototype JavaScript's own numbers.

### Architecture

**16. What are the layers?**
Page (`frontend/`, http://localhost:5500) -> `js/api.js` (`fetch(API_BASE + "/api/...")`) -> controller (`SecureShift.Api`,
http://localhost:5080) -> service (`SecureShift.Application`) -> EF Core (`SecureShift.Data`) -> PostgreSQL. The console
calls the same services. Diagram: [FULLSTACK_FLOW.md](FULLSTACK_FLOW.md).

**17. Why a separate Application project?**
So the web API and the console share **one** copy of every rule. A controller or a menu only reads input and shows output;
`services.AddSecureShiftApplication()` registers everything for both.

**18. How does login work in the web app?**
`POST /api/auth/login` checks the password hash and returns a **JWT** (signed, 8 hours, contains user id and role). The page
keeps it in sessionStorage and sends it as `Authorization: Bearer ...`. On **every** request the server reads the user again
from the database: deactivated or re-roled users are logged out at once (401).

**19. How are passwords stored?**
ASP.NET Core Identity V3 hashes (PBKDF2-HMACSHA512, 100,000 iterations, random salt). Old uppercase SHA-256 hashes are still
accepted once and upgraded to V3 at that login. Plain passwords are never stored or logged.

**20. Why Database-First EF Core, and how do you change the schema?**
The faculty database already existed, so the C# classes are **scaffolded** from it and never edited by hand. A change is a
numbered SQL file in `backend/database/postgres/migrations/` applied by `db migrate` in one transaction and recorded in
`dev."__SchemaMigrations"`; then the scaffold workflow regenerates the classes. We never run EF migrations or `EnsureCreated`.
Real example: `V003__appointments.sql` adds the `Appointments` table; the next file will be `V004__...`. The faculty
database needs **one command, once**: `db migrate` (`run\db-migrate.bat` in the zip). It records the baseline (the database
was set up by hand) and adds the Appointments table - nothing else changes. `db setup` / `db seed` are never run there.

**21. Why does the API send small records instead of the entities?**
So we decide exactly what leaves the server (never `PasswordHash`) and the JSON stays simple (`Contracts/*.cs`). Inside the
services we still use the entities directly (team rule: no DTOs in the logic).

**22. How do errors reach the user?**
A broken business rule throws `UserFacingException` with the same text the console prints. The API turns it into a
ProblemDetails JSON (400, or 404 for "not found", with one line per field in `errors`); the page shows each line under its
input or in a red box. Unexpected errors give "Unexpected problem" - never a stack trace.

### Proof and running

**23. How do you test it?**
xUnit: formulas against the prototype's JavaScript numbers, database rules, console menus with scripted keystrokes,
**Web API integration tests** (the real API in memory on a real PostgreSQL); **Playwright** browser tests for every role;
console end-to-end scripts. GitHub Actions runs everything on every push with a real `postgres:16`.

**24. What is written to the audit log?**
Logins (web and console), logouts, failed and blocked logins, user add / edit / role / status / password reset, company
added, analysis run, report generated, generated-role changes, rule and pattern changes, every Modernization write (enterprise, classification, application, component, dependency, assessment, simulation, plan, decision), and appointments ("Appointment Booked", "Appointment Updated").
Super Admin > Audit Logs shows them with filters.

**25. How do you run it on the TCS laptop without internet?**
The offline package `SecureShift-offline.zip` contains the published Web API (`web\`), the pages (`frontend\`), a tiny .NET
server for the pages (`frontend-host\`), the console app, the database scripts and the portable-PostgreSQL setup script.
Unzip, run `setup-postgres-portable.ps1` once, then `run-web.ps1` (starts the API on :5080 and the pages on :5500, opens
http://localhost:5500) or `run.ps1` (console). See [TCS_LAPTOP_SETUP.md](../backend/docs/backend/TCS_LAPTOP_SETUP.md).
With the faculty database there is the ready-to-run zip instead: `run\start-backend.bat` + `run\start-frontend.bat`
(see [README.md](../README.md#the-ready-to-run-zip)).

### Appointments

**26. What happens when a visitor clicks "Book an Appointment"?**
The landing page (`index.html`, no login) checks the 4 fields, then `POST /api/appointments` (the only endpoint besides login
that needs no login) -> `AppointmentsController.Book` -> `AppointmentService.CreateAsync`, which checks every field again
(name 3-100 letters, valid email, one of the 3 products, a date from today up to 12 months ahead) and does
`INSERT dev."Appointments"` (Status `New`) + `INSERT dev."AuditLogs"` in **one transaction**. The success popup shows only after
the server saved it. Only the **Admin** sees the requests (sidebar **Appointments**) and marks them Contacted / Closed; every
other role gets 403. Details: [DATA_FLOW.md section 6](DATA_FLOW.md#6-book-an-appointment-the-public-landing-page).

**27. A visitor has no login - whose name is on the "Appointment Booked" audit row?**
`dev."AuditLogs"."UserId"` is NOT NULL and is a foreign key to `dev."Users"`, so every audit row must belong to a real user.
The row is written under the first active **Admin** (the person who receives the requests; if there is none, the first active
Super Admin), and its detail says "Booked by a visitor on the public landing page (no login)", so nobody mistakes it for
something the Admin did. We did not change the AuditLogs table for this (the baseline schema stays as it is).

### Frontend and backend

**28. Why are the frontend and the backend separate, and how does a page find the API?**
They are two apps with two jobs. The **frontend** (`frontend/`) is only HTML, CSS and JavaScript, served on
http://localhost:5500 by any static server (our tiny .NET `FrontendHost`, `run\start-frontend.bat`, VS Code Live Server ...).
The **backend** (`backend/src/SecureShift.Api`) is only the Web API on http://localhost:5080 (`/api/...` and `/swagger`); it
serves no pages. So each can be started, changed and tested on its own, like in a real project. The page finds the API
through ONE setting, `frontend/js/config.js`: `window.SS_CONFIG = { API_BASE: "http://localhost:5080" };`. `js/api.js`
builds every call as `API_BASE + "/api/..."`; no page uses a relative `/api` link (CI checks this). Backend on another
PC: change that one line.

**29. What is CORS here?**
A browser only lets a page read answers from **its own origin** (scheme + host + port) unless the server allows it. Our
page is on http://localhost:5500 and the API on http://localhost:5080, so the browser first asks the API ("preflight")
and the API answers with `Access-Control-Allow-Origin: http://localhost:5500`. The allowed origins are a setting,
`Cors:AllowedOrigins` (default `http://localhost:5500` and `http://127.0.0.1:5500`), in
`backend/src/SecureShift.Api/Program.cs` + `appsettings.json`. No cookies are used (the JWT is sent in the
`Authorization: Bearer` header), so no "credentials" mode is needed. `app.UseCors()` runs first, so even a 401 / 403 / 400
carries the header and the page can show the message or go to its login page. Any other origin is refused by the browser
(tested in `backend/tests/SecureShift.Tests/Api/ApiCorsTests.cs`).
