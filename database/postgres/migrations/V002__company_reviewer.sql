-- =====================================================================
-- V002: Company Reviewer
--   A person FROM THE CUSTOMER COMPANY (e.g. the IT security lead of Northwind Traders) logs in to
--   Cloud Governance, sees ONLY the reports we generated for their own company and ACCEPTS or REJECTS them.
--
--   1. new role  'Company Reviewer'  (RoleId 6, code companyreviewer, product Governance)
--   2. dev."Users"."CompanyId"  = the customer company of a reviewer
--      CHECK: a Company Reviewer MUST have a CompanyId, every other role must NOT have one
--   3. dev."Reports": Status Draft -> Sent -> Accepted | Rejected, who sent it / when, who decided / when, comment
--      CHECK: Rejected needs a comment (reason) of at least 5 characters
--   4. demo data: Rohan Iyer, reviewer for Northwind Traders (rohan.iyer@northwind.com / Northwind@2026),
--      and the newest Northwind report RPT-1110 is already "Sent" to him (with a notification)
--
-- No BEGIN / COMMIT here: "db migrate" runs this whole file in ONE transaction (all or nothing)
-- and records it in dev."__SchemaMigrations" in the same transaction.
-- =====================================================================

-- 1. The role. A fixed id (6), because the CHECK in step 2 must name it: a CHECK constraint can only look at
--    its own row, it cannot read dev."Roles". Ids 1-5 are the 5 roles of the baseline seed.
INSERT INTO dev."Roles" ("RoleId", "RoleCode", "RoleName", "Product", "HomePage")
VALUES (6, 'companyreviewer', 'Company Reviewer', 'Governance', 'governance/company-dashboard.html');
SELECT setval(pg_get_serial_sequence('dev."Roles"', 'RoleId'), (SELECT MAX("RoleId") FROM dev."Roles"), true);

-- 2. Which customer company a user belongs to (only Company Reviewers belong to one).
ALTER TABLE dev."Users"
    ADD COLUMN "CompanyId" INTEGER NULL CONSTRAINT "FK_Users_Companies" REFERENCES dev."Companies" ("CompanyId");
ALTER TABLE dev."Users"
    ADD CONSTRAINT "CK_Users_CompanyReviewer" CHECK (("RoleId" = 6) = ("CompanyId" IS NOT NULL));
CREATE INDEX "IX_Users_Company" ON dev."Users" ("CompanyId");

-- 3. The life of a report: Draft (just generated) -> Sent (to the company) -> Accepted or Rejected (final).
ALTER TABLE dev."Reports"
    ADD COLUMN "Status"          VARCHAR(10)  NOT NULL DEFAULT 'Draft'
                                 CONSTRAINT "CK_Reports_Status" CHECK ("Status" IN ('Draft', 'Sent', 'Accepted', 'Rejected')),
    ADD COLUMN "SentAt"          TIMESTAMPTZ  NULL,
    ADD COLUMN "SentBy"          INTEGER      NULL CONSTRAINT "FK_Reports_SentBy" REFERENCES dev."Users" ("UserId"),
    ADD COLUMN "DecidedBy"       INTEGER      NULL CONSTRAINT "FK_Reports_DecidedBy" REFERENCES dev."Users" ("UserId"),
    ADD COLUMN "DecidedAt"       TIMESTAMPTZ  NULL,
    ADD COLUMN "DecisionComment" VARCHAR(500) NULL;
ALTER TABLE dev."Reports"
    ADD CONSTRAINT "CK_Reports_RejectReason" CHECK ("Status" <> 'Rejected' OR LENGTH(BTRIM(COALESCE("DecisionComment", ''))) >= 5),
    ADD CONSTRAINT "CK_Reports_Sent"         CHECK ("Status" = 'Draft' OR ("SentAt" IS NOT NULL AND "SentBy" IS NOT NULL)),
    ADD CONSTRAINT "CK_Reports_Decided"      CHECK (("Status" IN ('Accepted', 'Rejected')) = ("DecidedBy" IS NOT NULL AND "DecidedAt" IS NOT NULL));
CREATE INDEX "IX_Reports_Status" ON dev."Reports" ("Status");

-- 4. Demo data (fictional company and person). Skipped quietly if Northwind Traders or the Cloud Admin
--    is not there, or if the email is already used.
INSERT INTO dev."Users" ("FullName", "Email", "Phone", "PasswordHash", "RoleId", "Department", "Status",
                         "MustChangePassword", "CreatedAt", "CreatedBy", "CompanyId")
SELECT 'Rohan Iyer', 'rohan.iyer@northwind.com', '9822012345',
       'AQAAAAIAAYagAAAAEDKBFtswmuDFJ9SWz8hOiHJA88gvkYgT3Ns9dom8vp8ukgpPTSIpi9gL+H/9UKgodA==',   -- Northwind@2026 (Identity V3)
       6, 'IT Security', 'Active', FALSE, '2026-11-10T17:00:00', ca."UserId", c."CompanyId"
FROM dev."Companies" c
CROSS JOIN dev."Users" ca
WHERE c."CompanyName" = 'Northwind Traders'
  AND ca."Email" = 'aarav.mehta@secureshift.io'
  AND NOT EXISTS (SELECT 1 FROM dev."Users" u WHERE LOWER(u."Email") = 'rohan.iyer@northwind.com');

UPDATE dev."Reports" r
SET "Status" = 'Sent', "SentAt" = '2026-11-10T17:05:00', "SentBy" = ca."UserId"
FROM dev."Users" ca
WHERE r."Code" = 'RPT-1110' AND r."Status" = 'Draft' AND ca."Email" = 'aarav.mehta@secureshift.io';

INSERT INTO dev."Notifications" ("UserId", "Message", "IsRead", "CreatedAt")
SELECT u."UserId", 'Report RPT-1110 for Northwind Traders is ready for your review', FALSE, '2026-11-10T17:05:00'
FROM dev."Users" u
WHERE u."Email" = 'rohan.iyer@northwind.com'
  AND EXISTS (SELECT 1 FROM dev."Reports" r WHERE r."Code" = 'RPT-1110' AND r."Status" = 'Sent');
