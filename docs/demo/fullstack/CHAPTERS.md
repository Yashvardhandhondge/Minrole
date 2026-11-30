# SecureShift full-stack demo - chapters

SecureShift-fullstack-FULL.mp4 · 10:46 · 39.7 MB · 9 chapters, each starts with a 2.5 s title card.
Subtitles: SecureShift-fullstack-FULL.srt (and one .srt per chapter video). Web: Playwright 1920x1080; terminal: VHS.
Videos: GitHub release [`fullstack-demo`](https://github.com/Yashvardhandhondge/Minrole/releases/tag/fullstack-demo) (not in Git).
Recorded with `tests/web/record/record-all.ps1` (VHS tapes `tests/web/record/tapes/`, Playwright `record-web-demo.js`, ffmpeg `assemble.js`) on a fresh database.

| Start (FULL) | Chapter | Video of this chapter / role | Length | What you see |
|---|---|---|---|---|
| 00:00 | 0 · Start the app | SecureShift-fullstack-00-start.mp4 | 00:56 | db status (baseline V001 + migration V002), then dotnet run --project src\SecureShift.Api |
| 00:56 | 1 · Super Admin | SecureShift-fullstack-01-super-admin.mp4 | 01:11 | Dashboard, users (the server makes the temporary password), audit logs |
| 02:08 | 2 · Cloud Admin onboards a new company | SecureShift-fullstack-02-cloud-admin-onboards-carewell.mp4 | 01:50 | CareWell Hospitals: add company, company login, upload the 3 files, analysis, report sent |
| 03:58 | 3 · Company Reviewer | SecureShift-fullstack-03-company-reviewer.mp4 | 02:04 | A person of CareWell: temporary password, review, reject with a reason, re-send, accept |
| 06:03 | 4 · Admin | SecureShift-fullstack-04-admin.mp4 | 01:10 | Register an enterprise, EMSI classification, inventory, dependencies, digital twin |
| 07:13 | 5 · Architect | SecureShift-fullstack-05-architect.mp4 | 00:56 | Assessment, simulation, plan (phases 15/20/45/rest), submit |
| 08:10 | 6 · Executive | SecureShift-fullstack-06-executive.mp4 | 00:42 | Approvals: review a submitted plan, approve, decision history |
| 08:53 | 7 · Swagger tour of the API | SecureShift-fullstack-07-swagger.mp4 | 00:42 | 21 controllers, JWT login, Authorize, a real call |
| 09:36 | 8 · The console app | SecureShift-fullstack-08-console.mp4 | 01:10 | The same services and the same database: reports, company logins, the CareWell reviewer |

## Logins used

| Role | Email | Password |
|---|---|---|
| Super Admin | arya.mujumdar@secureshift.io | Super@2026 |
| Cloud Admin | aarav.mehta@secureshift.io | Cloud@2026 |
| Company Reviewer (CareWell Hospitals, created in chapter 2) | anita.desai@carewellhospitals.in | temporary password, then CareWell@2026x |
| Admin | sachin.kumar@secureshift.io | Admin@2026 |
| Architect | amanjeet.sharma@secureshift.io | Architect@2026 |
| Executive | shivanand.kumatekar@secureshift.io | Exec@2026 |

All companies and people are fictional. The flow of chapters 2-3 is docs/demo/ONBOARD_NEW_COMPANY.md.
