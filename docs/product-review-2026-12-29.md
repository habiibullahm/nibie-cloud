# Dari daftar sampai balasan pertama

29 Desember 2026 WIB · [#210](https://github.com/habiibullahm/nibie-cloud/issues/210) · Ulasan produk dan hasil implementasi lokal

## Keputusan produk

**Layak untuk evaluasi terbatas dengan syarat.** Calon pelanggan bisa melihat apa yang dibeli dan mencoba tugas konkret. Belum ada bukti bahwa pengguna baru bisa menyelesaikan verifikasi Nous, menerima jawaban AI yang benar dan memperpanjang layanan tanpa bantuan. Jangan menghitung agen aktif sebagai pelanggan yang sudah berhasil.

Segmen pertama yang saya usulkan ialah pemilik usaha kecil yang menangani pesanan sendiri dan bersedia meninjau draf. Janji utamanya sederhana. Minta Hermes menyiapkan balasan, periksa isinya, lalu kirim sendiri. Ini hipotesis yang perlu diuji. Tidak ada survei, data penjualan atau bukti kenaikan konversi dalam audit ini. Keuntungan bagi pengguna teknis ialah pengelolaan Hermes, isolasi, penyimpanan dan pembayaran bulanan. Nilai bagi bisnis bergantung pada tugas yang berulang.

**Satu jalur utama** melalui Buat AI Agent. Cloud mengelola hosting. [Console](https://console.nibie.app/#mulai) tetap menangani konsultasi, penawaran, implementasi dan serah terima manual. Tautan layanan dan harga tetap mengikuti [kontrak](handoff-console-operations.md). NibieRouter menyediakan akses model. Contoh draf merupakan ilustrasi, tanpa pemasangan template CRM, integrasi WhatsApp atau pengiriman otomatis.

## Patokan dan bukti

- **Terlihat di produksi** pada [landing](https://cloud.nibie.app/), [pendaftaran](https://cloud.nibie.app/dashboard/register), [panduan](https://cloud.nibie.app/docs/web-mobile) dan tujuan Console. Starter Free tampil penuh saat diperiksa. Penutupan pendaftaran baru 1 Januari 2027 pukul 00.00 WIB tetap berlaku. Uji coba yang dimulai tepat waktu mendapat 14 hari dan masa penyimpanan berikutnya 14 hari. Cek batas waktu produksi tetap di #186.
- **Harga yang ditampilkan** di [halaman produk](https://cloud.nibie.app/#harga) adalah Rp10.000 untuk bulan pertama akun yang memenuhi syarat lalu Rp25.000/bulan untuk Hosting tanpa kredit. Hosting + Kredit AI Rp50.000/bulan termasuk US$1,50 tiap periode berbayar. Model berbayar memakai saldo AI atau tagihan penyedia kunci sendiri. Saldo dompet, kredit AI dan biaya implementasi berbeda. Harga transaksi akhir belum diuji.
- **Versi** lokal dan remote main sama di `15e176216597560225d4fb7e8530aad71b012ad5`. Tidak ada PR terbuka pada pemeriksaan awal. #206 memverifikasi order, #183 mengarahkan ke Console, #207 menampilkan model, saldo dan retensi, #209 memperbarui dokumen. [Catatan rilis #208](https://github.com/habiibullahm/nibie-cloud/issues/208) melaporkan deployment berurutan. Tampilan publik cocok dengan arah itu. SHA server tidak bisa dibuktikan dari halaman publik. Catatan draf lama sudah tertinggal. Analitik #184 ditunda.
- **Implementasi baru, belum dirilis** di `bf1960df280b9f8aab0fac3417b7e593822fae53` (landing) dan `7a35114e08a2672b0d7763a6932083221c0c8249` (dashboard dan tes). Baseline dinilai ulang dari build awal, tanpa laporan skor terdahulu yang selesai.
- **Sebagian** berupa verifikasi akses, status provider, log, backup dan permintaan bantuan. Belum ada pengukuran balasan yang bermanfaat. **Rencana** domain sendiri diberi label belum tersedia. Dalam mode customer, tab yang ditampilkan ialah ringkasan, log, konfigurasi, backup dan upgrade. Akses, monitor, file, konsol dan domain tambahan pada screenshot mock bukan bukti fitur produksi. Lihat [InstanceFrame](../apps/web/src/app/(app)/instances/%5Bid%5D/instance-frame.tsx).

## Penilaian kedua

Nilai 0–2 rusak, 3–4 banyak hambatan, 5–6 berfungsi tetapi belum matang, 7–8 baik, 9–10 luar biasa. Bobot dikalikan nilai lalu dibagi 10. Ini penilaian desain dari bukti yang tersedia. Sepuluh dimensi tercakup secara parsial. Operasional dinilai dari kode, render sintetis dan tes, kesiapan komersial dari gerbang rilis. Kinerja produksi terautentikasi, retensi dan kemauan membayar tetap N/A.

| Dimensi | Bobot | Awal | Lokal | Railway publik | Alasan |
|---|---:|---:|---:|---:|---|
| Positioning | 10% | 5 | 7 | 8 | Tugas spesifik menggantikan contoh terminal |
| Landing dan konversi | 10% | 5 | 7 | 8 | Biaya dan akun tambahan terlihat lebih awal |
| Onboarding | 20% | 4 | 6 | N/A | Pilihan kanal mengikuti status, verifikasi eksternal tetap panjang |
| UX dashboard | 15% | 5 | 6 | N/A | Tindakan chat naik, navigasi detail masih panjang |
| Konsistensi visual | 10% | 6 | 7 | 8 | Hierarki dan tautan membaik, sebagian istilah bercampur |
| Seluler | 10% | 6 | 7 | N/A | Kartu akses lebih ringkas, tab tetap digeser |
| Pemulihan | 10% | 3 | 6 | N/A | Bantuan kontekstual menggantikan saran hapus, pemulihan masih manual |
| Transparansi harga | 5% | 6 | 7 | 8 | Biaya terpisah terlihat, konsumsi per tugas belum diketahui |
| UX operasional | 5% | 5 | 6 | N/A | Dari angka ke daftar terfilter |
| Kesiapan komersial | 5% | 4 | 4 | N/A | Inferensi dan pembayaran live belum dibuktikan di sesi ini |
| **Total** | **100%** | **48** | **63,5** | **N/A** | Tidak ada perbandingan skor total lintas bisnis |

[Railway](https://railway.com/) memperlihatkan pekerjaan dari deploy sampai observasi. [/new](https://railway.com/new) memulai dari pilihan tugas dan [quick start](https://docs.railway.com/quick-start) memisahkan jalur pengguna. [Services](https://docs.railway.com/services) dan [variables](https://docs.railway.com/variables) membedakan perubahan tersimpan dari yang diterapkan. [Observability](https://docs.railway.com/observability) membantu diagnosis per layanan. [Pricing](https://railway.com/pricing) menjelaskan satuan biaya sejak awal. Terapkan urutan tugas, status penerapan dan akses diagnosis di Cloud. Hindari kanvas infrastruktur, bahasa kueri dan katalog besar. Dashboard Railway terautentikasi **BLOCKED**, sehingga empty state, error, billing internal dan kualitas pemulihan tidak dinilai.

## Perjalanan pelanggan dan kritik

| Tahap | Aksi dan layar | Hambatan dan pemulihan |
|---|---|---|
| Temukan dan pilih | Dari landing 1 klik ke daftar, atau pilih paket di harga. Bantuan 1 klik ke Console | Uji lima detik secara heuristik kini menjelaskan tugas dan biaya. Banner mengulang harga. FAQ menjawab soal server, menu dan footer memberi akses dokumen serta legal. Kapasitas tetap bisa habis |
| Daftar | 1 layar, setujui ketentuan, Google atau email dan kata sandi | Konfirmasi identitas eksternal dan sesi lintas perangkat **BLOCKED**. Akun gratis tidak menjamin slot |
| Konfigurasi | 1 formulir deploy, nama, paket tersedia, model default. Pilihan BYOK setelah aktif | Tanpa kunci sendiri bisa mulai lewat NibieRouter. Kembali ke pengaturan jika koneksi gagal. Jangan menganggap kredit nol menutup model gratis |
| Deploy | Pada mock gratis, 2 klik setelah isian, termasuk konfirmasi. Layar berikutnya menampilkan progres | Sekali ukur 7,1 detik sampai tombol akses. Ini waktu fixture. QRIS atau dompet untuk berbayar, hasil webhook dan waktu produksi **BLOCKED** |
| Sambungkan | Aktifkan web, daftarkan dashboard di Nous, salin Base URL dan Client ID, simpan dan restart, verifikasi lalu konfirmasi | Minimal dua situs. Akun yang salah atau lewat lima menit memerlukan verifikasi ulang. Alternatif Telegram perlu bot, token dan izin pengguna |
| Hasil pertama | Jika siap, 1 klik dari Beranda membuka kanal. Opsional 2 tindakan untuk membuka contoh dan menyalin, lalu tempel dan kirim | Periksa waktu pengiriman dan resi. Jika tidak ada jawaban, periksa AI atau buka tiket. Balasan aktual **BLOCKED** |
| Kelola dan perpanjang | Agen saya → detail → Upgrade & perpanjang. Tagihan dan saldo → invoice | Bedakan bayar, matikan perpanjangan otomatis, berhenti di akhir periode dan hapus data. Perubahan langganan nyata **BLOCKED** |
| Dibantu | Console menerima kebutuhan, menyepakati ruang lingkup dan biaya, pelanggan membeli hosting sendiri | Tidak ada SSO/provisioning bersama. Jangan minta kata sandi. Serah terima membutuhkan uji tugas dengan pemilik |

Tiga hambatan terbesar ialah perpindahan ke Nous, ketidakpastian biaya pemakaian model dan tiadanya bukti balasan setelah setup. Bagi pemilik usaha, draf memberi alasan mencoba. Bagi pengguna teknis, BYOK dan log memberi kontrol. Bagi pelanggan lama, akses cepat dan pemulihan tanpa kehilangan data lebih berarti daripada detail host. Ketiganya masih perlu bukti keandalan sebelum mempercayakan data bisnis. Gunakan data contoh untuk percobaan awal.

## Bukti visual

Build sebelum dan sesudah memakai data sintetis, bahasa Indonesia, Starter 14 hari tanpa penghitung live dan Web & Mobile aktif. Lebar dalam CSS px. Jangan menafsirkan badge lokal sebagai ketersediaan produksi.

| Layar dan anotasi | 390 sebelum → sesudah | 1440 sebelum → sesudah |
|---|---|---|
| Hero mengganti shell dengan draf. CTA di ponsel tetap sekitar y=501 px | [Awal](evidence/210/landing-before-390-dark.png) → [Lokal](evidence/210/landing-after-390-dark.png) | [Awal](evidence/210/landing-before-1440-dark.png) → [Lokal](evidence/210/landing-after-1440-dark.png) |
| Webapp mendahului checklist dan Telegram tetap tersedia | [Awal](evidence/210/home-before-390-dark.png) → [Lokal](evidence/210/home-after-390-dark.png) | [Awal](evidence/210/home-before-1440-dark.png) → [Lokal](evidence/210/home-after-1440-dark.png) |
| Instruksi ponsel dilipat. Panduan pindah baris pada layar kecil | [Awal](evidence/210/agent-before-390-dark.png) → [Lokal](evidence/210/agent-after-390-dark.png) | [Awal](evidence/210/agent-before-1440-dark.png) → [Lokal](evidence/210/agent-after-1440-dark.png) |
| Status terganggu dan tiket naik sebelum konfigurasi | [Awal](evidence/210/help-before-390-dark.png) → [Lokal](evidence/210/help-after-390-dark.png) | [Awal](evidence/210/help-before-1440-dark.png) → [Lokal](evidence/210/help-after-1440-dark.png) |
| Tautan registrasi bergaris bawah | [Awal](evidence/210/auth-before-390-dark.png) → [Lokal](evidence/210/auth-after-390-dark.png) | [Awal](evidence/210/auth-before-1440-dark.png) → [Lokal](evidence/210/auth-after-1440-dark.png) |

Tablet 768 px memperlihatkan [landing](evidence/210/landing-after-768-dark.png), [Beranda](evidence/210/home-after-768-light.png) dan [akses](evidence/210/agent-after-768-light.png). [Contoh pesan terbuka](evidence/210/example-light.png) menunjukkan salin, pengaturan dan bantuan. Pada detail agen, tab yang bergeser tetap kurang jelas untuk pengguna baru. Heading, kartu, warna, fokus dan tombol memakai token yang ada. Animasi masuk hero dihapus karena teks sempat tampak pudar. Ukuran teks sekunder dan pengulangan harga masih perlu diuji dengan pengguna.

## Sepuluh prioritas berdasarkan dampak per usaha

Path relatif terhadap `apps/web/src` kecuali disebut lain. Kriteria berikut adalah cara menguji hasil. Semua baris diimplementasikan lokal. Dampak merupakan perkiraan.

| Urutan | Temuan dan lokasi | Perubahan, ketergantungan dan kriteria | Usaha / dampak |
|---|---|---|---|
| 1 P0 | FAILED menyarankan hapus, `lib/api/status.ts` | Pertahankan data. Tes status harus menolak saran hapus dan janji retry | XS / tinggi |
| 2 P0 | Bot belum diterapkan dihitung siap, `lib/quickstart.ts` | Restart atau username kosong menggagalkan kesiapan Telegram, Webapp valid tetap bisa dipakai. Unit test | S / tinggi |
| 3 P1 | Biaya baru jelas di bawah, `apps/landing/src/components/site/hero.tsx` | Harga awal, rutin, kredit dan Nous tampil dekat CTA. Uji render dan link Console | S / tinggi |
| 4 P1 | Starter penuh masih diajak mencoba, `apps/landing/src/lib/site.ts` | Saat remaining nol tidak ada ajakan di badge. Uji nol, tersedia dan cutoff | XS / tinggi |
| 5 P1 | Telegram terasa wajib, `quickstart/quickstart-view.tsx` | Kanal siap tampil di atas langkah selesai. Tinjau dua bahasa, kondisi Webapp dan fallback Telegram | M / tinggi |
| 6 P1 | Demo berhenti di status aktif, `components/app/reply-example.tsx` | Contoh sama dengan landing, bisa dibuka lewat Enter, salin dan menuju provider. Playwright | S / tinggi |
| 7 P1 | Pelanggan mengulang konteks, `support/tickets/new` | Agen terkait dipilih dari daftar milik pengguna. ID asing diabaikan. Tes hingga formulir, pengiriman tetap perlu konfirmasi | S / tinggi |
| 8 P1 | Setup ponsel memenuhi layar, `mobile-access-card.tsx` | URL dan langkah ponsel di disclosure, akses web dan tombol salin tetap terlihat. Cek tiga lebar | S / sedang |
| 9 P1 | Tautan akun hanya berbeda warna, `auth-card.tsx` | Garis bawah permanen. Hapus pengecualian axe dan uji kedua halaman | XS / sedang |
| 10 P1 | Angka tanpa jalur investigasi, `admin/admin-overview-view.tsx` | Tautan tiket, pembayaran, status terfilter. Render sintetis dan uji allowlist. Tidak ada operasi massal baru | S / sedang |

**KEEP** paket dan checkout, isolasi, BYOK, konfirmasi tindakan, MFA admin dan jalur Console. **REMOVE** animasi terminal dan instruksi destruktif sudah dikeluarkan. **P2** pertimbangkan tab seluler lebih mudah ditemukan dan istilah provider yang konsisten. Tunda domain, template baru, panel metrik baru dan otomatisasi lintas produk sampai ada bukti masalah berulang.

## Arsitektur informasi dan sketsa usulan

Pertahankan Beranda, Agen saya, Buat agen, Tagihan dan saldo, Pengaturan dan Bantuan. Letakkan Model AI dan Kunci API di grup pengembang. Empat sketsa berikut menggambarkan urutan prioritas, bukan tambahan halaman.

```text
Landing     [tugas + draf]     [biaya AI]       [Buat AI Agent]   bantuan Console
Onboarding  [nama + paket]     [model bawaan]   [konfirmasi]      opsi lanjutan
Beranda     [agen pilihan]     [buka chat]      [contoh pesan]    langkah setup
Detail      [kendala mendesak] [akses]          [AI + saldo]      log dan kontrol
```

## Verifikasi, rilis dan batas

- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` lulus di landing (95 tes) dan web (348). Tes lama yang bergantung pada env kosong kini mengisolasi variabel trial. Kesalahan JSX saat pengerjaan sudah diperbaiki. Desain lolos lint dan export CLI, tanpa perubahan token, dependency, lockfile, migrasi atau API.
- Di e2e, `pnpm typecheck` dan `NEXT_PUBLIC_HIDE_PRO_PLANS=true pnpm test:t0` lulus 63/63 dua putaran. Build lokal memakai flag Pro tersembunyi, trial 14 hari dan akses mobile aktif. Tes meliputi tautan paket, batas waktu, deploy, dialog keyboard, siklus hidup, error dan konfirmasi pembayaran sintetis.
- Playwright tambahan memeriksa 11 halaman × 3 lebar × 2 tema. Tidak ada overflow dokumen. Landing gelap diuji terpisah. Axe di 390 px pada Beranda, detail aktif, terganggu, login dan tiket kedua tema tidak menemukan pelanggaran dalam aturan A/AA yang dijalankan sampai WCAG 2.2. Ini belum audit manual lengkap. Uji salin, pilih model, invoice, buat tiket mock, simpan Client ID sintetis hingga langkah verifikasi dan dialog uji Telegram. Tidak ada pesan nyata.
- **BLOCKED** untuk akun produksi, MFA admin nyata, T1 dengan autentikasi terisolasi, perangkat fisik, settlement, inferensi, restore dan beban serentak. Link admin hanya diuji dengan render komponen dan gate mock. Tanpa pengukuran tiket per pelanggan, durasi penanganan dan kapasitas, kelayakan 10, 50 atau 100 pelanggan tidak diketahui. Di 10 catat alasan bantuan, di 50 periksa frekuensi pengulangan dan waktu antre, di 100 evaluasi beban puncak dan waktu pemulihan sebelum membuka kapasitas. Ini skenario, bukan target penerimaan.
- **Urutan aman** pastikan CI hijau pada SHA yang ditinjau dan izin pemilik, konfirmasi tujuan Console, rilis web dan landing mengikuti pipeline yang ada, cek registrasi, harga, akses dan tiket lalu jalankan uji agen milik founder dengan data sintetis. Tidak perlu perubahan backend. Risiko utama ialah pilihan kanal berubah untuk akun dua kanal, dua rute memakai search params server, dan status cache usang. Jika ada regresi, hentikan perluasan, kembalikan artefak frontend sebelumnya melalui prosedur rilis berizin atau revert commit terkait melalui PR. Jangan hapus data.
- **30 hari** minggu 1 tinjau bukti, CI dan cutoff. Minggu 2 setelah pemeriksaan kapasitas dan izin, amati satu pengguna menyelesaikan draf. Minggu 3 tinjau hambatan navigasi, pemilihan model dan tiket. Minggu 4 ulangi tes pemulihan, ukur penggunaan kembali dan biaya bantuan sebelum memperluas pilot.

## Keputusan founder

**Produk dan rilis bersyarat.** Kelemahan utama ialah penyiapan Nous dan belum adanya validasi hasil produksi. Perbaikan terpenting ialah akses ke percakapan yang sesuai serta pemulihan aman ketika agen gagal. Hentikan penambahan fitur sampai tugas pertama teruji. Keputusan pemilik yang tersisa ialah persetujuan rilis, akun dan anggaran uji inferensi, serta pembukaan kapasitas pilot setelah pemeriksaan. Tidak ada perubahan harga atau kebijakan Starter.
