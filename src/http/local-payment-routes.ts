import formbody from '@fastify/formbody';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import type { Config } from '../config/env.js';
import type { BillingService } from '../modules/billing/billing-service.js';
import { NotFoundError } from '../shared/errors.js';

interface LocalOrder {
  kind: 'payment' | 'topup';
  orderId: string;
  amountIdr: number;
  status: string;
  reference: string | null;
  label: string;
  topupId?: string;
  subscriptionId?: string;
}

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));

const formatIdr = (amount: number): string =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount);

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 34rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5; }
  main { border: 1px solid #d4d4d8; border-radius: 8px; padding: 1.5rem; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: .5rem 1rem; }
  dt { color: #52525b; }
  dd { margin: 0; font-weight: 600; }
  button { font: inherit; padding: .6rem 1rem; cursor: pointer; }
  code { overflow-wrap: anywhere; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

/**
 * Local-only payment simulator. The invoice URL from the fake local payment client points at this page; submitting
 * it applies the same webhook path as a verified payment. Registered only when LOCAL_PAYMENT_SIMULATOR is enabled,
 * which configuration validation allows only for the isolated loopback QA stack.
 */
export function registerLocalPaymentRoutes(
  app: FastifyInstance,
  deps: { billing: BillingService; prisma: PrismaClient; config: Config },
): void {
  const { billing, prisma, config } = deps;

  async function loadOrder(orderId: string): Promise<LocalOrder> {
    if (!orderId || orderId.length > 128) throw new NotFoundError('Payment not found');
    const payment = await prisma.payment.findUnique({
      where: { merchantOrderId: orderId },
      select: {
        merchantOrderId: true, amountIdr: true, status: true, reference: true, subscriptionId: true,
        subscription: { select: { plan: { select: { name: true } } } },
      },
    });
    if (payment) {
      return {
        kind: 'payment', orderId, amountIdr: payment.amountIdr, status: payment.status,
        reference: payment.reference, label: payment.subscription.plan.name, subscriptionId: payment.subscriptionId,
      };
    }
    const topup = await prisma.walletTopup.findUnique({
      where: { merchantOrderId: orderId },
      select: { id: true, merchantOrderId: true, amountIdr: true, status: true, reference: true },
    });
    if (topup) {
      return {
        kind: 'topup', orderId, amountIdr: topup.amountIdr, status: topup.status,
        reference: topup.reference, label: 'Top-up saldo', topupId: topup.id,
      };
    }
    throw new NotFoundError('Payment not found');
  }

  async function returnUrl(order: LocalOrder): Promise<string> {
    const origin = config.dashboardOrigin ?? 'http://127.0.0.1:3100';
    if (order.kind === 'topup' && order.topupId) {
      return `${origin}/dashboard/billing?topup=${encodeURIComponent(order.topupId)}`;
    }
    const subscription = order.subscriptionId
      ? await prisma.subscription.findUnique({ where: { id: order.subscriptionId }, select: { instanceId: true } })
      : null;
    return subscription?.instanceId
      ? `${origin}/dashboard/instances/${subscription.instanceId}/billing?payment=${encodeURIComponent(order.orderId)}`
      : `${origin}/dashboard/instances?payment=${encodeURIComponent(order.orderId)}`;
  }

  app.register(async (scope) => {
    // Browsers send the pay form as application/x-www-form-urlencoded, which Fastify refuses with 415 by default.
    await scope.register(formbody);
    scope.addHook('onSend', async (_req, reply, payload) => {
      reply.header('cache-control', 'no-store');
      return payload;
    });

    scope.get<{ Params: { orderId: string } }>('/api/v1/local-payments/:orderId', async (req, reply) => {
      const order = await loadOrder(req.params.orderId);
      const status = order.status === 'PAID'
        ? 'Sudah dibayar'
        : order.status === 'PENDING' ? 'Menunggu pembayaran' : escapeHtml(order.status);
      const action = order.status === 'PENDING'
        ? `<form method="post" action="/api/v1/local-payments/${encodeURIComponent(order.orderId)}/pay"><button type="submit">Bayar simulasi</button></form>`
        : '';
      return reply.type('text/html; charset=utf-8').send(page('Gateway pembayaran lokal', `
<h1>Gateway lokal (simulasi)</h1>
<p>Halaman ini hanya tersedia di local QA. Tidak ada pembayaran sungguhan.</p>
<dl>
  <dt>Pesanan</dt><dd>${escapeHtml(order.label)}</dd>
  <dt>Jumlah</dt><dd>${escapeHtml(formatIdr(order.amountIdr))}</dd>
  <dt>Status</dt><dd>${status}</dd>
</dl>
<p><code>${escapeHtml(order.orderId)}</code></p>
${action}`));
    });

    scope.post<{ Params: { orderId: string } }>('/api/v1/local-payments/:orderId/pay', async (req, reply) => {
      const order = await loadOrder(req.params.orderId);
      if (order.status === 'PAID') {
        return reply.code(303).header('location', await returnUrl(order)).send();
      }
      if (order.status !== 'PENDING') {
        return reply.code(409).type('text/html; charset=utf-8').send(page('Pembayaran tidak tersedia', `
<h1>Pembayaran tidak tersedia</h1>
<p>Status invoice ini sudah ${escapeHtml(order.status.toLowerCase())}.</p>`));
      }
      const result = await billing.handleSumoPodWebhook(
        { token: config.adminToken },
        {
          event_type: 'payment.completed',
          data: {
            order_id: order.orderId,
            payment_id: order.reference ?? `LOCAL-${order.orderId}`,
            amount: order.amountIdr,
            status: 'paid',
          },
        },
      );
      if (!result.accepted) {
        return reply.code(400).type('text/html; charset=utf-8').send(page('Simulasi gagal', `
<h1>Simulasi gagal</h1>
<p>Webhook lokal menolak pembayaran.</p>`));
      }
      if (result.postActions) await result.postActions();
      return reply.code(303).header('location', await returnUrl(order)).send();
    });
  });
}
