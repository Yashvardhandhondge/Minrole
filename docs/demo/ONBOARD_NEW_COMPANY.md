# Onboard a NEW company - from "the company signs up" to "the company accepts the report"

The demo company is **CareWell Hospitals** - a fictional hospital group with 12 Azure identities
(`svc-patient-portal`, `svc-lab-results`, `dr-anita-rao`, `priya.menon`, `mi-pharmacy-api`, ...).
Its 3 files are in `samples/governance/carewell-hospitals/`. Everything below works the same for any real company.

```mermaid
sequenceDiagram
  participant C as CareWell Hospitals (customer)
  participant CA as SecureShift Cloud Admin
  participant S as SecureShift (web / console + database)
  participant R as CareWell reviewer (Company Reviewer)
  C->>CA: 1. signs the contract, gives name, Azure tenant ID, subscriptions, one contact person
  CA->>S: 2. Add company
  CA->>S: 3. Create company login -> temporary password shown once
  CA->>R: gives the login details in person / by phone (no email)
  C->>CA: 4. its Azure admin runs 3 az commands, sends the 3 JSON files
  CA->>S: 5. Analysis Wizard: upload the 3 files -> 4 checks -> analysis saved
  CA->>S: 6. Reports: Generate -> Send to company
  S->>R: notification "Report RPT-... is ready for your review"
  R->>S: 7. first login: changes the temporary password, reads the report
  R->>S: 8. Accept  (or Reject + reason)
  S->>CA: notification "CareWell Hospitals accepted RPT-..."
  CA->>S: 9. (after a rejection) Re-send a new report -> back to 8
```

| Step | Who | What you enter (demo values) |
|---|---|---|
| 1 | Customer -> Cloud Admin | Company name **CareWell Hospitals**, Azure tenant ID **8a1f0c3e-2b4d-4e6f-9a7b-1c2d3e4f5a6b**, **3** subscriptions, contact **Anita Desai**, anita.desai@carewellhospitals.in, 9822033344 |
| 4 | Customer's Azure admin | runs the 3 commands of [DATA_FLOW.md](../DATA_FLOW.md#2-where-do-the-3-json-files-come-from) in **their** tenant |
| 5 | Cloud Admin | period **08/31/2026 - 11/28/2026** (Custom range), the 3 files from `samples/governance/carewell-hospitals/` |

---

## A. In the web app (http://localhost:5080)

**Cloud Admin** - log in as `aarav.mehta@secureshift.io` / `Cloud@2026`.

1. **Add the company** - sidebar **Companies** -> **Add Company Data** -> Company Name `CareWell Hospitals`,
   Azure Tenant ID `8a1f0c3e-2b4d-4e6f-9a7b-1c2d3e4f5a6b`, Subscriptions `3` -> **Add Company**.
   (Errors are shown under the fields: name at least 3 characters and unique, tenant ID 8-36 characters, 1-500 subscriptions.)
2. **Create the company login** - in the list click **Open** on CareWell Hospitals -> **Create company login** ->
   Full Name `Anita Desai`, Email `anita.desai@carewellhospitals.in`, Phone `9822033344` -> **Create Login**.
   A window shows the **temporary password** (e.g. `Temp@4821x`) - shown only once. **Copy Details** and give them to
   Anita yourself. No email is sent.
3. **Analyse the files** - sidebar **Analysis Wizard** -> Company `CareWell Hospitals`, Period `Custom range`,
   From `08/31/2026`, To `11/28/2026` -> **Choose File** for each box:
   - Role Assignments (JSON) -> `role-assignments.json`
   - Activity Log (JSON) -> `activity-log-90d.json`
   - Roles Catalog (JSON) -> `roles-catalog.json`
   (or **Use sample**: CareWell Hospitals gets its own sample files) -> **Next: Validate Data**. The server runs the 4 checks
   (schema, missing fields, duplicates, activity coverage) and shows its real messages -> **Next: Run Analysis** ->
   **Analysis Complete!** with 12 identities -> **View Identities** (svc-patient-portal at the top, HIGH).
4. **Generate the report** - sidebar **Reports** -> **Generate New Report** -> Company `CareWell Hospitals` -> **Generate**.
   The new report (e.g. RPT-1111) is a **Draft**.
5. **Send it** - with the report selected, **Send to Company** -> **Send**. Status **Sent**, Anita gets a notification.

**Company Reviewer** - log in as `anita.desai@carewellhospitals.in` with the **temporary password**.

6. The app opens **Change Password** first ("You are using a temporary password"): current = the temporary password,
   new password e.g. `CareWell@2026x` twice -> **Update Password** -> the **company dashboard** of CareWell Hospitals
   (latest report, average score, risk bands, top 5 identities to fix). Nothing of any other company is ever shown.
7. **Review and reject** - **Review and decide** (or sidebar **Reports** -> **Review**) -> read Fix First, Findings,
   Generated Least-Privilege Roles -> **Reject** -> reason `svc-backup-ehr is our disaster recovery account, please keep its access`
   -> **Reject Report** (a reason shorter than 5 characters is refused). The decision is final.

**Cloud Admin** again.

