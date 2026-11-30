<#
.SYNOPSIS
  Records the full-stack demo video: chapter 0 (VHS terminal), chapters 1-7 (Playwright, web), chapter 8 (VHS console),
  then builds the videos with assemble.js. Run it on a FRESH demo database (fresh-db / db setup), PostgreSQL running.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tests\web\record\record-all.ps1 -Database fs_demo
#>
param(
    [string]$Database = "fs_demo",
    [string]$ToolsDir = "C:\SecureShiftTools",
    [string]$Raw = "C:\Demo\output-fullstack\raw",
    [string]$Out = "C:\Demo\output-fullstack",
    [string[]]$Steps = @("start", "web", "console", "assemble")
)
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$vhs = Get-ChildItem (Join-Path $ToolsDir "vhs") -Recurse -Filter vhs.exe | Select-Object -First 1
$ffmpeg = Get-ChildItem (Join-Path $ToolsDir "ffmpeg") -Recurse -Filter ffmpeg.exe | Select-Object -First 1
$env:PATH = "$($vhs.DirectoryName);$(Join-Path $ToolsDir 'ttyd');$($ffmpeg.DirectoryName);$env:PATH"
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if (Test-Path $edge) { $env:rod = "bin=$edge" }
New-Item -ItemType Directory -Force $Raw | Out-Null
$conn = (Get-Content (Join-Path $ToolsDir "connection-string.txt") -Raw).Trim().Replace("Database=secureshift", "Database=$Database")

function Stop-Api {
    Get-Process SecureShift.Api -ErrorAction SilentlyContinue | Stop-Process -Force
    Get-CimInstance Win32_Process -Filter "Name='dotnet.exe'" | Where-Object { $_.CommandLine -match "SecureShift\.Api" } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
function Tape($name) {
    Push-Location $repo
    try {
        $start = Get-Date
        & $vhs.FullName ("tests/web/record/tapes/$name.tape")
        if ($LASTEXITCODE -ne 0) { throw "$name.tape failed" }
        Move-Item -Force "$name.mp4" (Join-Path $Raw "$name.mp4")
        Write-Host ("[OK] {0} in {1:0} s" -f $name, ((Get-Date) - $start).TotalSeconds)
    } finally { Pop-Location }
}

if ($Steps -contains "start") { Stop-Api; Tape "00-start"; Stop-Api }

if ($Steps -contains "web") {
    $api = Join-Path $repo "src\SecureShift.Api\bin\Release\net8.0\publish"
    & dotnet publish (Join-Path $repo "src\SecureShift.Api") -c Release -o $api -m:1 -v q -nologo
    $env:ConnectionStrings__SecureShiftDb = $conn
    $env:ASPNETCORE_ENVIRONMENT = "Development"
    $p = Start-Process -FilePath (Join-Path $api "SecureShift.Api.exe") -WorkingDirectory $api -WindowStyle Hidden -PassThru
    for ($i = 0; $i -lt 60; $i++) { try { Invoke-WebRequest -UseBasicParsing http://localhost:5080/login.html -TimeoutSec 2 | Out-Null; break } catch { Start-Sleep 1 } }
    try {
        Push-Location (Join-Path $repo "tests\web")
        & node record/record-web-demo.js $Raw
        if ($LASTEXITCODE -ne 0) { throw "web recording failed" }
    } finally { Pop-Location; Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
}

if ($Steps -contains "console") { Tape "08-console" }

if ($Steps -contains "assemble") {
    Push-Location (Join-Path $repo "tests\web")
    try { & node record/assemble.js $Raw $Out; if ($LASTEXITCODE -ne 0) { throw "assemble failed" } } finally { Pop-Location }
}
