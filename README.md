# SecureShift

**Secure your cloud. Modernize your applications.** A TCS training project (Cloud domain): one web app + one console app,
both on the same .NET 8 business logic and the same PostgreSQL database.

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

## Run it (Windows, PowerShell)

You need the .NET 8 SDK and a PostgreSQL database with the empty schema `dev` (no admin rights? use
`scripts\windows\setup-postgres-portable.ps1`, see [docs/backend/TCS_LAPTOP_SETUP.md](docs/backend/TCS_LAPTOP_SETUP.md)).

```powershell
$env:ConnectionStrings__SecureShiftDb = "Host=127.0.0.1;Port=5434;Database=secureshift;Username=postgres;Password=YOUR_PASSWORD"
dotnet run --project src\SecureShift.Console -- db setup     # only once, on a brand-new EMPTY schema dev (569 rows)
dotnet run --project src\SecureShift.Api                     # the WEB app: open http://localhost:5080 (API docs: /swagger)
dotnet run --project src\SecureShift.Console                 # the CONSOLE app: same logins, same data
```

On the **faculty database** (already created and seeded) skip `db setup`. Run **one** command there, **once** (agreed with
the team): `dotnet run --project src\SecureShift.Console -- db migrate` (in the ready-to-run zip: `run\db-migrate.bat`).
It records the baseline and adds the new `Appointments` table (migration `V003`); nothing else changes. After that just
set the connection string and run the web or console app. Never run `db setup` / `db seed` there.

The public landing page has a **Book an Appointment** form (no login). Each request is saved in `dev."Appointments"` and
the **Admin** sees it on the **Appointments** page.

No .NET and no internet on the demo laptop? Use the offline package (`SecureShift-offline.zip`, made by
`scripts\windows\make-offline-package.ps1`): unzip, then `run.ps1` (console) or `run-web.ps1` (web).

## How it is built

```
browser page (wwwroot/*.html)  ->  js/api.js (fetch + JWT)  ->  SecureShift.Api controller  \
console menu (SecureShift.Console)                                                          ->  SecureShift.Application service  ->  EF Core  ->  PostgreSQL (schema dev)
```

| Folder | What is in it |
|---|---|
| `src/SecureShift.Data` | EF Core model, **scaffolded** from the database (`Models/Generated`, `Context/Generated` - never edited by hand) |
| `src/SecureShift.Application` | **All** business logic: login, users, governance analysis and scoring, reports, EMDT formulas, plans |
| `src/SecureShift.Api` | ASP.NET Core 8 Web API (21 controllers, JWT, role policies) + the web pages in `wwwroot` (the original prototype, now on the API) |
| `src/SecureShift.Console` | The console app (numbered menus) + the `db` commands (setup, migrate, status ...) |
| `database/postgres` | SQL scripts: 01 create, 02 seed, 03 verify, 04 migration history, `migrations/` (`V003__appointments.sql`: the Appointments table; a fresh `db setup` has 29 tables) |
| `samples/governance` | Sample input files: Northwind Traders, **CareWell Hospitals** (a new company), `bad/` (error demo) |
| `tests/SecureShift.Tests` | xUnit: formulas vs. the prototype, database, console menus, **Web API** integration tests |
| `tests/web` | **Playwright** browser tests, one spec per role + public page, appointments and responsive layout (+ the web demo recording) |
| `tests/e2e` | Console end-to-end scripts (keystrokes piped into the real app) |

## Read next

| Question | Document |
|---|---|
| Whose data is it, where do the 3 JSON files come from, how do users get in? | [docs/DATA_FLOW.md](docs/DATA_FLOW.md) |
| What happens when a NEW company (e.g. a hospital) wants SecureShift? | [docs/demo/ONBOARD_NEW_COMPANY.md](docs/demo/ONBOARD_NEW_COMPANY.md) |
| How does a click in the browser reach the database? | [docs/FULLSTACK_FLOW.md](docs/FULLSTACK_FLOW.md) |
| Likely review questions with short answers | [docs/FACULTY_QA.md](docs/FACULTY_QA.md) |
| Run, build, test, change the database (beginner guide) | [docs/backend/RUNNING.md](docs/backend/RUNNING.md) |
| Using every screen | [docs/backend/USER_GUIDE.md](docs/backend/USER_GUIDE.md) |
| Decisions and progress log | [docs/backend/PROGRESS.md](docs/backend/PROGRESS.md) |
| The original HTML prototype (v2-v7 change log) | [docs/PROTOTYPE_README.md](docs/PROTOTYPE_README.md) |
| Demo videos | GitHub releases [`fullstack-demo`](https://github.com/Yashvardhandhondge/Minrole/releases/tag/fullstack-demo) (web + console, chapters: [docs/demo/fullstack/CHAPTERS.md](docs/demo/fullstack/CHAPTERS.md)), `sprint4-demo`, [`demo-full`](https://github.com/Yashvardhandhondge/Minrole/releases/tag/demo-full) (console, every menu option: [docs/demo/full/](docs/demo/full/)) |