8. The bell shows "CareWell Hospitals rejected RPT-1111: ...". **Reports** -> click RPT-1111: status **Rejected** with the
   comment -> **Re-send (new report)** -> **Re-send**: a new report RPT-1112 is sent (RPT-1111 stays as history).

**Company Reviewer** again.

9. **Reports** -> RPT-1112 -> **Accept** -> **Accept Report**. The Cloud Admin sees **Accepted** in Reports and gets the
   notification "CareWell Hospitals accepted RPT-1112". Every step has an audit row (Super Admin > Audit Logs).

This exact flow is the Playwright test `tests/web/specs/15-onboard-carewell.spec.js` (run in CI on every push).

---

## B. In the console app

Start it with `dotnet run --project src\SecureShift.Console` (or `run.ps1` from the offline package). At the login screen
type `1`, then the email and the password. Menu numbers of the **Cloud Admin**: `1` Dashboard, `2` Companies, `3` Run
Analysis, `4` Previous Analyses, `5` Identities, `6` High-Risk Findings, `7` Generated Roles, `8` Rule Settings,
`9` High-Risk Patterns, `10` Reports, `11` Notifications, `0` Logout. `cancel` closes any form.

**Cloud Admin** (`aarav.mehta@secureshift.io` / `Cloud@2026`)

1. **Add the company**: `2` Companies -> `A` -> Company Name `CareWell Hospitals` -> Azure Tenant ID
   `8a1f0c3e-2b4d-4e6f-9a7b-1c2d3e4f5a6b` -> Subscriptions `3`. "[OK] CareWell Hospitals added."
2. **Create the company login**: still in Companies, `N` (next page) -> the row number of CareWell Hospitals ->
   `3` Company logins -> `A` -> Full Name `Anita Desai`, Email `anita.desai@carewellhospitals.in`, Phone `9822033344`.
   A box shows the **Temporary password** - give it to Anita yourself. `0`, `0` back to the menu.
3. **Analyse the files**: `3` Run Analysis -> Company: the number of CareWell Hospitals -> Analysis period `4` (Custom range)
   -> From `08/31/2026` -> To `11/28/2026` -> the 3 paths:
   ```
   samples\governance\carewell-hospitals\role-assignments.json
   samples\governance\carewell-hospitals\activity-log-90d.json
   samples\governance\carewell-hospitals\roles-catalog.json
   ```
   (tip: drag a file into the window to paste its path) -> the 4 checks are printed -> `y` -> Step 4 Results.
4. **Generate**: `10` Reports -> `G` -> Company: CareWell Hospitals -> "RPT-1111 generated for CareWell Hospitals".
5. **Send**: type the row number of RPT-1111 (the newest is row 1) -> `1` Send to CareWell Hospitals -> `y`.
   "[OK] RPT-1111 sent to CareWell Hospitals. Status: Sent." -> `0`, `0` -> Logout `0`, `y`.

**Company Reviewer** (`anita.desai@carewellhospitals.in` / the temporary password). Menu: `1` Dashboard,
`2` Reports, `3` Notifications, `4` My Profile, `5` Change Password, `0` Logout.

6. Log in: the app asks for a new password first: current (temporary) password, new password `CareWell@2026x`, confirm.
7. `1` Dashboard (only CareWell Hospitals) -> `2` Reports -> `1` (RPT-1111) -> `1` findings / `2` roles to read ->
   `4` Reject -> reason -> `y`. "[OK] RPT-1111 rejected. SecureShift was notified."

**Cloud Admin** again: `11` Notifications (the rejection with the reason) -> `10` Reports -> row of RPT-1111 ->
`1` Re-send -> `y` -> "RPT-1112 sent to CareWell Hospitals (replaces RPT-1111)".

**Company Reviewer** again: `2` Reports -> `1` (RPT-1112) -> `3` Accept -> Enter (no comment) -> `y`.

The same flow with keystrokes: `tests/e2e/phase7-company-reviewer.sh` (Contoso Retail) and the xUnit test
`tests/SecureShift.Tests/CompanyReviewer/CompanyReviewerMenuTests.cs`.

---

## What lands in the database

| Step | Rows |
|---|---|
| Add company | `dev."Companies"` +1, `dev."AuditLogs"` "Company Added" |
| Company login | `dev."Users"` +1 (`RoleId` 6 Company Reviewer, `CompanyId` = CareWell, `MustChangePassword` = true), audit "Company Login Created" |
| Analysis | `dev."Analyses"` +1, `dev."Identities"` +12, `dev."IdentityScores"` +12, `dev."PermissionUsage"`, `dev."Findings"`, `dev."GeneratedRoles"` (+ actions), 3 `dev."Notifications"`, audit "Analysis Run" - one transaction |
| Generate / send | `dev."Reports"` +1 (Draft -> Sent, `SentAt`, `SentBy`), a notification per active reviewer, audit "Report Generated" / "Report Sent" |
| Decision | the report row: Status, `DecidedBy`, `DecidedAt`, `DecisionComment`; a notification for the Cloud Admin; audit "Report Rejected" / "Report Accepted" |
| Re-send | a NEW `dev."Reports"` row (Sent) + audit "Report Re-sent"; the rejected row is not changed |
