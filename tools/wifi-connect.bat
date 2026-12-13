@echo off
REM Connect to the phone over Wi-Fi (Android 11+), no cable needed.
REM Phone: Settings > Developer options > Wireless debugging > "Pair device with pairing code"
set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
set /p PAIR=Pairing IP:port shown in the pairing popup (e.g. 192.168.1.5:37000): 
"%ADB%" pair %PAIR%
set /p CONN=IP:port shown on the Wireless debugging screen (e.g. 192.168.1.5:41000): 
"%ADB%" connect %CONN%
"%ADB%" devices
pause
