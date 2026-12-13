@echo off
REM Installs the newest APK from releases\ on the phone connected by USB (or Wi-Fi).
REM Your notes are kept when updating.
set ROOT=%~dp0..
set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
for /f "delims=" %%F in ('dir /b /s /o:d "%ROOT%\releases\*.apk"') do set APK=%%F
if "%APK%"=="" (echo No APK found in releases\ & pause & exit /b 1)
echo Installing: %APK%
"%ADB%" wait-for-device
"%ADB%" install -r "%APK%" && "%ADB%" shell monkey -p com.aroga.app -c android.intent.category.LAUNCHER 1 >nul 2>&1
echo.
echo  If it says "success", Aroga is on your phone and opening now.
pause
