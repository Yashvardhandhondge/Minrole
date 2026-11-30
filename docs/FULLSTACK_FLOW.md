# From a click in the browser to the database (and back)

```mermaid
flowchart LR
  P["HTML page<br/>wwwroot/governance/company-report.html"] --> J["js/api.js<br/>SS.api.post(...)<br/>fetch + Authorization: Bearer JWT"]
  J -->|"HTTP JSON"| K["ASP.NET Core (SecureShift.Api)<br/>1 JWT check  2 policy + fresh user check<br/>3 controller"]
  K --> S["SecureShift.Application<br/>service (the business rules)"]
  S --> E["EF Core<br/>new DbContext per action"]
  E -->|"SQL"| D[("PostgreSQL<br/>schema dev")]
  C["Console menu<br/>SecureShift.Console"] --> S
```

The **same** service code runs for the web page and for the console menu. Rules (validation messages, status
changes, formulas) live **only** in `src/SecureShift.Application`; the page repeats the simple field checks so the
user sees red text at once, and the server checks everything again.

| Layer | Folder / file | Job |
|---|---|---|
| Page | `src/SecureShift.Api/wwwroot/**/*.html` + `*/js/*.js` | the prototype's look; shows data, collects input, client-side field checks |
| Data layer | `wwwroot/js/api.js` | the ONLY place that calls the server: `SS.api.get/post/put/del/upload`, JWT in `sessionStorage`, turns errors into messages |
| Controller | `src/SecureShift.Api/Controllers/*.cs` (21) | HTTP in/out only: reads the request, calls one service method, returns a small record (`Contracts/*.cs`) |
| Security | `src/SecureShift.Api/Security/Security.cs` | JWT login tokens, role policies, `ActiveUserHandler` (reads the user again on every request) |
| Errors | `Security/ApiExceptionHandler.cs` | business rule refused -> 400 / 404 ProblemDetails with the console's message |
| Service | `src/SecureShift.Application/Services/**` | the business logic, one transaction per write, audit rows |
| EF Core | `src/SecureShift.Data` (scaffolded) | `SecureShiftDbContext` + one class per table |
| Database | `database/postgres/*.sql` + `migrations/` | tables, CHECK rules, foreign keys |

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
   - checks the **policy** of the endpoint (`[Authorize(Policy = Policies.CompanyReviewer)]` ...) -> `403` "You do not have access to this page."
   The page sends you to the login page on 401 and to the password page on the temporary-password 403.

---

## One full request: a Company Reviewer rejects a report

`POST /api/reports/{id}/decision` - Rohan Iyer (Company Reviewer of Northwind Traders) rejects report RPT-1110.

### 1. The page

`wwwroot/governance/js/company-report.js`: the reviewer clicks **Reject**, types a reason; the page checks it
(at least 5 characters) and calls:

```js
SS.api.post("/api/reports/" + r.reportId + "/decision", { decision: "Reject", comment: "svc-github-ci is our break-glass pipeline, keep its access" })
```

### 2. The HTTP request (sent by `js/api.js`)

```http
POST /api/reports/1/decision HTTP/1.1
Host: localhost:5080
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIyNiIsInJvbGUiOiJjb21wYW55cmV2aWV3ZXIi...
Content-Type: application/json

{"decision":"Reject","comment":"svc-github-ci is our break-glass pipeline, keep its access"}
```

### 3. The server

1. **JWT check** - signature, issuer, audience, expiry.
2. **Policy `CompanyReviewer`** + `ActiveUserHandler`: `SELECT ... FROM dev."Users" JOIN dev."Roles" ... WHERE "UserId" = 26`
   -> exists, Active, still `companyreviewer`, no temporary password.
3. **Controller** `ReportsController.Decision` (`Controllers/GovernanceControllers.cs`): "Reject" -> `accept = false`, then
   `CompanyPortalService.DecideAsync(userId: 26, reportId: 1, accept: false, comment)`.
4. **Service** `CompanyPortalService.DecideAsync` (`Application/Services/Governance/CompanyPortalService.cs`):
   - reason at least 5 characters, comment at most 500 (else `UserFacingException` -> 400);
   - opens a **new DbContext** and a **transaction**;
   - reads **my** company from **my** user row (never from the request);
   - **locks** the report row (`SELECT ... FOR UPDATE`) so two reviewers cannot decide at the same time;
   - the report must belong to my company and not be a Draft (else "Report not found." -> 404) and must be **Sent**
     (else "RPT-1110 was already rejected. The decision cannot be changed." -> 400);
   - sets Status, DecidedBy, DecidedAt, DecisionComment; adds a notification for the Cloud Admin who sent it and the
     audit row "Report Rejected"; **one COMMIT** for all three.

### 4. The SQL (logged by EF Core, `Microsoft.EntityFrameworkCore.Database.Command`)

