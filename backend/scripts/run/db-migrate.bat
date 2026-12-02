@echo off
rem ======================================================================
rem  Run this ONCE, agreed with the team.
rem
rem  Brings the FACULTY database up to the newest SecureShift version
rem  with ONE command (db migrate):
rem    - records that the database was set up by hand (version 1 = baseline),
rem      only if that was not done before
rem    - applies V003: the new table dev."Appointments" (Book an Appointment)
rem  No existing table or row is changed. Each step is all or nothing.
rem  The connection: ConnectionStrings__SecureShiftDb from this window (the
rem  same variable start-backend.bat uses), or it asks the faculty DB password
rem  (hidden). It is kept only in this window's memory, never in any file.
rem ======================================================================
setlocal EnableExtensions DisableDelayedExpansion
title SecureShift - database update (run ONCE)
cd /d "%~dp0"

echo.
echo  ==========================================================================
echo    Run this ONCE, agreed with the team.
echo  ==========================================================================
echo    It updates the FACULTY database to the newest SecureShift version:
echo      1. db status    read-only, shows the database and what is missing
echo      2. db migrate   - records version 1 = baseline (only the first time;
echo                        it creates dev."__SchemaMigrations")
echo                      - applies V003: the new table dev."Appointments"
echo                        for "Book an Appointment" on the home page
echo                      No existing table or row is changed.
echo      3. db status    shows the result
echo    Step 2 asks you to type YES. If the team already ran this, it just
echo    says "The database is up to date".
echo  ==========================================================================
echo.

where dotnet >nul 2>&1
if errorlevel 1 (
    echo [ERROR] .NET is not installed. Install the .NET 8 Runtime - see START-HERE.txt.
    pause
    exit /b 1
)

if defined ConnectionStrings__SecureShiftDb (
    echo  Using the connection ConnectionStrings__SecureShiftDb that is set in this window.
    goto :steps
)
echo  Nothing is shown while you paste or type the password. That is normal.
set "ConnectionStrings__SecureShiftDb="
for /f "usebackq delims=" %%L in (`powershell -NoProfile -Command "do { $s = Read-Host 'Paste the database password' -AsSecureString; $p = (New-Object Net.NetworkCredential('', $s)).Password } while ($p -eq ''); $b = New-Object Data.Common.DbConnectionStringBuilder; $b['Host'] = '10.23.240.60'; $b['Port'] = '5432'; $b['Database'] = 'Cloud_Governance_and_Modernization_db'; $b['Username'] = 'Cloud_Governance_and_Modernization_user'; $b['Password'] = $p; $b.ConnectionString" 2^>nul`) do set "ConnectionStrings__SecureShiftDb=%%L"

if not defined ConnectionStrings__SecureShiftDb (
    echo Hidden input is not available on this PC. The password WILL be visible while you type.
    call :askVisible
)
if not defined ConnectionStrings__SecureShiftDb (
    echo [ERROR] No password was entered.
    pause
    exit /b 1
)
goto :steps

:askVisible
set "SS_PW="
set /p "SS_PW=Paste the database password: "
if not defined SS_PW exit /b 0
setlocal EnableDelayedExpansion
for /f "delims=" %%C in ("Host=10.23.240.60;Port=5432;Database=Cloud_Governance_and_Modernization_db;Username=Cloud_Governance_and_Modernization_user;Password=!SS_PW!") do (
    endlocal
    set "ConnectionStrings__SecureShiftDb=%%C"
)
set "SS_PW="
exit /b 0

:steps
cd /d "%~dp0db-tool"

echo.
echo  STEP 1 of 3: db status  (read-only, changes nothing)
echo  Before the update it ends with "[ERROR] The baseline is complete, but the database
echo  is not up to date: table(s) Appointments missing." That is expected: step 2 adds it.
echo  Press any key to run it, or close this window to stop.
pause >nul
dotnet SecureShift.Console.dll db status

echo.
echo  STEP 2 of 3: db migrate  (baseline if needed + V003 Appointments, each all or nothing)
echo  Press any key to run it, or close this window to stop. It asks you to type YES.
pause >nul
dotnet SecureShift.Console.dll db migrate
if errorlevel 1 goto :stopped

echo.
echo  STEP 3 of 3: db status  (read-only, shows the result)
echo  It must end with "[OK] All 29 tables, 4 views and 46 foreign keys are present."
echo  Press any key to run it.
pause >nul
dotnet SecureShift.Console.dll db status

echo.
echo  Done. Now start the backend (start-backend.bat) and the frontend (start-frontend.bat).
pause
exit /b 0

:stopped
echo.
echo  [STOPPED] The update did not finish (or you did not type YES). Nothing is half-done:
echo  each step is all or nothing. Read the message above.
pause
exit /b 1
