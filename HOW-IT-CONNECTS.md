# How SecureShift connects: page -> API -> service -> database

All paths below are relative to the repository root (in the zip: the `SecureShift-project` folder). Since 2026-12-03
the **frontend** (the pages: only HTML, CSS and JavaScript) is in `frontend/` and runs on http://localhost:5500; the
**backend** (the Web API, the business logic, the database scripts) is in `backend/` and runs on http://localhost:5080.
They are two separate apps: the pages call the API by its URL. Every table is in the PostgreSQL schema `dev` with quoted
PascalCase names, so `Reports` in this file means `dev."Reports"`. The app runs on the baseline schema
(28 tables, 4 views, 46 foreign keys) **plus one table, `Appointments`** (migration `V003__appointments.sql`), so
29 tables in all. A fresh `db setup` creates all 29. The faculty DB needs `run\db-migrate.bat` **once** to add
`Appointments`; nothing else changes on the database.

Only **two** endpoints work without a login: `POST /api/auth/login` and `POST /api/appointments` (the public landing
page's "Book an Appointment" form). Every other endpoint needs the JWT.

Roles: Cloud Governance has **one** role, the **Cloud Admin** (every Governance controller has
`[Authorize(Policy = Policies.CloudAdmin)]`). Application Modernization has the Super Admin, Admin, Architect and Executive.

## 1. One request, end to end

A page never talks to the database. Every page script calls `frontend/js/api.js` (`SS.api.get/post/put/del/upload`, or
`SS.EM.ready([...])` for Modernization data). That file does `fetch(API_BASE + "/api/...")` with the header
`Authorization: Bearer <JWT>` (`API_BASE` = `http://localhost:5080`, from `frontend/js/config.js`). The API first checks
the page's origin (CORS, see 1.1), then ASP.NET Core checks the JWT. Then `ActiveUserHandler`
(`backend/src/SecureShift.Api/Security/Security.cs`) reads the user
**fresh from the database on every request**: an Inactive user gets 401, a changed role gets 401, and a temporary
password gets 403 everywhere except me, change-password and logout. If the role policy matches, the controller action
runs. A controller only reads input and calls one service method in `backend/src/SecureShift.Application/Services`. The service
opens a **new DbContext** (`IDbContextFactory<SecureShiftDbContext>`). Every write runs in **one transaction**, and the
audit row in `AuditLogs` is saved **in that same transaction**. A business-rule refusal (`UserFacingException`) comes
back as a 400 ProblemDetails, or as a 404 when the message ends with "not found." (`Security/ApiExceptionHandler.cs`).

```
 Browser (frontend, :5500)        SecureShift.Api (backend, ASP.NET Core 8, http://localhost:5080)  PostgreSQL
 ---------------------------      -------------------------------------------------------------     --------------
 page.html + js/<page>.js
   |  SS.api.post("/api/...")
   v
 frontend/js/api.js  request()
   fetch(API_BASE + path,        -->  0 CORS: is the page's origin allowed? (Cors:AllowedOrigins)
         {Authorization:              1 JWT check (signature, expiry)
          "Bearer <token>"})          2 policy + ActiveUserHandler: SELECT user  ------------------>  dev."Users"
                                       (Active? same role? temp password?)                           dev."Roles"
                                     3 Controller (Controllers/*.cs): reads body/route, this.MeId()
                                     4 Service (SecureShift.Application/Services/**)
                                         new DbContext -> BEGIN
                                         rules, formulas (EmdtCalc / GovernanceScoring)
                                         change entity rows + Audit.Add(...)
                                         SaveChangesAsync -> COMMIT   ---------------------------->  dev."<Table>"
                                                                                                     dev."AuditLogs"
   <-- JSON (small record from    <--  5 Controller returns a response record (Contracts/*.cs),
       Contracts/*.cs) or a              never an entity (no PasswordHash ever leaves the server)
       ProblemDetails error
```

### 1.1 How the frontend finds the backend

- **One setting:** `frontend/js/config.js` is loaded **first** on every page (before `core.js`) and holds
  `window.SS_CONFIG = { API_BASE: "http://localhost:5080" };`. `js/api.js` builds every URL as
  `SS.apiUrl(path)` = `API_BASE + "/api/..."` (for example `http://localhost:5080/api/reports`). No page calls a relative
  `/api/...` URL (CI checks this). Backend on another PC or port: change `API_BASE` there, save, press F5.
- **Links between pages stay relative** (`governance/reports.html`, `../login.html` ...), so any static server can serve
  the `frontend/` folder: `run\start-frontend.bat` (the small .NET host `backend/tools/SecureShift.FrontendHost`, port 5500),
  VS Code "Live Server" on port 5500, or `python -m http.server 5500 --directory frontend`.
- **CORS:** the page (http://localhost:5500) and the API (http://localhost:5080) are different origins, so the browser
  asks the API first. `backend/src/SecureShift.Api/Program.cs` allows the origins in `Cors:AllowedOrigins` (backend
  `appsettings.json`, default `http://localhost:5500` and `http://127.0.0.1:5500`; another address: environment variable
  `Cors__AllowedOrigins__0=http://myhost:8080`), any header, the methods GET / POST / PUT / DELETE, and **no credentials**
  (no cookies). `app.UseCors()` runs **first**, so the error answers (400 / 401 / 403 / 404 / 503) carry the CORS header
  too and the page can read them. A page on an address that is not allowed gets a red "CORS" error in the browser console (F12).
- **The login token** is a JWT in `sessionStorage` (closing the tab = logged out). `js/api.js` sends it in the header
  `Authorization: Bearer <token>` with every call; that is why no cookies and no credentials mode are needed.
- **401** (no / expired token, deactivated, role changed): `js/api.js` clears the session and sends the browser to the
  frontend's **own** `login.html` (`SS.root() + "login.html?expired=1"`). **403 "temporary password"**: to `profile.html`
  (password tab). The backend never redirects and serves **no pages**: http://localhost:5080/ answers
  `{"name":"SecureShift API","swagger":"/swagger"}` and http://localhost:5080/login.html is a 404.
- **Backend not running / wrong `API_BASE`:** the page shows "Cannot reach the SecureShift API at http://localhost:5080.
  Is the backend running (run\start-backend.bat)?".

## 2. Who calls what

Folders used in the table:
- Page = `frontend/<page>.html` + its script `frontend/.../js/<name>.js` (the shared scripts are in `frontend/js/`)
- Controller = `backend/src/SecureShift.Api/Controllers/<file>`. `GovCtl` = `GovernanceControllers.cs`, `ModCtl` = `ModernizationControllers.cs`, `AuditNotifCtl` = `AuditLogsAndNotificationsControllers.cs`
- Service = `backend/src/SecureShift.Application/Services/<file>`. `Gov/` = `Governance/`, `Mod/` = `Modernization/`
- Tables: **bold** = written. Everything else is only read. `vw_IdentityRisk` is a view over IdentityScores + Identities + Analyses.
- Every Governance row below needs the policy **CloudAdmin** (Cloud Admin only).

| Area | Page (html + js) | API endpoint | Controller (class, file) | Service method (file) | Database tables |
|---|---|---|---|---|---|
| Book an Appointment (no login) | `index.html` + `js/pages/landing.js` | POST /api/appointments {fullName, workEmail, product, preferredDate} (anonymous) -> 201 + message | AppointmentsController.Book, AppointmentsController.cs | AppointmentService.CreateAsync (AppointmentService.cs): checks every field again | **Appointments** (Status New), Users + Roles (to find the first active Admin), **AuditLogs** ("Appointment Booked", under that Admin) |
| Login (no "Remember Me") | `login.html` + `js/pages/login.js` | POST /api/auth/login | AuthController.Login, AuthController.cs | AuthService.LoginAsync (AuthService.cs); JWT from TokenService.Create (Api `Security/Security.cs`) | Users, Roles, **Users** (LastLoginAt, legacy hash upgraded to V3), **AuditLogs** ("Logged In" / "Login Failed" / "Login Blocked") |
| Who am I | `login.js`, `profile.js` | GET /api/auth/me | AuthController.WhoAmI | user loaded by ActiveUserHandler -> AuthService.GetUserAsync | Users, Roles |
| Logout | `logout.html` + `js/pages/logout.js` | POST /api/auth/logout | AuthController.Logout | AuthService.LogoutAsync(userId, channel) | Users, **AuditLogs** ("Logged Out") |
| Change password | `profile.html` + `js/pages/profile.js` | POST /api/auth/change-password | AuthController.ChangePassword | AuthService.ChangePasswordAsync | **Users** (PasswordHash, MustChangePassword = false), **AuditLogs** ("Password Changed") |
| Profile + my activity | `profile.js` | PUT /api/auth/profile, GET /api/auth/activity | AuthController.Profile / Activity | AuthService.UpdateProfileAsync / MyActivityAsync | **Users**, **AuditLogs** ("Profile Updated"), AuditLogs |
| Super Admin dashboard | `modernization/superadmin-dashboard.html` + `js/superadmin-dashboard.js` | GET /api/users/dashboard | UsersController.Dashboard, UsersController.cs | UserAdminService.DashboardAsync (UserAdminService.cs) | Users, Roles, AuditLogs |
| Users: list / search | `modernization/users.html` + `js/users.js` | GET /api/users?search=&role=&status=&page=, GET /api/users/roles | UsersController.List / Roles | UserAdminService.ListAsync / ManagedRolesAsync | Users, Roles |
| Users: add (temp password) | `users.js` (popup: "User created successfully. Login credentials have been sent to the user's email." - no email is sent; the temp password stays in a "Demo only" box) | POST /api/users | UsersController.Create | UserAdminService.CreateAsync (temp password from PasswordService.NewTemporaryPassword, format Temp@NNNNx) | **Users** (Active, MustChangePassword = true), **AuditLogs** ("User Created") |
| Users: edit | `users.js` | PUT /api/users/{id} | UsersController.Update | UserAdminService.UpdateAsync | **Users**, **AuditLogs** ("User Updated", plus "Role Changed" when the role changes) |
| Users: change role | `users.js` | POST /api/users/{id}/role | UsersController.ChangeRole | UserAdminService.ChangeRoleAsync | **Users**, **AuditLogs** ("Role Changed") |
| Users: activate / deactivate | `users.js` | POST /api/users/{id}/status | UsersController.SetStatus | UserAdminService.SetStatusAsync | **Users**.Status, **AuditLogs** ("Account Activated" / "Account Deactivated") |
| Users: reset password | `users.js` | POST /api/users/{id}/reset-password | UsersController.ResetPassword | UserAdminService.ResetPasswordAsync | **Users**, **AuditLogs** ("Password Reset") |
| Audit logs | `modernization/audit-logs.html` + `js/audit-logs.js` | GET /api/audit-logs?action=&userId=&from=&to=&search=, GET /api/audit-logs/filters | AuditLogsController.List / Filters (policy SuperAdmin), AuditNotifCtl | AuditLogService.QueryAsync / ActionsAsync / UsersAsync (AuditLogService.cs) | AuditLogs, Users |
| Notifications (bell) | every Governance page, `js/common/shell.js` (the bell exists only in Cloud Governance) | GET /api/notifications, POST /api/notifications/read-all | NotificationsController.List / ReadAll (policy CloudAdmin), AuditNotifCtl | GovernanceService.NotificationsAsync / MarkAllReadAsync (Gov/GovernanceService.cs). The messages are written by AnalysisService.RunAsync: 3 per analysis | Notifications, **Notifications**.IsRead |
| Governance dashboard | `governance/dashboard.html` + `js/dashboard.js` | GET /api/analyses/dashboard?trend=6 | AnalysesController.Dashboard, GovCtl | GovernanceService.DashboardAsync | Analyses, Companies, vw_IdentityRisk, Findings, GeneratedRoles |
| Companies: list / add | `governance/companies.html` + `js/companies.js` | GET /api/companies, GET /api/companies/{id}, POST /api/companies | CompaniesController.List / Get / Add, GovCtl | GovernanceService.CompaniesAsync / CompanyAsync / AddCompanyAsync | Companies, Analyses (latest analysis of each company), **Companies**, **AuditLogs** ("Company Added") |
| Company detail: analysis / report history | `companies.js` (**Open**, or `companies.html?open=<companyId>`) | GET /api/analyses + GET /api/reports (the page keeps the rows of this company) | AnalysesController.List, ReportsController.List | GovernanceService.AnalysesAsync / ReportsAsync | Analyses, Companies, Users, Reports |
| Analysis Wizard (3 JSON files) | `governance/analysis.html` + `js/analysis.js` | POST /api/analyses (multipart: companyId, periodFrom, periodTo, roleAssignments, activityLog, rolesCatalog, validateOnly); "Use sample": GET /api/analyses/samples/{path} | AnalysesController.Run / Sample, GovCtl | GovernanceInputReader.LoadAsync (Gov/GovernanceInput.cs) runs the 4 checks, then AnalysisService.RunAsync (Gov/AnalysisService.cs) scores with GovernanceScoring | Companies, RuleSettings, HighRiskPatterns, Identities, **Analyses, Identities, IdentityScores, PermissionUsages, Findings, GeneratedRoles, GeneratedRoleActions, Notifications, AuditLogs** ("Analysis Run"), all in one transaction |
| Previous analyses | `analysis.js` | GET /api/analyses | AnalysesController.List | GovernanceService.AnalysesAsync | Analyses, Companies, Users |
| Identities + scores | `governance/identities.html` + `js/identities.js` | GET /api/identities?analysisId=&companyId=&search=&type=&risk= | IdentitiesController.List, GovCtl | GovernanceService.IdentitiesAsync | Analyses, Companies, vw_IdentityRisk |
| Identity detail ("why this score") | `governance/identity-detail.html` + `js/identity-detail.js` | GET /api/identities/{identityId}?analysisId= | IdentitiesController.Detail | GovernanceService.IdentityScoreAsync, UsageAsync, FindingsAsync, RolesAsync, ActiveRulesAsync | IdentityScores, Identities, PermissionUsages, Findings, GeneratedRoles, RuleSettings |
| Findings | `governance/findings.html` + `js/findings.js` | GET /api/findings?analysisId=&companyId=&category=&identityId=&severity= | FindingsController.List, GovCtl | GovernanceService.FindingsAsync | Findings, Identities |
| Generated roles | `governance/roles.html` + `js/roles.js` | GET /api/generated-roles?analysisId=, POST /api/generated-roles/{id}/review, POST /api/generated-roles/{id}/baseline-read | GeneratedRolesController.List / Review / BaselineRead, GovCtl | GovernanceService.RolesAsync / SetReviewedAsync / SetBaselineReadAsync | GeneratedRoles, GeneratedRoleActions, **GeneratedRoles**, **AuditLogs** ("Role Reviewed" / "Role Moved to Pending" / "Role Updated") |
| Rule settings | `governance/rules.html` + `js/rules.js` | GET /api/rule-settings, PUT /api/rule-settings, POST /api/rule-settings/reset | RuleSettingsController.Get / Save / Reset, GovCtl | GovernanceService.ActiveRulesAsync / SaveRulesAsync / ResetRulesAsync | **RuleSettings** (new active row, old row kept), **HighRiskPatterns** (reset), **AuditLogs** ("Rules Updated" / "Rules Reset" / "Patterns Reset") |
| High-risk patterns | `rules.js` | GET + POST /api/high-risk-patterns, PUT + DELETE /api/high-risk-patterns/{id} | HighRiskPatternsController.List / Add / SetEnabled / Delete, GovCtl | GovernanceService.PatternsAsync / AddPatternAsync / SetPatternEnabledAsync / DeletePatternAsync | **HighRiskPatterns**, **AuditLogs** ("Pattern Added" / "Pattern Enabled" / "Pattern Disabled" / "Pattern Removed") |
| Reports: list / preview (View) | `governance/reports.html` + `js/reports.js` | GET /api/reports, GET /api/reports/{id} | ReportsController.List / Get, GovCtl | GovernanceService.ReportsAsync / ReportAsync / ReportDetailAsync | Reports, Analyses, Companies, Users, vw_IdentityRisk |
| Reports: Open Full Report / Print / Download | `reports.js` (a plain `fetch` with the Bearer token, because the answer is HTML, not JSON) | GET /api/reports/{id}/html | ReportsController.Html | GovernanceService.ReportAsync + ReportHtmlAsync | Reports, Analyses, Companies, Users, vw_IdentityRisk |
| Reports: generate | `reports.js` | POST /api/reports {companyId} | ReportsController.Generate | GovernanceService.GenerateReportAsync | Companies, Analyses, Reports (the codes, for the next number), **Reports**, **AuditLogs** ("Report Generated") |
| Enterprises: list (all Modernization pages, `SS.EM`) | e.g. `modernization/admin-dashboard.html` + `js/admin-dashboard.js` | GET /api/enterprises | EnterprisesController.List, ModCtl | ModernizationService.EnterprisesAsync (Mod/ModernizationService.cs) | Enterprises, Classifications, ClassificationTechnologies, ClassificationPolicies, Applications, Components, Dependencies |
| Enterprises: register | `admin-dashboard.js` | POST /api/enterprises | EnterprisesController.Register | ModernizationService.RegisterEnterpriseAsync | **Enterprises**, **AuditLogs** ("Enterprise Registered") |
| Enterprises: edit registration | `modernization/enterprise.html` + `js/enterprise.js` | PUT /api/enterprises/{id} | EnterprisesController.Update | ModernizationService.UpdateRegistrationAsync | **Enterprises**, **AuditLogs** ("Enterprise Updated") |
| EMSI classification | `modernization/classification.html` + `js/classification.js` | PUT /api/classifications/{enterpriseId} | ClassificationsController.Save, ModCtl | ModernizationService.ClassifyAsync (formula EmdtCalc.Emsi, Mod/EmdtCalc.cs) | Enterprises, **Classifications** (EmsiScore), **ClassificationTechnologies**, **ClassificationPolicies**, **AuditLogs** ("Enterprise Classified") |
| Applications: list / delete | `modernization/applications.html` + `js/applications.js` | GET /api/applications?enterpriseId=, DELETE /api/applications/{id} | ApplicationsController.List / Delete, ModCtl | ModernizationService.ApplicationsAsync / DeleteApplicationAsync (refused if Assessments or Simulations exist) | Applications, Assessments, Simulations, **Dependencies, Components, Applications** (deleted), **AuditLogs** ("Application Deleted") |
| Applications: register / edit | `modernization/register-application.html` + `js/register-application.js` | POST /api/applications, PUT /api/applications/{id} | ApplicationsController.Register / Update | ModernizationService.SaveApplicationAsync | Enterprises, **Applications**, **AuditLogs** ("Application Registered" / "Application Updated") |
| Components | `modernization/dependencies.html` + `js/dependencies.js` | GET + POST /api/components, DELETE /api/components/{id} | ComponentsController.List / Add / Delete, ModCtl | ModernizationService.ComponentsAsync / AddComponentAsync / DeleteComponentAsync | Applications, Dependencies, **Components**, **AuditLogs** ("Component Added" / "Component Deleted") |
| Dependencies | `dependencies.js` | GET + POST /api/dependencies, PUT + DELETE /api/dependencies/{id} | DependenciesController.List / Add / Update / Delete, ModCtl | ModernizationService.CheckLink + SaveLinkAsync / DeleteLinkAsync / LinksAsync | **Dependencies** (unique index "UX_Deps_Pair"), **AuditLogs** ("Dependency Added" / "Dependency Updated" / "Dependency Deleted") |
| Digital twin (read only) | `modernization/digital-twin.html` + `js/digital-twin.js` | `SS.EM.ready(["enterprises","apps","nodes","links"])` = GET /api/enterprises, /api/applications, /api/components, /api/dependencies | the List actions of Enterprises-, Applications-, Components- and DependenciesController, ModCtl | ModernizationService.EnterprisesAsync / ApplicationsAsync / ComponentsAsync / LinksAsync | Enterprises, Applications, Components, Dependencies. There is no twin endpoint: the browser draws the graph. |
| Assessments | `modernization/assessments.html` + `js/assessments.js` | GET /api/assessments, POST /api/assessments {applicationId} | AssessmentsController.List / Run, ModCtl | PlanningService.AssessmentsAsync / RunAssessmentAsync (Mod/PlanningService.cs; EmdtCalc.TechDebt, GovRisk, DepImpact) | Applications, Dependencies, **Assessments**, **AssessmentFactors**, **AuditLogs** ("Assessment Run") |
| Simulations | `modernization/simulation.html` + `js/simulation.js` | GET + POST /api/simulations, DELETE /api/simulations/{id} | SimulationsController.List / Run / Discard, ModCtl | PlanningService.SimulationsAsync / RunSimulationAsync (EmdtCalc.Simulate) / DiscardSimulationAsync | Assessments, Applications, Enterprises + Classifications (EMSI), Dependencies, **Simulations**, **SimulationImpacts**, **AuditLogs** ("Simulation Run" / "Simulation Discarded") |
| Plans: create / edit draft / submit | `modernization/create-plan.html` + `js/create-plan.js` | POST /api/plans {simulationId, name, notes, submit}, PUT /api/plans/{id} | PlansController.Create / Update, ModCtl | PlanningService.CreatePlanAsync (phases from EmdtCalc.Phases) / UpdateDraftAsync | Simulations, **Plans**, **PlanPhases**, **AuditLogs** ("Plan Submitted" / "Plan Saved as Draft") |
| Plans: list / history | `modernization/plans.html` + `js/plans.js`, `executive-dashboard.html` + `js/executive-dashboard.js` | GET /api/plans (an Executive never sees Drafts) | PlansController.List | PlanningService.PlansAsync | Plans, PlanPhases, Simulations, SimulationImpacts, Assessments, Applications, Enterprises, Users |
| Appointments (Admin only) | `modernization/appointments.html` + `js/appointments.js` (sidebar "Appointments", above "Profile & Settings") | GET /api/appointments?search=&status=, PUT /api/appointments/{id}/status {status} | AppointmentsController.List / SetStatus (policy Admin; other roles 403) | AppointmentService.ListAsync / SetStatusAsync | Appointments (newest first), **Appointments**.Status (New / Contacted / Closed), **AuditLogs** ("Appointment Updated") |
| Executive approve / reject (no "View Breakdown" panel) | `modernization/review-plan.html` + `js/review-plan.js` | POST /api/plans/{id}/decision {decision, comment} | PlansController.Decide (policy Executive) | PlanningService.DecideAsync | **Plans** (SELECT ... FOR UPDATE, Status, ExecutiveComment, DecidedBy, DecidedAt), Simulations, Applications, **AuditLogs** ("Plan Approved" / "Plan Rejected") |

## 3. Worked example: the Cloud Admin generates a report

Story: on a fresh database (`db setup`, nothing else done), Aarav Mehta (Cloud Admin, user 25) opens **Reports**, clicks
**Generate New Report**, keeps **Northwind Traders** (company 1) in the Company list and clicks **Generate**. The server
takes the latest analysis of Northwind Traders (AN-2026-1110: 128 identities, average score 54.00, 37 high-risk unused
permissions), saves the new report **RPT-1111** and the audit row "Report Generated" in one transaction, and the page
shows the new report at the top of the list and in the preview. The console's Cloud Admin menu calls the same service
method (`backend/src/SecureShift.Console/Menus/CloudAdminMenu.cs`, line ~649).

### 3.1 The page: `frontend/governance/js/reports.js` (lines 91-112)

```js
  /* Generate New Report: the server uses the latest analysis of the company, so only analysed companies are listed */
  SS.$("#btn-generate").addEventListener("click", function () {
    SS.api.get("/api/companies").then(function (companies) {
      var analysed = companies.filter(function (c) { return !!c.lastAnalysisId; });
      if (!analysed.length) { SS.ui.toast("No company has an analysis yet. Run the Analysis Wizard first.", "alert"); return; }
      SS.ui.modal({
        title: "Generate New Report",
        body: '<div class="field"><label>Company</label><select class="select" id="g-company">' +
              analysed.map(function (c) { return '<option value="' + c.companyId + '">' + SS.esc(c.name) + "</option>"; }).join("") + "</select></div>" +
              '<p class="small muted mt">The report uses the latest analysis for the selected company.</p>',
        buttons: [{ label: "Cancel", cls: "btn-outline" }, { label: "Generate", id: "btn-confirm-generate", onClick: function (close, root) {
          var companyId = Number(SS.$("#g-company", root).value);
          SS.api.busy(SS.$("#btn-confirm-generate", root), SS.api.post("/api/reports", { companyId: companyId })).then(function (rep) {
            close();
            SS.ui.toast(rep.code + " generated for " + rep.company);
            load(rep.reportId);
          }).catch(function (err) { SS.api.formError(root, err); });
          return false;
        } }]
      });
    }).catch(SS.api.toastError);
  });
```

- The button first reads `GET /api/companies` (fresh) and lists **only companies with an analysis** (`lastAnalysisId`),
  because the server needs one. On the seed data that is Northwind Traders, Contoso Retail and Fabrikam Logistics.
- `SS.api.busy` disables the **Generate** button ("Please wait...") until the answer comes, so a double click cannot send
  two requests.
- An error answer is shown by `SS.api.formError` as a red box at the top of the dialog; the dialog stays open.
- On success: the toast, then `load(rep.reportId)` (lines 33-41) reads `GET /api/reports` again and `select(id)` (lines 55-62)
  reads `GET /api/reports/{id}` for the preview.

### 3.2 The data layer: `frontend/js/api.js` (lines 103-133)

```js
  function request(method, path, body, form) {
    var headers = { "Accept": "application/json" };
    var token = SS.session.token();
    if (token) headers.Authorization = "Bearer " + token;
    var opts = { method: method, headers: headers, cache: "no-store" };
    if (form) opts.body = form;   // multipart: the browser sets the Content-Type with the boundary
    else if (body !== undefined) { headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }

    return fetch(SS.apiUrl(path), opts).then(function (res) {
      if (res.status === 204) return null;
      var type = res.headers.get("Content-Type") || "";
      var read = type.indexOf("json") > -1 ? res.json() : res.text();
      return read.then(function (data) {
        if (res.ok) return data;
        var problem = typeof data === "object" ? data : { detail: String(data || res.statusText) };
        if (handleAuthFailure(res.status, problem)) return new Promise(function () { /* page is changing */ });
        throw new ApiError(res.status, problem.detail || problem.title || ("Error " + res.status), problem);
      });
...
  SS.api = {
    ApiError: ApiError,
    get: function (path) { return request("GET", path); },
    post: function (path, body) { return request("POST", path, body === undefined ? {} : body); },
```

The token comes from `sessionStorage`, which `SS.session.start` fills at login (closing the tab = logged out).
`SS.apiUrl(path)` turns `/api/reports` into `http://localhost:5080/api/reports` (`API_BASE` from `frontend/js/config.js`,
see 1.1). `cache: "no-store"` makes every screen read fresh data. A 401 sends the user back to the frontend's own
`login.html`; a 403 "temporary password" sends them to the password page (`handleAuthFailure`, lines 82-95). Any other
error is thrown as `SS.api.ApiError` with the server's `detail` text. If the backend cannot be reached at all, the error
is "Cannot reach the SecureShift API at http://localhost:5080 ...".

The HTTP request that leaves the browser (the page is on http://localhost:5500, so the browser adds `Origin`; before it,
the browser sends a CORS "preflight" `OPTIONS /api/reports`, which the API answers with
`Access-Control-Allow-Origin: http://localhost:5500`):

```http
POST /api/reports HTTP/1.1
Host: localhost:5080
Origin: http://localhost:5500
Accept: application/json
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIyNSIsInJvbGUiOiJjbG91ZGFkbWluIi...
Content-Type: application/json

{"companyId":1}
```

The JWT carries 3 facts: `sub` = 25 (user id), `role` = `cloudadmin`, `name` = Aarav Mehta (`TokenService.Create`,
`backend/src/SecureShift.Api/Security/Security.cs`, lines 139-152).

### 3.3 The fresh user check: `backend/src/SecureShift.Api/Security/Security.cs` (lines 75-90)

```csharp
        var user = await auth.GetUserAsync(userId);
        if (user is null || user.Status != "Active") { context.Fail(new AuthorizationFailureReason(this, DenyReasons.Inactive)); return; }
        if (user.Role.RoleCode != roleInToken) { context.Fail(new AuthorizationFailureReason(this, DenyReasons.RoleChanged)); return; }

        var endpoint = http.HttpContext?.GetEndpoint();
        if (user.MustChangePassword && endpoint?.Metadata.GetMetadata<AllowTemporaryPasswordAttribute>() is null)
        {
            context.Fail(new AuthorizationFailureReason(this, DenyReasons.MustChangePassword));
            return;
        }
        if (requirement.Roles.Count > 0 && !requirement.Roles.Contains(user.Role.RoleCode))
        {
            context.Fail(new AuthorizationFailureReason(this, DenyReasons.WrongRole));
            return;
        }
        if (http.HttpContext is not null) http.HttpContext.Items[UserItem] = user;
```

`ReportsController` has `[Authorize(Policy = Policies.CloudAdmin)]`; that policy lets only the role code `cloudadmin`
through (`Policies.Roles`, line 36). `AuthService.GetUserAsync` (`backend/src/SecureShift.Application/Services/AuthService.cs`,
lines 186-190) reads the user with a new DbContext and `AsNoTracking()`. The user that was read is stored in
`HttpContext.Items`; `this.MeId()` in the controller (line 215) returns that user's id, never a value from the request.

### 3.4 The controller: `backend/src/SecureShift.Api/Controllers/GovernanceControllers.cs` (lines 306-340)

```csharp
/// <summary>Reports (governance/js/reports.js): generate a report from the latest analysis of a company, then view / print / download it.</summary>
[ApiController]
[Route("api/reports")]
[Authorize(Policy = Policies.CloudAdmin)]
public sealed class ReportsController(GovernanceService gov) : ControllerBase
{
...
    /// <summary>"Generate New Report" from the latest analysis of the company.</summary>
    [HttpPost]
    public async Task<ReportRow> Generate(GenerateReportRequest body)
    {
        var r = await gov.GenerateReportAsync(body.CompanyId, this.MeId());
        return ReportRow.From((await gov.ReportAsync(r.ReportId))!);
    }
}
```

`ReportsController` has exactly 4 actions: `List` (GET), `Get` (GET {id}), `Html` (GET {id}/html) and `Generate` (POST).
`GenerateReportRequest(int CompanyId)` is in `backend/src/SecureShift.Api/Contracts/GovernanceContracts.cs` (line 137). After the
save, the controller reads the report **again** (`gov.ReportAsync`, a new DbContext) and turns it into a `ReportRow`.

### 3.5 The service: `backend/src/SecureShift.Application/Services/Governance/GovernanceService.cs` (lines 343-363)

```csharp
    /// <summary>reports.js "Generate New Report": uses the latest analysis of the company; RPT-(highest number + 1).</summary>
    public async Task<Report> GenerateReportAsync(int companyId, int actorId)
    {
        await using var db = await NewDbAsync();
        await using var tx = await db.Database.BeginTransactionAsync();
        var company = await db.Companies.FirstOrDefaultAsync(c => c.CompanyId == companyId) ?? throw new UserFacingException("Company not found.");
        var latest = await db.Analyses.Where(a => a.CompanyId == companyId).OrderByDescending(a => a.RunAt).ThenByDescending(a => a.AnalysisId).FirstOrDefaultAsync()
                     ?? throw new UserFacingException($"{company.CompanyName} has no analysis yet. Run the Analysis Wizard first.");
        var numbers = (await db.Reports.Select(r => r.Code).ToListAsync())
            .Select(c => int.TryParse(Regex.Replace(c, "[^0-9]", ""), out var n) ? n : 0).DefaultIfEmpty(1110);
        var report = new Report
        {
            Code = "RPT-" + (numbers.Max() + 1), AnalysisId = latest.AnalysisId, IdentityCount = latest.IdentityCount ?? 0,
            AvgScore = latest.AvgScore ?? 0, HighRiskCount = latest.HighRiskCount ?? 0, GeneratedBy = actorId, GeneratedAt = UtcNow,
        };
        db.Reports.Add(report);
        Audit.Add(db, actorId, "Report Generated", report.Code, $"{company.CompanyName} · {latest.Code}", UtcNow);
        await db.SaveChangesAsync();
        await tx.CommitAsync();
        return report;
    }
```

Step by step:
1. `NewDbAsync()` (`backend/src/SecureShift.Application/Services/Common.cs`, line 75) = `factory.CreateDbContextAsync()`: a **new
   DbContext** for this action only.
2. `BeginTransactionAsync()` opens **one transaction** for everything below.
3. The company must exist, else "Company not found." (404). Its **latest** analysis is taken (newest `RunAt`), else
   "<company> has no analysis yet. Run the Analysis Wizard first." (400).
4. The new code: the numbers of all report codes (seed: RPT-1110, RPT-1103, RPT-1027, RPT-1020) -> highest 1110 -> **RPT-1111**
   (same rule as the prototype's reports.js; with no report at all it starts at RPT-1111).
5. The report copies the identity count, average score and high-risk count of the analysis. `GeneratedAt = UtcNow` is a
   UTC `DateTime` (Npgsql accepts only `Kind = Utc` for `timestamptz`).
6. `Audit.Add` (`backend/src/SecureShift.Application/Services/Common.cs`, lines 51-63) adds an `AuditLog` to the **same** DbContext:
   ```csharp
   public static void Add(SecureShiftDbContext db, int userId, string action, string? target, string? detail, DateTime utcNow)
   {
       db.AuditLogs.Add(new Data.Models.Generated.AuditLog
       {
           UserId = userId,
           Action = Cut(action, 50)!,
           Target = Cut(target, 150),
           Detail = Cut(detail, 500),
           CreatedAt = utcNow,
       });
   }
   ```
7. One `SaveChangesAsync()` writes both rows; `CommitAsync()` makes them permanent together. If anything fails before the
   commit, `await using` disposes the transaction without a commit = rollback: neither the report nor the audit row is saved.

### 3.6 The SQL that runs

Who writes which SQL:
- **Every SELECT and both INSERTs below are generated by EF Core** (Npgsql provider) from the LINQ above and from the
  2 new tracked entities. In this flow no SQL is written by hand. (For comparison: the one hand-written query in the
  business services is the `SELECT ... FOR UPDATE` row lock of the Executive decision, `Mod/PlanningService.cs` line 234.)
- **`BEGIN` / `COMMIT`** come from `db.Database.BeginTransactionAsync()` (line 347) and `tx.CommitAsync()` (line 361).
- **The two INSERTs are what EF Core sends at `SaveChangesAsync()` (line 360)**: `INSERT INTO dev."Reports" ... RETURNING "ReportId"`
  and `INSERT INTO dev."AuditLogs" ... RETURNING "AuditLogId"`, sent together as one batch. `RETURNING` gives back the new
  identity value, which EF puts into `report.ReportId` (that is how the controller knows the id 5).

Shown as EF Core logs it (category `Microsoft.EntityFrameworkCore.Database.Command`), shortened: `...` = more columns.
EF Core's own transaction bookkeeping (for example a savepoint before the batch) is logged as a transaction event, not as
SQL, and is left out.

```sql
-- (a) ActiveUserHandler -> AuthService.GetUserAsync(25): its own DbContext, no transaction
SELECT u."UserId", u."Code", ..., u."Status", u."MustChangePassword", r."RoleId", r."RoleCode", ...
FROM dev."Users" AS u
INNER JOIN dev."Roles" AS r ON u."RoleId" = r."RoleId"
WHERE u."UserId" = @__userId_0
LIMIT 1;

-- (b) GovernanceService.GenerateReportAsync(companyId: 1, actorId: 25)
BEGIN;                                                         -- db.Database.BeginTransactionAsync()
SELECT c."CompanyId", c."CompanyName", c."CreatedAt", c."CreatedBy", c."Subscriptions", c."TenantId"
FROM dev."Companies" AS c
WHERE c."CompanyId" = @__companyId_0
LIMIT 1;                                                       -- the company
SELECT a."AnalysisId", a."Code", a."CompanyId", ..., a."IdentityCount", a."AvgScore", a."HighRiskCount", a."RunAt", ...
FROM dev."Analyses" AS a
WHERE a."CompanyId" = @__companyId_0
ORDER BY a."RunAt" DESC, a."AnalysisId" DESC
LIMIT 1;                                                       -- its latest analysis = AN-2026-1110
SELECT r."Code" FROM dev."Reports" AS r;                       -- the codes so far -> RPT-1111

-- SaveChangesAsync(): generated by EF Core, the 2 new rows in one batch
INSERT INTO dev."Reports" ("AnalysisId", "AvgScore", "Code", "GeneratedAt", "GeneratedBy", "HighRiskCount", "IdentityCount")
VALUES (@p0, @p1, @p2, @p3, @p4, @p5, @p6)
RETURNING "ReportId";
INSERT INTO dev."AuditLogs" ("Action", "CreatedAt", "Detail", "Target", "UserId")
VALUES (@p7, @p8, @p9, @p10, @p11)
RETURNING "AuditLogId";
COMMIT;                                                        -- tx.CommitAsync()

-- (c) the controller reads the report again: GovernanceService.ReportsAsync(), new DbContext, AsNoTracking, one query
SELECT r."ReportId", r."Code", ..., a."Code", a."PeriodFrom", a."PeriodTo", c."CompanyName", u."FullName", ...
FROM dev."Reports" AS r
INNER JOIN dev."Analyses" AS a ON r."AnalysisId" = a."AnalysisId"
INNER JOIN dev."Companies" AS c ON a."CompanyId" = c."CompanyId"
INNER JOIN dev."Users" AS u ON r."GeneratedBy" = u."UserId"
ORDER BY r."GeneratedAt" DESC, r."ReportId" DESC;
```

The parameter values in this example:

| Parameter | Column | Value |
|---|---|---|
| @p0 | Reports.AnalysisId | 1 (AN-2026-1110) |
| @p1 | Reports.AvgScore | 54.00 |
| @p2 | Reports.Code | 'RPT-1111' |
| @p3 | Reports.GeneratedAt | now (UTC) |
| @p4 | Reports.GeneratedBy | 25 (Aarav Mehta) |
| @p5 | Reports.HighRiskCount | 37 |
| @p6 | Reports.IdentityCount | 128 |
| @p7 | AuditLogs.Action | 'Report Generated' |
| @p8 | AuditLogs.CreatedAt | now (UTC) |
| @p9 | AuditLogs.Detail | 'Northwind Traders · AN-2026-1110' |
| @p10 | AuditLogs.Target | 'RPT-1111' |
| @p11 | AuditLogs.UserId | 25 |

### 3.7 The database rules: `backend/database/postgres/01_create_secureshift_in_dev.sql` (lines 224-234)

```sql
CREATE TABLE dev."Reports" (
    "ReportId"      INTEGER GENERATED BY DEFAULT AS IDENTITY CONSTRAINT "PK_Reports" PRIMARY KEY,
    "Code"          VARCHAR(20)  NOT NULL,   -- RPT-1110
    "AnalysisId"    INTEGER      NOT NULL CONSTRAINT "FK_Reports_Analyses" REFERENCES dev."Analyses" ("AnalysisId"),
    "IdentityCount" INTEGER      NOT NULL,
    "AvgScore"      DECIMAL(5,2) NOT NULL,
    "HighRiskCount" INTEGER      NOT NULL,
    "GeneratedBy"   INTEGER      NOT NULL CONSTRAINT "FK_Reports_Users" REFERENCES dev."Users" ("UserId"),
    "GeneratedAt"   TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UQ_Reports_Code" UNIQUE ("Code")
);
```

The database checks by itself: `UQ_Reports_Code` (two reports can never get the same code, even if two Cloud Admins
click Generate at the same moment), `FK_Reports_Analyses` and `FK_Reports_Users` (the analysis and the user must exist).
The audit table is `dev."AuditLogs"` (same file, lines 70-77, `FK_AuditLogs_Users`). If a rule fires, the INSERT fails, the
transaction is rolled back, and `ApiExceptionHandler` answers 400 "The database refused the change: duplicate key value
violates unique constraint "UQ_Reports_Code" (rule UQ_Reports_Code). Nothing was saved."

### 3.8 The response and what the page shows

`ReportRow` (`backend/src/SecureShift.Api/Contracts/GovernanceContracts.cs`, lines 126-132) is a small response record, never the
entity. ASP.NET Core writes it as camelCase JSON (the CORS header lets the page on :5500 read the answer):

```http
HTTP/1.1 200 OK
Access-Control-Allow-Origin: http://localhost:5500
Content-Type: application/json; charset=utf-8

{"reportId":5,"code":"RPT-1111","analysisId":1,"analysisCode":"AN-2026-1110","period":"08/12/2026 - 11/09/2026",
 "companyId":1,"company":"Northwind Traders","date":"12/02/2026","identities":128,"avgScore":54.00,"highRisk":37}
```

| Field | Comes from |
|---|---|
| reportId, code | `Reports.ReportId` (from `RETURNING`), `Reports.Code` |
| analysisId, analysisCode | `Reports.AnalysisId`, `Analyses.Code` |
| period | `Analyses.PeriodFrom` - `Analyses.PeriodTo` (MM/dd/yyyy) |
| companyId, company | `Analyses.CompanyId`, `Companies.CompanyName` |
| date | `Reports.GeneratedAt` as a date in the app time zone (India; the day it was generated) |
| identities, avgScore, highRisk | `Reports.IdentityCount`, `Reports.AvgScore`, `Reports.HighRiskCount` |

What the page shows:
1. The dialog closes and the toast says **"RPT-1111 generated for Northwind Traders"**.
2. `GET /api/reports`: the list "Generated Reports" now has 5 reports; **RPT-1111** is on top (newest first) and selected:
   Report ID RPT-1111 · Company Northwind Traders · Date 12/02/2026 · Identities 128 · Avg Score 54.00 · **View**.
3. `GET /api/reports/5` (`ReportsController.Get` -> `ReportDetailAsync`, from `vw_IdentityRisk`): the title "Report Preview -
   RPT-1111" and the preview "Cloud Governance Report · RPT-1111", "Northwind Traders · 12/02/2026", 128 identities / 54.00 avg
   score / 37 high-risk unused, **Fix First** = the 3 highest scores (svc-webapp-deploy 91, rahul.verma 88, svc-github-ci 84) and
   **Score by risk band** (High (70-100) = 6, Medium (40-69), Low (0-39)).
4. **Open Full Report**, **Print** and **Download** use `GET /api/reports/5/html`: one HTML page made by the server
   ("Cloud Governance Report", "RPT-1111 · Northwind Traders · Generated 12/02/2026", every identity of the analysis).
   Download saves it as `RPT-1111.html`.
5. On the Companies page, **Open** on Northwind Traders shows RPT-1111 next to AN-2026-1110 in the analysis history.
6. The Super Admin's **Audit Logs** page shows the row "Report Generated" · RPT-1111 · "Northwind Traders · AN-2026-1110".

### 3.9 Other answers of this endpoint

| Status | When | `detail` text |
|---|---|---|
| 401 | no / expired token; the account was deactivated; the role was changed | e.g. "Your account is no longer active. You have been logged out." |
| 403 | not a Cloud Admin (e.g. the Executive) | "You do not have access to this page." |
| 403 | the temporary password was not changed yet | "You are using a temporary password. Change your password first." |
| 404 | the company id does not exist | "Company not found." |
| 400 | the company has no analysis (the dialog never offers it; only a direct call can do this, e.g. Tailspin Airlines = company 4 in the seed) | "Tailspin Airlines has no analysis yet. Run the Analysis Wizard first." |
| 400 | a database rule refused the INSERT | "The database refused the change: ... (rule UQ_Reports_Code). Nothing was saved." |

In every refused case nothing is saved: no report, no audit row.

## 4. Second example: Book an Appointment (no login) -> the Admin sees it

Story: a visitor on the landing page (`index.html`, not logged in) clicks **Book an Appointment**, fills Full Name, Work
Email, Product (Cloud Governance / Application Modernization - EMDT / Both) and Preferred Date, and clicks **Book Demo**.

```
 frontend/index.html + js/pages/landing.js   (http://localhost:5500)
   1 checks the 4 fields in the browser (red text under a wrong field)
   2 SS.api.post("/api/appointments", {...})   no token: the landing page is public
        |
        v
 AppointmentsController.Book  ([AllowAnonymous]; the class itself has [Authorize(Policy = Policies.Admin)])
        |
        v
 AppointmentService.CreateAsync   (backend/src/SecureShift.Application/Services/AppointmentService.cs)
   3 checks every field again: name 3-100 letters / spaces / . ' -, valid email (max 150),
     product one of the 3, date yyyy-MM-dd, not in the past, at most 12 months ahead (India time)
   4 BEGIN
       INSERT dev."Appointments" (FullName, WorkEmail, Product, PreferredDate, Status = 'New', CreatedAt)
       SELECT the first active Admin (else Super Admin)          -> dev."Users", dev."Roles"
       INSERT dev."AuditLogs" ("Appointment Booked", UserId = that Admin,
              Detail "Booked by a visitor on the public landing page (no login) · ...")
     COMMIT
        |
        v
   5 201 Created {appointmentId, fullName, product, preferredDate, message}
     -> only now the page closes the form and shows "Appointment booked" + the message + "Reference #N"
```

- **Why the audit row is under the Admin:** `AuditLogs.UserId` is NOT NULL and a foreign key to `Users`, and a visitor
  has no user row. So the row is written under the person who receives the requests (the first active Admin), and the
  Detail says the visitor booked it.
- **Errors:** a wrong field -> `400` with one line per field ("Work Email: ..."), shown under that field; nothing is
  saved. Table missing (faculty DB before `run\db-migrate.bat`) -> `503` "The database is not up to date ... Run
  'db migrate' once (run\db-migrate.bat). Nothing was saved."
- **The Admin's side:** Sachin Kumar (Admin) opens **Appointments** in the sidebar -> `GET /api/appointments` ->
  `AppointmentService.ListAsync` (newest first, search by name / email / product, status filter). The **Mark As**
  dropdown -> `PUT /api/appointments/{id}/status {"status": "Contacted"}` -> `SetStatusAsync` updates the row and writes
  "Appointment Updated" ("Status New → Contacted") in one transaction. Every other role gets `403` (and the page sends
  them home); no token gets `401`.
- **The table:** `backend/database/postgres/migrations/V003__appointments.sql` (also in `01`): `AppointmentId` (identity, PK),
  `FullName`, `WorkEmail`, `Product` (CHECK: the 3 products), `PreferredDate` (date), `Status` (default 'New', CHECK: New /
  Contacted / Closed), `CreatedAt` (timestamptz). EF Core entity `Appointment` / `db.Appointments`.
