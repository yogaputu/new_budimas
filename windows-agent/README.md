# Budimas Print Agent Windows — pemasangan sekali

Paket 1.3.0, 24 November 2026. Target Windows 7 SP1, 8/8.1, 10, dan 11 (x86/x64). Kompilasi C#, enam pengujian installer, tujuh pengujian deteksi PDF, lima pengujian deteksi browser, tujuh pengujian protokol lulus. Frontend ERP tidak diubah dalam pembaruan ini; uji runtime Windows dan hasil kertas belum dilakukan dari Mac ini. Lakukan uji penerimaan di satu komputer sebelum dibagikan ke semua pengguna.

## Persiapan sekali pada setiap komputer

1. Pasang driver printer, kemudian cetak **Windows Test Page**. Printer harus muncul di Devices and Printers pada akun Windows yang akan memakai ERP.
2. Agent menargetkan **.NET Framework 4.x**. Disarankan 4.8 untuk Windows 7 SP1/8.1/10 dan versi bawaan Windows 11. Windows 8 menggunakan runtime 4.x bawaan; jangan memaksakan installer 4.8 ke Windows 8. Windows 7 harus SP1. Gunakan installer resmi: https://learn.microsoft.com/dotnet/framework/install/guide-for-developers
3. Pasang Chrome atau Edge yang sesuai OS. Untuk Windows 7/8/8.1 gunakan versi terakhir yang memang kompatibel dengan OS tersebut (Chrome/Edge 109). Rujukan kompatibilitas browser: https://support.google.com/chrome/a/answer/7100626 dan https://learn.microsoft.com/en-us/lifecycle/products/microsoft-edge . Browser lama ini tidak mendapat perlindungan versi terbaru; komputer Windows 10/11 lebih disarankan.
4. Pasang **SumatraPDF versi yang mendukung OS** dari https://www.sumatrapdfreader.org/download-free-pdf-viewer (halaman versi sebelumnya: https://www.sumatrapdfreader.org/download-prev). Dokumentasi versi 3.6.1 mencantumkan Windows 7–11. Jangan mengasumsikan setiap versi mendatang mendukung Windows 7.

Chrome/Edge mengubah faktur HTML menjadi PDF. SumatraPDF mengirim PDF ke driver printer. RAW ESC/P tidak memakai konversi PDF. Saat pengaturan dibuka dan SumatraPDF belum ditemukan, Agent otomatis mengunduh dan memasang SumatraPDF 3.6.1 resmi untuk akun Windows ini. Browser tetap harus sudah terpasang.

## Pasang Agent

1. Ekstrak seluruh ZIP ke sebuah folder, jangan jalankan langsung dari dalam ZIP.
2. Klik dua kali **Install.cmd** sebagai pengguna Windows yang akan mencetak. Tidak perlu Run as administrator. Installer mengompilasi Agent dengan compiler .NET Windows dan memasangnya ke `%LOCALAPPDATA%\BudimasPrintAgent`.
3. Pada jendela pengaturan, isi **alamat ERP** yang benar, misalnya `https://erp.budimas.swakarya.my.id:9092`. Hanya protokol, host, dan port; jangan isi `/master/...`. Agent mengizinkan satu origin ERP yang ditentukan ini.
4. Browser dicari otomatis dari lokasi instalasi dan registry Windows (32/64-bit, akun pengguna/seluruh komputer). Pilih **Microsoft Edge**, **Google Chrome**, atau **Brave** dari daftar; tidak ada pemilihan file browser manual. Klik **Cari ulang** setelah memasang browser. SumatraPDF juga dipilih dari daftar otomatis, dengan tombol Cari ulang tersendiri. Tidak ada pemilih EXE manual.
5. Klik **Periksa, simpan & salin token**. Agent membuat PDF percobaan tanpa mencetak kertas. Jika pemeriksaan gagal, pilih browser lain atau perbaiki instalasi browser. Pengaturan sebelumnya dipertahankan ketika pemeriksaan browser gagal. Agent berjalan di dekat jam Windows, otomatis aktif saat login akun ini. Token acak tetap sama saat Agent dipasang ulang.

## Sambungkan ERP sekali

