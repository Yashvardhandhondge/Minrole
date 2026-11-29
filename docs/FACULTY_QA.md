# Faculty review - 25 likely questions, short answers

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
`az role definition list --output json`. Our samples in `samples/governance/` have exactly that format.

**4. Does SecureShift log in to the customer's Azure?**
No. It never stores an Azure password or key and never calls Azure. The analysis runs on the 3 files only ("offline analysis").

**5. Which fields of the files do you use, and where do they go?**
Who (`principalName`, `principalType`, `displayName`), which role and where (`roleDefinitionId`, `scope`), what was done
(`caller`, `operationName`, `eventTimestamp`, `status`), and what each role allows (`permissions.actions`). They end up in
`Identities`, `IdentityScores`, `PermissionUsage`, `Findings`, `GeneratedRoles`. Table: [DATA_FLOW.md section 2](DATA_FLOW.md#which-fields-we-read-and-where-they-end-up).

**6. What happens if a NEW company, for example a hospital, wants SecureShift?**
Cloud Admin adds the company, creates a company login for one person of the company, uploads the 3 files the company sent,
generates and sends the report; that person accepts or rejects it. Step by step (web and console):
[demo/ONBOARD_NEW_COMPANY.md](demo/ONBOARD_NEW_COMPANY.md); it is also a Playwright test (`tests/web/specs/15-onboard-carewell.spec.js`).

### Users and the new role

**7. How do users get into the system?**
The seed creates the first Super Admin and the Cloud Admin. The **Super Admin** creates SecureShift staff (Admin, Architect,
Executive); the **Cloud Admin** creates **company logins** (Company Reviewers) for customer companies. No self sign-up.

**8. How does a new user get a password? Is email used?**
No email at all. The server makes a temporary password `Temp@NNNNx`, shows it **once** to the creator, who gives it to the
person; at the first login the person must change it (`MustChangePassword`). The server refuses every other request until then.

**9. What is the Company Reviewer and why did you add it?**
A person **from the customer company** who logs in, sees the reports we generated for **their** company and **accepts** or
**rejects** them (with a reason). Before, nobody from the customer was in the loop. Added by migration
`database/postgres/migrations/V002__company_reviewer.sql` (role 6, `Users.CompanyId`, report status columns).

**10. How do you make sure a reviewer never sees another company's data?**
The company is **never** taken from the request: `CompanyPortalService` reads it from the logged-in user's own row
(`Users.CompanyId`) and filters every query by it. A report of another company, a Draft or an unknown id all answer the same
"Report not found." (404). The database requires every reviewer to have exactly one company (`CK_Users_CompanyReviewer`).
Tests try it: `tests/SecureShift.Tests/CompanyReviewer/*` and `Api/ApiCompanyReviewerTests.cs`.

**11. What happens when a reviewer rejects a report?**
The report becomes **Rejected** with the reason (at least 5 characters - a page rule, a service rule and a database CHECK),
the Cloud Admin who sent it gets a notification with the reason, and an audit row is written - all in one transaction. The
Cloud Admin can then **re-send**: a new report is made from the latest analysis; the rejected one stays as history.

**12. Can a decision be changed? What if two reviewers click at the same time?**
No - it is final. The service locks the report row with `SELECT ... FOR UPDATE` inside the transaction, so the second click
waits, then sees "already accepted / rejected" (tested with two parallel decisions). The Executive's plan decision works the same way.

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
effort, cost), plan phases 15/20/45/rest %. They are a line-by-line port of the prototype's `js/data/emdt-calc.js` to C#
(`Services/Modernization/EmdtCalc.cs`), and tests compare the C# results with the prototype JavaScript's own numbers.

### Architecture

**16. What are the layers?**
Page (`wwwroot`) -> `js/api.js` -> controller (`SecureShift.Api`) -> service (`SecureShift.Application`) -> EF Core
(`SecureShift.Data`) -> PostgreSQL. The console calls the same services. Diagram: [FULLSTACK_FLOW.md](FULLSTACK_FLOW.md).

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
numbered SQL file (`migrations/V002__company_reviewer.sql`) applied by `db migrate` in one transaction and recorded in
`dev."__SchemaMigrations"`; then the scaffold workflow regenerates the classes. We never run EF migrations or `EnsureCreated`.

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
added, company login created, analysis run, report generated / sent / accepted / rejected / re-sent, rules changes, and every
Modernization write (enterprise, classification, application, component, dependency, assessment, simulation, plan, decision).
Super Admin > Audit Logs shows them with filters.

**25. How do you run it on the TCS laptop without internet?**
The offline package `SecureShift-offline.zip` contains the published web app, the console app, the database scripts and the
portable PostgreSQL. Unzip, run `setup-postgres-portable.ps1` once, then `run-web.ps1` (opens http://localhost:5080) or
`run.ps1` (console). See [backend/TCS_LAPTOP_SETUP.md](backend/TCS_LAPTOP_SETUP.md).
