import type { PrismaClient } from '@prisma/client';
import { controlGaps, latestScans, openFinding } from '../admin/security-center.js';
import type { AlertInput } from './alerter.js';

const HOUR = 3_600_000;
/** The infrastructure check runs daily; this leaves room for one late run. */
const STALE_AFTER_MS = 36 * HOUR;
const NEWS_FOR_MS = 24 * HOUR;
const EXPIRES_SOON_MS = 7 * 24 * HOUR;

/**
 * Operator alerts of the Security Center. Counts, products and control ids only: the details stay in the panel.
 * News (a new finding, an ending acceptance) is INFO, which is sent once. Lasting conditions are WARNING.
 */
export async function securityAlerts(prisma: PrismaClient, now: Date): Promise<AlertInput[]> {
  const [latest, recent, backups, accepted] = await Promise.all([
    latestScans(prisma),
    prisma.securityScan.findMany({ where: { source: 'SCAN', receivedAt: { gte: new Date(now.getTime() - NEWS_FOR_MS) } }, orderBy: { observedAt: 'asc' }, take: 100 }),
    prisma.securityFinding.findMany({ where: { ...openFinding(now), source: 'SCAN', control: { startsWith: 'PLT-BACKUP-' } }, select: { location: true } }),
    prisma.securityFinding.findMany({
      where: { resolvedAt: null, acceptedUntil: { gt: new Date(now.getTime() - EXPIRES_SOON_MS), lt: new Date(now.getTime() + EXPIRES_SOON_MS) } },
      select: { id: true, externalId: true, product: true, acceptedUntil: true }, take: 50,
    }),
  ]);
  const alerts: AlertInput[] = [];

  for (const scan of recent) {
    const ids = [...scan.newIds, ...scan.regressedIds];
    if (ids.length === 0) continue;
    const rows = await prisma.securityFinding.groupBy({
      by: ['severity'], where: { ...openFinding(now), product: scan.product, externalId: { in: ids }, severity: { in: ['critical', 'high'] } }, _count: { _all: true },
    });
    const count = (severity: string) => rows.find((r) => r.severity === severity)?._count._all ?? 0;
    if (rows.length === 0) continue;
    alerts.push({
      key: `security-new:${scan.id}`, severity: 'INFO', title: `Temuan keamanan baru: ${count('critical')} kritis, ${count('high')} tinggi`,
      detail: `Produk ${scan.product}, ${scan.regressedIds.length} di antaranya muncul lagi setelah pernah selesai. Tindakan: buka Admin, Keamanan.`,
    });
  }

  for (const scan of latest.filter((s) => s.profile === 'platform')) {
    const gaps = controlGaps(scan);
    if (now.getTime() - scan.observedAt.getTime() > STALE_AFTER_MS) {
      alerts.push({
        key: `security-stale:${scan.product}`, severity: 'WARNING', title: 'Pemeriksaan keamanan terjadwal berhenti',
        detail: `Laporan terakhir ${scan.product}: ${scan.observedAt.toISOString()}. Tindakan: periksa jadwal pemeriksaan dan masa berlaku kuncinya.`,
      });
    } else if (gaps.length > 0) {
      alerts.push({
        key: `security-incomplete:${scan.product}`, severity: 'WARNING', title: 'Pemeriksaan keamanan tidak lengkap',
        detail: `Tanpa jawaban lengkap: ${gaps.map((g) => g.id).join(', ')}. Hasilnya tidak dihitung lulus.`,
      });
    }
  }

  if (backups.length > 0) {
    alerts.push({
      key: 'security-backup', severity: 'WARNING', title: 'Cadangan data gagal, terlambat, atau belum diuji',
      detail: `${backups.length} temuan terbuka. Tindakan: buka Admin, Keamanan, kontrol PLT-BACKUP.`,
    });
  }

  for (const f of accepted) {
    const ended = f.acceptedUntil! <= now;
    alerts.push({
      key: `security-accept${ended ? 'ed-ended' : '-ending'}:${f.id}`, severity: 'INFO',
      title: ended ? 'Masa penerimaan risiko berakhir' : 'Masa penerimaan risiko segera berakhir',
      detail: `Temuan ${f.externalId} (${f.product}), sampai ${f.acceptedUntil!.toISOString().slice(0, 10)}. Tindakan: perbaiki atau tinjau ulang.`,
    });
  }
  return alerts;
}
