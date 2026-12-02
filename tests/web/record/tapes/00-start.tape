# Chapter 0 of the full-stack demo: start the app (db status shows the baseline schema, then the Web API). Recorded by record/record-all.ps1.
Output "00-start.mp4"
Set Shell "powershell"
Set FontSize 25
Set Width 1920
Set Height 1080
Set Padding 24
Set TypingSpeed 55ms
Set Framerate 25

# hidden: the connection string (never shown) and a short prompt
Hide
Type `Set-Location C:\SecureShiftWork\fullstack; $env:ConnectionStrings__SecureShiftDb = (Get-Content C:\SecureShiftTools\connection-string.txt -Raw).Trim().Replace('Database=secureshift', 'Database=fs_demo'); $env:DOTNET_NOLOGO = '1'; $env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'; function prompt { 'PS C:\SecureShift> ' }; Clear-Host`
Enter
Sleep 3s
Show

Type "# SecureShift full stack: one PostgreSQL database, one Web API with the web pages, one console app"
Enter
Type "# the connection string is set for this window (Host=127.0.0.1;Port=5434;Database=fs_demo;Password=*****)"
Enter
Sleep 1s
Type "dotnet run --project src\SecureShift.Console -- db status"
Enter
Wait@240s /SecureShift>\s*$/
Sleep 6s
Type "# 28 tables, 4 views, 46 foreign keys: the baseline schema, the same as the faculty database. Now the web app:"
Sleep 3s
Hide
Enter
Type "Clear-Host"
Enter
Sleep 1s
Show
Type "# the Web API + the pages (ASP.NET Core 8):"
Enter
Type "dotnet run --project src\SecureShift.Api"
Enter
Wait+Screen@240s /Content root path/
Sleep 3s
Type "# -> open http://localhost:5080 in the browser (API documentation: http://localhost:5080/swagger)"
Sleep 4s
