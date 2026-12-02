# SecureShift backend — how to run it

This guide is for Windows and PowerShell. Copy the grey boxes one by one.
Run every command from the **repo root** (the folder that has `backend\` and `frontend\`).
Since 2026-12-03 the repository has two apps: the **backend** in `backend\` (`SecureShift.sln`, the Web API, the console
app, the database scripts, the tests) and the **frontend** in `frontend\` (the web pages, only HTML / CSS / JavaScript).

> **New laptop with only .NET (no Docker, no PostgreSQL)?** Follow [TCS_LAPTOP_SETUP.md](TCS_LAPTOP_SETUP.md):
> one script starts a portable PostgreSQL 16 without admin rights. **What every menu does:** [USER_GUIDE.md](USER_GUIDE.md).
> Live status of the sprint: [PROGRESS.md](PROGRESS.md). Demo videos and the live-demo keystrokes: [docs/demo/](../../../docs/demo/).

```powershell
cd C:\path\to\secure-shift      # change this to where your copy of the repo is
```

---

## 1. Install the .NET 8 SDK (one time)

```powershell
winget install Microsoft.DotNet.SDK.8
```

Close PowerShell and open it again, then check:

```powershell
dotnet --list-sdks
```

You should see a line that starts with `8.0.` (for example `8.0.428`).
Every project uses `net8.0`, because the demo machine (Accops) only has .NET 8.

---

## 2. Tell the app which database to use (the connection string)

`backend/src/SecureShift.Console/appsettings.json` only has **placeholders** (`YOUR_HOST` ...).
Never put a real password in that file — it is committed to Git.

Pick **one** of these two ways. Ask your team lead for the real host, database, user and password.

### Way A — only for this PowerShell window (simplest)

```powershell
$env:ConnectionStrings__SecureShiftDb = "Host=YOUR_HOST;Port=5432;Database=YOUR_DATABASE;Username=YOUR_USERNAME;Password=YOUR_PASSWORD"
```

When you close the window, it is gone. Run it again in a new window.

### Way B — a local file that Git ignores

```powershell
Copy-Item backend\src\SecureShift.Console\appsettings.Local.example.json backend\src\SecureShift.Console\appsettings.Local.json
notepad backend\src\SecureShift.Console\appsettings.Local.json
```

Replace the `YOUR_...` parts and save. `appsettings.Local.json` is in `.gitignore`, so it is never committed.

If both are set, the environment variable (Way A) wins.

> If the server needs SSL, add `;SSL Mode=Require;Trust Server Certificate=true` to the end of the connection string.

---

## 3. Build and check the connection

```powershell
dotnet build backend\SecureShift.sln
dotnet run --project backend/src/SecureShift.Console -- db status
```

`db status` prints the server, database and user, checks the **28 baseline tables, the `Appointments` table (V003) and
the 4 views**, shows the rows per table and the total, and lists the applied migrations. When everything is there it ends
with `[OK] All 29 tables, 4 views and 46 foreign keys are present.` If it says `+ Appointments : MISSING ... -> run: db migrate`,
run `db migrate` once (section 5a).

---

## 4. The database commands

Run them like this: `dotnet run --project backend/src/SecureShift.Console -- <command>`

| Command | What it does | When to use it | Changes data? |
|---|---|---|---|
| `db status` | Shows server, database, user, the 28 baseline tables + `Appointments` / 4 views / 46 foreign keys, rows per table, migrations | Any time | No |
| `db setup` | Runs `01` (create, 29 tables) + `02` (seed) + `04` (migration history), then records the migration files (V003) | Only on a **brand-new, empty** `dev` schema. It refuses if any SecureShift table exists | Yes |
| `db seed` | Runs `02` (loads the 569 sample rows) | Only when all 28 tables exist and are **empty**. It refuses otherwise | Yes |
| `db migrate` | Applies new files from `backend/database/postgres/migrations` (today: `V003__appointments.sql`, later `V004__...`) in order, each in its own transaction, and records them in `dev."__SchemaMigrations"`. If that history table is missing (a database set up by hand, like the faculty DB) it first records the baseline by itself (same as `db baseline`). It refuses a schema without the 28 baseline tables (use `db setup` there) | Once on the faculty DB (adds the Appointments table), and again whenever someone adds a migration file | Yes |
| `db baseline` | Only creates `dev."__SchemaMigrations"` and records "version 1 = baseline". Does not touch any SecureShift table | Rarely needed now: `db migrate` does this step by itself when the history is missing | Only the history table |
| `smoke` | Counts Users / Roles / Companies / Enterprises through EF Core (expected 25 / 5 / 10 / 3) | To prove the app can read the DB | No |
| `help` | Lists the commands | Any time | No |

`setup`, `seed`, `migrate` and `baseline` ask **Type YES to continue**. Type `YES` (capital letters) and press Enter.
Anything else cancels. To skip the question (for scripts), add `--yes`:

```powershell
dotnet run --project backend/src/SecureShift.Console -- db migrate --yes
```

---

## 5. First-time setup

### 5a. The faculty database (already created and seeded by Vedant) — the normal case

**One command, once** (agreed with the team, one person runs it). The faculty database already has the full baseline
schema (28 tables, 4 views, 46 foreign keys, the sample data). Since 2026-12-02 the landing page's **Book an Appointment**
form saves each request in a new table `dev."Appointments"` (migration `V003__appointments.sql`). The faculty DB does not
have that table yet, so set the connection string (step 2) and run `db migrate` one time:

```powershell
dotnet run --project backend/src/SecureShift.Console -- db status      # read-only: "+ Appointments : MISSING ... -> run: db migrate"
dotnet run --project backend/src/SecureShift.Console -- db migrate     # type YES
dotnet run --project backend/src/SecureShift.Console -- db status      # must end: [OK] All 29 tables, 4 views and 46 foreign keys are present.
```

In the ready-to-run zip the same three steps are in **`run\db-migrate.bat`** (it asks for the password without showing it).

What `db migrate` does there: the faculty DB was set up by hand, so it has no migration history yet. `db migrate` first
creates `dev."__SchemaMigrations"` and records version 1 = baseline (no SecureShift table or row is changed), then applies
V003 (creates the empty `Appointments` table) in one transaction. Nothing else changes. Running it a second time just says
the database is up to date.

Until it has run, the app works as before, except appointments: booking or opening the Appointments page gets the message
`The database is not up to date ... Run 'db migrate' once (run\db-migrate.bat)` (HTTP 503) and nothing is saved.

After that, just start the web app (section 6) or the console app (section 6b).

**Never run `db setup` or `db seed` here.** (They would refuse anyway, but do not try.)

To check the connection only, these two commands **read** the database: `db status` and `smoke`.

If someone applied the old migration V002 to a database earlier (it was removed on 2026-12-02), that database still works:
its extra columns and foreign keys are simply not used (`db status` mentions the extra foreign keys), and `db migrate`
applies V003 after it.

### 5b. A brand-new empty database (your own test database)

The schema `dev` must exist first. The app never creates schemas. Ask the DB admin, or in SQLTools / psql run:

```sql
CREATE SCHEMA dev;
```

Then:

```powershell
dotnet run --project backend/src/SecureShift.Console -- db setup       # type YES
dotnet run --project backend/src/SecureShift.Console -- db status
dotnet run --project backend/src/SecureShift.Console -- smoke          # 25 / 5 / 10 / 3
```

You can also run the scripts by hand with psql, in this order:

```powershell
psql "host=YOUR_HOST port=5432 dbname=YOUR_DATABASE user=YOUR_USERNAME" -v ON_ERROR_STOP=1 -f backend/database/postgres/01_create_secureshift_in_dev.sql
psql "host=YOUR_HOST port=5432 dbname=YOUR_DATABASE user=YOUR_USERNAME" -v ON_ERROR_STOP=1 -f backend/database/postgres/02_seed_data_postgresql_dev.sql
psql "host=YOUR_HOST port=5432 dbname=YOUR_DATABASE user=YOUR_USERNAME" -v ON_ERROR_STOP=1 -f backend/database/postgres/03_verify_dev.sql
```

After the 3 scripts the last line of `03` says `VERIFY RESULT: PASS (tables=29, views=4, fks=46, rows=569)`
(29 tables = the 28 baseline tables + `Appointments`; `01` creates it too, it has no sample rows).
These 3 scripts do not create the migration history: before you ever use `db migrate` on this database, run `db baseline`
once (or `04_migration_history.sql`). (`db setup` does all of this in one go.)

---

## 6. Run the web app (browser): backend + frontend

The web app is **two separate apps**. The **backend** (the Web API) answers only `/api/...` and `/swagger` on
http://localhost:5080. The **frontend** (the pages in `frontend\`) runs on http://localhost:5500 and calls the backend by
its URL. Start both, each in its own PowerShell window, from the repo root:

```powershell
$env:ConnectionStrings__SecureShiftDb = "Host=127.0.0.1;Port=5432;Database=secureshift;Username=postgres;Password=<password>"
dotnet build backend\SecureShift.sln
dotnet run --project backend\src\SecureShift.Api                                   # backend  http://localhost:5080 (/swagger)
```

```powershell
dotnet run --project backend\tools\SecureShift.FrontendHost -- frontend 5500        # frontend http://localhost:5500   (second window)
```

Open **http://localhost:5500** and log in (same accounts as the console). The API documentation (Swagger) is at
http://localhost:5080/swagger (in Development, which `dotnet run` uses). http://localhost:5080/ itself only answers
`{"name":"SecureShift API","swagger":"/swagger"}`: the backend serves no pages. The connection string is read the same way
as for the console (`$env:ConnectionStrings__SecureShiftDb` or `backend/src/SecureShift.Api/appsettings.Local.json`, see
`appsettings.Local.example.json`). Only the backend needs it; the frontend is plain files.

Other ways to serve the frontend (any static server works, the links between pages are relative):

- VS Code **Live Server** on port 5500: open the `frontend` folder, right-click `index.html` > Open with Live Server.
  Live Server uses http://127.0.0.1:5500, which the backend allows too.
- `python -m http.server 5500 --directory frontend` (only if Python is installed).

**How the pages find the backend:** `frontend\js\config.js` is the ONE place with the backend URL
(`window.SS_CONFIG = { API_BASE: "http://localhost:5080" };`). Backend on another PC or port: change `API_BASE`, save, F5.
**Which page addresses the backend allows (CORS):** `Cors:AllowedOrigins` in `backend\src\SecureShift.Api\appsettings.json`
(default `http://localhost:5500` and `http://127.0.0.1:5500`). Another frontend URL or port: add it there, or set it for one
window before starting the backend: `$env:Cors__AllowedOrigins__0 = "http://myhost:8080"`.

The ready-to-run zip does the same with `run\start-backend.bat` (the API on :5080; it asks nothing and reads
`ConnectionStrings__SecureShiftDb` from the window) and `run\start-frontend.bat` (serves `..\frontend` on :5500 and opens the
browser). See `run\START-HERE.txt` in the zip (source: `backend\scripts\run\`).

The login token is signed with `Jwt:Key`. Without a key the app makes a random one at every start (fine for a demo: you just
log in again after a restart). To keep logins over restarts, set a long random key:
`$env:Jwt__Key = "some-long-random-text-of-at-least-32-characters"`. Never commit it.

The web app and the console app can run at the same time on the same database: a change in one shows in the other the next
time a page or menu opens.

## 6b. Run the console app

```powershell
dotnet run --project backend/src/SecureShift.Console
```

You get the login screen. After login you only see the menu of your role (Super Admin, Cloud Admin, Admin,
Architect, Executive). Every menu, with the exact keys to type, is in [USER_GUIDE.md](USER_GUIDE.md).
Faster to start (no build check each time): `dotnet build backend\SecureShift.sln -c Release` once, then
`dotnet backend\src\SecureShift.Console\bin\Release\net8.0\SecureShift.Console.dll`.

Leave with `0` (Logout) → `y` → `0` (Exit). `Ctrl+C` or closing the input also exits cleanly.

### Login accounts (seeded)

| Role | Email | Password |
|---|---|---|
| Cloud Admin | aarav.mehta@secureshift.io | Cloud@2026 |
| Super Admin | arya.mujumdar@secureshift.io | Super@2026 |
| Admin | sachin.kumar@secureshift.io | Admin@2026 |
| Architect | amanjeet.sharma@secureshift.io | Architect@2026 |
| Executive | shivanand.kumatekar@secureshift.io | Exec@2026 |

All other seeded users have `Welcome@2026` and must change it at the first login.

---

## 7. On the Accops demo machine

First check what .NET it has:

```powershell
dotnet --list-sdks
dotnet --list-runtimes      # you need a line "Microsoft.NETCore.App 8.0.x"
```

### If Accops has the .NET 8 SDK (`--list-sdks` shows 8.0.x)

```powershell
git clone https://github.com/Yashvardhandhondge/Minrole.git
cd Minrole
git checkout sprint4-console        # or main, after the PR is merged
$env:ConnectionStrings__SecureShiftDb = "Host=YOUR_HOST;Port=5432;Database=YOUR_DATABASE;Username=YOUR_USERNAME;Password=YOUR_PASSWORD"
dotnet run --project backend/src/SecureShift.Console -- db status
dotnet run --project backend/src/SecureShift.Console
```

### If Accops only has the .NET 8 runtime (no SDK)

On **your laptop**, make a ready-to-run folder:

```powershell
dotnet publish backend/src/SecureShift.Console -c Release -o publish\SecureShift
```

Copy the whole `publish\SecureShift` folder to Accops (zip / USB / shared drive).
The SQL scripts are inside it (`database\postgres\...`), so the db commands work there too.
If you have an `appsettings.Local.json`, it is copied into that folder as well — do not share the folder with other people then.

On **Accops**:

```powershell
cd C:\path\to\SecureShift
$env:ConnectionStrings__SecureShiftDb = "Host=YOUR_HOST;Port=5432;Database=YOUR_DATABASE;Username=YOUR_USERNAME;Password=YOUR_PASSWORD"
dotnet SecureShift.Console.dll db status
dotnet SecureShift.Console.dll smoke
dotnet SecureShift.Console.dll
```

---

## 8. How to change the database schema

Never change the tables by hand in SQLTools and never run `dotnet ef migrations`.
Every change is a small SQL file. Full rules: `backend/database/postgres/migrations/README.md`.

1. Make a branch and a new file with the next number. `V003__appointments.sql` already exists, so the next number is
   **V004** (never reuse 2 or 3: some databases already have version 2 recorded from a migration that was removed),
   for example `V004__add_user_nickname.sql`:

   ```powershell
   git checkout -b add-user-nickname
   notepad backend\database\postgres\migrations\V004__add_user_nickname.sql
   ```

   Example content (no `BEGIN` / `COMMIT` — the app adds the transaction):

   ```sql
   ALTER TABLE dev."Users" ADD COLUMN "Nickname" VARCHAR(50) NULL;
   ```

2. Apply it to **your test database** and check:

   ```powershell
   dotnet run --project backend/src/SecureShift.Console -- db migrate
   dotnet run --project backend/src/SecureShift.Console -- db status
   ```

3. Push the file and run the **scaffold** workflow on GitHub (it re-creates the EF Core classes from 01 + all V files):

   ```powershell
   git add backend/database/postgres/migrations/V004__add_user_nickname.sql
   git commit -m "V004: add user nickname"
   git push -u origin add-user-nickname
   gh workflow run scaffold.yml --ref add-user-nickname
   ```

4. Wait for it, download the result and copy it over the old generated files:

   ```powershell
   Start-Sleep -Seconds 10
   $run = gh run list --workflow scaffold.yml --branch add-user-nickname --limit 1 --json databaseId --jq '.[0].databaseId'
   gh run watch $run
   gh run download $run -n scaffold-output -D scaffold-output
   Remove-Item -Recurse -Force backend\src\SecureShift.Data\Models\Generated, backend\src\SecureShift.Data\Context\Generated
   Copy-Item -Recurse scaffold-output\src\SecureShift.Data\Models\Generated backend\src\SecureShift.Data\Models\
   Copy-Item -Recurse scaffold-output\src\SecureShift.Data\Context\Generated backend\src\SecureShift.Data\Context\
   Remove-Item -Recurse -Force scaffold-output
   dotnet build backend\SecureShift.sln
   ```

   (The workflow runs in `backend\`, so the artifact starts at `src\...`; copy it into `backend\src\...` as shown.)

5. Commit the new generated files and open a pull request:

   ```powershell
   git add backend/src/SecureShift.Data
   git commit -m "Re-scaffold EF models after V004"
   git push
   ```

6. After the PR is merged, one person runs `db migrate` on the faculty DB (it records the baseline by itself if needed).

Never edit the files in `Models/Generated` or `Context/Generated` by hand — the next scaffold would overwrite them.
Extra code for a generated class goes in a partial class in `backend/src/SecureShift.Data/Partials/`.

---

## 9. Run the tests

The unit tests need nothing. The database tests need a **freshly seeded** database
(use your own test DB, not the faculty DB — on a DB that people use, the row counts are different).

```powershell
$env:ConnectionStrings__SecureShiftDb = "Host=YOUR_HOST;Port=5432;Database=YOUR_TEST_DATABASE;Username=YOUR_USERNAME;Password=YOUR_PASSWORD"
dotnet test backend\SecureShift.sln          # 223 xUnit tests
```

Only the unit tests (no database):

```powershell
dotnet test backend\SecureShift.sln --filter "FullyQualifiedName~MigrationServiceTests|FullyQualifiedName~FormulaTests|FullyQualifiedName~GovernanceInputTests"
```

> After moving folders (or switching to a branch from before 2026-12-03), delete the old `bin\` and `obj\` folders under
> `backend\` first. A stale build file there still points at the old `wwwroot` folder, and the Web API tests then fail with
> `DirectoryNotFoundException`.

The database user must be allowed to `CREATE DATABASE`: tests that write data make their own fresh database
(CREATE DATABASE + db setup) and drop it at the end, so the shared seeded database is never changed.

What the tests cover:

- **Formulas = prototype:** `backend/tests/prototype/prototype-expected.js` runs the prototype JavaScript (`prototype/js/data/*.js`) in Node
  and writes the numbers to `backend/tests/SecureShift.Tests/Data/prototype-expected.json`; the C# tests compare against it
  (EMSI, assessment factors, simulations, plan phases, governance ratios). CI checks the file is up to date:
  `node backend/tests/prototype/prototype-expected.js --check`.
- **Services** against real PostgreSQL, **menus** with scripted keyboard input (IConsoleIO),
- **End-to-end:** `backend/tests/e2e/phase*.sh` pipe keystrokes into the real built app and check the database with psql
  (`phase6-full-workflow.sh` = Super Admin → Admin → Architect → Executive → Cloud Admin in one run).
- **Web API:** `backend/tests/SecureShift.Tests/Api/*.cs` start the real API in memory (WebApplicationFactory) on its own fresh
  database and call every endpoint group over HTTP (login, role rules, every page's data). `ApiAppointmentsTests.cs`:
  booking checks, 201 when saved, only the Admin may list / change appointments, 503 when V003 is missing.
  `ApiCorsTests.cs`: the preflight from http://localhost:5500 and http://127.0.0.1:5500 is allowed, the 401 / 403 / 400 / 404
  answers carry the CORS header, other origins get no header. `ApiAuthAndSecurityTests`: the API serves no pages
  (`/login.html` = 404) and `GET /` answers the small JSON.
- **Migration:** `AppointmentsMigrationTests.cs` runs `db migrate` on a faculty-like database without history, on one that
  has the old V002 recorded, refuses an empty schema, and applies V003 twice safely.
- **Browser (Playwright):** `tests/web/specs/*.spec.js`, one file per role, plus `05-public` (landing + login page, no
  Remember Me), `60-appointments` (booking saved, server errors, only the Admin sees it) and `90-responsive` (every page of
  every role at 1440 / 768 / 390 px wide: no sideways page scroll, tables inside cards, phone drawer, modals fit;
  `$env:SHOTS = "1"` also saves screenshots to `tests/web/test-results/responsive`). 55 tests. They click through the
  real pages, with the frontend and the backend as two separate apps (exactly like the real setup):
  `BASE_URL` = the frontend (default http://localhost:5500), `API_URL` = the backend (default http://localhost:5080).
  `tests/web/playwright.config.js` starts both (`dotnet run` of the API and of the FrontendHost) unless they already run.
  The backend needs `ConnectionStrings__SecureShiftDb` pointing to a **fresh** database (`db setup`):

```powershell
# a fresh database (db setup), and its connection string in this window:
$env:ConnectionStrings__SecureShiftDb = "Host=127.0.0.1;Port=5432;Database=secureshift_web;Username=postgres;Password=<password>"
# then, once:  cd tests\web ; npm ci ; npx playwright install chromium
cd tests\web
npx playwright test                       # all roles, about 3 minutes (starts the API :5080 and the frontend :5500 if needed)
npx playwright test specs/15-onboard-carewell.spec.js --headed   # watch one flow in a visible browser
# apps already running somewhere else?  $env:BASE_URL = "http://localhost:5500"; $env:API_URL = "http://localhost:5080"
```

GitHub Actions (`.github/workflows/ci.yml`) runs everything on every push against a real PostgreSQL 16. Its steps run in
`backend\` (default working-directory); one step checks that the frontend never calls a relative `/api` URL; the web step
starts the API (:5080) and the FrontendHost (:5500, `../frontend`) as two processes, checks that the API serves no pages
and answers the CORS preflight, then runs Playwright with `BASE_URL=http://localhost:5500 API_URL=http://localhost:5080`.

---

## 10. Troubleshooting

| You see | What it means / what to do |
|---|---|
| `relation "users" does not exist` or `relation "dev.users" does not exist` | Postgres names are **case-sensitive**. The tables are PascalCase, so you must use double quotes: `SELECT * FROM dev."Users";` (not `dev.users`, not `Users`). |
| `error CS8805: Program using top-level statements must be an executable` | `backend/src/SecureShift.Console/SecureShift.Console.csproj` must keep `<OutputType>Exe</OutputType>`. Put it back. |
| Scaffold says `Expression index 'UX_Deps_Pair' on table dev.Dependencies cannot be scaffolded` | Expected. The index is still in the database and still blocks duplicate dependency pairs; EF Core just cannot describe an expression index. |
| Scaffold warnings about **collations** | Expected on some servers (for example the faculty DB). They do not change the generated classes. (The CI database has the default collation, so CI shows none.) |
| `The database connection string is not set` | Do step 2 (env var or `appsettings.Local.json`). |
| `Could not connect to the database: Failed to connect to ...` | Wrong host or port, VPN not connected, or a firewall blocks port 5432. Try `Test-NetConnection YOUR_HOST -Port 5432`. |
| `password authentication failed for user ...` | Wrong user name or password in the connection string. |
| `permission denied for schema dev` | Your DB user has no rights on `dev`. Ask the DB admin. |
| `'dotnet' is not recognized` | Close PowerShell and open it again after installing .NET (step 1). |
| `db setup` says `Refusing: schema dev already has ... table(s)` | That is the safety check. The faculty DB is already set up: never setup there, only `db migrate` once (section 5a). |
| `db seed` says `Refusing: ... table(s) already have rows` | The seed only runs on empty tables, so it can never create duplicates. |
| `db migrate` says `There is no migration history ... and the SecureShift baseline is not complete` | The schema does not have the 28 baseline tables, so nothing was changed. On a brand-new empty `dev` schema run `db setup` instead. (On the faculty DB the baseline is complete, so `db migrate` records it by itself.) |
| Booking an appointment or the Appointments page says `The database is not up to date ... Run 'db migrate' once` | The `Appointments` table (V003) is missing. Run `db migrate` once (section 5a; `run\db-migrate.bat` in the zip). |
| `... was changed after it was applied` | Someone edited a migration file that already ran. Put the file back and add a **new** V file instead. |
| `SQL script not found` | Build again: `dotnet build backend\SecureShift.sln` (the scripts are copied next to the app at build time). |
| A page says `Cannot reach the SecureShift API at http://localhost:5080` | The backend is not running (start it: section 6, or `run\start-backend.bat` in the zip), or `API_BASE` in `frontend\js\config.js` points to the wrong address. |
| A red **CORS** error in the browser console (F12), e.g. `blocked by CORS policy: No 'Access-Control-Allow-Origin' header` | The page's address (origin) is not in `Cors:AllowedOrigins`. Open the pages on http://localhost:5500 or http://127.0.0.1:5500, or add your address (backend `appsettings.json`, or `$env:Cors__AllowedOrigins__0 = "http://myhost:8080"` before starting the backend). |
| http://localhost:5080 shows only `{"name":"SecureShift API","swagger":"/swagger"}` | Normal: that is the backend. The pages are the frontend on http://localhost:5500. |
| Web API tests fail with `DirectoryNotFoundException` (a `wwwroot` path) | Old build files from before the folder move. Delete the `bin\` and `obj\` folders under `backend\` and build again. |
| `Cannot write DateTime with Kind=Local to PostgreSQL type 'timestamp with time zone'` (later phases) | Use `DateTime.UtcNow`, not `DateTime.Now`, for `timestamptz` columns. |
| Tests fail with `The database tests need a freshly seeded SecureShift database` | Set `ConnectionStrings__SecureShiftDb` to a seeded test DB (step 9), or run only the unit tests. |
