# Web & Mobile Access — panduan pelanggan

Panduan singkat untuk membuka agen Hermes dari Webapp dan aplikasi resmi Hermes Mobile.
Biaya hosting tetap Rp25.000/bulan dan Web & Mobile Access sudah termasuk; biaya inference AI terpisah.

## 1. Aktifkan Web & Mobile Access

1. Buka halaman instance di dashboard Nibie Cloud.
2. Pada kartu **Web & Mobile Access**, klik **Aktifkan Web & Mobile Access**.
3. Tunggu sampai muncul alamat callback dan formulir **Client ID**. Jangan menutup halaman.

## 2. Daftarkan Dashboard di Nous Portal

1. Buka [Nous Portal Local Dashboards](https://portal.nousresearch.com/local-dashboards) dengan akun Nous pribadimu.
2. Pilih **Register Dashboard**.
3. Beri nama, misalnya `Nibie Cloud — <nama agenmu>`.
4. Pada bagian **Who can access**, pilih akses personal hanya untuk akunmu.
5. Salin URL callback dari dashboard Nibie Cloud dan tempel sebagai **Base URL** di Nous Portal, lalu simpan. Nous Portal menambahkan `/auth/callback` sendiri.

![Pengaturan registrasi personal di Nous Portal](verification/mobile/portal-personal.png)

## 3. Dapatkan dan masukkan Client ID

1. Buka kembali baris registrasi tadi di Nous Portal.
2. Salin **Client ID** yang berawalan `agent:`.
3. Kembali ke dashboard Nibie Cloud, tempel di kolom **Client ID**, lalu klik **Simpan dan mulai ulang**.
4. Tunggu agen selesai dimulai ulang dan status berubah menjadi siap verifikasi. Jangan memasukkan token atau kata sandi Nous ke dashboard.

## 4. Verifikasi kepemilikan Nous

1. Klik **1. Verifikasi kepemilikan Nous**. Browser akan membuka halaman verifikasi di alamat agen dan melanjutkan ke Nous Portal.
2. Login dengan akun Nous yang sama dengan pendaftar Dashboard tadi, lalu setujui permintaan akses.
3. Setelah kembali ke dashboard Nibie Cloud, klik **2. Konfirmasi & aktifkan**.
4. Jika berhasil, alamat Webapp muncul dan siap dipakai.

> Jika langkah verifikasi terputus atau lebih dari 5 menit, ulangi dari tombol **1. Verifikasi kepemilikan Nous**.

## 5. Buka Hermes Webapp

Klik **Buka Webapp** atau salin alamat HTTPS yang tampil, lalu buka di browser. Login kembali dengan akun Nous pemilik agen bila diminta.

![Hermes Webapp terbuka](verification/mobile/webapp-welcome.png)

## 6. Hubungkan Hermes Mobile

1. Pasang aplikasi resmi **Hermes Agent by Nous Research** dari App Store atau Google Play.
2. Pilih **Connect to a Self-Hosted Server** → **Direct**.
3. Masukkan alamat HTTPS dari dashboard **tanpa garis miring di akhir, tanpa `#`, dan tanpa parameter**.
4. Biarkan **Method** di **Browser**, lalu ketuk **Connect** dan login dengan akun Nous pemilik agen.
5. Akun Nous lain akan ditolak oleh registrasi personal ini.

## 7. Kirim pesan pertama

Kirim pesan singkat dari Webapp atau Hermes Mobile. Pesan akan tampil dan agen membalas menggunakan provider AI yang sudah kamu atur (NibieRouter atau BYOK).

![Pesan terkirim dan menunggu model](verification/mobile/webapp-message-sent.png)

![Balasan AI nyata](verification/mobile/webapp-reply.png)

Riwayat percakapan tetap tersimpan setelah refresh browser dan setelah instance dimulai ulang.

![Riwayat tetap ada setelah restart](verification/mobile/webapp-restart.png)

## 8. Nonaktifkan akses

Klik **Nonaktifkan akses** di kartu **Web & Mobile Access**. Akses publik langsung ditolak, binding kepemilikan dihapus, dan agen dibuat ulang tanpa Webapp. Untuk mengaktifkan lagi, ulangi verifikasi kepemilikan Nous.

## Batasan yang perlu diketahui

- Registrasi Dashboard dan akun Nous bersifat pribadi; satu instance hanya untuk satu pemilik Nous.
- Menghapus registrasi di Nous Portal menghentikan login baru. Sesi Hermes yang sudah terbuka tetap berlaku sampai ditutup, kedaluwarsa, atau akses dinonaktifkan dari dashboard Nibie Cloud. Gunakan **Nonaktifkan akses** untuk mencabut akses segera.
- Web & Mobile Access belum tersedia untuk instance di node remote pada rilis beta ini.
- Provider AI tetap diatur terpisah (NibieRouter atau BYOK); aktivasi Web & Mobile tidak membuat API key baru.
