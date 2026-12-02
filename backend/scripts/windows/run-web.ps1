<#
.SYNOPSIS
  Starts the SecureShift WEB app on this laptop: portable PostgreSQL + the Web API (backend, :5080) + the pages
  (frontend, :5500, a separate app), then opens the browser.

.DESCRIPTION
  1. Prepares the database exactly like run.ps1 (portable PostgreSQL, db setup / db migrate) - run.ps1 -SetupOnly
  2. Sets ConnectionStrings__SecureShiftDb for THIS window only
  3. Starts the frontend (static pages) on http://localhost:5500 in the background and the Web API on
     http://localhost:5080 in this window, then opens http://localhost:5500
     (in the OFFLINE package both are already published in web\ and frontend-host\, so nothing is built)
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

# Two layouts: the OFFLINE package (web\SecureShift.Api.dll next to this script) or the Git repository (backend\scripts\windows\).
$packagedWeb = Join-Path $PSScriptRoot "web\SecureShift.Api.dll"
$packaged = Test-Path $packagedWeb
if ($packaged) {
    $repo = $PSScriptRoot
    $web = $packagedWeb
    $feHost = Join-Path $PSScriptRoot "frontend-host\SecureShift.FrontendHost.dll"
    $frontend = Join-Path $PSScriptRoot "frontend"
} else {
    $repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path          # backend\
    $web = Join-Path $repo "src\SecureShift.Api\bin\Release\net8.0\SecureShift.Api.dll"
    $feHost = Join-Path $repo "tools\SecureShift.FrontendHost\bin\Release\net8.0\SecureShift.FrontendHost.dll"
    $frontend = (Resolve-Path (Join-Path $repo "..\frontend")).Path
}

function Step($text) { Write-Host ""; Write-Host "== $text" -ForegroundColor Cyan }

Step "Database (same steps as run.ps1)"
$runArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", (Join-Path $PSScriptRoot "run.ps1"), "-ToolsDir", $ToolsDir, "-Port", $Port, "-SetupOnly")
if ($Reset) { $runArgs += "-Reset" }
if ($Build) { $runArgs += "-Build" }
& powershell @runArgs | Out-Host
if ($LASTEXITCODE -ne 0) { Write-Host "[ERROR] The database is not ready (see above)." -ForegroundColor Red; exit 1 }

if (-not $packaged -and ($Build -or -not (Test-Path $web) -or -not (Test-Path $feHost))) {
    Step "Build the Web API and the frontend host (Release)"
    & dotnet build (Join-Path $repo "src\SecureShift.Api\SecureShift.Api.csproj") -c Release -m:1 -v q -nologo
    if ($LASTEXITCODE -ne 0) { Write-Host "[ERROR] Build failed (see above)." -ForegroundColor Red; exit 1 }
    & dotnet build (Join-Path $repo "tools\SecureShift.FrontendHost\SecureShift.FrontendHost.csproj") -c Release -m:1 -v q -nologo
    if ($LASTEXITCODE -ne 0) { Write-Host "[ERROR] Build failed (see above)." -ForegroundColor Red; exit 1 }
}

$env:ConnectionStrings__SecureShiftDb = (Get-Content $connFile -Raw).Trim()
# Swagger (the API documentation page) also outside Development: this is a local demo machine
$env:App__Swagger = "true"
Write-Host "[OK] ConnectionStrings__SecureShiftDb is set for this window." -ForegroundColor Green

Step "Frontend (the pages): http://localhost:5500   (they call the API at http://localhost:5080 - see frontend\js\config.js)"
$fe = Start-Process -FilePath "dotnet" -ArgumentList "`"$feHost`"", "`"$frontend`"", "5500" -WindowStyle Hidden -PassThru

Step "SecureShift Web API: http://localhost:5080  (API documentation: http://localhost:5080/swagger)  -  Ctrl+C stops both"
if (-not $NoBrowser) {
    # open the browser as soon as the API answers (in the background, so this window shows the server log)
    Start-Job -ScriptBlock {
        for ($i = 0; $i -lt 60; $i++) {
            try { Invoke-WebRequest -UseBasicParsing -Uri "http://localhost:5080/" -TimeoutSec 2 | Out-Null; Start-Process "http://localhost:5500"; return } catch { Start-Sleep -Seconds 1 }
        }
    } | Out-Null
}
Push-Location (Split-Path $web)
try {
    & dotnet $web
} finally {
    Pop-Location
    if ($fe -and -not $fe.HasExited) { Stop-Process -Id $fe.Id -Force -ErrorAction SilentlyContinue }
}
