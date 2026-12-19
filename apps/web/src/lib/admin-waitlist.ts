import type { AdminWaitlistEntry } from "@/lib/api/admin-types"

/** Status text for the admin waiting-list table. Text, never colour alone. */
export function waitlistStatusLabel(e: Pick<AdminWaitlistEntry, "status" | "lapsed">): string {
  if (e.status === "INVITED") return e.lapsed ? "Kedaluwarsa" : "Diundang"
  if (e.status === "REGISTERED") return "Sudah daftar"
  if (e.status === "UNCONFIRMED") return "Belum konfirmasi"
  return "Menunggu"
}

/** A confirmed waiting entry can be manually invited; a lapsed invitation can be sent again. */
export function canInviteWaitlist(e: Pick<AdminWaitlistEntry, "status" | "lapsed">): boolean {
  return e.status === "WAITING" || (e.status === "INVITED" && e.lapsed)
}

/** Indonesian error text for the manual invitation action; never repeats a backend message. */
export function waitlistInviteErrorMessage(e: unknown): string {
  const err = e as { status?: unknown; code?: unknown } | null
  if (err?.status === 403 || err?.status === 401) return "Verifikasi 2 langkah diperlukan, atau akunmu bukan admin."
  if (err?.status === 404) return "Entri daftar tunggu tidak ditemukan."
  if (err?.code === "capacity_full") return "Slot gratis sedang penuh. Undangan tidak dikirim sampai ada kapasitas."
  if (err?.code === "waitlist_not_confirmed") return "Email belum dikonfirmasi. Orang ini belum bisa diundang."
  if (err?.code === "waitlist_already_invited") return "Entri ini sudah punya undangan aktif."
  if (err?.code === "waitlist_already_registered") return "Orang ini sudah terdaftar."
  if (err?.status === 503) return "Kapasitas atau layanan daftar tunggu belum tersedia. Coba lagi nanti."
  return "Gagal mengirim undangan. Coba lagi."
}
