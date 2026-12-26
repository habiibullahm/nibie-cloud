import type { Metadata } from "next"
import { PageShell, Prose } from "@/components/site/page-shell"
import { pageMetadata } from "@/lib/metadata"
import { FIRST_MONTH_PLANS, creditAmountsText, formatIdr, visiblePlans } from "@/lib/plans"
import { FREE_TRIAL_DEADLINE, SITE, contactEmail } from "@/lib/site"

export const metadata: Metadata = pageMetadata({
  title: "Syarat Layanan",
  description: "Syarat dan ketentuan penggunaan layanan hosting agent AI Nibie Cloud.",
  path: "/syarat-layanan",
})

export default function SyaratLayananPage() {
  const email = contactEmail()
  return (
    <PageShell
      title="Syarat Layanan"
      intro={`Berlaku sejak ${SITE.legalUpdated}. Dengan membuat akun atau membayar, kamu menyetujui syarat berikut.`}
    >
      <Prose>
        <section>
          <h2>1. Penyelenggara dan layanan</h2>
          <p>
            {SITE.name} dioperasikan oleh {SITE.operator} (&ldquo;kami&rdquo;). Kami menyediakan hosting terkelola untuk
            agent AI Hermes: satu container terisolasi dan satu volume penyimpanan untuk setiap pelanggan, beserta
            dashboard untuk mengelolanya. Layanan ini adalah layanan hosting terkelola berlangganan.
          </p>
        </section>
        <section>
          <h2>2. Akun</h2>
          <ul>
            <li>Kamu wajib memberikan email yang aktif dan menjaga kerahasiaan akunmu.</li>
            <li>Kamu bertanggung jawab atas semua aktivitas yang terjadi lewat akunmu dan instance miliknya.</li>
            <li>Akun dapat ditangguhkan atau ditutup bila melanggar Syarat Layanan ini.</li>
          </ul>
        </section>
        <section>
          <h2>3. Paket, harga, dan pembayaran</h2>
          <ul>
            <li>
              Langganan bersifat bulanan dan ditagih dalam Rupiah (IDR). Harga, spesifikasi, dan isi paket ada di
              halaman <a href="/harga">Harga</a>.
            </li>
            <li>
              Harga yang berlaku adalah harga yang tercantum di halaman <a href="/harga">Harga</a> pada saat pembelian.
            </li>
            {FIRST_MONTH_PLANS.length > 0 ? (
              <li>
                Paket {FIRST_MONTH_PLANS.map((p) => `${p.name} (${formatIdr(p.firstMonthPriceIdr!)})`).join(", ")} punya harga bulan pertama,
                yaitu harga untuk bulan berbayar pertama sebuah akun. Setelah itu berlaku harga bulanan paket. Harga bulan
                pertama hanya berlaku satu kali per akun, termasuk bila langganan berhenti lalu dimulai lagi, dan tidak
                berlaku untuk perpanjangan, pergantian paket, maupun isi saldo. Kami dapat mengakhirinya kapan saja, dan
                pesanan yang sudah dibayar tetap dihormati.
              </li>
            ) : null}
            <li>
              Pembayaran diproses lewat payment gateway pihak ketiga. Instance diaktifkan setelah server kami
              memverifikasi pembayaran, bukan hanya karena kamu kembali dari halaman pembayaran.
            </li>
            <li>
              Saldo Nibie Cloud hanya dapat dipakai untuk membayar layanan di Nibie Cloud, bukan uang tunai atau uang
              elektronik, dan tidak dapat ditarik maupun diuangkan kembali.
            </li>
            <li>
              Bila perpanjangan otomatis dari saldo diaktifkan dan saldo mencukupi, biaya perpanjangan dipotong pada hari
              terakhir periode langganan. Kamu dapat mematikan perpanjangan otomatis kapan saja di halaman Billing instance.
            </li>
            <li>
              Paket berbayar dengan kredit memberi kredit NibieRouter {creditAmountsText(visiblePlans()) || "sesuai paket"}, setiap periode
              yang dibayar. Kredit yang tidak terpakai tetap di saldo AI.
            </li>
            <li>
              Pemakaian AI di luar kredit tersebut ditagih terpisah oleh NibieRouter atau provider yang kamu pilih.
              Kami tidak menjanjikan pemakaian AI tanpa batas.
            </li>
          </ul>
        </section>
        <section>
          <h2>3a. Uji coba gratis</h2>
          <ul>
            <li>
              Instance pada paket gratis berjalan selama 14 hari sejak dibuat. Setiap akun mendapat satu uji coba gratis,
              termasuk bila instance-nya kamu hapus sebelum waktunya.
            </li>
            <li>
              Uji coba baru hanya dapat dimulai sampai {FREE_TRIAL_DEADLINE}. Yang menentukan adalah waktu instance
              dibuat, bukan waktu akun didaftarkan. Uji coba yang sudah dimulai tetap berjalan penuh 14 hari.
            </li>
            <li>
              Setelah 14 hari, instance dihentikan. Data di dalamnya tetap kami simpan 14 hari lagi. Selama masa itu kamu
              dapat memilih paket berbayar, lalu instance yang sama berjalan kembali dengan datanya.
            </li>
            <li>
              Bila sampai akhir masa penyimpanan itu kamu tidak memilih paket berbayar, instance dan datanya dihapus
              permanen dan tidak dapat dipulihkan.
            </li>
            <li>
              Kami mengirim pengingat lewat email sebelum uji coba berakhir dan sebelum data dihapus. Pengingat bukan
              syarat berlakunya aturan ini.
            </li>
            <li>
              Instance gratis yang sudah ada sebelum aturan ini berlaku berakhir pada satu tanggal yang kami umumkan lewat
              email, paling sedikit 14 hari sebelum tanggal itu.
            </li>
          </ul>
        </section>
        <section>
          <h2>4. Refund</h2>
          <p>
            Refund diatur dalam <a href="/kebijakan-refund">Kebijakan Refund</a>, yang menjadi bagian dari syarat ini.
          </p>
        </section>
        <section>
          <h2>5. Penggunaan yang diizinkan</h2>
          <p>Kamu tidak boleh memakai layanan untuk:</p>
          <ul>
            <li>melanggar hukum yang berlaku di Indonesia atau hak pihak lain;</li>
            <li>mengirim spam, phishing, malware, atau konten yang menipu;</li>
            <li>menyerang, memindai, atau mengganggu sistem milik kami, pelanggan lain, atau pihak ketiga;</li>
            <li>menambang mata uang kripto atau beban kerja lain yang tidak sesuai tujuan layanan;</li>
            <li>mencoba keluar dari container, mengakses server host, atau mengakses data pelanggan lain.</li>
          </ul>
          <p>
            Pelanggaran dapat membuat instance dihentikan atau akun ditutup tanpa pengembalian dana, dan dapat kami
            laporkan kepada pihak berwenang bila diperlukan.
          </p>
        </section>
        <section>
          <h2>6. Data dan backup</h2>
          <ul>
            <li>Kamu tetap memiliki data dan konten yang kamu simpan di instance-mu.</li>
            <li>
              Kamu bertanggung jawab atas isi, konfigurasi, dan skill yang kamu jalankan, termasuk API key dan token
              bot yang kamu masukkan.
            </li>
            <li>
              Fitur backup masih dalam pengembangan. Jangan menyimpan satu-satunya salinan data penting di instance.
            </li>
          </ul>
        </section>
        <section>
          <h2>7. Ketersediaan</h2>
          <p>
            Layanan disediakan sebagaimana adanya, tanpa jaminan ketersediaan tertentu. Kami dapat melakukan
            pemeliharaan, dan dapat menyampaikan pemberitahuan lewat dashboard atau email.
          </p>
        </section>
        <section>
          <h2>8. Penangguhan dan penghentian</h2>
          <ul>
            <li>
              Bila langganan tidak diperpanjang, instance dapat disuspend setelah masa tenggang. Data kemudian dihapus
              setelah masa penyimpanan yang diumumkan di dashboard.
            </li>
            <li>Kamu dapat berhenti berlangganan kapan saja. Pembayaran yang sudah berjalan mengikuti Kebijakan Refund.</li>
            <li>Kami dapat menangguhkan atau menutup akun yang melanggar syarat ini.</li>
          </ul>
        </section>
        <section>
          <h2>9. Batas tanggung jawab</h2>
          <p>
            Sejauh diizinkan hukum, tanggung jawab kami atas kerugian yang timbul dari penggunaan layanan dibatasi
            sebesar jumlah yang kamu bayarkan untuk layanan dalam satu bulan terakhir. Kami tidak bertanggung jawab atas
            keluaran atau tindakan agent AI yang kamu jalankan, maupun biaya pemakaian AI di provider pihak ketiga.
          </p>
        </section>
        <section>
          <h2>10. Perubahan syarat</h2>
          <p>
            Kami dapat memperbarui syarat ini. Tanggal berlaku terbaru selalu tercantum di bagian atas halaman, dan
            perubahan penting kami sampaikan lewat dashboard atau email.
          </p>
        </section>
        <section>
          <h2>11. Hukum yang berlaku dan kontak</h2>
          <p>
            Syarat ini tunduk pada hukum Republik Indonesia. Pertanyaan dapat dikirim lewat{" "}
            {email ? (
              <>
                email ke <a href={`mailto:${email}`}>{email}</a> atau{" "}
              </>
            ) : null}
            lewat halaman <a href="/kontak">Kontak</a>.
          </p>
        </section>
      </Prose>
    </PageShell>
  )
}
