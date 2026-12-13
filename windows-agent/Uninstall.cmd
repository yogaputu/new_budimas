@echo off
echo Tutup Budimas Print Agent melalui ikon dekat jam terlebih dahulu.
pause
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v BudimasPrintAgent /f
rmdir /s /q "%LOCALAPPDATA%\BudimasPrintAgent"
echo Agent dan pengaturan lokal telah dihapus jika program sudah ditutup.
pause
