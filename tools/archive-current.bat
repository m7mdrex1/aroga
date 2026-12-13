@echo off
setlocal
REM Saves a dated copy of the web app and handoff before making big changes.
set "ROOT=%~dp0.."
set "VER=%~1"
if not defined VER set /p "VER=Current version (e.g. 1.7.0): "
if not defined VER exit /b 1
set "SNAPSHOT_DATE="
for /f %%D in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd"') do set "SNAPSHOT_DATE=%%D"
if not defined SNAPSHOT_DATE goto fail
set "BASE=archive\snapshots\v%VER%-%SNAPSHOT_DATE%"
set "TARGET=%BASE%"
set "COPY_NUMBER=1"
:reserve
if not exist "%ROOT%\%TARGET%" goto save
set /a COPY_NUMBER+=1 >nul
set "TARGET=%BASE%-%COPY_NUMBER%"
goto reserve
:save
mkdir "%ROOT%\%TARGET%" || goto fail
xcopy /e /i /q "%ROOT%\app\www" "%ROOT%\%TARGET%\www" >nul || goto fail
copy /-y "%ROOT%\HANDOFF.md" "%ROOT%\%TARGET%\HANDOFF.md" >nul || goto fail
echo  Archived to %TARGET%
pause
exit /b 0
:fail
echo  ARCHIVE FAILED - see messages above.
pause
exit /b 1
