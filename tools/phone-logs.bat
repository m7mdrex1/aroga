@echo off
REM Shows the app's live error log from the phone (useful when something breaks). Ctrl+C to stop.
set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
"%ADB%" logcat -c
"%ADB%" logcat Capacitor:V Capacitor/Console:V chromium:V *:S
