<#
.SYNOPSIS
  Builds SecureShift-offline.zip: everything needed to run SecureShift on a laptop with NO Git, NO build
  and NO internet (only the .NET 8 runtime or SDK). Run it on a machine that has the .NET 8 SDK:
    powershell -ExecutionPolicy Bypass -File backend\scripts\windows\make-offline-package.ps1

.DESCRIPTION
  The zip contains one folder "SecureShift" with:
    app\                       the published console app (dotnet publish, framework-dependent, net8.0)
    web\                       the published Web API (backend only)
    frontend\                  the pages (HTML / CSS / JS; js\config.js = where the API is)
    frontend-host\             the tiny static server for frontend\ (http://localhost:5500)
    database\postgres\         the PostgreSQL scripts
    samples\                   the Governance sample input files
    run.ps1 (console), run-web.ps1 (web), setup-postgres-portable.ps1, stop-postgres.ps1
    docs\ (laptop setup, user guide, data flow, full-stack flow, onboarding a new company, faculty Q&A)
    START-HERE.txt
  The PostgreSQL zip (postgresql-16.11-1-windows-x64-binaries.zip, ~310 MB) is NOT inside: put it next to
  run.ps1 after unzipping (from a pen drive), and setup-postgres-portable.ps1 uses it without internet.
#>
param([string]$Output = "")

$ErrorActionPreference = "Continue"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path            # backend\
$root = (Resolve-Path (Join-Path $repo "..")).Path                       # the repository (frontend\, docs\)
if ($Output -eq "") { $Output = Join-Path $root "SecureShift-offline.zip" }
$stage = Join-Path ([IO.Path]::GetTempPath()) ("ss-offline-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
$pkg = Join-Path $stage "SecureShift"
function Fail($text) { Write-Host "[ERROR] $text" -ForegroundColor Red; Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue; exit 1 }

Write-Host "== 1. dotnet publish (Release, framework-dependent net8.0)" -ForegroundColor Cyan
$env:DOTNET_CLI_TELEMETRY_OPTOUT = "1"; $env:DOTNET_NOLOGO = "1"
& dotnet publish (Join-Path $repo "src\SecureShift.Console\SecureShift.Console.csproj") -c Release -o (Join-Path $pkg "app") --self-contained false -m:1 -v q -nologo
if ($LASTEXITCODE -ne 0 -or -not (Test-Path (Join-Path $pkg "app\SecureShift.Console.dll"))) { Fail "dotnet publish failed." }
& dotnet publish (Join-Path $repo "src\SecureShift.Api\SecureShift.Api.csproj") -c Release -o (Join-Path $pkg "web") --self-contained false -m:1 -v q -nologo
if ($LASTEXITCODE -ne 0 -or -not (Test-Path (Join-Path $pkg "web\SecureShift.Api.dll"))) { Fail "dotnet publish of the web app failed." }
& dotnet publish (Join-Path $repo "tools\SecureShift.FrontendHost\SecureShift.FrontendHost.csproj") -c Release -o (Join-Path $pkg "frontend-host") --self-contained false -m:1 -v q -nologo
if ($LASTEXITCODE -ne 0 -or -not (Test-Path (Join-Path $pkg "frontend-host\SecureShift.FrontendHost.dll"))) { Fail "dotnet publish of the frontend host failed." }
Copy-Item -Recurse (Join-Path $root "frontend") (Join-Path $pkg "frontend")
# never ship a developer's real connection string or JWT key
Remove-Item (Join-Path $pkg "app\appsettings.Local.json"), (Join-Path $pkg "web\appsettings.Local.json") -ErrorAction SilentlyContinue

Write-Host "== 2. scripts, database scripts, samples, docs" -ForegroundColor Cyan
New-Item -ItemType Directory -Force (Join-Path $pkg "database"), (Join-Path $pkg "docs") | Out-Null
Copy-Item -Recurse (Join-Path $repo "database\postgres") (Join-Path $pkg "database\postgres")
Copy-Item -Recurse (Join-Path $repo "samples") (Join-Path $pkg "samples")
foreach ($s in "run.ps1", "run-web.ps1", "setup-postgres-portable.ps1", "stop-postgres.ps1") { Copy-Item (Join-Path $PSScriptRoot $s) $pkg }
foreach ($d in "TCS_LAPTOP_SETUP.md", "USER_GUIDE.md", "RUNNING.md") { Copy-Item (Join-Path $repo "docs\backend\$d") (Join-Path $pkg "docs") }
foreach ($d in "DATA_FLOW.md", "FULLSTACK_FLOW.md", "FACULTY_QA.md") { Copy-Item (Join-Path $root "docs\$d") (Join-Path $pkg "docs") }
Copy-Item (Join-Path $root "docs\demo\ONBOARD_NEW_COMPANY.md") (Join-Path $pkg "docs")

$start = @'
SecureShift - OFFLINE package
=============================
No Git, no build and no internet are needed. You only need .NET 8 on the laptop:
    dotnet --list-runtimes      (must show Microsoft.NETCore.App 8.0.x)

1. Unzip this zip, for example to C:\SecureShift
   (you get C:\SecureShift\run.ps1, C:\SecureShift\app\, ...)

2. Copy the PostgreSQL zip from the pen drive NEXT TO run.ps1:
       C:\SecureShift\postgresql-16.11-1-windows-x64-binaries.zip
   (or put it in C:\SecureShiftTools). It is used as it is - nothing is downloaded.

3. Open PowerShell in C:\SecureShift and type ONE of:
       powershell -ExecutionPolicy Bypass -File run-web.ps1      (the WEB app: API :5080 + pages, opens http://localhost:5500)
       powershell -ExecutionPolicy Bypass -File run.ps1          (the CONSOLE app)
   The first time it unzips PostgreSQL to C:\SecureShiftTools (a few minutes), starts it on port 5434
   (this computer only, no admin rights) and creates the tables + sample data. Both apps can run at the
   same time on the same data. Stop the web app with Ctrl+C.

4. Log in:   Super Admin       arya.mujumdar@secureshift.io        Super@2026
             Cloud Admin       aarav.mehta@secureshift.io          Cloud@2026
             Admin             sachin.kumar@secureshift.io         Admin@2026
             Architect         amanjeet.sharma@secureshift.io      Architect@2026
             Executive         shivanand.kumatekar@secureshift.io  Exec@2026

Next time:          powershell -ExecutionPolicy Bypass -File run-web.ps1   (or run.ps1)
Stop the database:  powershell -ExecutionPolicy Bypass -File stop-postgres.ps1
Fresh sample data:  powershell -ExecutionPolicy Bypass -File run.ps1 -Reset
Analysis Wizard sample files (Custom range):
  Northwind Traders   samples\governance\*.json                       From 08/12/2026 To 11/09/2026
  CareWell Hospitals  samples\governance\carewell-hospitals\*.json    From 08/31/2026 To 11/28/2026
A NEW company from start to end (web and console): docs\ONBOARD_NEW_COMPANY.md

PowerShell scripts blocked by policy? Open docs\TCS_LAPTOP_SETUP.md, path D: the same steps typed by hand.
Every menu with the exact keys to type: docs\USER_GUIDE.md
'@
Set-Content -Path (Join-Path $pkg "START-HERE.txt") -Value $start -Encoding ascii

Write-Host "== 3. zip" -ForegroundColor Cyan
Remove-Item $Output -ErrorAction SilentlyContinue
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
# entry by entry with "/" separators (ZipFile.CreateFromDirectory in Windows PowerShell 5.1 writes "\", which
# some unzip tools do not understand)
$zip = [System.IO.Compression.ZipFile]::Open($Output, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($file in Get-ChildItem -Path $stage -Recurse -File) {
        $entry = $file.FullName.Substring($stage.Length + 1).Replace('\', '/')
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $entry, [System.IO.Compression.CompressionLevel]::Optimal)
    }
} finally {
    $zip.Dispose()
}
Remove-Item -Recurse -Force $stage
$size = (Get-Item $Output).Length
Write-Host ("[OK] {0} ({1:0.0} MB)" -f $Output, ($size / 1MB)) -ForegroundColor Green
