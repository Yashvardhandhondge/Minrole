# SecureShift web app: test flows (step by step)

## Logins

| Role | Email | Password | Lands on |
|---|---|---|---|
| Cloud Admin | aarav.mehta@secureshift.io | Cloud@2026 | Governance Dashboard |
| Super Admin | arya.mujumdar@secureshift.io | Super@2026 | Super Admin Dashboard |
| Admin | sachin.kumar@secureshift.io | Admin@2026 | Admin Dashboard |
| Architect | amanjeet.sharma@secureshift.io | Architect@2026 | Architect Dashboard |
| Executive | shivanand.kumatekar@secureshift.io | Exec@2026 | Executive Approval Dashboard |
| All other seeded users | (their email) | Welcome@2026 | must change the password first (see 7c) |

Cloud Governance has one role only, the Cloud Admin. Application Modernization has the other four.

## Before you start

SecureShift is two separate apps: the **backend** (the Web API, http://localhost:5080, `/swagger` = API documentation) and
the **frontend** (the pages, http://localhost:5500). The pages call the backend by its URL (`frontend\js\config.js`).
Everything below is done in the `run\` folder of the zip (see `run\START-HERE.txt`).

1. Open a Command Prompt **in the `run\` folder** (File Explorer: click the address bar, type `cmd`, Enter) and set the
   database connection for this window only (the real password instead of `<password>`; it is never saved to a file):
   `set "ConnectionStrings__SecureShiftDb=Host=<faculty host>;Port=5432;Database=<faculty database>;Username=<faculty user>;Password=<password>"`
   (any other PostgreSQL: the same line with its own Host, Port, Database, Username and Password).
2. The faculty database needs **one step, once** (agreed with the team; one person only; skip it if someone already did it):
   in the same window type `db-migrate.bat`. It runs `db status`, then `db migrate` (type `YES`), then `db status` again.
   You should see at the end: "[OK] All 29 tables, 4 views and 46 foreign keys are present." It only adds the
   **Appointments** table (V003); the other tables and the sample data stay as they are. Run again, it just says the
   database is up to date. (It uses the connection set in step 1; without it, it stops and says so.)
3. In the same window type `start-backend.bat` (it asks nothing; it uses the connection of step 1). Wait for
   "Now listening on: http://localhost:5080" and keep the window open.
4. Double-click `run\start-frontend.bat` (its own window; it serves the `frontend\` folder on port 5500 and opens the browser).
5. Open **http://localhost:5500** in Chrome or Edge (if the browser did not open by itself). Keep both windows open.

Login: type the Email and Password and click **LOGIN**. (There is no "Remember Me" checkbox any more; **Forgot Password?** sits alone on the right.) Logout: click your name at the top right, then **Logout**, then **Logout** again on the "Confirm Logout" page.
A page that says "Cannot reach the SecureShift API at http://localhost:5080" = the backend window (step 3) is not running.
Sample files (in the zip): `SecureShift-project\backend\samples\governance\` (Northwind Traders: `role-assignments.json`, `activity-log-90d.json`, `roles-catalog.json`),
`...\backend\samples\governance\carewell-hospitals\` (CareWell Hospitals, the same 3 file names) and `...\backend\samples\governance\bad\` (error demo).
Numbers and codes below (AN-2026-1115, RPT-1111 ...) are for a fresh database. On the faculty database the counts and codes can be different.
Small screens (optional, F12 > device toolbar): at tablet width (768 px) the sidebar shows only icons; at phone width (390 px) the menu button opens
the menu as a drawer. Tables scroll inside their card, long text ends in "..." (hover for the full text), and the page never scrolls sideways.

---

## 1. Super Admin (arya.mujumdar@secureshift.io / Super@2026)

**1a. Dashboard**
1. Log in.
   You should see: "Super Admin Dashboard" with the cards Total Users 24, Active Users 20, Inactive Users 4, Total Roles 4, and the boxes "Users By Role", "Recent User Activity", "Recent Access Changes".

**1b. Add a user**
1. Sidebar: **Users**. You should see: "Users (24)".
2. Click **Add New User**. You should see a box titled "Add New User".
3. Type Full Name `A1`, Phone Number `12345`, then click **Create User**.
   You should see: "Only letters and single spaces, 3-50 characters", "Exactly 10 digits, starting with 6, 7, 8 or 9", "Role is required".
4. Type Full Name `Neha Joshi`, Email `neha.joshi@company.com`, Phone Number `9876512340`, Role `Architect`. Click **Create User**.
   You should see: a box "User Created" with "**User created successfully.** Login credentials have been sent to the user's email.", Name, Role, Email (login),
   and under it a small box "Demo only: temporary password" with a password like `Temp@4821x` (format `Temp@NNNNx`, NNNN = 1000-9999).
   (The app has no email: nothing is really sent. The demo box lets the new user log in.)
5. Write the temporary password down. Click **Done**. You should see: "Users (25)" and Neha Joshi with status Active.
6. Duplicate check: **Add New User** again, Email `aarav.mehta@secureshift.io`, fill the rest, **Create User**.
   You should see under Email: "Email already exists" (the box stays open). Click **Cancel**.

**1c. Reset password**
1. Type `neha.joshi` in Search. You should see: "Users (1)".
2. Click the **...** (More actions) button of the row, then **Reset Password**.
   You should see: a box "Password Reset" with "Share these login details with Neha Joshi yourself (in person, phone or chat)." and a new temporary password `Temp@NNNNx`. Click **Done**.
3. Optional: log out, log in as neha.joshi@company.com with that password.
   You should see: the Profile page with "You are using a temporary password. Choose a new password before you continue."

**1d. Deactivate / activate**
1. On Neha's row: **...** > **Deactivate User**.
   You should see: "Confirm Deactivation" - "Are you sure you want to deactivate Neha Joshi?". Click **Deactivate**.
   You should see: toast "Neha Joshi deactivated", status badge Inactive.
2. Optional: log in as Neha. You should see: "Your account is inactive. Please contact your Super Admin."
3. **...** > **Activate User** > **Activate**. You should see: toast "Neha Joshi activated", badge Active.
4. Try a Super Admin row (for example rohan.kapoor@company.com): **...** > **Deactivate User**.
   You should see: toast "A Super Admin cannot be deactivated or removed".

**1e. Audit logs (filters)**
1. Sidebar: **Audit Logs**. You should see: "Audit Logs - Every important action on the platform, newest first", 10 rows per page, "Showing 1-10 of N log entries".
2. Action = `User Created`. You should see: only "User Created" rows, Neha Joshi among them.
3. Click **Clear**. Search = `Neha Joshi`. You should see: Password Reset, Account Deactivated, Account Activated rows.
4. Performed By = `Arya Mujumdar`, Action = `Account Activated`. You should see: "Showing 1-1 of 1 log entries".
5. Click **Clear**, then page **2** at the bottom. You should see: "Showing 11-...".

---

## 2. Cloud Admin (aarav.mehta@secureshift.io / Cloud@2026)

Order: add a company -> Analysis Wizard (Northwind + CareWell) -> identities, findings, generated roles -> rule settings ->
Reports -> notifications -> the company's history.

**2a. Dashboard**
1. Log in. You should see: "Welcome back, Aarav Mehta", "Latest analysis complete - Northwind Traders", Total Identities 128,
   and "Top Over-Privileged Identities" (5 rows, first svc-webapp-deploy). The bell at the top right has a red dot (1 unread notification).

**2b. Add a company**
1. Sidebar: **Companies**. You should see: "10 companies analysed in this workspace" and the columns Company, Identities, Avg Score, High-Risk Unused, Last Analysis, Risk Level, Action.
2. Click **Add Company Data**. Error check: Company Name `Northwind Traders`, Azure Tenant ID `abc`, click **Add Company**.
   You should see: "This company already exists" and "Enter a valid tenant ID".
3. Company Name `CareWell Hospitals`, Azure Tenant ID `8a1f0c3e-2b4d-4e6f-9a7b-1c2d3e4f5a6b`, Subscriptions `3`. Click **Add Company**.
   You should see: toast "CareWell Hospitals added. Run the Analysis Wizard next.", "11 companies analysed in this workspace",
   and CareWell Hospitals at the top of the table with Last Analysis "Not analysed" and Risk Level PENDING.
4. Click **Open** on the CareWell Hospitals row. You should see: a box "CareWell Hospitals" with Last analysis "Not analysed" and,
   under "Analysis history", "No analysis yet. Run the Analysis Wizard with the company's 3 files." Buttons: **Close**, **Run New Analysis**, **View Identities**.
   Click **Close**.

**2c. Analysis Wizard - Northwind Traders**
1. Sidebar: **Analysis Wizard**. You should see: "Access Analysis Wizard", "Step 1: Upload Input Files" with 3 cards: Role Assignments (JSON), Activity Log (JSON), Roles Catalog (JSON).
2. Company = `Northwind Traders`. Period = `Custom range`. From = `08/12/2026`, To = `11/09/2026`.
   You should see next to "Analysis Period": **08/12/2026 - 11/09/2026 · 90 days**.
   (Allowed: 7 to 180 days, ending today or earlier. "Last 30/60/90 days" end yesterday, so they do not fit the sample dates.)
3. On each card click **Choose File** and pick from `backend\samples\governance\`: `role-assignments.json`, `activity-log-90d.json`, `roles-catalog.json`.
   You should see: a toast "<file> uploaded" and an "Uploaded" badge on each card. (**Use sample** loads the same files.)
4. Click **Next: Validate Data**. You should see 4 green checks:
   - Schema validation - "All 3 files match the expected JSON structure"
   - Missing fields check - "principalId, roleDefinitionId and scope present in every record"
   - Duplicate data check - "0 duplicate role assignments found"
   - Activity coverage - "Activity Log covers 08/12/2026 - 11/09/2026 (90 days) for Northwind Traders"
   and toast "Validation passed", plus a line "20 role assignments, ... events used (... ignored)".
5. Click **Next: Run Analysis**. You should see: 6 stages ticking to 100%, then "Analysis Complete!" with Company Northwind Traders,
   Analysis Period "08/12/2026 - 11/09/2026 (90 days)", Identities Analysed **20**, and the toast "Analysis AN-2026-1115 saved".
6. Click **View Identities**. You should see: the 20 identities of AN-2026-1115 (highest score first), svc-webapp-deploy with score **91** (HIGH).

**2d. Analysis Wizard - CareWell Hospitals**
1. Click **Run Another** (or sidebar **Analysis Wizard**; or Companies > CareWell Hospitals > **Open** > **Run New Analysis**, which selects CareWell for you).
   Company = `CareWell Hospitals`, Period = `Custom range`, From `08/31/2026`, To `11/28/2026` (90 days).
2. **Choose File** x3 from `backend\samples\governance\carewell-hospitals\` (same 3 file names).
   (**Use sample** also works: with CareWell chosen it loads the CareWell files, toast "<file> uploaded (sample of CareWell Hospitals)".)
3. **Next: Validate Data**. You should see: 4 green checks, the last one "Activity Log covers 08/31/2026 - 11/28/2026 (90 days) for CareWell Hospitals".
4. **Next: Run Analysis**. You should see: "Analysis Complete!", Company CareWell Hospitals, Analysis Period "08/31/2026 - 11/28/2026 (90 days)",
   Identities Analysed **12**, toast "Analysis AN-2026-1116 saved". Write down High-Risk Unused and Roles Generated (you see them again in the bell, 2i).
5. **View Identities**. You should see: "... of 12 identities", including svc-patient-portal and dr-anita-rao.

**2e. Identities, findings, generated roles**
1. Sidebar **Identities**. The page shows the newest analysis: "Review granted vs used access for every identity · AN-2026-1116 · CareWell Hospitals · 08/31/2026 - 11/28/2026".
   Company = `Northwind Traders`. You should see: "· AN-2026-1115 · Northwind Traders ..." and "... of 20 identities".
2. Score = `High (70-100)`. You should see: only HIGH rows. Click **View** on svc-webapp-deploy.
   You should see: "Identity Detail and Evidence", the big score 91, "Unused permission ratio" in the signals, "Permissions Used" and "Unused High-Risk Permissions".
3. Sidebar **High-Risk Findings** (newest analysis = CareWell). You should see: "High-Risk Unused Permissions" and the cards Total Findings, Delete Actions,
   Network (NSG), Key Vault, Role Assignment. Click a card with a number above 0: the table shows only that category.
4. Sidebar **Generated Roles**. You should see: "Generated Custom Roles", "0 of N reviewed" (N = Roles Generated of the CareWell analysis), the role JSON with `"IsCustom": true`.
   Click **Mark as Reviewed**. You should see: toast "<role name> marked as reviewed" and "1 of N reviewed". (Also: **Download Role JSON**, **Copy az command**.)

**2f. Rule settings**
1. Sidebar: **Rules Configuration**. You should see: Score Weights 50 / 30 / 20 (Unused permission ratio, Unused high-risk actions, Scope breadth), Total 100%.
2. Scope breadth = `30`. You should see: Total **110%**. Click **Save Changes**. You should see: toast "Weights must add up to 100% before saving".
3. Scope breadth = `20`, **Save Changes**. You should see: toast "rules.json saved".
4. **Add Pattern**, type `bad pattern!`, click **Add Pattern**. You should see: "Only letters, numbers, . / * - are allowed".
5. Type `Microsoft.Sql/*/write`, **Add Pattern**. You should see: toast "Pattern added" and the pattern in the list.

**2g. Reports: Generate, View, Open Full Report, Download**
1. Sidebar: **Reports**. You should see: "Generated Reports" with 4 reports (RPT-1110 on top) and the columns Report ID, Company, Date, Identities, Avg Score, Action;
   and the box "Report Preview - RPT-1110" with "Cloud Governance Report · RPT-1110" and "Northwind Traders · ...".
2. Click **Generate New Report**. You should see: a box "Generate New Report" with a Company list and "The report uses the latest analysis for the selected company."
   Only companies with an analysis are in the list (Northwind Traders, Contoso Retail, Fabrikam Logistics, CareWell Hospitals; not Tailspin Airlines).
3. Company = `CareWell Hospitals`, click **Generate**.
   You should see: toast "RPT-1111 generated for CareWell Hospitals"; RPT-1111 at the top of the list (Company CareWell Hospitals, today's date, Identities 12,
   Avg Score = the average of 2d) and the preview "Report Preview - RPT-1111": "Cloud Governance Report · RPT-1111", "CareWell Hospitals · <date>",
   12 identities / avg score / high-risk unused, **Fix First** (the 3 highest scores) and **Score by risk band** (High (70-100), Medium (40-69), Low (0-39); together 12).
4. **View**: click **View** on the RPT-1110 row. You should see: the preview changes to "Cloud Governance Report · RPT-1110" (Northwind Traders). Click **View** on RPT-1111 again.
5. Click **Open Full Report**. You should see: a box "RPT-1111 - Full Report" with "Cloud Governance Report", "RPT-1111 · CareWell Hospitals · Generated <date>"
   and a table of all 12 identities (svc-patient-portal among them). Close the box.
6. Click **Download**. You should see: the file `RPT-1111.html` is downloaded. (**Print** opens the same report in a new window with the print dialog;
   if the browser blocks pop-ups: toast "Allow pop-ups to print the report".)

**2h. Notifications (bell)**
1. Click the bell at the top right. You should see a panel with the header row **Notifications** + **Mark all read**, newest first, e.g.
   "Analysis AN-2026-1116 completed for CareWell Hospitals", "N generated roles are waiting for review", "N new high-risk unused permissions found",
   then the same 3 for AN-2026-1115 (Northwind Traders), then the older ones. Unread items are bold.
   Only analysis notifications exist (3 per analysis); generating a report adds none.
2. The panel is at most 420px high and scrolls inside; the header row stays at the top while you scroll.
   It shows the latest 20 items (with more, the last line says "Showing the latest 20 of N.").
3. Click **Mark all read**. You should see: toast "All notifications marked as read (7)" (on a fresh database after 2c and 2d) and the red dot goes away.

**2i. Companies: the company's analysis / report history**
1. Sidebar **Companies**. CareWell Hospitals now shows Identities 12, an Avg Score bar, a Last Analysis date and a Risk Level.
2. Click **Open** on CareWell Hospitals. You should see: Last analysis "AN-2026-1116 on <date>" and the "Analysis history" table
   (Analysis, Period, Identities, Avg Score, High-Risk Unused, Reports) with 1 row: AN-2026-1116, Period 08/31/2026 - 11/28/2026 with "90 days" under it,
   Identities 12, Reports **RPT-1111** (<date>).
3. Click **View Identities**. You should see: the Identities page of CareWell, "... of 12 identities".
4. Optional: **Open** on Northwind Traders. You should see: 3 analyses, newest first: AN-2026-1115 (Reports "-"), AN-2026-1110 (RPT-1110), AN-2026-1103 (RPT-1103).

---

## 3. Admin (sachin.kumar@secureshift.io / Admin@2026)

**3a. Enterprise**
1. Log in. You should see: "Admin Dashboard", the "Enterprises" table (Northwind Bank: EMSI 77.87, Strategic, ₹50,000) and "Enterprises by Category".
2. Click **Register New Enterprise**. Enterprise Name `Sunrise Clinics`, Industry `Healthcare`, Headquarters City `Nagpur`, Contact Person `Kavita Desai`, Contact Email `kavita.desai@sunriseclinics.in`, Contact Phone `12345`. Click **Register Enterprise**.
   You should see: "10 digits starting with 6, 7, 8 or 9". (Typing the name `northwind bank` shows "This enterprise is already registered".)
3. Contact Phone `9812300011`, **Register Enterprise**.
   You should see: toast "Sunrise Clinics registered as ENT-00N. Next: classification." and the page "Portfolio Details - Sunrise Clinics".

**3b. EMSI classification**
1. Total applications `20000`, click **Save & Calculate EMSI**. You should see: toast "EMSI not calculated - please fix the highlighted fields" and "Whole number from 1 to 10,000".
2. Fill: Total applications 50, dependencies 40, APIs 20, Lines of code 250000, databases 4, storage 500, environments 3, Cloud `Public Cloud`, business units 2, active users 120, Technology Java + PHP, Governance GDPR, Application Criticality Low 10 / Medium 20 / High 15 / Critical 4.
3. Click **Save & Calculate EMSI**. You should see: "Low + Medium + High + Critical must equal Total applications".
4. Critical = `5`, click **Save & Calculate EMSI**. You should see: toast "EMSI 40.60 - Growth category" and the EMSI Result 40.60, Growth.
5. Optional: Dashboard > **Open** on Sunrise Clinics. You should see: status Classified and "Growth Subscription Plan".

**3c. Application**
1. Sidebar: **Application Inventory** (Enterprise dropdown at the top = Sunrise Clinics). You should see: "No records found."
2. Click **Register Application**, then **Save Application** with nothing filled. You should see: toast "Please fix the highlighted fields".
3. Fill all fields (e.g. Name `Booking Portal`, Technology Java, Framework Version `Java 8`, Application Age `55`, ...). **Save Application**. You should see: "Whole number from 0 to 50".
4. Age `12`, **Save Application**. You should see: toast "Booking Portal registered as APP-0NN" and the row with "12 yrs".
5. Register a second one (`Loyalty Engine`) and click **Save & Map Dependencies**. You should see: the Dependency Mapping page.

**3d. Component and dependency**
1. On "Dependency Mapping" click **Add Component**. Type `Database`, Parent Application `Booking Portal`, Component Name `Booking DB`. Click **Add Component**.
   You should see: toast "Database Booking DB added".
2. Click **Add Dependency**. Source `Loyalty Engine`, Target `Booking DB` (Dependency Type fills itself: Database), Criticality `Critical`. Click **Save Dependency**.
   You should see: toast "Dependency DEP-NNN saved"; "3. Results" shows Loyalty Engine with Dependency Impact **45**.
3. Add the same link again. You should see: "This link already exists".
4. Delete Booking DB (bin icon). You should see: toast "Remove the 1 link(s) using this component first".

**3e. Digital twin**
1. Sidebar: **Digital Twin**. You should see: "Enterprise Digital Twin" with 3 nodes and "Landscape Summary".
2. Click the Loyalty Engine node. You should see: its details with "Dependency Impact 45 / 100" and Booking DB.
3. Node Type = `Database`. You should see: the other nodes dimmed.

---

## 4. Architect (amanjeet.sharma@secureshift.io / Architect@2026)

1. Log in. You should see: "Architect Dashboard" with Enterprises, Applications, Assessed Applications, Submitted Plans, "Recent Assessments", "My Plans".
2. Sidebar **Applications**, Enterprise = Northwind Bank. You should see: "Read-only list. Choose an application to assess, then simulate."
3. **Assessment**: on Customer360 click **Assess** (any row that says Assess; Re-assess also works).
   You should see: "Application Assessment", status "Not Assessed". Click **Run Assessment**.
   You should see: toast "Assessment ASM-NNN saved: TD x, GR y", status "Assessed", the Technical Debt and Governance Risk factor tables, "Assessed on <date> by Amanjeet Sharma".
4. **Simulation**: sidebar **Simulations** (or **Simulate** on the row). Pick the application, strategy `Refactor` (Rehost / Replatform / Refactor / Rebuild). Click **Run Simulation**.
   You should see: toast "Simulation SIM-NNN complete: <level> risk", and Dependency Impact, Strategy Risk, Modernization Risk, Estimated Effort (N weeks), Estimated Cost (₹x lakh), a recommendation.
5. **Create plan**: click **Create Plan from this Simulation**.
   You should see: "Create Modernization Plan", "Source simulation: SIM-NNN (...)", and "4. Proposed Phases":
   Assessment and Readiness 15% · Architecture and Design 20% · Implementation 45% · Testing and Validation Remaining,
   with the check "E = E weeks" (example 26 weeks: 4 + 5 + 12 + 5; the rounding difference goes to the last phase).
6. Plan Name `Abc` > **Save as Draft**: "Plan name must be 5-80 characters". An existing plan name: "A plan with this name already exists".
7. Keep the suggested name, type Architect Notes. **Save as Draft**: toast "PLAN-00N saved as draft" (Plans page, badge Draft, **Edit** works).
8. **Submit**: open the plan (**Edit**), click **Submit for Approval**.
   You should see: "Submit modernization plan?" - "After submission, this plan will be locked and sent to the Executive for review." Click **Submit Plan**.
   You should see: toast "PLAN-00N submitted for approval", badge Submitted, no Edit button.
9. Click **View**. You should see: "This plan is read-only." and "Waiting for Executive review".

---

## 5. Executive (shivanand.kumatekar@secureshift.io / Exec@2026)

1. Log in. You should see: "Executive Approval Dashboard", cards Awaiting Review / Approved Plans / Rejected Plans, "Showing: Submitted plans (N)". Drafts are never shown.
2. Optional filter: Status / Risk Level / Enterprise > **Apply Filter**; **Clear** goes back.
3. On a Submitted plan click **Review**. You should see: "Review Modernization Plan" with Technical Debt, Governance Risk, Dependency Impact, Modernization Risk, Estimated Effort, Estimated Cost, "Proposed Phases", the architect's notes, and "Your Decision".
   There is **no** "View Breakdown (calculation snapshot)" panel on this page any more (the Architect's Create Plan page still has it).
4. **Reject**: leave "Executive Comment" empty, click **Reject**. You should see: "Please give a reason (at least 5 characters) to reject" (same for `No`).
   Type `Too costly for this quarter.`, click **Reject**. You should see: "Reject plan?" - "This decision cannot be changed later." Click **Reject**.
   You should see: toast "PLAN-00N rejected", status Rejected, your comment in the details.
5. **Approve** (another Submitted plan, e.g. the one submitted in 4, step 8): comment optional, click **Approve**.
   You should see: "Approve plan?" - "Approve <name> (₹x lakh, N weeks)?". Click **Approve**.
   You should see: toast "PLAN-00N approved", status Approved (an empty comment is saved as "Approved.").
6. Click the **Approved Plans** card. Decided plans show **View** and are read-only.

---

## 6. Book an Appointment (no login) -> the Admin sees it

(Needs the Appointments table: on the faculty database `run\db-migrate.bat` must have run once, see "Before you start".)

**6a. Book as a visitor (no login)**
1. Log out (or open a private window) and go to http://localhost:5500 (the landing page). Click **Book an Appointment**.
   You should see: a box "Book an Appointment" with Full Name, Work Email, Product, Preferred Date.
2. Leave everything empty and click **Book Demo**. You should see red text: "Full Name is required", "Work Email is required", "Preferred Date is required".
3. Full Name `A1`, Work Email `abc`. You should see: "Letters, spaces and . ' - only, 3-100 characters" and "Enter a valid email (name@domain.com)".
   (The date picker does not let you pick a day in the past.)
4. Full Name `Kavita Desai`, Work Email `kavita.desai@sunriseclinics.in`, Product `Application Modernization - EMDT`, Preferred Date = a day next week. Click **Book Demo**.
   You should see: the button says "Saving...", then a box "Appointment booked": "Thank you, Kavita Desai. Your appointment request for Application Modernization - EMDT on <date> has been saved. Our team will contact you at kavita.desai@sunriseclinics.in." and "Reference #N". Click **OK**.
   (This box appears only after the server has saved the request in the database.)
5. Optional (the server checks too): on the landing page press F12 > Console and type
   `SS.api.post("/api/appointments", { fullName: "A", workEmail: "x", product: "Other", preferredDate: "2020-01-01" }).catch(e => e.errors)`.
   You should see 4 lines (HTTP 400, nothing is saved): "Full Name: Letters, spaces and . ' - only, 3-100 characters", "Work Email: Enter a valid email (name@domain.com)",
   "Product: Choose Cloud Governance, Application Modernization - EMDT or Both", "Preferred Date: The date cannot be in the past".

**6b. The Admin sees it and marks it Contacted**
1. Log in as the Admin (sachin.kumar@secureshift.io / Admin@2026). Sidebar (Account group): **Appointments**, directly above **Profile & Settings**.
   You should see: "Appointments" with Search ("Name, email or product") and Status ("All Status"), and a table # · Name · Email · Product · Preferred Date · Status · Booked On · Mark As,
   newest first, with Kavita Desai, Status badge **New**. (On a fresh database with no bookings: "No appointments yet".)
2. Type `kavita` in Search. You should see: "Appointments (1 found)".
3. In Kavita's row change **Mark As** to `Contacted`. You should see: toast "Appointment #N (Kavita Desai) marked as Contacted" and the badge Contacted.
4. Status = `New`. You should see: Kavita is not in the list ("No appointments match the filters." if there are no others). Click **Clear**.
5. Optional: log in as the Super Admin > **Audit Logs**, Action = `Appointment Booked`. You should see the row for Kavita Desai under an **Admin** user
   (the first active Admin; on the sample data that is Aditya Ghate) with the detail "Booked by a visitor on the public landing page (no login) · ...".
   (A visitor has no login, and every audit row must belong to a user, so the row is written under the Admin who receives the requests.)
   Action = `Appointment Updated` shows "Status New → Contacted", performed by Sachin Kumar.

**6c. Other roles cannot see appointments**
1. Log in as the Super Admin, Architect, Executive or Cloud Admin. You should see: no **Appointments** item in the sidebar.
2. Type http://localhost:5500/modernization/appointments.html in the address bar. You should see: you are sent back to your own home page.
   (The server refuses too: `GET /api/appointments` answers 403 "You do not have access to this page.")

---

## 7. Error demos

**7a. Wrong password**
1. Login page: aarav.mehta@secureshift.io with password `Wrong@2026`, click **LOGIN**.
   You should see (red box): **"Invalid email or password."**
2. Empty fields: "Please enter your email and password." Bad email (`abc`): "Please enter a valid email address."

**7b. Bad JSON files (Analysis Wizard, Cloud Admin)**
1. Company Northwind Traders, Custom range 08/12/2026 - 11/09/2026, Role Assignments = `role-assignments.json`, Roles Catalog = `roles-catalog.json`, Activity Log = `bad\activity-log-broken.json`. Click **Next: Validate Data**.
   You should see: "Schema validation" red: "activity-log-broken.json is not valid JSON (line 3, position 3). Open it in an editor and fix it, or export it again.";
   the other checks "Not checked (an earlier check failed)"; "Nothing was saved. Fix the file (or choose another one) and try again."; toast "Validation failed"; **Next: Run Analysis** stays disabled.
2. Click **Back**, **Remove** the files, use `activity-log-90d.json` and Role Assignments = `bad\role-assignments-missing-fields.json`. **Next: Validate Data**.
   You should see: Schema validation green, "Missing fields check" red: "role-assignments-missing-fields.json record 2 has no principalId, scope".
3. Role Assignments = `bad\role-assignments-wrong-shape.json`. You should see: Schema validation red: "role-assignments-wrong-shape.json must be a JSON array of role assignments (or an object with a "value" array), but it is a JSON object".
4. Period too short: From 11/05/2026, To 11/09/2026. You should see: "Period must be at least 7 days" and **Next: Validate Data** disabled.

**7c. Forced password change (a seeded user with Welcome@2026)**
1. Log in as aditya.ghate@company.com (Admin) with `Welcome@2026`.
   You should see: the Profile page on the password tab with "**You are using a temporary password.** Choose a new password before you continue.
   Minimum 8 characters with an uppercase letter, a lowercase letter, a number and a special character." The first field is called "Current (temporary) password".
2. Type http://localhost:5500/modernization/admin-dashboard.html in the address bar. You should see: you are sent back to the password page.
   (The server refuses too: until the password is changed, every API call except me / change-password / logout gets
   403 "You are using a temporary password. Change your password first.")
3. Current (temporary) password `Welcome@2026`, New Password `welcome`. You should see: "Min 8 characters with uppercase, lowercase, number and special character".
4. New Password and Confirm New Password `Welcome@2026`, click **Update Password**. You should see: "New password must be different from the current password".
5. Current (temporary) password `Wrong@2026`, New Password and Confirm New Password `Aditya@2026x`, **Update Password**. You should see: "Current password is wrong".
6. Current (temporary) password `Welcome@2026`, New Password and Confirm New Password `Aditya@2026x`, **Update Password**.
   You should see: toast "Password updated. Use the new password next time you log in." and then the "Admin Dashboard".
   (Inactive seeded users, e.g. sakshi.patil@company.com, get "Your account is inactive. Please contact your Super Admin." instead.)

**7d. A report for a company with no analysis (Cloud Admin)**
1. Sidebar **Companies**. The row Tailspin Airlines shows Last Analysis "Not analysed" and Risk Level PENDING.
2. Click **Open** on Tailspin Airlines. You should see: Last analysis "Not analysed" and, under "Analysis history",
   "No analysis yet. Run the Analysis Wizard with the company's 3 files."
3. Click **View Identities**. You should see: toast "Tailspin Airlines has no analysis yet. Run the Analysis Wizard first." (the box stays open). Click **Close**.
4. Sidebar **Reports** > **Generate New Report**. You should see: the Company list offers only companies with an analysis; Tailspin Airlines is **not** in it
   ("The report uses the latest analysis for the selected company."). Click **Cancel**.
5. Optional (the server checks too): on the Reports page press F12 > Console and type
   `SS.api.post("/api/reports", { companyId: 4 }).catch(e => e.message)` (Tailspin Airlines = company 4 in the seed data).
   You should see: "Tailspin Airlines has no analysis yet. Run the Analysis Wizard first." (HTTP 400; nothing is saved).
6. Fix: Companies > Tailspin Airlines > **Open** > **Run New Analysis** runs the wizard for it; after that it appears in the Generate list.
