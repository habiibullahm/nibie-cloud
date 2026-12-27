import type { TrialNoticeKind } from '../instances/free-trial.js';
import type { NoticeKind } from './lifecycle.js';

export type EmailKind = NoticeKind | TrialNoticeKind | 'payment_received' | 'topup_received' | 'ai_low_balance' | 'instance_ready' | 'upgrade_completed';

/** The cheapest way to continue after the trial, from the plan table: the first-month price when a promo is live, else the monthly price. */
export interface TrialOffer { planName: string; firstIdr: number; monthlyIdr: number }

export interface EmailContext {
  instanceName: string;
  /** Free trial emails: when the trial ends, and when the kept data is deleted. */
  trialEndsAt?: Date | null;
  dataUntil?: Date | null;
  /** `trial_7d`, `trial_1d`, `trial_ended`: what continuing costs. Absent or null: the mail names no price. */
  offer?: TrialOffer | null;
  /** End of the paid period (for `payment_received`, the new end). */
  periodEnd: Date | null;
  /** Plan the instance is on after a payment or upgrade; shown in payment/upgrade mail when known. */
  planName?: string | null;
  graceEndsAt?: Date | null;
  retentionEndsAt?: Date | null;
  amountIdr?: number;
  /** Wallet balance after a top-up (`topup_received`); the AI balance for `ai_low_balance`, whose `amountIdr` is the threshold. */
  balanceIdr?: number;
  /** Where the customer manages the instance, e.g. `https://cloud.nibie.app/dashboard/instances`. */
  dashboardUrl: string;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const dateFmt = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'long', timeStyle: 'short' });
export const fmtDate = (d: Date | null | undefined): string => (d ? `${dateFmt.format(d)} WIB` : '-');
export const fmtIdr = (n: number): string => `Rp ${new Intl.NumberFormat('id-ID').format(n)}`;

/** One line about the price of continuing, or none when no offer is known. */
function offerLines(offer: TrialOffer | null | undefined): string[] {
  if (!offer) return [];
  const monthly = `${fmtIdr(offer.monthlyIdr)} per bulan`;
  if (offer.firstIdr < offer.monthlyIdr) {
    return [`Lanjutkan dengan paket ${offer.planName}: ${fmtIdr(offer.firstIdr)} untuk bulan pertama, lalu ${monthly}.`];
  }
  return [`Lanjutkan dengan paket ${offer.planName}: ${monthly}.`];
}

/** The ready email leads with the shortest way to a first reply; trial dates and prices come after it. */
function firstChatLines(name: string): string[] {
  return [
    `Instance "${name}" sudah aktif dan siap dipakai. Tinggal satu langkah lagi: hubungkan Telegram supaya Anda bisa mulai chat.`,
    '1. Di Telegram, buka @BotFather, kirim /newbot, lalu salin token bot Anda.',
    '2. Kirim pesan ke @userinfobot untuk melihat ID Telegram Anda (berupa angka).',
    '3. Klik tombol di bawah, pilih "Hubungkan Telegram", isi token dan ID tadi, simpan, lalu mulai ulang Hermes.',
    'Setelah itu kirim "Halo" ke bot Anda.',
  ];
}

interface Copy { subject: string; heading: string; tag: string; paragraphs: string[]; button: string | null }

