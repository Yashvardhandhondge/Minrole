@echo off
rem ======================================================================
rem  SecureShift - start the BACKEND (the Web API) on http://localhost:5080
rem
rem  Asks nothing. The database connection comes from the environment
rem  variable ConnectionStrings__SecureShiftDb, set in THIS Command Prompt
rem  before (see START-HERE.txt). It is never written to any file.
rem  The pages are the separate frontend: start-frontend.bat (port 5500).
rem ======================================================================
setlocal EnableExtensions DisableDelayedExpansion
title SecureShift - backend (Web API, port 5080)
cd /d "%~dp0"

where dotnet >nul 2>&1
if errorlevel 1 (
    echo [ERROR] .NET is not installed. Install the .NET 8 ASP.NET Core Runtime - see START-HERE.txt.
    pause
    exit /b 1
)
if not exist "%~dp0api\SecureShift.Api.dll" (
    echo [ERROR] api\SecureShift.Api.dll is missing. Unzip the whole SecureShift-project.zip again.
    pause
    exit /b 1
)
if not defined ConnectionStrings__SecureShiftDb goto :noConnection
netstat -ano | findstr /r /c:":5080 .*LISTENING" >nul
if not errorlevel 1 (
    echo [ERROR] Port 5080 is already in use. Is the SecureShift backend already running in another window?
    echo         Close that window first - see START-HERE.txt, "Port 5080 is busy".
    pause
    exit /b 1
)

rem Swagger (the API documentation page) also on this demo machine
set "App__Swagger=true"
cd /d "%~dp0api"
echo.
echo  SecureShift backend (Web API) ...   http://localhost:5080
echo                                      API documentation: http://localhost:5080/swagger
echo  The pages: run start-frontend.bat, then open http://localhost:5500
echo  Keep this window open. To STOP: press Ctrl+C (answer Y), or close the window.
echo.
dotnet SecureShift.Api.dll
echo.
echo SecureShift backend stopped (exit code %errorlevel%).
pause
exit /b 0

:noConnection
echo.
echo [ERROR] The database connection is not set in this window.
echo.
echo   In THIS Command Prompt type one line, then Enter (the exact line for the faculty database
echo   is in START-HERE.txt, part 2; put the real password instead of PASSWORD):
echo.
echo   set "ConnectionStrings__SecureShiftDb=Host=HOST;Port=5432;Database=DATABASE;Username=USER;Password=PASSWORD"
echo.
echo   Then run start-backend.bat again from the SAME window. See START-HERE.txt, part 2.
echo.
pause
exit /b 1
