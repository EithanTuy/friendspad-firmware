@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "NODEBIN="
set "CHECK=0"
if /i "%~1"=="--check" set "CHECK=1"
for /f "delims=" %%I in ('where.exe node.exe 2^>nul') do if not defined NODEBIN set "NODEBIN=%%I"
if defined NODEBIN (
 "%NODEBIN%" -e "process.exit(parseInt(process.versions.node,10)>=22?0:1)"
 if errorlevel 1 set "NODEBIN="
)
if not defined NODEBIN call :portableNode
if not defined NODEBIN goto failed
if "%CHECK%"=="1" (
 "%NODEBIN%" "%~dp0companion\launch.cjs" --check
 exit /b
)
echo FriendsPad Firefox launcher
echo This uses a local DFU utility to flash a XIAO RA4M1 from the FriendsPad page.
"%SystemRoot%\System32\choice.exe" /c YN /n /m "Fetch the verified 571 KB DFU utility if it is missing? [Y/N] "
if "%errorlevel%"=="1" "%NODEBIN%" "%~dp0companion\launch.cjs" --fetch-dfu
"%NODEBIN%" "%~dp0companion\launch.cjs"
pause
exit /b

:portableNode
set "FPARCH=%PROCESSOR_ARCHITECTURE%"
if defined PROCESSOR_ARCHITEW6432 set "FPARCH=%PROCESSOR_ARCHITEW6432%"
if /i "%FPARCH%"=="AMD64" goto amd64
if /i "%FPARCH%"=="ARM64" goto arm64
echo No portable Node executable is provided for this Windows architecture.
exit /b 1
:amd64
set "NODEARCH=win-x64"
set "NODESHA=3602F2BB1A10F2CBAB4C36886218A33C1AB3DB87290E73B033C46C77147D0237"
goto cache
:arm64
set "NODEARCH=win-arm64"
set "NODESHA=3958E4BB3F2D4EF37C938215DFC65A9D3C9D839B5060FEC103BD2345FA78E951"
:cache
set "NODEDIR=%LOCALAPPDATA%\FriendsPad\Tools\node-v24.19.0-%NODEARCH%"
call :verify "%NODEDIR%\node.exe"
if not errorlevel 1 (
 set "NODEBIN=%NODEDIR%\node.exe"
 exit /b 0
)
if "%CHECK%"=="1" exit /b 1
echo Node.js is needed to run the temporary local companion.
"%SystemRoot%\System32\choice.exe" /c YN /n /m "Download the portable Node.js executable? [Y/N] "
if not "%errorlevel%"=="1" exit /b 1
if not exist "%NODEDIR%" mkdir "%NODEDIR%"
"%SystemRoot%\System32\curl.exe" --fail --silent --show-error --max-time 120 --proto "=https" --output "%NODEDIR%\node.exe.part" "https://nodejs.org/dist/v24.19.0/%NODEARCH%/node.exe"
if errorlevel 1 exit /b 1
call :verify "%NODEDIR%\node.exe.part"
if errorlevel 1 exit /b 1
move /y "%NODEDIR%\node.exe.part" "%NODEDIR%\node.exe" >nul
if errorlevel 1 exit /b 1
set "NODEBIN=%NODEDIR%\node.exe"
exit /b 0

:verify
if not exist "%~1" exit /b 1
"%SystemRoot%\System32\certutil.exe" -hashfile "%~1" SHA256 | "%SystemRoot%\System32\findstr.exe" /I /X /L "%NODESHA%" >nul
exit /b %errorlevel%

:failed
echo No verified portable Node executable was available. Use the kit instructions.
if "%CHECK%"=="0" pause
exit /b 1
