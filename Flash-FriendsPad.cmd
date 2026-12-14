@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "BIN=%~dp0FriendsPad-RA4M1.bin"
set "DFUDIR=%LOCALAPPDATA%\Arduino15\packages\arduino\tools\dfu-util\0.11.0-arduino5"
set "PORTABLE=%LOCALAPPDATA%\FriendsPad\Tools\dfu-util-0.11.0-arduino5"
set "BASE_URL=https://downloads.arduino.cc/tools/dfu-util-0.11-arduino5-windows_386.tar.gz"
set "FILTER=2886:0049,2886:8049"
set "CHECK=0"
if /i "%~1"=="--check" set "CHECK=1"
echo FriendsPad 1.11.0   ^|   Seeed Studio XIAO RA4M1
if not exist "%BIN%" goto invalid
if not exist "%BIN%.sha256" goto invalid
if not exist "%DFUDIR%\dfu-util.exe" set "DFUDIR=%PORTABLE%\windows_386"
if not exist "%DFUDIR%\dfu-util.exe" (
 if "%CHECK%"=="1" goto missing
 call :fetch
 if errorlevel 1 goto missing
)
pushd "%DFUDIR%" || goto missing
call :integrity
if errorlevel 1 goto mismatch
echo Firmware and Arduino uploader checksums OK.
if "%CHECK%"=="0" (
 echo Close Serial Monitor and disconnect the other pads.
 echo Hold BOOT while plugging in the target XIAO, then release BOOT.
 pause
)
call :list
echo Detected %MATCHES% matching USB interfaces. RA4M1 bootloaders found = %BOARDS%
if "%CHECK%"=="1" (
 echo Read-only check complete.
 popd
 exit /b 0
)
if not "%MATCHES%/%BOARDS%"=="1/1" goto wrong
echo This replaces the firmware on the connected XIAO RA4M1.
"%SystemRoot%\System32\choice.exe" /c YN /n /m "Flash this pad? [Y/N] "
if not "%errorlevel%"=="1" goto cancelled
call :integrity
if errorlevel 1 goto mismatch
call :list
if not "%MATCHES%/%BOARDS%"=="1/1" goto wrong
"%DFUDIR%\dfu-util.exe" --device "%FILTER%" -D "%BIN%" -a0 -Q
if errorlevel 1 goto failed
popd
echo Upload finished. Unplug and reconnect without BOOT.
echo Return to the FriendsPad firmware HTML in Chrome or Edge to calibrate.
pause
exit /b 0

:integrity
"%SystemRoot%\System32\certutil.exe" -hashfile "%BIN%" SHA256 | "%SystemRoot%\System32\findstr.exe" /I /X /L /G:"%BIN%.sha256" >nul
if errorlevel 1 exit /b 1
"%SystemRoot%\System32\certutil.exe" -hashfile "%DFUDIR%\dfu-util.exe" SHA256 | "%SystemRoot%\System32\findstr.exe" /I /X /L "B37F56750291CEE4BAA33C5D03426160D03A67D622561905ADCC4247E2C1A01F" >nul
exit /b %errorlevel%

:list
set "MATCHES=0"
set "BOARDS=0"
for /f "tokens=1,2,3" %%A in ('dfu-util.exe --list --device "%FILTER%" --alt 0') do (
 if /i "%%A"=="Found" (
  set /a MATCHES+=1 >nul
  if /i "%%B"=="DFU:" if /i "%%C"=="[2886:8049]" set /a BOARDS+=1 >nul
 )
)
exit /b 0

:fetch
echo Fetch the portable Arduino DFU command-line tool from downloads.arduino.cc.
"%SystemRoot%\System32\choice.exe" /c YN /n /m "Download 571 KB? [Y/N] "
if not "%errorlevel%"=="1" exit /b 1
if not exist "%PORTABLE%" mkdir "%PORTABLE%"
"%SystemRoot%\System32\curl.exe" --fail --location --silent --show-error --max-time 60 --output "%PORTABLE%\dfu.tar.gz" "%BASE_URL%"
if errorlevel 1 exit /b 1
"%SystemRoot%\System32\certutil.exe" -hashfile "%PORTABLE%\dfu.tar.gz" SHA256 | "%SystemRoot%\System32\findstr.exe" /I /X /L "6451E16BF77600FE2436C8708AB4B75077C49997CF8BEDF03221D9D6726BB641" >nul
if errorlevel 1 exit /b 1
"%SystemRoot%\System32\tar.exe" -xzf "%PORTABLE%\dfu.tar.gz" -C "%PORTABLE%" "windows_386/dfu-util.exe"
exit /b %errorlevel%

:cancelled
popd
echo Cancelled.
exit /b 0
:mismatch
popd
:invalid
echo Missing firmware or checksum mismatch. Extract a fresh copy of the kit.
goto stop
:missing
echo The standalone DFU tool is missing. Run this file without --check to fetch it.
goto stop
:wrong
popd
echo Expected exactly one XIAO RA4M1 in DFU mode. Check BOOT and the USB data cable.
goto stop
:failed
popd
echo Upload failed. Re-enter DFU mode with BOOT and try Arduino IDE.
:stop
echo See START-HERE.txt for USB driver setup and browser flashing.
if "%CHECK%"=="0" pause
exit /b 1
