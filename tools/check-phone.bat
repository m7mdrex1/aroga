@echo off
REM Shows whether the phone is connected and ready.
"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" devices -l
echo.
echo  "device"       = ready
echo  "unauthorized" = unlock the phone and tap "Allow USB debugging"
echo  (empty list)   = check the cable / turn on USB debugging (see tools\README.md)
pause
