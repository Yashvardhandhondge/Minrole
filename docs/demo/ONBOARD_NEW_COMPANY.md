# Onboard a NEW company - from "the company signs up" to "the company gets its report"

The demo company is **CareWell Hospitals** - a fictional hospital group with 12 Azure identities
(`svc-patient-portal`, `svc-lab-results`, `dr-anita-rao`, `priya.menon`, `mi-pharmacy-api`, ...).
Its 3 files are in `backend/samples/governance/carewell-hospitals/`. Everything below works the same for any real company.

Only the **Cloud Admin** works in Cloud Governance. The company itself has no login: it sends its 3 files and gets the
finished report from the Cloud Admin.

```mermaid
sequenceDiagram
  participant C as CareWell Hospitals (customer)
  participant CA as SecureShift Cloud Admin
  participant S as SecureShift (web / console + database)
  C->>CA: 1. signs the contract, gives name, Azure tenant ID, subscriptions
  CA->>S: 2. Add company
  C->>CA: 3. its Azure admin runs 3 az commands, sends the 3 JSON files
  CA->>S: 4. Analysis Wizard: upload the 3 files -> 4 checks -> analysis saved
  CA->>S: 5. reads identities, findings, generated roles
  CA->>S: 6. Reports: Generate -> View / Open Full Report / Print / Download
  CA->>C: 7. gives the report to the company (printed or the downloaded HTML file, no email)
```

| Step | Who | What you enter (demo values) |
|---|---|---|
| 1 | Customer -> Cloud Admin | Company name **CareWell Hospitals**, Azure tenant ID **8a1f0c3e-2b4d-4e6f-9a7b-1c2d3e4f5a6b**, **3** subscriptions |
| 3 | Customer's Azure admin | runs the 3 commands of [DATA_FLOW.md](../DATA_FLOW.md#2-where-do-the-3-json-files-come-from) in **their** tenant |
| 4 | Cloud Admin | period **08/31/2026 - 11/28/2026** (Custom range), the 3 files from `backend/samples/governance/carewell-hospitals/` |

---

## A. In the web app (pages on http://localhost:5500, API on http://localhost:5080)

Start the backend and the frontend (README "Run it from source", or `run\start-backend.bat` + `run\start-frontend.bat` in
the ready-to-run zip), open **http://localhost:5500**, then:

**Cloud Admin** - log in as `aarav.mehta@secureshift.io` / `Cloud@2026`.

1. **Add the company** - sidebar **Companies** -> **Add Company Data** -> Company Name `CareWell Hospitals`,
   Azure Tenant ID `8a1f0c3e-2b4d-4e6f-9a7b-1c2d3e4f5a6b`, Subscriptions `3` -> **Add Company**.
   (Errors are shown under the fields: name at least 3 characters and unique, tenant ID 8-36 characters, 1-500 subscriptions.)
2. **Analyse the files** - sidebar **Analysis Wizard** -> Company `CareWell Hospitals`, Period `Custom range`,
   From `08/31/2026`, To `11/28/2026` -> **Choose File** for each box:
   - Role Assignments (JSON) -> `role-assignments.json`
   - Activity Log (JSON) -> `activity-log-90d.json`
   - Roles Catalog (JSON) -> `roles-catalog.json`
   (or **Use sample**: CareWell Hospitals gets its own sample files) -> **Next: Validate Data**. The server runs the 4 checks
   (schema, missing fields, duplicates, activity coverage) and shows its real messages -> **Next: Run Analysis** ->
   **Analysis Complete!** with 12 identities -> **View Identities** (svc-patient-portal at the top, HIGH).
   The bell and the dashboard show the new analysis; **High-Risk Findings** and **Generated Roles** show its results.
