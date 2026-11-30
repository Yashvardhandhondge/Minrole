# Chapter 8 of the full-stack demo: the same flow in the console app (after the web chapters, same database).
Output "08-console.mp4"
Set Shell "powershell"
Set FontSize 25
Set Width 1920
Set Height 1080
Set Padding 24
Set TypingSpeed 55ms
Set Framerate 25

Hide
Type `Set-Location C:\SecureShiftWork\fullstack; $env:ConnectionStrings__SecureShiftDb = (Get-Content C:\SecureShiftTools\connection-string.txt -Raw).Trim().Replace('Database=secureshift', 'Database=fs_demo'); $env:DOTNET_NOLOGO = '1'; function prompt { 'PS C:\SecureShift> ' }; Clear-Host`
Enter
Sleep 3s
Show

Type "# The same data in the console app: same services (SecureShift.Application), same database"
Enter
Type "dotnet run --project src\SecureShift.Console"
Enter
Wait@240s /Choose:\s*$/
Sleep 2s
Type "1"
Enter
Wait@20s /Email:\s*$/
Type "aarav.mehta@secureshift.io"
Enter
Wait@20s /Password:\s*$/
Type "Cloud@2026"
Enter
Wait@30s /Choose:\s*$/
Sleep 2s
# Reports: RPT-1112 Accepted, RPT-1111 Rejected (with the reason)
Type "10"
Enter
Wait@30s /Choose:\s*$/
Sleep 5s
Type "2"
Enter
Wait@30s /Choose:\s*$/
Sleep 7s
Type "0"
Enter
Wait@20s /Choose:\s*$/
Type "0"
Enter
Wait@20s /Choose:\s*$/
# Companies > CareWell Hospitals (page 2) > Company logins
Type "2"
Enter
Wait@20s /Choose:\s*$/
Sleep 2s
Type "N"
Enter
Wait@20s /Choose:\s*$/
Type "1"
Enter
Wait@20s /Choose:\s*$/
Sleep 3s
Type "3"
Enter
Wait@20s /Choose:\s*$/
Sleep 5s
Type "0"
Enter
Wait@20s /Choose:\s*$/
Type "0"
Enter
Wait@20s /Choose:\s*$/
Type "0"
Enter
Sleep 2s
Type "y"
Enter
Wait@20s /Choose:\s*$/
Sleep 1s
# the CareWell reviewer
Type "1"
Enter
Wait@20s /Email:\s*$/
Type "anita.desai@carewellhospitals.in"
Enter
Wait@20s /Password:\s*$/
Type "CareWell@2026x"
Enter
Wait@30s /Choose:\s*$/
Sleep 2s
Type "1"
Enter
Wait@30s /Choose:\s*$/
Sleep 6s
Type "2"
Enter
Wait@30s /Choose:\s*$/
Sleep 4s
Type "1"
Enter
Wait@30s /Choose:\s*$/
Sleep 7s
Type "0"
Enter
Wait@20s /Choose:\s*$/
Type "0"
Enter
Wait@20s /Choose:\s*$/
Type "0"
Enter
Sleep 2s
Type "y"
Enter
Wait@20s /Choose:\s*$/
Type "0"
Enter
Sleep 3s
