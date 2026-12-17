import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { MobileAccessService } from '../modules/mobile-access/mobile-access-service.js';
import { NotFoundError } from '../shared/errors.js';
import { principalOf } from './customer-auth.js';

const uuid = z.string().uuid();
const clientBody = z.object({ clientId: z.string().max(200) }).strict();
/** Each change recreates the container, like the other configuration changes. */
const CHANGE_LIMIT = { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } };

/**
 * Customer routes, inside the customer plugin (Supabase token, per-user rate limit, `no-store`). Ownership is checked
 * by the service on every call: another tenant's id is a 404. A 404 also hides the feature from accounts outside the
 * rollout allowlist.
 */
export function registerCustomerMobileAccessRoutes(api: FastifyInstance, service: MobileAccessService | null): void {
  type P = { instanceId: string };
  const gate = async ({ email, tenantId, userId }: ReturnType<typeof principalOf>): Promise<MobileAccessService> => {
    if (!service || !service.allows(email) || !(await service.isOwner(userId, tenantId))) throw new NotFoundError('Route not found');
    return service;
  };
  api.get<{ Params: P }>('/instances/:instanceId/mobile-access', async (req) => {
    const p = principalOf(req);
    const access = await gate(p);
    return { mobileAccess: await access.get(p.tenantId, uuid.parse(req.params.instanceId)) };
  });
  api.post<{ Params: P }>('/instances/:instanceId/mobile-access', CHANGE_LIMIT, async (req) => {
    const p = principalOf(req);
    const access = await gate(p);
    return { mobileAccess: await access.enable(p.tenantId, uuid.parse(req.params.instanceId)) };
  });
  api.put<{ Params: P }>('/instances/:instanceId/mobile-access/client', CHANGE_LIMIT, async (req) => {
    const p = principalOf(req);
    const { clientId } = clientBody.parse(req.body);
    const access = await gate(p);
    return { mobileAccess: await access.setClient(p.tenantId, uuid.parse(req.params.instanceId), clientId) };
  });
  api.delete<{ Params: P }>('/instances/:instanceId/mobile-access', CHANGE_LIMIT, async (req) => {
    const p = principalOf(req);
    const access = await gate(p);
    return { mobileAccess: await access.disable(p.tenantId, uuid.parse(req.params.instanceId)) };
  });
  api.post<{ Params: P }>('/instances/:instanceId/mobile-access/verify', CHANGE_LIMIT, async (req) => {
    const p = principalOf(req);
    const access = await gate(p);
    return { verification: await access.beginVerification(p.tenantId, uuid.parse(req.params.instanceId), p.userId, p.sessionId) };
  });
  api.post<{ Params: P }>('/instances/:instanceId/mobile-access/confirm', CHANGE_LIMIT, async (req) => {
    const p = principalOf(req);
    const access = await gate(p);
    return { mobileAccess: await access.confirmVerification(p.tenantId, uuid.parse(req.params.instanceId), p.userId, p.sessionId) };
  });
}