1. Buka ERP yang sudah memakai pembaruan fitur printer ini, lalu **Pengaturan Printer**.
2. Tempel token, centang **Ingat koneksi di komputer ini**, klik **Hubungkan & Cari Printer**.
3. Pilih printer, ukuran kertas, dan jumlah salinan. Klik **Simpan Pengaturan**.
4. Pilih mode **Driver PDF**, klik **Test Print** satu kali. Periksa kertas. Untuk Epson dot matrix, RAW hanya untuk pengujian ESC/P; faktur HTML tetap melalui driver PDF agar layout terpelihara.
5. Cetak satu faktur percobaan. Periksa nomor, jumlah, total, tepi kertas, halaman lanjutan, dan jumlah salinan sebelum penggunaan rutin.

Jika browser meminta izin akses jaringan/perangkat lokal, izinkan hanya untuk alamat ERP tersebut. Token dan pengaturan disimpan pada profil browser dan origin ERP yang sama. Ganti komputer, ganti profil/browser, hapus data situs, atau memakai alamat ERP berbeda memerlukan penyambungan ulang. Token tidak perlu dimasukkan setiap hari. Pada komputer bersama, jangan centang Ingat bila tidak ingin koneksi tersimpan.

## Pemakaian harian

Masuk Windows, buka ERP, lalu cetak. Tidak perlu menjalankan installer atau mengisi token lagi. Ikon Agent menyediakan **Salin token**, **Pengaturan**, dan **Keluar**. Jangan membagikan token melalui grup/chat.

Atur paper size/form pada Printing Preferences Windows sesuai kertas fisik (misalnya 8.5 × 5.5 inci). PDF dikirim dengan `noscale`; printer yang tidak mendukung ukuran kustom mungkin membutuhkan pengaturan form dari IT. Status berhasil berarti dokumen diterima spooler, bukan bukti kertas sudah keluar.

## Mengatasi masalah

- **Agent tidak terhubung:** pastikan ikon Agent ada. Port lokal `127.0.0.1:18181` harus bebas; tutup Agent lama/QZ bukan penyebab langsung karena port berbeda. Jalankan `%LOCALAPPDATA%\BudimasPrintAgent\BudimasPrintAgent.exe` bila belum aktif.
- **Origin tidak diizinkan:** samakan alamat pada pengaturan Agent dengan protokol/domain/port di browser ERP. HTTP dan HTTPS berbeda.
- **Token tidak cocok:** ikon Agent → Salin token → tempel dan hubungkan ulang.
- **Tidak ada printer:** pasang driver pada akun Windows ini, lalu Cari Ulang. Printer jaringan harus sudah ditambahkan di Windows.
- **PDF/HTML gagal:** buka Pengaturan Agent, klik Cari ulang, pilih browser terdeteksi, lalu Periksa, simpan & salin token. Pesan error kini menyebut program yang gagal dijalankan. Coba PDF manual dari SumatraPDF. Periksa antrean sebelum mengulang; timeout bisa terjadi sesudah sebagian salinan terkirim.
- **Gambar eksternal:** ERP menolak cetak Agent jika gambar faktur belum tertanam sebagai data URI; gunakan QZ Tray agar logo/tanda tidak hilang. Dokumen HTML Agent hanya boleh berisi CSS inline dan gambar/font data URI. Tidak memuat script atau aset jaringan.
- **Antivirus memblokir:** paket belum ditandatangani digital. Minta IT memeriksa source/checksum; jangan mematikan antivirus.
- Catatan error Agent: `%LOCALAPPDATA%\BudimasPrintAgent\agent.log` (tidak mencatat token/isi faktur).

## Update dan hapus

Update: ikon Agent → Keluar → ekstrak paket baru → Install.cmd. Pengaturan dan token dipertahankan. Tidak perlu membuat ulang koneksi ERP jika data browser tetap ada.

Hapus: ikon Agent → Keluar → Uninstall.cmd. Ini menghapus autostart, Agent, dan pengaturan akun Windows ini. Di ERP pilih Hapus Token. Tidak menghapus driver atau data ERP.

## Catatan IT

