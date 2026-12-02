@echo off
rem ======================================================================
rem  SecureShift - start the FRONTEND (the pages) on http://localhost:5500
rem  and open the browser. Asks nothing; double-click it.
rem
rem  It serves the folder ..\frontend (only HTML, CSS and JavaScript) with
rem  the small .NET host in frontend-host\. The pages call the backend at
rem  the address in ..\frontend\js\config.js (API_BASE, http://localhost:5080).
rem ======================================================================
setlocal EnableExtensions DisableDelayedExpansion
title SecureShift - frontend (pages, port 5500)
cd /d "%~dp0"

where dotnet >nul 2>&1
if errorlevel 1 (
    echo [ERROR] .NET is not installed. Install the .NET 8 ASP.NET Core Runtime - see START-HERE.txt.
    pause
    exit /b 1
)
if not exist "%~dp0..\frontend\index.html" (
    echo [ERROR] The frontend folder is missing: %~dp0..\frontend
    echo         Unzip the whole SecureShift-project.zip again.
    pause
    exit /b 1
)
if not exist "%~dp0frontend-host\SecureShift.FrontendHost.dll" (
    echo [ERROR] frontend-host\SecureShift.FrontendHost.dll is missing. Unzip the whole SecureShift-project.zip again.
    pause
    exit /b 1
)
netstat -ano | findstr /r /c:":5500 .*LISTENING" >nul
if not errorlevel 1 (
    echo [ERROR] Port 5500 is already in use. Is the frontend already running in another window?
    echo         Close that window first - see START-HERE.txt, "Port 5500 is busy".
    pause
    exit /b 1
)

echo.
echo  SecureShift frontend (the pages) ...   http://localhost:5500
echo  The pages call the backend at the API_BASE in frontend\js\config.js (http://localhost:5080):
echo  start-backend.bat must be running too.
echo  The browser opens by itself. Keep this window open. To STOP: Ctrl+C (answer Y), or close the window.
echo.
start "" /b powershell -NoProfile -Command "$ProgressPreference = 'SilentlyContinue'; for ($i = 0; $i -lt 60; $i++) { try { $null = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri 'http://localhost:5500/index.html'; Start-Process 'http://localhost:5500/'; break } catch { Start-Sleep -Seconds 1 } }"
dotnet "%~dp0frontend-host\SecureShift.FrontendHost.dll" "%~dp0..\frontend" 5500
echo.
echo SecureShift frontend stopped (exit code %errorlevel%).
pause