export function copyFor(kind: EmailKind, c: EmailContext): Copy {
  const name = c.instanceName;
  const end = fmtDate(c.periodEnd);
  switch (kind) {
    case 'payment_received':
      return {
        subject: 'Pembayaran diterima - Nibie Cloud', heading: 'Pembayaran diterima', tag: 'TAGIHAN',
        paragraphs: [
          `Terima kasih. Pembayaran${c.amountIdr ? ` sebesar ${fmtIdr(c.amountIdr)}` : ''} untuk instance "${name}" sudah kami terima.`,
          `Instance Anda${c.planName ? ` dengan paket ${c.planName}` : ''} aktif sampai ${end}.`,
        ],
        button: 'Buka dashboard',
      };
    case 'upgrade_completed':
      return {
        subject: 'Upgrade paket berhasil - Nibie Cloud', heading: 'Upgrade paket berhasil', tag: 'TAGIHAN',
        paragraphs: [
          `Terima kasih. Pembayaran${c.amountIdr ? ` sebesar ${fmtIdr(c.amountIdr)}` : ''} untuk upgrade instance "${name}" ke paket ${c.planName ?? 'berbayar'} sudah kami terima.`,
          `Instance Anda sekarang memakai paket ${c.planName ?? 'berbayar'} sampai ${end}. Perubahan sumber daya diterapkan otomatis.`,
          'Jika instance sedang berhenti, jalankan kembali dari dashboard. Data dan pengaturan Anda tetap sama.',
        ],
        button: 'Buka di dashboard',
      };
    case 'instance_ready': {
      const trial = c.trialEndsAt && c.dataUntil
        ? [
            ...firstChatLines(name),
            `Uji coba gratis berjalan sampai ${fmtDate(c.trialEndsAt)}. Setelah itu instance dihentikan.`,
            `Data Anda tetap kami simpan sampai ${fmtDate(c.dataUntil)}, lalu dihapus permanen.`,
            ...offerLines(c.offer),
          ]
        : [
            ...firstChatLines(name),
          ];
      return {
        subject: 'Instance Hermes Anda sudah aktif - Nibie Cloud', heading: 'Instance Hermes Anda sudah aktif', tag: 'INSTANCE',
        paragraphs: trial,
        button: 'Hubungkan Telegram',
      };
    }
    case 'topup_received':
      return {
        subject: 'Top-up saldo diterima - Nibie Cloud', heading: 'Top-up saldo diterima', tag: 'TAGIHAN',
        paragraphs: [
          `Terima kasih. Top-up saldo${c.amountIdr ? ` sebesar ${fmtIdr(c.amountIdr)}` : ''} sudah kami terima.`,
          ...(c.balanceIdr !== undefined ? [`Saldo Nibie Cloud Anda sekarang ${fmtIdr(c.balanceIdr)}.`] : []),
          'Saldo bukan uang tunai dan tidak dapat dikembalikan atau ditarik.',
        ],
        button: 'Lihat saldo',
      };
    case 'ai_low_balance':
      return {
        subject: 'Saldo AI hampir habis - Nibie Cloud', heading: 'Saldo AI hampir habis', tag: 'AI',
        paragraphs: [
          `Saldo AI Anda sekarang ${fmtIdr(c.balanceIdr ?? 0)}, di bawah batas pengingat ${fmtIdr(c.amountIdr ?? 0)}.`,
          'Saat saldo AI habis, model berbayar berhenti menjawab. Model gratis tetap bisa dipakai.',
          'Pengingat ini bisa dimatikan atau diubah batasnya di halaman Tagihan.',
        ],
        button: 'Buka Tagihan',
      };
    case 'trial_7d':
    case 'trial_1d': {
      const when = kind === 'trial_7d' ? '7 hari lagi' : 'besok';
      return {
        subject: `Uji coba gratis berakhir ${when} - Nibie Cloud`, heading: `Uji coba gratis berakhir ${when}`, tag: 'UJI COBA',
        paragraphs: [
          `Uji coba gratis instance "${name}" berakhir pada ${fmtDate(c.trialEndsAt)}.`,
          `Setelah itu instance dihentikan. Datanya tetap kami simpan sampai ${fmtDate(c.dataUntil)}, lalu dihapus permanen.`,
          ...offerLines(c.offer),
        ],
        button: 'Lanjutkan di dashboard',
      };
    }
    case 'trial_ended':
      return {
        subject: 'Uji coba gratis berakhir - Nibie Cloud', heading: 'Uji coba gratis berakhir', tag: 'UJI COBA',
        paragraphs: [
          `Uji coba gratis instance "${name}" sudah berakhir dan instance dihentikan. Data Anda tetap disimpan sampai ${fmtDate(c.dataUntil)}.`,
          'Pilih paket berbayar sebelum tanggal itu untuk menjalankan kembali instance yang sama, dengan data yang utuh. Setelahnya instance dan datanya dihapus permanen.',
          ...offerLines(c.offer),
        ],
        button: 'Lanjutkan di dashboard',
      };
    case 'trial_deletion_warning':
      return {
        subject: 'Data uji coba akan dihapus permanen - Nibie Cloud', heading: 'Data uji coba akan dihapus permanen', tag: 'UJI COBA',
        paragraphs: [
          `Instance "${name}" dan seluruh datanya akan dihapus permanen pada ${fmtDate(c.dataUntil)}.`,
          'Pilih paket berbayar sebelum tanggal itu jika Anda ingin menyimpannya.',
        ],
        button: 'Pilih paket di dashboard',
      };
    case 'trial_deleted':
      return {
        subject: 'Instance uji coba dihapus - Nibie Cloud', heading: 'Instance uji coba dihapus', tag: 'UJI COBA',
        paragraphs: [
          `Masa penyimpanan data berakhir, sehingga instance "${name}" dan datanya sudah dihapus permanen.`,
          'Setiap akun mendapat satu uji coba gratis. Anda masih bisa membuat instance baru dengan paket berbayar.',
        ],
        button: 'Buka dashboard',
      };
    case 'renewal_7d':
    case 'renewal_3d':
    case 'renewal_1d': {
      const days = kind === 'renewal_7d' ? 7 : kind === 'renewal_3d' ? 3 : 1;
      return {
        subject: `Langganan berakhir ${days} hari lagi - Nibie Cloud`, heading: `Langganan berakhir ${days} hari lagi`, tag: 'TAGIHAN',
        paragraphs: [
          `Langganan instance "${name}" berakhir pada ${end}.`,
          'Perpanjang sebelum tanggal itu supaya instance Anda tidak terganggu.',
        ],
        button: 'Perpanjang di dashboard',
      };
    }
    case 'grace_started':
      return {
        subject: 'Masa tenggang dimulai - Nibie Cloud', heading: 'Masa tenggang dimulai', tag: 'TAGIHAN',
        paragraphs: [
          `Langganan instance "${name}" sudah berakhir. Instance tetap berjalan selama masa tenggang 3 hari, sampai ${fmtDate(c.graceEndsAt)}.`,
          'Setelah itu instance dihentikan. Perpanjang sekarang untuk menghindarinya.',
        ],
        button: 'Perpanjang di dashboard',
      };
    case 'suspension_warning':
      return {
        subject: 'Instance akan dihentikan besok - Nibie Cloud', heading: 'Instance akan dihentikan besok', tag: 'TAGIHAN',
        paragraphs: [
          `Masa tenggang instance "${name}" berakhir pada ${fmtDate(c.graceEndsAt)}. Setelah itu instance dihentikan.`,
          'Data Anda tetap disimpan 30 hari setelah penghentian.',
        ],
        button: 'Perpanjang di dashboard',
      };
    case 'suspended':
      return {
        subject: 'Instance dihentikan - Nibie Cloud', heading: 'Instance dihentikan', tag: 'TAGIHAN',
        paragraphs: [
          `Instance "${name}" dihentikan karena langganan belum diperpanjang. Data Anda tetap disimpan sampai ${fmtDate(c.retentionEndsAt)}.`,
          'Perpanjang sebelum tanggal itu untuk menjalankan instance kembali. Setelahnya instance dan datanya dihapus permanen.',
        ],
        button: 'Perpanjang di dashboard',
      };
    case 'deletion_warning':
      return {
        subject: 'Data akan dihapus permanen - Nibie Cloud', heading: 'Data akan dihapus permanen', tag: 'TAGIHAN',
        paragraphs: [
          `Instance "${name}" dan seluruh datanya akan dihapus permanen pada ${fmtDate(c.retentionEndsAt)}.`,
          'Perpanjang sebelum tanggal itu jika Anda ingin menyimpannya.',
        ],
        button: 'Perpanjang di dashboard',
      };
    case 'deleted':
      return {
        subject: 'Instance dihapus - Nibie Cloud', heading: 'Instance dihapus', tag: 'TAGIHAN',
        paragraphs: [`Masa penyimpanan data berakhir, sehingga instance "${name}" dan datanya sudah dihapus permanen.`],
        button: null,
      };
  }
}