3. **Generate the report** - sidebar **Reports** -> **Generate New Report** -> Company `CareWell Hospitals` -> **Generate**.
   (Only companies with an analysis are offered; the report uses the company's latest analysis.)
   The toast says "RPT-1111 generated for CareWell Hospitals" and the new report is on top of the list.
4. **Use the report** - the preview shows **Fix First** (the 3 highest scores) and the HIGH / MEDIUM / LOW counts.
   **View** on any row shows that report. **Open Full Report** shows the full report with every identity,
   **Print** prints it, **Download** saves `RPT-1111.html`. Give it to CareWell Hospitals yourself.
5. **Company history** - sidebar **Companies** -> **Open** on CareWell Hospitals: its numbers and the analysis history,
   with the report generated from each analysis. **Run New Analysis** / **View Identities** go straight to that company.

Every step has an audit row (Super Admin > Audit Logs: "Company Added", "Analysis Run", "Report Generated").

This exact flow is the Playwright test `tests/web/specs/15-onboard-carewell.spec.js` (run in CI on every push).

---

## B. In the console app

Start it in the repository root with `dotnet run --project backend\src\SecureShift.Console` (or `run.ps1` from the offline
package, where the files are in `samples\governance\carewell-hospitals\` without `backend\`). At the login screen
type `1`, then the email and the password. Menu numbers of the **Cloud Admin**: `1` Dashboard, `2` Companies, `3` Run
Analysis, `4` Previous Analyses, `5` Identities, `6` High-Risk Findings, `7` Generated Roles, `8` Rule Settings,
`9` High-Risk Patterns, `10` Reports, `11` Notifications, `0` Logout. `cancel` closes any form.

**Cloud Admin** (`aarav.mehta@secureshift.io` / `Cloud@2026`)

1. **Add the company**: `2` Companies -> `A` -> Company Name `CareWell Hospitals` -> Azure Tenant ID
   `8a1f0c3e-2b4d-4e6f-9a7b-1c2d3e4f5a6b` -> Subscriptions `3`. "[OK] CareWell Hospitals added." -> `0` back to the menu.
2. **Analyse the files**: `3` Run Analysis -> Company: the number of CareWell Hospitals -> Analysis period `4` (Custom range)
   -> From `08/31/2026` -> To `11/28/2026` -> the 3 paths:
   ```
   backend\samples\governance\carewell-hospitals\role-assignments.json
   backend\samples\governance\carewell-hospitals\activity-log-90d.json
   backend\samples\governance\carewell-hospitals\roles-catalog.json
   ```
   (tip: drag a file into the window to paste its path) -> the 4 checks are printed -> `y` -> Step 4 Results.
   Then `5` Identities, `6` High-Risk Findings and `7` Generated Roles show the results of this analysis.
3. **Generate**: `10` Reports -> `G` -> Company: CareWell Hospitals -> "[OK] RPT-1111 generated for CareWell Hospitals".
4. **Preview and save**: type the row number of RPT-1111 (the newest is row 1) -> the preview (Fix First, score by risk band)
   -> "Save the full report as an HTML file (open it in a browser to print)?" `y` -> "[OK] Saved ...RPT-1111.html".
   Open that file in a browser to print it, and give it to the company.
5. **Company history**: `2` Companies -> the row number of CareWell Hospitals (`N` = next page) -> its numbers and last
   analysis; `1` Run New Analysis, `2` View Identities.

The Cloud Admin console flow with keystrokes (Northwind Traders sample files): `backend/tests/e2e/phase3.sh`.

---

## What lands in the database

| Step | Rows |
|---|---|
| Add company | `dev."Companies"` +1, `dev."AuditLogs"` "Company Added" |
| Analysis | `dev."Analyses"` +1, `dev."Identities"` +12, `dev."IdentityScores"` +12, `dev."PermissionUsage"`, `dev."Findings"`, `dev."GeneratedRoles"` (+ actions), 3 `dev."Notifications"`, audit "Analysis Run" - one transaction |
| Generate report | `dev."Reports"` +1 (code, analysis, identity count, average score, high-risk count, who / when), audit "Report Generated" - one transaction |
| View / print / download | nothing is written (read only) |
