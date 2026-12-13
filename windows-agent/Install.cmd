@echo off
setlocal
set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (
 echo Pasang Microsoft .NET Framework 4.8 terlebih dahulu. Lihat README.md.
 pause
 exit /b 1
)
set "DEST=%LOCALAPPDATA%\BudimasPrintAgent"
if not exist "%DEST%" mkdir "%DEST%"
echo Tutup Agent lama melalui ikon dekat jam sebelum memasang pembaruan.
"%CSC%" /nologo /target:winexe /platform:anycpu /out:"%DEST%\BudimasPrintAgent.exe" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll "%~dp0Agent.cs" "%~dp0BrowserDiscovery.cs" "%~dp0PdfDiscovery.cs" "%~dp0PdfInstaller.cs"
if errorlevel 1 (
 echo Pemasangan gagal. Tutup Agent lama jika masih berjalan.
 pause
 exit /b 1
)
copy /y "%~dp0BudimasPrintAgent.exe.config" "%DEST%\BudimasPrintAgent.exe.config" >nul
copy /y "%~dp0README.md" "%DEST%\PETUNJUK.txt" >nul
start "" "%DEST%\BudimasPrintAgent.exe" --setup