/** Indonesian transactional email, same look as the Nibie Cloud auth emails. Every dynamic value is escaped. */
export function renderEmail(kind: EmailKind, ctx: EmailContext): RenderedEmail {
  return layout(copyFor(kind, ctx), ctx.dashboardUrl);
}

export interface WaitlistInviteContext {
  /** What the person typed on the waiting-list form; shown escaped in the greeting only. */
  name: string;
  /** End of the claim window. */
  claimUntil: Date;
  /** Where to register, e.g. `https://cloud.nibie.app/dashboard/register`. */
  registerUrl: string;
  /** `FREE_TRIAL_DAYS` and `FREE_RETENTION_DAYS`: when the trial is on (> 0) the mail says how long the free instance runs. */
  trialDays?: number;
  retentionDays?: number;
  /** The address already has an account: `registerUrl` is then the deploy page, and the mail asks to sign in, not to register. */
  hasAccount?: boolean;
}

export interface WaitlistConfirmContext {
  /** The confirmation page with the token in the fragment, e.g. `https://cloud.nibie.app/daftar-tunggu/konfirmasi#t=...`. */
  confirmUrl: string;
  /** End of the link's validity. */
  validUntil: Date;
}

/**
 * The double opt-in email: the entry joins the queue only after the person opens this link and confirms. It carries no text
 * from the form: the address is not proven yet, so whatever was typed must not reach that inbox under our name.
 */