```sql
-- ActiveUserHandler: is user 26 still active, still a Company Reviewer?
SELECT u."UserId", u."Code", u."CompanyId", ..., r."RoleCode", ..., c."CompanyName", ...
FROM dev."Users" AS u
INNER JOIN dev."Roles" AS r ON u."RoleId" = r."RoleId"
LEFT JOIN dev."Companies" AS c ON u."CompanyId" = c."CompanyId"
WHERE u."UserId" = @__userId_0
LIMIT 1;

BEGIN;                                                        -- db.Database.BeginTransactionAsync()
-- my company (from my own user row)
SELECT u."UserId", ..., c."CompanyId", c."CompanyName", ... FROM dev."Users" AS u ... WHERE u."UserId" = @__reviewerUserId_0 LIMIT 1;
-- lock the report row until COMMIT
SELECT s."ReportId", s."AnalysisId", ..., s."Status"
FROM ( SELECT * FROM dev."Reports" WHERE "ReportId" = @p0 FOR UPDATE ) AS s
LIMIT 2;
-- which company is the report of?
SELECT a."CompanyId" FROM dev."Analyses" AS a WHERE a."AnalysisId" = @__report_AnalysisId_0 LIMIT 2;
SELECT u."FullName" FROM dev."Users" AS u WHERE u."UserId" = @__reviewerUserId_0 LIMIT 2;
-- SaveChangesAsync(): the 3 changes in one go
INSERT INTO dev."AuditLogs" ("Action", "CreatedAt", "Detail", "Target", "UserId") VALUES (@p0, @p1, @p2, @p3, @p4) RETURNING "AuditLogId";
INSERT INTO dev."Notifications" ("CreatedAt", "Message", "UserId") VALUES (@p5, @p6, @p7) RETURNING "NotificationId", "IsRead";
UPDATE dev."Reports" SET "DecidedAt" = @p8, "DecidedBy" = @p9, "DecisionComment" = @p10, "Status" = @p11 WHERE "ReportId" = @p12;
COMMIT;                                                       -- tx.CommitAsync()

-- fresh read of the decided report for the answer (one query)
SELECT r."ReportId", ..., a."Code", c."CompanyName", u."FullName", u0."FullName" ...
FROM dev."Reports" AS r
INNER JOIN dev."Analyses" AS a ON r."AnalysisId" = a."AnalysisId"
INNER JOIN dev."Companies" AS c ON a."CompanyId" = c."CompanyId"
LEFT JOIN dev."Users" AS u ON r."SentBy" = u."UserId"
LEFT JOIN dev."Users" AS u0 ON r."DecidedBy" = u0."UserId"
WHERE a."CompanyId" = @__companyId_0 AND r."Status" <> 'Draft' AND r."ReportId" = @__reportId_1
LIMIT 1;
```

The database also checks the rule by itself: `CK_Reports_RejectReason` (a Rejected report needs a comment of at least
5 characters) and `CK_Reports_Decided` (Accepted / Rejected need DecidedBy + DecidedAt), from migration V002.

### 5. The response

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"reportId":1,"code":"RPT-1110","analysisId":1,"analysisCode":"AN-2026-1110","period":"08/12/2026 - 11/09/2026",
 "companyId":1,"company":"Northwind Traders","date":"11/10/2026","identities":128,"avgScore":54.00,"highRisk":37,
 "status":"Rejected","sentAt":"11/10/2026 05:05 PM","sentBy":"Aarav Mehta","decidedAt":"11/29/2026 02:37 PM",
 "decidedBy":"Rohan Iyer","comment":"svc-github-ci is our break-glass pipeline, keep its access"}
```

The page shows the toast "RPT-1110 rejected. SecureShift was notified." and reloads the report (now read-only).

The same request a second time is refused - the decision is final:

```http
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{"type":"https://httpstatuses.io/400","title":"Request refused","status":400,
 "detail":"RPT-1110 was already rejected. The decision cannot be changed."}
```

Other answers of this endpoint: `401` (no / expired token, or the account was deactivated), `403` (not a Company Reviewer,
e.g. the Cloud Admin; or the temporary password was not changed yet), `404` "Report not found." (a report of another
company, a Draft, or an id that does not exist - all the same answer, so nobody can guess other companies' reports).

---

## Try it yourself

- **Swagger**: run the API in Development (`dotnet run --project src\SecureShift.Api`), open http://localhost:5080/swagger,
  call `POST /api/auth/login`, copy the `token`, click **Authorize**, paste it, then call any endpoint.
- **See the SQL**: set the environment variable `Logging__LogLevel__Microsoft.EntityFrameworkCore.Database.Command` to
  `Information` before starting the API; every SQL statement is printed in the console window.
- **Tests that prove it**: `tests/SecureShift.Tests/Api/*.cs` (the real API in memory on a real PostgreSQL database) and
  `tests/web/specs/*.spec.js` (Playwright clicks through every role in a real browser).
