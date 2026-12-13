@echo off
REM Copies Aroga backups (made in the app: Settings > Export backup) from the phone to backups\
set ROOT=%~dp0..
mkdir "%ROOT%\backups" 2>nul
"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" pull /sdcard/Documents/ "%ROOT%\backups\phone-documents" >nul
copy /y "%ROOT%\backups\phone-documents\aroga-backup-*.json" "%ROOT%\backups\" >nul 2>&1
rmdir /s /q "%ROOT%\backups\phone-documents"
dir /b "%ROOT%\backups\aroga-backup-*.json"
echo.
echo  Backups saved in the backups folder.
pause
