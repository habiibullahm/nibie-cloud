# Web & Mobile Access - panduan pelanggan

Panduan langkah demi langkah untuk membuka agen Hermes dari Webapp resmi dan aplikasi resmi Hermes Mobile.
Biaya hosting tetap Rp25.000/bulan dan Web & Mobile Access sudah termasuk; biaya inference AI terpisah.

Panduan publik yang selalu diperbarui ada di [cloud.nibie.app/docs/web-mobile](https://cloud.nibie.app/docs/web-mobile).

## Base URL vs Callback URL

- **Base URL** yang ditampilkan dashboard Nibie Cloud, misalnya `https://agent-xxxxxxxxxxxx.nibie.app`, adalah yang
  ditempel ke kolom **Base URL** di Nous Portal. Nous Portal menambahkan `/auth/callback` sendiri.
- **Callback URL** lengkap (`https://agent-xxxxxxxxxxxx.nibie.app/auth/callback`) adalah hasil akhir yang dibuat
  Nous Portal. Jangan menempel Callback URL ke kolom Base URL.

## 1. Aktifkan Web & Mobile Access

1. Buka halaman instance di dashboard Nibie Cloud.
2. Pada kartu **Web & Mobile Access**, klik **Aktifkan Web & Mobile Access**.
3. Tunggu sampai muncul **Base URL** dan formulir **Client ID**. Tautan **Panduan Setup** di kartu membuka panduan
   ini kapan saja.

## 2. Daftarkan Dashboard di Nous Portal

1. Buka [Nous Portal Local Dashboards](https://portal.nousresearch.com/local-dashboards) dengan akun Nous pribadimu.
2. Pilih **Register Dashboard**, isi nama (misalnya `Nibie Cloud - <nama agenmu>`), lalu klik **Register**.
3. Buka **Settings** pada baris Dashboard itu. Pastikan **Who can access** bertuliskan **Only you. This is a personal
   account - sign-in is limited to you.**
4. Tempel **Base URL** dari dashboard Nibie Cloud ke kolom **Base URL**, lalu klik **SAVE**. Portal menambahkan
   `/auth/callback` otomatis.

![Pengaturan registrasi personal di Nous Portal](verification/mobile/portal-personal.png)

## 3. Dapatkan dan masukkan Client ID

1. Tutup Settings dan lihat tabel Local Dashboards.
2. Salin **OAuth client ID** yang berawalan `agent:`.
3. Kembali ke dashboard Nibie Cloud, tempel di kolom **Client ID**, lalu klik **Simpan dan mulai ulang**.
4. Tunggu agen selesai dimulai ulang dan status berubah menjadi siap verifikasi. Jangan memasukkan token atau kata
   sandi Nous ke dashboard.

## 4. Verifikasi kepemilikan Nous

1. Klik **1. Verifikasi kepemilikan Nous**. Browser membuka halaman verifikasi di alamat agen dan melanjutkan ke Nous
   Portal.
2. Login dengan akun Nous yang sama dengan pendaftar Dashboard tadi, lalu setujui permintaan akses bila muncul.
3. Setelah kembali ke dashboard Nibie Cloud, klik **2. Konfirmasi & aktifkan**.
4. Jika berhasil, tombol utama **Buka Hermes Webapp** muncul.

> Jika verifikasi terputus, kedaluwarsa, atau muncul **Akses ditolak**, ulangi dari tombol **1. Verifikasi kepemilikan
> Nous**. Verifikasi berlaku 5 menit.

## 5. Buka Hermes Webapp

Klik tombol utama **Buka Hermes Webapp**, login dengan akun Nous pemilik agen bila diminta, lalu kirim pesan pertama.
Balasan AI memakai NibieRouter atau BYOK yang sudah diatur.

![Hermes Webapp terbuka](verification/mobile/webapp-welcome.png)

![Balasan AI nyata](verification/mobile/webapp-reply.png)

Riwayat percakapan tetap tersimpan setelah refresh browser dan setelah instance dimulai ulang.

## 6. Hubungkan Hermes Mobile

1. Pasang aplikasi resmi **Hermes Agent by Nous Research** dari App Store atau Google Play.
2. Pilih **Connect to a Self-Hosted Server** -> **Direct**.
3. Masukkan alamat HTTPS dari dashboard **tanpa garis miring di akhir, tanpa `#`, dan tanpa parameter**.
4. Biarkan **Method** di **Browser**, lalu ketuk **Connect** dan login dengan akun Nous pemilik agen.
5. Akun Nous lain akan ditolak oleh registrasi personal ini.

## 7. Pemulihan masalah umum

| Masalah | Tindakan |
| --- | --- |
| Nous Portal menolak Base URL atau login berputar-putar | Gunakan Base URL tanpa `/auth/callback`; hapus `/auth/callback` bila terlanjur ditempel lalu simpan lagi. |
| **Akses ditolak** atau verifikasi kedaluwarsa | Klik **1. Verifikasi kepemilikan Nous** lagi, selesaikan dalam 5 menit, lalu konfirmasi. |
| Login Nous memakai akun lain | Keluar lalu masuk dengan akun pribadi yang mendaftarkan Dashboard dan memilih **Only you**. |
| Client ID ditolak | Salin ulang teks lengkap berawalan `agent:` tanpa spasi, lalu simpan dan tunggu restart. |
| Webapp belum terbuka atau "Backend offline" | Pastikan instance **Active**, tunggu restart selesai, lalu muat ulang halaman. |
| Hermes Mobile gagal terhubung | Pastikan URL HTTPS tanpa garis miring akhir, `#`, atau parameter; pilih **Direct** dan **Method Browser**. |
| Masih bermasalah | Buka [Bantuan](https://cloud.nibie.app/docs/bantuan) atau hubungi support lewat dashboard. Jangan kirim kata sandi atau token Nous. |

## 8. Nonaktifkan akses

Klik **Nonaktifkan akses** di kartu **Web & Mobile Access**. Akses publik langsung ditolak, binding kepemilikan
dihapus, dan agen dibuat ulang tanpa Webapp. Untuk mengaktifkan lagi, ulangi verifikasi kepemilikan Nous.

## Batasan yang perlu diketahui

- Registrasi Dashboard dan akun Nous bersifat pribadi; satu instance hanya untuk satu pemilik Nous.
- Menghapus registrasi di Nous Portal menghentikan login baru. Sesi Hermes yang sudah terbuka tetap berlaku sampai
  ditutup, kedaluwarsa, atau akses dinonaktifkan dari dashboard Nibie Cloud. Gunakan **Nonaktifkan akses** untuk
  mencabut akses segera.
- Web & Mobile Access belum tersedia untuk instance di node remote.
- Provider AI tetap diatur terpisah (NibieRouter atau BYOK); aktivasi Web & Mobile tidak membuat API key baru.