export function renderWaitlistConfirm(ctx: WaitlistConfirmContext): RenderedEmail {
  return layout({
    subject: 'Konfirmasi email daftar tunggu - Nibie Cloud', heading: 'Konfirmasi email Anda', tag: 'TRIAL',
    paragraphs: [
      'Halo,',
      'Seseorang (semoga Anda) memasukkan alamat email ini ke daftar tunggu trial gratis Nibie Cloud.',
      `Buka tautan di bawah dan tekan "Konfirmasi" sebelum ${fmtDate(ctx.validUntil)}. Tanpa konfirmasi, alamat ini tidak masuk antrean dan datanya kami hapus.`,
      'Kalau Anda tidak merasa mendaftar, abaikan email ini.',
    ],
    button: 'Buka halaman konfirmasi',
  }, ctx.confirmUrl);
}

/** The invitation sent when a free trial slot is reserved for a waiting-list entry. */
export function renderWaitlistInvite(ctx: WaitlistInviteContext): RenderedEmail {
  return layout({
    subject: 'Slot beta gratis Anda sudah siap - Nibie Cloud', heading: 'Slot trial gratis Anda sudah siap', tag: 'TRIAL',
    paragraphs: [
      `Halo ${ctx.name},`,
      'Satu slot trial gratis Nibie Cloud sekarang kosong dan kami simpan untuk Anda.',
      `${ctx.hasAccount ? 'Masuk' : 'Daftar'} dengan alamat email ini sebelum ${fmtDate(ctx.claimUntil)}. Setelah itu slot diberikan ke orang berikutnya di daftar tunggu.`,
      'Setelah masuk, buat instance Hermes Anda dengan paket trial gratis.',
      ...(ctx.trialDays && ctx.trialDays > 0
        ? [`Paket gratis berupa uji coba ${ctx.trialDays} hari sejak instance dibuat. Setelah itu instance dihentikan dan datanya disimpan ${ctx.retentionDays ?? 14} hari lagi. Pilih paket berbayar dalam masa itu untuk menjalankan instance yang sama kembali. Setiap akun mendapat satu uji coba.`]
        : []),
    ],
    button: ctx.hasAccount ? 'Buat Hermes sekarang' : 'Daftar sekarang',
  }, ctx.registerUrl);
}

