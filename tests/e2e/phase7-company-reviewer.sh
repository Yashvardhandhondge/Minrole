#!/usr/bin/env bash
# Company Reviewer end-to-end (migration V002): the Cloud Admin creates a login for a person of Contoso Retail,
# analyses Contoso's 3 files, generates and sends the report; the reviewer changes the temporary password,
# rejects with a reason; the Cloud Admin re-sends; the reviewer accepts. The seeded reviewer (Northwind) never
# sees Contoso's data.
source "$(dirname "$0")/lib.sh"
fresh_db e2e_phase7
S=samples/governance
ADMIN=(1 aarav.mehta@secureshift.io Cloud@2026)

echo "== Company Reviewer: Cloud Admin creates the company login, runs the analysis, sends the report"
run_app p7-cloudadmin "${ADMIN[@]}" \
  2 2 3 A "Meera Joshi" meera.joshi@contoso.com 9876501234 0 0 \
  3 2 4 08/12/2026 11/09/2026 "$S/role-assignments.json" "$S/activity-log-90d.json" "$S/roles-catalog.json" y \
  10 G "Contoso Retail" 1 1 y 0 \
  0 y 0
expect "Company Login Created"
expect "RPT-1111 sent to Contoso Retail. Status: Sent."
TEMP=$(grep -oE "Temporary password : Temp@[0-9]{4}x" "$LAST" | head -1 | sed 's/.*: //')
[ -n "$TEMP" ] || { echo "FAIL: no temporary password printed"; exit 1; }
expect_sql "SELECT r.\"RoleCode\" || '/' || c.\"CompanyName\" || '/' || u.\"MustChangePassword\" FROM dev.\"Users\" u JOIN dev.\"Roles\" r ON r.\"RoleId\" = u.\"RoleId\" JOIN dev.\"Companies\" c ON c.\"CompanyId\" = u.\"CompanyId\" WHERE u.\"Email\" = 'meera.joshi@contoso.com'" "companyreviewer/Contoso Retail/true"
expect_sql "SELECT \"Status\" FROM dev.\"Reports\" WHERE \"Code\" = 'RPT-1111'" Sent

echo "== Company Reviewer: first login (temporary password), reject with a reason"
run_app p7-reject 1 meera.joshi@contoso.com "$TEMP" "$TEMP" Meera@2026x Meera@2026x \
  1 2 1 4 no "Please re-check the GitHub CI identity" y 0 0 \
  0 y 0
expect "Contoso Retail - Cloud Governance overview"
expect "Please give a reason (at least 5 characters) to reject"
expect "RPT-1111 rejected. SecureShift was notified."
if grep -q "Northwind" "$LAST"; then echo "FAIL: the Contoso reviewer saw Northwind data"; exit 1; fi
expect_sql "SELECT \"Status\" || '/' || \"DecisionComment\" FROM dev.\"Reports\" WHERE \"Code\" = 'RPT-1111'" "Rejected/Please re-check the GitHub CI identity"

echo "== Cloud Admin: notification + re-send; reviewer accepts"
run_app p7-resend "${ADMIN[@]}" 11 y 10 1 1 y 0 0 y 0
expect "Contoso Retail rejected RPT-1111: Please re-check the GitHub CI identity"
expect "RPT-1112 sent to Contoso Retail (replaces RPT-1111)"
run_app p7-accept 1 meera.joshi@contoso.com Meera@2026x 2 1 3 "" y 0 0 0 y 0
expect "RPT-1112 accepted. SecureShift was notified."
expect_sql "SELECT string_agg(\"Code\" || '=' || \"Status\", ',' ORDER BY \"ReportId\") FROM dev.\"Reports\" WHERE \"ReportId\" > 4" "RPT-1111=Rejected,RPT-1112=Accepted"
expect_sql "SELECT COUNT(*) FROM dev.\"Notifications\" WHERE \"UserId\" = 25 AND \"Message\" = 'Contoso Retail accepted RPT-1112'" 1

echo "== The seeded Northwind reviewer sees only Northwind (RPT-1110)"
run_app p7-rohan 1 rohan.iyer@northwind.com Northwind@2026 2 0 0 y 0
expect "RPT-1110"
if grep -q "RPT-111[12]\|Contoso" "$LAST"; then echo "FAIL: the Northwind reviewer saw Contoso data"; exit 1; fi
echo "Company Reviewer e2e: PASS"
