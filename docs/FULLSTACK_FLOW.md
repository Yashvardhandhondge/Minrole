# From a click in the browser to the database (and back)

```mermaid
flowchart LR
  P["HTML page (frontend, :5500)<br/>frontend/governance/reports.html"] --> J["js/api.js<br/>SS.api.post(...)<br/>fetch(API_BASE + /api/...) + Authorization: Bearer JWT"]
  J -->|"HTTP JSON (cross-origin, CORS)"| K["ASP.NET Core (SecureShift.Api, :5080)<br/>0 CORS  1 JWT check  2 policy + fresh user check<br/>3 controller"]
  K --> S["SecureShift.Application<br/>service (the business rules)"]
  S --> E["EF Core<br/>new DbContext per action"]
  E -->|"SQL"| D[("PostgreSQL<br/>schema dev")]
  C["Console menu<br/>SecureShift.Console"] --> S
```

The **same** service code runs for the web page and for the console menu. Rules (validation messages, status
changes, formulas) live **only** in `backend/src/SecureShift.Application`; the page repeats the simple field checks so the
user sees red text at once, and the server checks everything again.

The frontend and the backend are **two separate apps** (since 2026-12-03): the pages (`frontend/`, served on
http://localhost:5500) call the API (`backend/src/SecureShift.Api`, http://localhost:5080) by its URL. The URL is in ONE
file, `frontend/js/config.js` (`API_BASE`); the API allows the page's origin with **CORS** (`Cors:AllowedOrigins`). The API
serves no pages. Details: [HOW-IT-CONNECTS.md](../HOW-IT-CONNECTS.md#11-how-the-frontend-finds-the-backend).

| Layer | Folder / file | Job |
|---|---|---|
| Page | `frontend/**/*.html` + `*/js/*.js` | the prototype's look; shows data, collects input, client-side field checks |
| Config | `frontend/js/config.js` | `API_BASE` = where the backend is (`http://localhost:5080`); loaded first on every page |
| Data layer | `frontend/js/api.js` | the ONLY place that calls the server: `SS.api.get/post/put/del/upload` -> `fetch(API_BASE + "/api/...")`, JWT in `sessionStorage`, turns errors into messages |
| CORS | `backend/src/SecureShift.Api/Program.cs` | `app.UseCors()` first: allows the frontend's origin (default :5500 and 127.0.0.1:5500), also on error answers |
| Controller | `backend/src/SecureShift.Api/Controllers/*.cs` (21) | HTTP in/out only: reads the request, calls one service method, returns a small record (`Contracts/*.cs`) |
| Security | `backend/src/SecureShift.Api/Security/Security.cs` | JWT login tokens, role policies, `ActiveUserHandler` (reads the user again on every request) |
| Errors | `Security/ApiExceptionHandler.cs` | business rule refused -> 400 / 404 ProblemDetails with the console's message; a table of a newer migration missing -> 503 "Run 'db migrate' once" |
| Service | `backend/src/SecureShift.Application/Services/**` | the business logic, one transaction per write, audit rows |
| EF Core | `backend/src/SecureShift.Data` (scaffolded) | `SecureShiftDbContext` + one class per table |
| Database | `backend/database/postgres/*.sql` + `migrations/` | tables, CHECK rules, foreign keys |

---

## Login with a JWT

1. `login.html` sends `POST /api/auth/login` `{"email": "...", "password": "..."}`.
2. `AuthService.LoginAsync` (the same method the console uses) finds the user, checks the **Identity V3** password hash
   (an old SHA-256 hash is accepted once and upgraded), refuses Inactive users, writes the audit row "Logged In" (Web session).
3. `TokenService` signs a **JWT** (HMAC-SHA256, 8 hours) with 3 facts: `sub` = user id, `role` = role code, `name`.
   The key comes from `Jwt:Key` (environment variable `Jwt__Key` or the git-ignored `appsettings.Local.json`).
4. `js/api.js` keeps the token in **sessionStorage** (closing the tab logs you out) and sends
   `Authorization: Bearer <token>` with every request.
5. On **every** request the server, after checking the signature and expiry:
   - reads the user **fresh from the database** (`ActiveUserHandler`): deleted / Inactive -> `401` "Your account is no
     longer active. You have been logged out."; role changed -> `401` "Your role was changed. Please log in again.";
   - `MustChangePassword` (temporary password) -> `403` until the password is changed (only me / change password / logout work);
   - checks the **policy** of the endpoint (`[Authorize(Policy = Policies.CloudAdmin)]` ...) -> `403` "You do not have access to this page."
   The page sends you to the frontend's own login page on 401 and to the password page on the temporary-password 403.
   (These error answers carry the CORS header too, because `app.UseCors()` runs first, so the page can read them.)

Only **two** endpoints work without a token (`[AllowAnonymous]`): `POST /api/auth/login` and `POST /api/appointments`
(the public landing page's Book an Appointment form, see below). Every other endpoint needs a valid JWT. The login page has
no "Remember Me": the token always lives only in sessionStorage.

---

## A request without login: Book an Appointment

1. `index.html` (`js/pages/landing.js`) checks the 4 fields, then sends
   `POST /api/appointments` `{"fullName": "...", "workEmail": "...", "product": "Both", "preferredDate": "2026-12-15"}`
   (no `Authorization` header: the landing page is public).
2. `AppointmentsController.Book` calls `AppointmentService.CreateAsync`, which checks every field again and does
   `INSERT dev."Appointments"` (Status `New`) + `INSERT dev."AuditLogs"` ("Appointment Booked", under the first active Admin,
   because `AuditLogs.UserId` cannot be empty) in **one transaction**.
3. Answer `201 Created` + a message; only then does the page show the success popup. A wrong field gives `400` with one line
   per field, shown under the inputs. If the database does not have the table yet (V003 not applied) the answer is
   `503` "The database is not up to date ... Run 'db migrate' once (run\db-migrate.bat)".
4. The **Admin** reads them on `modernization/appointments.html`: `GET /api/appointments?search=&status=` (newest first) and
   `PUT /api/appointments/{id}/status` `{"status": "Contacted"}`. Both use the policy `Admin`: any other role gets `403`,
   no token gets `401`.

---

## One full request: the Cloud Admin generates a report

`POST /api/reports` - Aarav Mehta (Cloud Admin, user 25) generates a new report for Northwind Traders (company 1) on a
fresh database (`db setup`).

### 1. The page

`frontend/governance/js/reports.js` (page `governance/reports.html`): the Cloud Admin clicks **Generate New Report**,
chooses the company in the box (only companies that have an analysis are listed) and clicks **Generate**. The page calls:

```js
SS.api.post("/api/reports", { companyId: companyId })
```

### 2. The HTTP request (sent by `js/api.js`)

`js/api.js` sends it to `API_BASE + "/api/reports"` = `http://localhost:5080/api/reports`. The page is on
http://localhost:5500 (another origin), so the browser first asks the API with a CORS preflight (`OPTIONS /api/reports`)
and sends the real request only when the answer says `Access-Control-Allow-Origin: http://localhost:5500`.

```http
POST /api/reports HTTP/1.1
Host: localhost:5080
Origin: http://localhost:5500
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIyNSIsInJvbGUiOiJjbG91ZGFkbWluIi...
Content-Type: application/json

{"companyId":1}
```

### 3. The server

1. **JWT check** - signature, issuer, audience, expiry.
2. **Policy `CloudAdmin`** + `ActiveUserHandler`: `SELECT ... FROM dev."Users" JOIN dev."Roles" ... WHERE "UserId" = 25`
   -> exists, Active, still `cloudadmin`, no temporary password.
3. **Controller** `ReportsController.Generate` (`Controllers/GovernanceControllers.cs`) calls
   `GovernanceService.GenerateReportAsync(companyId: 1, actorId: 25)` and then reads the new report again for the answer.
4. **Service** `GovernanceService.GenerateReportAsync` (`Application/Services/Governance/GovernanceService.cs`):
   - opens a **new DbContext** and a **transaction**;
   - the company must exist (else "Company not found." -> 404);
   - takes the company's **latest** analysis (else "Northwind Traders has no analysis yet. Run the Analysis Wizard first."
     -> 400);
   - the new code is `RPT-` + (highest number so far + 1) = `RPT-1111` (same rule as the prototype's reports.js);
   - adds the `dev."Reports"` row (identity count, average score and high-risk count copied from the analysis) and the
     audit row "Report Generated"; **one COMMIT** for both.

### 4. The SQL (logged by EF Core, `Microsoft.EntityFrameworkCore.Database.Command`, shortened)

```sql
-- ActiveUserHandler: is user 25 still active, still a Cloud Admin?
SELECT u."UserId", u."Code", ..., u."Status", u."MustChangePassword", r."RoleId", r."RoleCode", ...
FROM dev."Users" AS u
INNER JOIN dev."Roles" AS r ON u."RoleId" = r."RoleId"
WHERE u."UserId" = @__userId_0
LIMIT 1;

BEGIN;                                                        -- db.Database.BeginTransactionAsync()
-- the company
SELECT c."CompanyId", c."CompanyName", ... FROM dev."Companies" AS c WHERE c."CompanyId" = @__companyId_0 LIMIT 1;
-- its latest analysis
SELECT a."AnalysisId", a."Code", a."IdentityCount", a."AvgScore", a."HighRiskCount", ...
FROM dev."Analyses" AS a
WHERE a."CompanyId" = @__companyId_0
ORDER BY a."RunAt" DESC, a."AnalysisId" DESC
LIMIT 1;
-- the codes so far (for the next number)
SELECT r."Code" FROM dev."Reports" AS r;
-- SaveChangesAsync(): the 2 new rows in one go
INSERT INTO dev."Reports" ("AnalysisId", "AvgScore", "Code", "GeneratedAt", "GeneratedBy", "HighRiskCount", "IdentityCount")
VALUES (@p0, @p1, @p2, @p3, @p4, @p5, @p6) RETURNING "ReportId";
INSERT INTO dev."AuditLogs" ("Action", "CreatedAt", "Detail", "Target", "UserId") VALUES (@p7, @p8, @p9, @p10, @p11) RETURNING "AuditLogId";
COMMIT;                                                       -- tx.CommitAsync()

-- fresh read of the reports for the answer (one query)
SELECT r."ReportId", r."Code", ..., a."Code", a."PeriodFrom", a."PeriodTo", c."CompanyName", u."FullName" ...
FROM dev."Reports" AS r
INNER JOIN dev."Analyses" AS a ON r."AnalysisId" = a."AnalysisId"
INNER JOIN dev."Companies" AS c ON a."CompanyId" = c."CompanyId"
INNER JOIN dev."Users" AS u ON r."GeneratedBy" = u."UserId"
ORDER BY r."GeneratedAt" DESC, r."ReportId" DESC;
```

The database also checks by itself: `UQ_Reports_Code` (two reports can never get the same code), `FK_Reports_Analyses`
and `FK_Reports_Users` (the analysis and the user must exist). If anything fails, the transaction is rolled back and
neither row is saved.

### 5. The response

```http
HTTP/1.1 200 OK
Access-Control-Allow-Origin: http://localhost:5500
Content-Type: application/json; charset=utf-8

{"reportId":5,"code":"RPT-1111","analysisId":1,"analysisCode":"AN-2026-1110","period":"08/12/2026 - 11/09/2026",
 "companyId":1,"company":"Northwind Traders","date":"12/02/2026","identities":128,"avgScore":54.00,"highRisk":37}
```

The page shows the toast "RPT-1111 generated for Northwind Traders", reloads the list and selects the new report. Its
preview (`GET /api/reports/5`) shows the 3 identities to fix first and the HIGH / MEDIUM / LOW counts; **Open Full Report**,
**Print** and **Download** use `GET /api/reports/5/html` (the full report as one HTML page).

Other answers of this endpoint: `401` (no / expired token, or the account was deactivated), `403` (not a Cloud Admin,
e.g. the Executive; or the temporary password was not changed yet), `404` "Company not found.", and `400` for a company
without an analysis. The page never offers such a company, but a direct call (for example from Swagger) gets a
ProblemDetails answer - Tailspin Airlines (company 4) has no analysis in the seed:

```http
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{"type":"https://httpstatuses.io/400","title":"Request refused","status":400,
 "detail":"Tailspin Airlines has no analysis yet. Run the Analysis Wizard first."}
```

---

## Try it yourself

- **Run both apps**: `dotnet run --project backend\src\SecureShift.Api` (backend, http://localhost:5080) and, in a second
  window, `dotnet run --project backend\tools\SecureShift.FrontendHost -- frontend 5500` (frontend); open
  http://localhost:5500. In the ready-to-run zip: `run\start-backend.bat` + `run\start-frontend.bat`.
- **Swagger**: run the API in Development (`dotnet run --project backend\src\SecureShift.Api`), open http://localhost:5080/swagger,
  call `POST /api/auth/login`, copy the `token`, click **Authorize**, paste it, then call any endpoint.
- **See the SQL**: set the environment variable `Logging__LogLevel__Microsoft.EntityFrameworkCore.Database.Command` to
  `Information` before starting the API; every SQL statement is printed in the console window.
- **Tests that prove it**: `backend/tests/SecureShift.Tests/Api/*.cs` (the real API in memory on a real PostgreSQL database;
  `ApiCorsTests.cs` checks the CORS rules) and `tests/web/specs/*.spec.js` (Playwright clicks through every role in a real
  browser, with the frontend on :5500 and the backend on :5080).