export interface BetaInviteContext {
  /** The invited address, already validated by the route; named in the subject so the mail reads as written to one person. */
  email: string;
  /** Where to register, e.g. `https://cloud.nibie.app/dashboard/register`. */
  registerUrl: string;
  /** True when the mail carries a monitored Reply-To, so the copy may ask for a reply. */
  canReply: boolean;
  /** When the invite expires; omitted or null leaves out the deadline line. */
  expiresAt?: Date | null;
}

/**
 * Sent when an admin adds an address to the beta invite list. It carries no admin-typed text (note, reason). Plain text with
 * no HTML layout (owner decision 2026-11-19): the branded "you are invited" mail landed in Gmail spam on a first contact, so
 * this one reads like a person's note. It names the address and says why it came.
 */
export function renderBetaInvite(ctx: BetaInviteContext): { subject: string; text: string } {
  const text = [
    'Halo,',
    '',
    `Tim Nibie Cloud sudah membuka akses khusus untuk ${ctx.email}. Biasanya karena Anda atau rekan Anda meminta akses ke kami.`,
    '',
    'Nibie Cloud adalah layanan hosting agen Hermes AI. Daftar atau masuk dengan alamat email ini, lalu buat instance Hermes Anda dari dashboard:',
    ctx.registerUrl,
    ...(ctx.expiresAt ? ['', `Undangan ini berlaku sampai ${fmtDate(ctx.expiresAt)}.`] : []),
    '',
    ctx.canReply
      ? 'Ada pertanyaan? Balas email ini, tim kami yang menjawab. Kalau Anda tidak meminta akses ini, abaikan saja email ini.'
      : 'Kalau Anda tidak meminta akses ini, abaikan saja email ini.',
    '',
    'Salam,',
    'Tim Nibie Cloud',
  ].join('\n');
  return { subject: `Akses beta Nibie Cloud untuk ${ctx.email}`, text };
}

export interface BetaUpgradeOfferContext {
  instanceName: string;
  /** Direct link to `/dashboard/instances/<id>/billing`. */
  billingUrl: string;
  /** First-month promo plan when eligible (e.g. Hosting Rp 10.000 -> Rp 25.000/bulan). */
  promo?: { planName: string; firstIdr: number; monthlyIdr: number } | null;
  /** Credited plan offer (e.g. Hosting + Kredit AI Rp 50.000/bulan, US$1,5). */
  kredit?: { planName: string; monthlyIdr: number; creditUsd: number } | null;
  canReply: boolean;
}

/**
 * Plain-text upgrade offer for existing free `beta-starter` tenants. Kept plain text (same deliverability rationale as
 * `renderBetaInvite`) and carries no customer PII beyond the instance name.
 */
export function renderBetaUpgradeOffer(ctx: BetaUpgradeOfferContext): { subject: string; text: string } {
  const fmtUsd = (n: number) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(n);
  const lines = [
    'Halo,',
    '',
    `Terima kasih sudah menjalankan instance "${ctx.instanceName}" di Nibie Cloud.`,
    '',
    'Paket berbayar Nibie Cloud sekarang sudah dibuka dan kamu bisa upgrade langsung tanpa memindahkan data atau bot Telegram kamu:',
    ...(ctx.promo
      ? [`- ${ctx.promo.planName}: ${fmtIdr(ctx.promo.firstIdr)} di bulan pertama, lalu ${fmtIdr(ctx.promo.monthlyIdr)} per bulan.`]
      : []),
    ...(ctx.kredit
      ? [`- ${ctx.kredit.planName}: ${fmtIdr(ctx.kredit.monthlyIdr)} per bulan, sudah termasuk kredit AI US$${fmtUsd(ctx.kredit.creditUsd)} setiap bulan.`]
      : []),
    '',
    'Setelah pembayaran QRIS terverifikasi, instance yang sama otomatis naik ke paket pilihanmu:',
    ctx.billingUrl,
    '',
    ctx.canReply
      ? 'Kalau ada kendala atau pertanyaan, balas saja email ini.'
      : 'Kalau ada kendala, hubungi kami lewat halaman Bantuan di dashboard.',
    '',
    'Salam,',
    'Tim Nibie Cloud',
  ];
  return { subject: `Penawaran upgrade untuk instance ${ctx.instanceName} di Nibie Cloud`, text: lines.join('\n') };
}

