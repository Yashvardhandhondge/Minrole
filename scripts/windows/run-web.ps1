<#
.SYNOPSIS
  Starts the SecureShift WEB app on this laptop: portable PostgreSQL + the Web API + the pages, then opens the browser.

.DESCRIPTION
  1. Prepares the database exactly like run.ps1 (portable PostgreSQL, db setup / db migrate) - run.ps1 -SetupOnly
  2. Sets ConnectionStrings__SecureShiftDb for THIS window only
  3. Starts the web app on http://localhost:5080 (this computer only) and opens the browser
     (in the OFFLINE package the web app is already published in web\, so nothing is built)
  Stop it with Ctrl+C in this window. The console app (run.ps1) can run at the same time on the same database.

  -NoBrowser   do not open the browser
  -Reset       fresh sample data first (deletes and recreates the LOCAL database "secureshift")

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File run-web.ps1
#>
param(
    [string]$ToolsDir = "C:\SecureShiftTools",
    [int]$Port = 5434,
    [switch]$Reset,
    [switch]$Build,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Continue"
$connFile = Join-Path $ToolsDir "connection-string.txt"

# Two layouts: the OFFLINE package (web\SecureShift.Api.dll next to this script) or the Git repository (scripts\windows\).
$packagedWeb = Join-Path $PSScriptRoot "web\SecureShift.Api.dll"
$packaged = Test-Path $packagedWeb
if ($packaged) {
    $repo = $PSScriptRoot
    $web = $packagedWeb
} else {
    $repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
    $web = Join-Path $repo "src\SecureShift.Api\bin\Release\net8.0\SecureShift.Api.dll"
}

function Step($text) { Write-Host ""; Write-Host "== $text" -ForegroundColor Cyan }

Step "Database (same steps as run.ps1)"
$runArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", (Join-Path $PSScriptRoot "run.ps1"), "-ToolsDir", $ToolsDir, "-Port", $Port, "-SetupOnly")
if ($Reset) { $runArgs += "-Reset" }
if ($Build) { $runArgs += "-Build" }
& powershell @runArgs | Out-Host
if ($LASTEXITCODE -ne 0) { Write-Host "[ERROR] The database is not ready (see above)." -ForegroundColor Red; exit 1 }

if (-not $packaged -and ($Build -or -not (Test-Path $web))) {
    Step "Build the web app (Release)"
    & dotnet build (Join-Path $repo "src\SecureShift.Api\SecureShift.Api.csproj") -c Release -m:1 -v q -nologo
    if ($LASTEXITCODE -ne 0) { Write-Host "[ERROR] Build failed (see above)." -ForegroundColor Red; exit 1 }
}

$env:ConnectionStrings__SecureShiftDb = (Get-Content $connFile -Raw).Trim()
# Swagger (the API documentation page) also outside Development: this is a local demo machine
$env:App__Swagger = "true"
Write-Host "[OK] ConnectionStrings__SecureShiftDb is set for this window." -ForegroundColor Green

Step "SecureShift web app: http://localhost:5080  (API documentation: http://localhost:5080/swagger)  -  Ctrl+C stops it"
if (-not $NoBrowser) {
    # open the browser as soon as the app answers (in the background, so this window shows the server log)
    Start-Job -ScriptBlock {
        for ($i = 0; $i -lt 60; $i++) {
            try { Invoke-WebRequest -UseBasicParsing -Uri "http://localhost:5080/login.html" -TimeoutSec 2 | Out-Null; Start-Process "http://localhost:5080"; return } catch { Start-Sleep -Seconds 1 }
        }
    } | Out-Null
}
Push-Location (Split-Path $web)
try {
    & dotnet $web
} finally {
    Pop-Location
}