- API loopback-only, token Bearer, whitelist origin dan host, batas request 10 MB. Tidak membuka firewall LAN atau mengubah SQL Server.
- `/health`, `/printers`, `/print/raw`, `/print/document` (PDF), `/print/html`. Health mengiklankan capability untuk menghindari mengirim HTML ke Agent macOS lama.
- RAW memakai Windows spooler, jumlah salinan dikirim satu job per salinan. PDF memakai SumatraPDF `-print-to` dan `-print-settings Nx,noscale`. Tidak melakukan retry otomatis.
- HTML dikonversi menggunakan profil browser sementara dan CSP yang melarang script/network; file job dihapus setelah proses selesai. Kegagalan pembersihan karena file terkunci dapat menyisakan folder `jobs`; bersihkan setelah Agent ditutup.
- Uji penerimaan wajib: restart Windows/autostart, token setelah tutup browser, printer USB/jaringan, satu dan dua salinan, faktur beberapa halaman, origin/token salah, printer offline, timeout tanpa retry.
- Rujukan: https://www.sumatrapdfreader.org/docs/Command-line-arguments dan https://developer.chrome.com/docs/chromium/headless


## Pembaruan 1.3.0 — browser otomatis

1. Keluar dari Agent lama melalui ikon dekat jam.
2. Unduh ulang paket dari ERP dan ekstrak ke folder baru.
3. Jalankan Install.cmd. Token dan alamat ERP dipertahankan; lokasi SumatraPDF lama dipertahankan jika masih terdeteksi.
4. Browser lama dipertahankan hanya bila ditemukan sebagai instalasi lengkap. Pilihan salah seperti `Downloads/Budimas-Print-Agent/brave.exe` tidak dimasukkan dari pengaturan lama; Agent memilih browser terpasang yang terdeteksi (prioritas Edge, Chrome, Brave).
5. Klik Periksa, simpan & salin token. Jika token browser ERP masih tersimpan, tidak perlu menempel token lagi.
6. Browser yang belum terdeteksi: pasang menggunakan installer resminya, lalu Cari ulang. Jangan menyalin file `.exe` saja.

Daftar hanya memuat browser dengan executable dan runtime DLL pada folder instalasinya. Pemeriksaan PDF tetap diperlukan karena kelengkapan file saja tidak membuktikan dependensi Windows dapat dijalankan. Tidak ada fallback otomatis setelah pekerjaan cetak dikirim, untuk menghindari cetakan ganda.

## SumatraPDF otomatis (1.3.0)

Agent mencari instalasi per pengguna dan seluruh komputer, serta registry App Paths dan lokasi instalasi. Nama executable dan metadata produk diperiksa agar file installer atau executable lain tidak muncul. Pilihan lama dipertahankan hanya jika masih terdeteksi. Jika kosong, pemasangan otomatis berjalan; jika gagal periksa koneksi internet lalu klik Pasang SumatraPDF / Coba lagi. Portable di Downloads tidak dipindai. SumatraPDF yang belum tersedia diunduh dan dipasang otomatis. Pemeriksaan metadata bukan uji cetak; lakukan Test Print PDF setelah menyimpan.

## Pemasangan otomatis SumatraPDF 1.3.0

Cukup jalankan Install.cmd, lalu tunggu pengaturan Agent selesai mengunduh/memasang SumatraPDF jika belum ditemukan. Tidak perlu memilih atau menjalankan installer PDF sendiri. Paket resmi 3.6.1 dipilih berdasarkan Windows x86/x64/ARM64, melalui HTTPS dari files.sumatrapdfreader.org. SHA256 dipin di kode dan diperiksa sebelum executable dijalankan. Installer memakai -install -silent untuk akun pengguna, tanpa -all-users atau runas. Instalasi yang sudah ditemukan tidak ditimpa. Jangan menutup Agent selama pemasangan; unduhan dan installer memiliki batas waktu.

Internet dan TLS 1.2 Windows diperlukan. Jika checksum berubah atau koneksi/izin diblokir, instalasi berhenti dengan pesan; tidak ada bypass sertifikat atau checksum. Coba lagi hanya setelah penyebab diperiksa. Token dan pengaturan tetap. Windows GUI/installer dan cetak fisik belum diuji dari Mac. Jalankan Test Print PDF setelah setup.

Dokumentasi installer resmi: https://www.sumatrapdfreader.org/docs/Installer-cmd-line-arguments