/** Long messages are cut in emails; the full text is in the dashboard. */
const excerpt = (s: string) => (s.length > 1000 ? `${s.slice(0, 1000)}…` : s);

export interface TicketToTeamContext {
  kind: 'new' | 'reply';
  subject: string;
  category: string;
  customerEmail: string;
  message: string;
  /** Admin panel page of the ticket. */
  url: string;
}

/** To the support inbox: a new ticket, or a customer's reply on one. Customer text is escaped by `layout`. */
export function renderTicketToTeam(ctx: TicketToTeamContext): RenderedEmail {
  const what = ctx.kind === 'new' ? 'Tiket baru' : 'Balasan pelanggan';
  return layout({
    subject: `${what}: ${ctx.subject}`, heading: `${what}: ${ctx.subject}`, tag: 'TIKET',
    paragraphs: [`Dari ${ctx.customerEmail} · ${ctx.category}`, excerpt(ctx.message)],
    button: 'Buka di panel admin',
  }, ctx.url);
}

export interface TicketReplyContext {
  subject: string;
  message: string;
  /** Dashboard page of the ticket. */
  url: string;
}

/** To the customer when the team replies. */
export function renderTicketReply(ctx: TicketReplyContext): RenderedEmail {
  return layout({
    subject: `Balasan untuk tiket: ${ctx.subject}`, heading: `Balasan untuk tiket: ${ctx.subject}`, tag: 'TIKET',
    paragraphs: ['Tim Nibie Cloud membalas tiketmu:', excerpt(ctx.message), 'Balas lewat dashboard supaya percakapannya tetap di satu tempat.'],
    button: 'Buka tiket',
  }, ctx.url);
}

const font = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;";

function messageContent(c: Copy, buttonUrl: string) {
  const paras = c.paragraphs
    .map((p) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4b5563;${font}">${escapeHtml(p)}</p>`)
    .join('\n');
  const button = c.button
    ? `<p style="margin:8px 0 24px;"><a href="${escapeHtml(buttonUrl)}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:13px 22px;border-radius:10px;${font}">${escapeHtml(c.button)}</a></p>`
    : '';
  return {
    html: paras + '\n' + button,
    text: [...c.paragraphs, ...(c.button ? ['', `${c.button}: ${buttonUrl}`] : [])].join('\n'),
  };
}

export function protectedContent(kind: EmailKind, ctx: EmailContext) {
  const content = messageContent(copyFor(kind, ctx), ctx.dashboardUrl);
  return { ...content, html: `<div style="background:#ffffff;padding:16px;text-align:left;">${content.html}</div>` };
}

function layout(c: Copy, buttonUrl: string): RenderedEmail {
  const content = messageContent(c, buttonUrl);
  const html = `<div style="margin:0;padding:24px 12px;background:#f3f4f6;${font}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;border-collapse:collapse;">
<tr><td style="background:#0d0e12;border-radius:16px 16px 0 0;padding:20px 24px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="38" style="vertical-align:middle;"><img src="https://cloud.nibie.app/brand/cloud-mark.png" width="28" height="28" alt="" style="display:block;border:0;"></td><td style="vertical-align:middle;${font}color:#ffffff;font-size:16px;font-weight:700;">Nibie<span style="color:#4ca5de;">Cloud</span></td>
<td align="right" style="${font}color:#9ca3af;font-size:11px;font-weight:700;letter-spacing:1px;">${escapeHtml(c.tag)}</td>
</tr></table></td></tr>
<tr><td style="background:#ffffff;border-radius:0 0 16px 16px;padding:28px 24px;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#111827;${font}">${escapeHtml(c.heading)}</h1>
${content.html}<p style="margin:0;font-size:12px;color:#6b7280;${font}">Nibie Cloud &middot; https://cloud.nibie.app</p>
</td></tr></table></div>`;
  const text = [c.heading, '', content.text, '', 'Nibie Cloud - https://cloud.nibie.app'].join('\n');
  return { subject: c.subject, text, html };
}
