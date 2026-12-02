# Chapter 7 of the full-stack demo: the same data in the console app (after the web chapters, same database).
Output "07-console.mp4"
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
# Reports: RPT-1111 of CareWell Hospitals (made in the web chapter) is row 1
Type "10"
Enter
Wait@30s /Choose:\s*$/
Sleep 5s
# preview of RPT-1111, then "Save the full report as an HTML file ...? (y/n)" -> n
Type "1"
Enter
Wait@30s /\(y.n\):\s*$/
Sleep 7s
Type "n"
Enter
Wait@20s /Choose:\s*$/
Type "0"
Enter
Wait@20s /Choose:\s*$/
# Companies > CareWell Hospitals (page 2, row 1)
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
Sleep 6s
Type "0"
Enter
Wait@20s /Choose:\s*$/
Type "0"
Enter
Wait@20s /Choose:\s*$/
# Logout, then Exit
Type "0"
Enter
Sleep 2s
Type "y"
Enter
Wait@20s /Choose:\s*$/
Type "0"
Enter
Sleep 3s
