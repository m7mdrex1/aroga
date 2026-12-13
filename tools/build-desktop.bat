@echo off
node "%~dp0prepare-inbox.mjs" || exit /b 1
setlocal
set "ROOT=%~dp0.."
pushd "%ROOT%\desktop" || exit /b 1
for /f %%V in ('node -p "require('./package.json').version"') do set "VER=%%V"
if not defined VER goto fail
call npm ci --no-audit --no-fund || goto fail
if not defined TAURI_SIGNING_PRIVATE_KEY if exist "%LOCALAPPDATA%\ArogaSigning\windows-updater.key" set "TAURI_SIGNING_PRIVATE_KEY=%LOCALAPPDATA%\ArogaSigning\windows-updater.key"
if defined TAURI_SIGNING_PRIVATE_KEY (
  call npm run build -- --config src-tauri\tauri.signed.conf.json -- --locked || goto fail
) else (
  call npm run build -- -- --locked || goto fail
)
set "TARGET=%ROOT%\releases\v%VER%"
if not exist "%TARGET%" mkdir "%TARGET%" || goto fail
copy /y "src-tauri\target\release\bundle\nsis\Aroga_%VER%_x64-setup.exe" "%TARGET%\Aroga-Setup-v%VER%.exe" >nul || goto fail
if defined TAURI_SIGNING_PRIVATE_KEY (
  copy /y "src-tauri\target\release\bundle\nsis\Aroga_%VER%_x64-setup.exe.sig" "%TARGET%\Aroga-Setup-v%VER%.exe.sig" >nul || goto fail
)
echo Built releases\v%VER%\Aroga-Setup-v%VER%.exe
popd
exit /b 0
:fail
popd
exit /b 1
