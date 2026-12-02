# Schema migrations

Every change to the SecureShift tables **after** the baseline (01 + 02) goes in this folder.

**What is in this folder now:**

| File | What it does |
|---|---|
| `V003__appointments.sql` | (2026-12-02) Creates `dev."Appointments"`: the "Book an Appointment" requests from the public landing page, shown to the Admin on the Appointments page. Safe to run more than once (`IF NOT EXISTS`). |

`01_create_secureshift_in_dev.sql` creates the same table, so a brand-new database made with `db setup` already has it
(29 tables = 28 baseline + Appointments, 4 views, 46 foreign keys, 569 rows); `db setup` then only records V003 as applied.

**The faculty database needs ONE command, once** (it was set up by hand before V003): `db migrate`
(`run\db-migrate.bat` in the ready-to-run zip). Because the faculty DB has no `dev."__SchemaMigrations"` table yet,
`db migrate` first records the baseline by itself (version 1, same as `db baseline`, no table or row changed) and then
applies V003. It also works on a database that recorded the old, deleted V002 (V003 is applied after it). It refuses a
schema that does not have the 28 baseline tables (use `db setup` there).

## Rules

1. **One change per file.** Example: add one column, or add one table, or add one index.
2. **File name:** `V<3-digit number>__<short_name>.sql`
   - `V004__add_user_last_password_change.sql`
   - `V005__add_plan_priority.sql`
   - The number is the version. Version 1 is the baseline.
   - **The next file must be `V004`.** Never reuse 2 or 3: version 3 is `V003__appointments.sql`, and some databases
     already have version 2 recorded in `dev."__SchemaMigrations"` (from a migration that was later removed), so
     `db migrate` would skip a new V002 file there as "already applied".
   - Two underscores between the number and the name. Name: letters, digits and `_` only.
   - Never reuse a number, never rename or edit a file that was already applied
     (`db status` / `db migrate` warn when an applied file was changed).
3. **No `BEGIN` / `COMMIT` inside the file.** The console runs each file in its own
   transaction and records it in `dev."__SchemaMigrations"` in the same transaction.
   If any statement fails, the whole file is rolled back and nothing is recorded.
4. Always use the schema and quoted names: `ALTER TABLE dev."Users" ADD COLUMN "Nickname" VARCHAR(50) NULL;`
5. Do not drop or rename columns that the generated EF models use without updating the code in the same PR.
6. `db setup` runs every file of this folder after `01`. If you also add your change to `01` (like V003), write the file
   so it is safe to run again (`IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`).

## Example file: `V004__add_user_nickname.sql`

```sql
-- V004: users can have an optional nickname (shown on the profile screen)
ALTER TABLE dev."Users" ADD COLUMN IF NOT EXISTS "Nickname" VARCHAR(50) NULL;
```

## How to apply and update the models

From the repository root (this folder is `backend/database/postgres/migrations/`):

```powershell
dotnet run --project backend/src/SecureShift.Console -- db status    # shows the pending files
dotnet run --project backend/src/SecureShift.Console -- db migrate   # type YES to apply them (records the baseline first if needed)
gh workflow run scaffold.yml --ref <your-branch>                     # re-generate the EF models
```

Then download the scaffold artifact, replace `backend/src/SecureShift.Data/Models/Generated` and
`backend/src/SecureShift.Data/Context/Generated`, build, and commit. See `backend/docs/backend/RUNNING.md`.
