@echo off
node "%~dp0prepare-inbox.mjs" || exit /b 1
REM Builds the Android APK and copies it to releases\v<VERSION>\Aroga-v<VERSION>.apk
REM Usage:  build-apk.bat 1.0.1   (or double-click and type the version)
REM Remember to raise versionCode/versionName in app\android\app\build.gradle first.
setlocal
set ROOT=%~dp0..
set VER=%1
if "%VER%"=="" set /p VER=Version number (e.g. 1.0.1):
if "%VER%"=="" exit /b 1
if not defined JAVA_HOME if exist "%USERPROFILE%\tools\jdk-21.0.12.1+1\bin\java.exe" set "JAVA_HOME=%USERPROFILE%\tools\jdk-21.0.12.1+1"
cd /d "%ROOT%\app"
call npx cap sync android || goto fail
cd /d "%ROOT%\app\android"
if /i "%~2"=="release" (
  set "AROGA_COMPATIBILITY_SIGNING=1"
  call "%ROOT%\app\android\gradlew.bat" assembleRelease || goto fail
  set "APK=release\app-release.apk"
) else (
  call "%ROOT%\app\android\gradlew.bat" assembleDebug || goto fail
  set "APK=debug\app-debug.apk"
)
mkdir "%ROOT%\releases\v%VER%" 2>nul
copy /y "%ROOT%\app\android\app\build\outputs\apk\%APK%" "%ROOT%\releases\v%VER%\Aroga-v%VER%.apk" >nul || goto fail
echo.
echo  Done: releases\v%VER%\Aroga-v%VER%.apk
pause
exit /b 0
:fail
echo  BUILD FAILED - see messages above.
pause
exit /b 1
