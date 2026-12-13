# Budimas Print Agent macOS 1.0.0

Untuk macOS 13 (Ventura) atau lebih baru, Intel dan Apple Silicon. Binary universal disertakan; pengguna tidak perlu memasang Swift/Xcode. Agent mendukung RAW, PDF, dan faktur HTML. HTML diubah ke PDF menggunakan Chrome/Edge, lalu dikirim ke CUPS/driver macOS.

## Pemasangan sekali

1. Tambahkan printer melalui System Settings → Printers & Scanners dan pastikan bisa mencetak dari Mac.
2. Pasang Google Chrome atau Microsoft Edge di folder `/Applications`.
3. Ekstrak ZIP. Klik kanan `Install.command` → Open.
4. Isi alamat ERP yang dipakai (contoh `https://erp.budimas.swakarya.my.id:9092`, tanpa path dan tanpa garis miring di akhir).
5. Setelah selesai, token otomatis disalin. Buka Pengaturan Printer ERP, tempel token, centang Ingat koneksi, klik Hubungkan & Cari Printer, pilih printer/kertas/salinan, lalu Simpan.
6. Jalankan Test Print Driver PDF sekali dan periksa hasil fisik.

Jika macOS memblokir aplikasi unduhan: periksa sumber unduhan, lalu gunakan System Settings → Privacy & Security → Open Anyway untuk paket ini. Binary memakai ad-hoc signing, belum notarized Apple. Jangan mematikan Gatekeeper secara global. Bila kebijakan kantor melarang aplikasi belum notarized, minta IT mengemas/menandatangani menggunakan sertifikat organisasinya.

Tidak perlu setting ulang setelah restart, shutdown, atau browser ditutup. LaunchAgent berjalan otomatis saat login akun Mac yang sama. Opsi Ingat koneksi menyimpan token pada profil browser dan alamat ERP tersebut. Ganti browser/profil, menghapus data situs, atau mengganti alamat ERP memerlukan sambung ulang. Tidak ada token/token pengguna yang disertakan dalam ZIP.

## Pengaturan ulang dan token

- Jalankan `Copy-Token.command` untuk menyalin token yang sudah tersimpan.
- Jalankan installer lagi untuk mengubah alamat ERP; token lama tetap dipakai.
- Installer menghentikan LaunchAgent milik paket ini sebelum update. Jika port 18181 dipakai proses lama yang berjalan manual, tutup proses itu terlebih dahulu. Installer tidak menghentikan program lain sembarangan.
- Di System Settings → Login Items, jangan menonaktifkan Agent/background item ini jika ingin autostart.
- File berada di `~/Library/Application Support/BudimasPrintAgent`. Autostart: `~/Library/LaunchAgents/id.budimas.print-agent.plist`.
- Jalankan `Uninstall.command` untuk menghapus Agent dan autostart. Driver printer dan data ERP tetap.

## Troubleshooting

- Agent tidak ditemukan: pastikan instalasi berhasil, origin sama persis (HTTP/HTTPS dan port), dan izinkan akses jaringan lokal ketika browser meminta.
- Token salah: Copy-Token.command, lalu hubungkan ulang di ERP.
- Printer kosong: tambahkan printer ke macOS dahulu. Pilih Driver PDF untuk printer biasa.
- RAW hanya untuk printer yang mendukung ESC/P; beberapa driver macOS menolak RAW. Faktur HTML menggunakan driver PDF, bukan RAW.
- Atur form/kertas printer sesuai ukuran kertas fisik. Periksa margin, total, logo, halaman lanjutan, dan salinan sebelum digunakan rutin.
- Timeout/error cetak: periksa antrean printer sebelum menekan cetak lagi. Tidak ada retry otomatis, agar tidak menggandakan cetakan.
- Gambar eksternal pada faktur ditolak oleh ERP sebelum dikirim; gunakan QZ Tray untuk dokumen itu. Agent memblokir script, jaringan, dan aset file eksternal.
- Log: `agent.log` dan `agent-error.log` pada folder Agent. Hasil queued berarti masuk spooler, belum menjamin kertas keluar.

## Validasi

Binary universal dikompilasi untuk arm64 dan x86_64 macOS 13 (Ventura). Pengujian protokol dilakukan pada Apple Silicon menggunakan port uji terpisah, tanpa mengirim cetakan. Cetak fisik dan siklus logout/restart masih perlu uji penerimaan di Mac pengguna. Instalasi tidak mengubah SQL Server atau konfigurasi ERP server.
