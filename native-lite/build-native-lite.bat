@echo off
setlocal
set "ROOT=%~dp0.."
set "OUT=%ROOT%\dist-native-lite\win-unpacked"
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"

if not exist "%CSC%" (
  echo Cannot find csc.exe at %CSC%
  exit /b 1
)

if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%"
mkdir "%OUT%\worker"
mkdir "%OUT%\templates"

"%CSC%" /nologo /target:winexe /platform:x64 /optimize+ /out:"%OUT%\Bao Cao Gau KHP Native Lite.exe" /reference:System.dll /reference:System.Core.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll "%ROOT%\native-lite\Program.cs"
if errorlevel 1 exit /b %errorlevel%

copy /y "%ROOT%\worker\khp-worker.exe" "%OUT%\worker\khp-worker.exe" >nul
xcopy /e /i /y "%ROOT%\templates" "%OUT%\templates" >nul

echo Built native lite app: %OUT%\Bao Cao Gau KHP Native Lite.exe
