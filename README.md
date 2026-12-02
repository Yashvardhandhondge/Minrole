# SecureShift

**Secure your cloud. Modernize your applications.** A TCS training project (Cloud domain): one web app + one console app,
both on the same .NET 8 business logic and the same PostgreSQL database. The web app is two separate parts: the
**backend** (`backend/`, ASP.NET Core 8 Web API on http://localhost:5080) and the **frontend** (`frontend/`, only HTML / CSS /
JavaScript on http://localhost:5500), which calls the API by its URL.

| Product | What it does |
|---|---|
| **Cloud Governance** | A customer company gives us 3 files exported from its Azure tenant. SecureShift compares the permissions every identity was **given** with the permissions it really **used** in a fixed period, gives each identity a 0-100 over-privilege score, lists the dangerous unused permissions and builds a least-privilege custom role. The Cloud Admin generates a report for the company (view, print, download). |
| **Application Modernization (EMDT)** | Onboards enterprises, classifies them (EMSI score, category, price plan), maps applications, components and dependencies (digital twin), assesses Technical Debt and Governance Risk, simulates a modernization strategy and sends the plan to an Executive for approval. |

## The 5 roles

| Role | Product | Who it is | What they do | Seeded login |
|---|---|---|---|---|
| **Super Admin** | Modernization | SecureShift platform admin | Manages the platform users (add, edit, role, deactivate, reset password), audit logs | arya.mujumdar@secureshift.io / `Super@2026` |
| **Admin** | Modernization | SecureShift consultant | Enterprises, EMSI classification, application inventory, components, dependencies, digital twin, **Appointments** (the "Book an Appointment" requests from the landing page) | sachin.kumar@secureshift.io / `Admin@2026` |
| **Architect** | Modernization | SecureShift architect | Assessments, simulations, modernization plans (draft, submit) | amanjeet.sharma@secureshift.io / `Architect@2026` |
| **Executive** | Modernization | Decision maker | Approves or rejects submitted plans (a reason is required to reject) | shivanand.kumatekar@secureshift.io / `Exec@2026` |
| **Cloud Admin** | Governance | SecureShift cloud security analyst | Companies, Analysis Wizard (the 3 JSON files), identities, findings, generated roles, rules, high-risk patterns, reports (generate, view, print, download), notifications | aarav.mehta@secureshift.io / `Cloud@2026` |

All other seeded users have the password `Welcome@2026` and must change it at the first login.
Northwind Traders, Contoso Retail, CareWell Hospitals ... are **fictional** sample companies.

## Run it from source (Windows, PowerShell)

You need the .NET 8 SDK and a PostgreSQL database with the schema `dev` (no admin rights? use
`backend\scripts\windows\setup-postgres-portable.ps1`, see [backend/docs/backend/TCS_LAPTOP_SETUP.md](backend/docs/backend/TCS_LAPTOP_SETUP.md)).
Run the commands in the repository root (the folder with `backend\` and `frontend\`):

```powershell
$env:ConnectionStrings__SecureShiftDb = "Host=127.0.0.1;Port=5432;Database=secureshift;Username=postgres;Password=<password>"
dotnet build backend\SecureShift.sln
dotnet run --project backend\src\SecureShift.Api                                   # backend  http://localhost:5080 (/swagger)
dotnet run --project backend\tools\SecureShift.FrontendHost -- frontend 5500        # frontend http://localhost:5500   (second window)
```

Then open **http://localhost:5500** and log in. The backend serves no pages (http://localhost:5080/ only answers
`{"name":"SecureShift API","swagger":"/swagger"}`).

- **Other ways to serve the frontend:** VS Code "Live Server" on port 5500 (open the `frontend` folder; Live Server uses
  http://127.0.0.1:5500, which is allowed), or `python -m http.server 5500 --directory frontend` (if Python exists).
- **Another backend URL:** edit `frontend\js\config.js` (`API_BASE`, the one place that says where the API is).
- **Another frontend URL / port:** add it to `Cors:AllowedOrigins` (backend `appsettings.json`, or the environment variable
  `Cors__AllowedOrigins__0=http://myhost:8080`).
- **The console app** (same logins, same data): `dotnet run --project backend\src\SecureShift.Console`.
- **Database commands:** `dotnet run --project backend\src\SecureShift.Console -- db status` (also `db migrate`, `db setup` ...).
  A brand-new EMPTY schema `dev`: `db setup` once (29 tables, 569 rows).

On the **faculty database** (already created and seeded) never run `db setup` / `db seed`. Run **one** command there,
**once** (agreed with the team): `dotnet run --project backend\src\SecureShift.Console -- db migrate` (in the ready-to-run
zip: `run\db-migrate.bat`). It records the baseline and adds the new `Appointments` table (migration `V003`); nothing else
changes. After that just set the connection string and run the backend + frontend or the console app.

The public landing page has a **Book an Appointment** form (no login). Each request is saved in `dev."Appointments"` and
the **Admin** sees it on the **Appointments** page.

## Tests

```powershell
dotnet test backend\SecureShift.sln            # 223 xUnit tests (needs ConnectionStrings__SecureShiftDb, a PostgreSQL)
cd tests\web; npm ci; npx playwright test       # 55 Playwright tests in a real browser (see below)
```

Playwright uses `BASE_URL` (the frontend, default http://localhost:5500) and `API_URL` (the backend, default
http://localhost:5080). `playwright.config.js` starts both apps (the API and the FrontendHost) unless they already run; the
backend needs `ConnectionStrings__SecureShiftDb` pointing to a **fresh** database (`db setup`). GitHub Actions
(`.github/workflows/ci.yml`) runs everything on every push with a real `postgres:16`. Details:
[backend/docs/backend/RUNNING.md](backend/docs/backend/RUNNING.md).

## The ready-to-run zip

`SecureShift-project.zip` (nothing to build, only the .NET 8 runtime): `README.md`, `HOW-IT-CONNECTS.md`, `TEST-FLOWS.md`,
`backend/` (the source), `frontend/` (the pages), `presentation/` (PDF guides) and `run/` (`api/`, `db-tool/`,
`frontend-host/`, `start-backend.bat`, `start-frontend.bat`, `db-migrate.bat`, `START-HERE.txt`; sources in
`backend/scripts/run/`). On a TCS laptop:

1. Open a Command Prompt in `run\` and set the connection (the real password instead of `<password>`; never saved to a file):
   `set "ConnectionStrings__SecureShiftDb=Host=<faculty host>;Port=5432;Database=<faculty database>;Username=<faculty user>;Password=<password>"`
2. `db-migrate.bat` once (one person only: adds the Appointments table on the faculty DB).
3. `start-backend.bat` (same window; it asks nothing).
4. `start-frontend.bat` (double-click).
5. Open http://localhost:5500.

No .NET SDK, no internet and no database on the demo laptop? Use the offline package (`SecureShift-offline.zip`, made by
`backend\scripts\windows\make-offline-package.ps1`: console app, API, `frontend\`, `frontend-host\`, portable-PostgreSQL scripts):
unzip, then `run.ps1` (console) or `run-web.ps1` (starts the API on :5080 and the frontend on :5500, opens :5500).

## How it is built

```
browser page (frontend/*.html, :5500)  ->  js/api.js fetch(API_BASE + "/api/...", JWT)  ->  CORS  ->  SecureShift.Api controller (:5080)  \
console menu (SecureShift.Console)                                                                                                         ->  SecureShift.Application service  ->  EF Core  ->  PostgreSQL (schema dev)
```

```
README.md  HOW-IT-CONNECTS.md  TEST-FLOWS.md  CLAUDE.md
backend/      SecureShift.sln, docker-compose.dev.yml
  src/          SecureShift.Api (Web API only: /api/* and /swagger), SecureShift.Application, SecureShift.Data, SecureShift.Console
  tools/        SecureShift.FrontendHost (a tiny static file server for frontend/, port 5500)
  database/     SQL Server originals (reference) + postgres/ (01 create, 02 seed, 03 verify, 04 history, migrations/)
  samples/      governance/ (Analysis Wizard input files)
  tests/        SecureShift.Tests (xUnit), e2e (console scripts), prototype (prototype-expected.js)
  docs/         backend/ (RUNNING.md, TCS_LAPTOP_SETUP.md, USER_GUIDE.md, PROGRESS.md)
  scripts/      windows/ (run.ps1, run-web.ps1, portable PostgreSQL, offline package), run/ (the zip's run\ files)
frontend/     index.html, login.html, logout.html, profile.html
  css/  js/     config.js (API_BASE), api.js (the only data layer), common/, data/, pages/
  governance/  modernization/
prototype/    the original v7 HTML/CSS/JS prototype = the functional spec (js/data/emdt-calc.js, js/data/*.js)
tests/web/    Playwright browser tests (specs/, tools/, record/)
docs/         DATA_FLOW.md, FACULTY_QA.md, FULLSTACK_FLOW.md, PROTOTYPE_README.md, demo/, presentation/
```

| Folder | What is in it |
|---|---|
| `backend/src/SecureShift.Data` | EF Core model, **scaffolded** from the database (`Models/Generated`, `Context/Generated` - never edited by hand) |
| `backend/src/SecureShift.Application` | **All** business logic: login, users, governance analysis and scoring, reports, EMDT formulas, plans |
| `backend/src/SecureShift.Api` | ASP.NET Core 8 Web API (21 controllers, JWT, role policies, CORS). Serves **no** pages |
| `backend/src/SecureShift.Console` | The console app (numbered menus) + the `db` commands (setup, migrate, status ...) |
| `backend/database/postgres` | SQL scripts: 01 create, 02 seed, 03 verify, 04 migration history, `migrations/` (`V003__appointments.sql`: the Appointments table; a fresh `db setup` has 29 tables) |
| `backend/samples/governance` | Sample input files: Northwind Traders, **CareWell Hospitals** (a new company), `bad/` (error demo) |
| `backend/tests/SecureShift.Tests` | xUnit: formulas vs. the prototype, database, console menus, **Web API** integration tests (incl. CORS) |
| `backend/tests/e2e` | Console end-to-end scripts (keystrokes piped into the real app) |
| `frontend/` | The web pages (the prototype's look; every read / write through `js/api.js`; `js/config.js` = where the API is) |
| `prototype/` | The original v7 prototype, unchanged: the functional spec and the source of the expected numbers for the C# tests |
| `tests/web` | **Playwright** browser tests, one spec per role + public page, appointments and responsive layout (+ the web demo recording) |

## Read next

| Question | Document |
|---|---|
| Whose data is it, where do the 3 JSON files come from, how do users get in? | [docs/DATA_FLOW.md](docs/DATA_FLOW.md) |
| What happens when a NEW company (e.g. a hospital) wants SecureShift? | [docs/demo/ONBOARD_NEW_COMPANY.md](docs/demo/ONBOARD_NEW_COMPANY.md) |
| How does a click in the browser reach the database? | [docs/FULLSTACK_FLOW.md](docs/FULLSTACK_FLOW.md), [HOW-IT-CONNECTS.md](HOW-IT-CONNECTS.md) (every page -> endpoint -> controller -> service -> table) |
| Step-by-step test flows for every role | [TEST-FLOWS.md](TEST-FLOWS.md) |
| Likely review questions with short answers | [docs/FACULTY_QA.md](docs/FACULTY_QA.md) |
| Run, build, test, change the database (beginner guide) | [backend/docs/backend/RUNNING.md](backend/docs/backend/RUNNING.md) |
| Using every console menu | [backend/docs/backend/USER_GUIDE.md](backend/docs/backend/USER_GUIDE.md) |
| Decisions and progress log | [backend/docs/backend/PROGRESS.md](backend/docs/backend/PROGRESS.md) |
| The original HTML prototype (v2-v7 change log) | [docs/PROTOTYPE_README.md](docs/PROTOTYPE_README.md) |
| Demo videos | GitHub releases [`fullstack-demo`](https://github.com/Yashvardhandhondge/Minrole/releases/tag/fullstack-demo) (web + console, chapters: [docs/demo/fullstack/CHAPTERS.md](docs/demo/fullstack/CHAPTERS.md)), `sprint4-demo`, [`demo-full`](https://github.com/Yashvardhandhondge/Minrole/releases/tag/demo-full) (console, every menu option: [docs/demo/full/](docs/demo/full/)) |
