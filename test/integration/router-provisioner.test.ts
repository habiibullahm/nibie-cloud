import { randomBytes } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPrisma } from '../../src/db/client.js';
import { ProviderService } from '../../src/modules/integrations/provider-service.js';
import { NANO_PER_USD, type NibieRouterClient, type RouterKeySettings } from '../../src/modules/nibierouter/nibierouter-client.js';
import { KEY_RPM_LIMIT, MAX_ATTEMPTS, RouterProvisioner } from '../../src/modules/nibierouter/router-provisioner.js';
import { PrismaSecretStore } from '../../src/modules/secrets/secret-store.js';
import { RouterUnavailableError } from '../../src/shared/errors.js';
import { createLogger } from '../../src/shared/logger.js';
import { resetDb } from '../helpers/db.js';
import { seedBilling } from '../helpers/billing-env.js';

// Postgres only: the router is an in-memory fake that behaves like the real one where it matters
// (a secret is shown once, a credit grant is not idempotent).
const prisma = createPrisma(process.env.DATABASE_URL!);
const CREDIT = 2n * NANO_PER_USD;

class FakeRouter implements NibieRouterClient {
  users = 0;
  keys: { userId: string; id: string; name: string; revoked: boolean; settings: RouterKeySettings }[] = [];
  history: { userId: string; note: string; delta: bigint }[] = [];
  balance = 0n;
  failNext: ('createUser' | 'createKey' | 'grantCredit' | 'hasCreditNote' | 'listKeys' | 'updateKey' | 'revokeKey')[] = [];
  /** grantCredit reaches the ledger but the answer is lost. */
  loseGrantAnswer = false;
  calls: string[] = [];

  private maybeFail(op: (typeof this.failNext)[number]) {
    this.calls.push(op);
    const i = this.failNext.indexOf(op);
    if (i >= 0) { this.failNext.splice(i, 1); throw new RouterUnavailableError('unreachable'); }
  }
  async createUser() { this.maybeFail('createUser'); this.users += 1; return { id: `ru-${this.users}` }; }
  async grantCredit(userId: string, delta: bigint, note: string) {
    this.maybeFail('grantCredit');
    this.history.push({ userId, note, delta });
    this.balance += delta;
    if (this.loseGrantAnswer) { this.loseGrantAnswer = false; throw new RouterUnavailableError('unreachable'); }
    return { balanceNano: this.balance };
  }
  async hasCreditNote(userId: string, note: string) { this.maybeFail('hasCreditNote'); return this.history.some((h) => h.userId === userId && h.note === note); }
  async createKey(userId: string, input: { name: string; rpmLimit: number }) {
    this.maybeFail('createKey');
    const id = `k-${this.keys.length + 1}`;
    this.keys.push({ userId, id, name: input.name, revoked: false, settings: { rpm_limit: input.rpmLimit } });
    return { id, secret: `sk-fake-${input.name}-0123456789` };
  }
  async listKeys(userId: string) {
    this.maybeFail('listKeys');
    return this.keys
      .filter((k) => k.userId === userId)
      .map((k) => ({ id: k.id, name: k.name, revoked: k.revoked, createdAt: null, rpmLimit: (k.settings.rpm_limit as number | null | undefined) ?? null, settings: k.settings }));
  }
  async revokeKey(userId: string, keyId: string) {
    this.maybeFail('revokeKey');
    this.keys.find((k) => k.userId === userId && k.id === keyId)!.revoked = true;
  }
  async getUsage() { return { balanceNano: this.balance, spend30dNano: 0n, daily: [], models: [] }; }
  async getIdrPerUsd() { return 18_600; }
  /** Like the router: the settings are replaced with exactly what is sent. */
  async updateKey(userId: string, keyId: string, input: { name: string; settings: RouterKeySettings }) {
    this.maybeFail('updateKey');
    const k = this.keys.find((x) => x.userId === userId && x.id === keyId)!;
    k.name = input.name;
    k.settings = { ...input.settings };
  }
}

let s: Awaited<ReturnType<typeof seedBilling>>;
let router: FakeRouter;
let secrets: PrismaSecretStore;
let providers: ProviderService;
let prov: RouterProvisioner;
let applied: string[];
let applyFails = false;

async function mk(o: { credit?: bigint | null } = {}) {
  const plan = await prisma.plan.update({ where: { id: s.plan.id }, data: { includedCreditNano: o.credit === undefined ? CREDIT : o.credit } });
  const instance = await prisma.instance.create({
    data: { tenantId: s.tenant.id, planId: plan.id, nodeId: s.node.id, name: 'x', idempotencyKey: crypto.randomUUID(), image: 'hermes-stub:0.2.0', status: 'ACTIVE' },
  });
  const sub = await prisma.subscription.create({
    data: { tenantId: s.tenant.id, planId: plan.id, instanceId: instance.id, intendedName: 'x', status: 'ACTIVE', currentPeriodEnd: new Date('2027-01-01T00:00:00Z') },
  });
  return { instance, sub };
}
const rowOf = (instanceId: string) => prisma.routerProvisioning.findUniqueOrThrow({ where: { instanceId } });

describe('RouterProvisioner', () => {
  beforeEach(async () => {
    await resetDb(prisma);
    s = await seedBilling(prisma);
    router = new FakeRouter();
    secrets = new PrismaSecretStore({ prisma, current: { version: 1, key: randomBytes(32) }, previous: null });
    const logger = createLogger({ level: 'silent' });
    providers = new ProviderService({ prisma, secrets, logger, fetcher: async () => ({ status: 200, headers: {}, body: '{}' }) });
    applied = [];
    applyFails = false;
    prov = new RouterProvisioner({
      prisma, client: router, providers, cfg: { defaultModel: 'model-x', emailDomain: 'cloud.example.test' }, logger,
      applyConfig: async (_t, i) => { if (applyFails) throw new Error('busy'); applied.push(i); },
    });
  });
  afterAll(() => prisma.$disconnect());

  it('creates the user, attaches a per-instance key and grants the credit once', async () => {
    const { instance, sub } = await mk();
    expect(await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id })).toBe('done');
    expect((await prisma.tenant.findUniqueOrThrow({ where: { id: s.tenant.id } })).routerUserId).toBe('ru-1');
    expect(router.keys).toEqual([{ userId: 'ru-1', id: 'k-1', name: `inst-${instance.id}`, revoked: false, settings: { rpm_limit: KEY_RPM_LIMIT } }]);
    expect(router.history).toEqual([{ userId: 'ru-1', note: `nibie-cloud credit ${sub.id}`, delta: CREDIT }]);
    const cfg = await prisma.providerConfig.findUniqueOrThrow({ where: { instanceId: instance.id } });
    expect(cfg).toMatchObject({ kind: 'NIBIEROUTER', model: 'model-x' });
    expect((await prisma.instance.findUniqueOrThrow({ where: { id: instance.id } })).configRevision).toBeGreaterThan(0);
    expect(await rowOf(instance.id)).toMatchObject({ status: 'DONE', lastError: null });
    expect(await prisma.creditGrant.findUniqueOrThrow({ where: { subscriptionId: sub.id } })).toMatchObject({ status: 'DONE', balanceAfterNano: CREDIT });
  });

  it('attaches the requested model instead of the default', async () => {
    const { instance, sub } = await mk();
    await prisma.instance.update({ where: { id: instance.id }, data: { requestedModel: 'chosen-model' } });
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    expect(await prisma.providerConfig.findUniqueOrThrow({ where: { instanceId: instance.id } })).toMatchObject({ kind: 'NIBIEROUTER', model: 'chosen-model' });
  });

  it('restores the latest Configuration model after switching to BYOK', async () => {
    const { instance, sub } = await mk();
    await prisma.instance.update({ where: { id: instance.id }, data: { requestedModel: 'deploy-model' } });
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    const catalog = { list: async () => [{ id: 'latest-model', name: 'Latest', contextLength: null, promptUsdPerM: 0, completionUsdPerM: 0, free: true }] };
    const selector = new ProviderService({ prisma, secrets, logger: createLogger({ level: 'silent' }), catalog });
    await selector.setModel(s.tenant.id, instance.id, 'latest-model');
    await providers.put(s.tenant.id, instance.id, { baseUrl: 'https://llm.example.com/v1', model: 'own', apiKey: 'sk-own-key-0123456789' });
    await prov.restore(s.tenant.id, instance.id);
    expect(await prisma.providerConfig.findUniqueOrThrow({ where: { instanceId: instance.id } })).toMatchObject({ kind: 'NIBIEROUTER', model: 'latest-model' });
  });

  it('restore attaches the requested model again', async () => {
    const { instance, sub } = await mk();
    await prisma.instance.update({ where: { id: instance.id }, data: { requestedModel: 'chosen-model' } });
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    await providers.put(s.tenant.id, instance.id, { baseUrl: 'https://llm.example.com/v1', model: 'own', apiKey: 'sk-own-key-0123456789' });
    await prov.restore(s.tenant.id, instance.id);
    expect(await prisma.providerConfig.findUniqueOrThrow({ where: { instanceId: instance.id } })).toMatchObject({ kind: 'NIBIEROUTER', model: 'chosen-model' });
  });

  it('restarts the instance once after attaching the key, and a failed restart does not undo the provisioning', async () => {
    const { instance, sub } = await mk({ credit: null });
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    expect(applied).toEqual([instance.id]);
    await prov.run(instance.id);
    expect(applied).toEqual([instance.id]);

    applyFails = true;
    const b = await mk({ credit: null });
    expect(await prov.begin({ tenantId: s.tenant.id, instanceId: b.instance.id, subscriptionId: b.sub.id })).toBe('done');
    expect(await prisma.providerConfig.count({ where: { instanceId: b.instance.id } })).toBe(1);
  });

  it('is idempotent: running again changes nothing at the router', async () => {
    const { instance, sub } = await mk();
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    const before = { users: router.users, keys: router.keys.length, hist: router.history.length, calls: router.calls.length };
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    await prov.run(instance.id);
    expect({ users: router.users, keys: router.keys.length, hist: router.history.length, calls: router.calls.length }).toEqual(before);
  });

  it('a plan without credit gets a key and no grant', async () => {
    const { instance, sub } = await mk({ credit: null });
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    expect(router.keys).toHaveLength(1);
    expect(router.history).toHaveLength(0);
    expect(await prisma.creditGrant.count()).toBe(0);
  });

  it('one router user per tenant, one key per instance', async () => {
    const a = await mk({ credit: null });
    await prov.begin({ tenantId: s.tenant.id, instanceId: a.instance.id, subscriptionId: a.sub.id });
    const instance2 = await prisma.instance.create({
      data: { tenantId: s.tenant.id, planId: s.plan.id, nodeId: s.node.id, name: 'y', idempotencyKey: crypto.randomUUID(), image: 'hermes-stub:0.2.0', status: 'ACTIVE' },
    });
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance2.id, subscriptionId: null });
    expect(router.users).toBe(1);
    expect(router.keys.map((k) => k.name)).toEqual([`inst-${a.instance.id}`, `inst-${instance2.id}`]);
  });

  it('two runs at once create one router user', async () => {
    const a = await mk({ credit: null });
    const instance2 = await prisma.instance.create({
      data: { tenantId: s.tenant.id, planId: s.plan.id, nodeId: s.node.id, name: 'y', idempotencyKey: crypto.randomUUID(), image: 'hermes-stub:0.2.0', status: 'ACTIVE' },
    });
    await Promise.all([
      prov.begin({ tenantId: s.tenant.id, instanceId: a.instance.id, subscriptionId: a.sub.id }),
      prov.begin({ tenantId: s.tenant.id, instanceId: instance2.id, subscriptionId: null }),
    ]);
    expect(router.users).toBe(1);
  });

  it('an instance with its own provider keeps it, and a credit-less plan makes no router call at all', async () => {
    const { instance, sub } = await mk({ credit: null });
    await providers.put(s.tenant.id, instance.id, { baseUrl: 'https://llm.example.com/v1', model: 'own', apiKey: 'sk-own-key-0123456789' });
    expect(await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id })).toBe('done');
    expect(router.calls).toEqual([]);
    expect((await prisma.providerConfig.findUniqueOrThrow({ where: { instanceId: instance.id } })).kind).toBe('BYOK');
  });

  it('an instance with its own provider still receives the included credit, without a new key', async () => {
    const { instance, sub } = await mk();
    await providers.put(s.tenant.id, instance.id, { baseUrl: 'https://llm.example.com/v1', model: 'own', apiKey: 'sk-own-key-0123456789' });
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    expect(router.keys).toHaveLength(0);
    expect(router.history).toHaveLength(1);
    expect((await prisma.providerConfig.findUniqueOrThrow({ where: { instanceId: instance.id } })).kind).toBe('BYOK');
  });

  it('a router outage leaves the row PENDING with a short code, and the tick finishes it later', async () => {
    const { instance, sub } = await mk();
    router.failNext = ['createUser'];
    expect(await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id })).toBe('pending');
    expect(await rowOf(instance.id)).toMatchObject({ status: 'PENDING', lastError: 'router_unreachable', attempts: 1 });
    expect(await prov.runPending()).toBe(1);
    expect(await rowOf(instance.id)).toMatchObject({ status: 'DONE', lastError: null, attempts: 2 });
    expect(router.history).toHaveLength(1);
  });

  it('a failed key creation does not repeat the user, and the retry attaches the key', async () => {
    const { instance, sub } = await mk();
    router.failNext = ['createKey'];
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    await prov.runPending();
    expect(router.users).toBe(1);
    expect(router.keys).toHaveLength(1);
    expect(await prisma.providerConfig.count({ where: { instanceId: instance.id } })).toBe(1);
  });

  it('credit is granted exactly once when the answer of the grant was lost', async () => {
    const { instance, sub } = await mk();
    router.loseGrantAnswer = true;
    expect(await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id })).toBe('pending');
    expect(router.history).toHaveLength(1); // it did reach the router
    expect(await prov.runPending()).toBe(1);
    expect(router.history).toHaveLength(1); // the retry found the note and did not post again
    expect(router.balance).toBe(CREDIT);
    expect(await prisma.creditGrant.findUniqueOrThrow({ where: { subscriptionId: sub.id } })).toMatchObject({ status: 'DONE' });
  });

  it('when the history cannot be checked after an ambiguous grant, it does not post again', async () => {
    const { instance, sub } = await mk();
    router.loseGrantAnswer = true;
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    router.failNext = ['hasCreditNote', 'hasCreditNote'];
    await prov.run(instance.id);
    await prov.run(instance.id);
    expect(router.history).toHaveLength(1);
    expect(await prov.run(instance.id)).toBe('done');
    expect(router.history).toHaveLength(1);
  });

  it('an unrevoked key of the same name that we hold no secret for blocks the run with orphan_key', async () => {
    const { instance, sub } = await mk({ credit: null });
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    await prisma.providerConfig.deleteMany({ where: { instanceId: instance.id } }); // the secret is gone, the router key stays
    // Not recorded as ours (a key from before `routerKeyId`, or a database restored from an older dump).
    await prisma.routerProvisioning.update({ where: { instanceId: instance.id }, data: { status: 'PENDING', routerKeyId: null } });
    expect(await prov.run(instance.id)).toBe('pending');
    expect(await rowOf(instance.id)).toMatchObject({ lastError: 'orphan_key' });
    expect(router.keys).toHaveLength(1);
    router.keys[0]!.revoked = true; // the operator revoked it
    expect(await prov.run(instance.id)).toBe('done');
    expect(router.keys).toHaveLength(2);
  });

  it('a key we created whose attach failed is replaced on the next run, not reported as orphan_key', async () => {
    const { instance, sub } = await mk({ credit: null });
    vi.spyOn(providers, 'attachNibieRouter').mockRejectedValueOnce(new Error('database down'));
    expect(await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id })).toBe('pending');
    expect(router.keys).toEqual([expect.objectContaining({ id: 'k-1', revoked: false })]);
    expect(await rowOf(instance.id)).toMatchObject({ routerKeyId: 'k-1', lastError: 'internal' });
    expect(await prov.run(instance.id)).toBe('done');
    expect(router.keys.map((k) => [k.id, k.revoked])).toEqual([['k-1', true], ['k-2', false]]);
    expect(await rowOf(instance.id)).toMatchObject({ status: 'DONE', routerKeyId: 'k-2' });
    expect(await prisma.providerConfig.count({ where: { instanceId: instance.id } })).toBe(1);
  });

  it('two runs of one instance at once attach one key and revoke none', async () => {
    const { instance, sub } = await mk({ credit: null });
    await prisma.routerProvisioning.create({ data: { instanceId: instance.id, tenantId: s.tenant.id, subscriptionId: sub.id } });
    const list = router.listKeys.bind(router);
    router.listKeys = async (userId) => { const keys = await list(userId); await new Promise((r) => setTimeout(r, 300)); return keys; };
    await Promise.all([prov.run(instance.id), prov.run(instance.id)]);
    expect(router.keys.map((k) => k.revoked)).toEqual([false]);
    expect(await prisma.providerConfig.count({ where: { instanceId: instance.id } })).toBe(1);
  });

  it('skips a deleted instance', async () => {
    const { instance, sub } = await mk();
    await prisma.instance.update({ where: { id: instance.id }, data: { status: 'DELETED' } });
    expect(await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id })).toBe('skipped');
    expect(router.calls).toEqual([]);
  });

  it('runPending revokes the key of a deleted instance once, keeps other keys, and retries after a router failure', async () => {
    const a = await mk({ credit: null });
    const b = await mk({ credit: null });
    await prov.begin({ tenantId: s.tenant.id, instanceId: a.instance.id, subscriptionId: a.sub.id });
    await prov.begin({ tenantId: s.tenant.id, instanceId: b.instance.id, subscriptionId: b.sub.id });
    await prisma.instance.update({ where: { id: a.instance.id }, data: { status: 'DELETED' } });
    await prisma.subscription.update({ where: { id: a.sub.id }, data: { status: 'ENDED' } });

    router.failNext = ['revokeKey'];
    await prov.runPending();
    expect(router.keys.find((k) => k.name === `inst-${a.instance.id}`)?.revoked).toBe(false);
    expect(await prisma.routerProvisioning.count({ where: { instanceId: a.instance.id } })).toBe(1);

    await prov.runPending();
    expect(router.keys.find((k) => k.name === `inst-${a.instance.id}`)?.revoked).toBe(true);
    expect(router.keys.find((k) => k.name === `inst-${b.instance.id}`)?.revoked).toBe(false);
    expect(await prisma.routerProvisioning.count({ where: { instanceId: a.instance.id } })).toBe(0);

    const calls = router.calls.length;
    await prov.runPending();
    expect(router.calls.slice(calls)).not.toContain('revokeKey');
  });

  it('runPending creates the row for an instance that was linked but never recorded, and stops at MAX_ATTEMPTS', async () => {
    const { instance } = await mk({ credit: null });
    expect(await prisma.routerProvisioning.count()).toBe(0);
    expect(await prov.runPending()).toBe(1);
    expect((await rowOf(instance.id)).status).toBe('DONE');

    const b = await mk({ credit: null });
    await prisma.routerProvisioning.create({ data: { instanceId: b.instance.id, tenantId: s.tenant.id, subscriptionId: b.sub.id, attempts: MAX_ATTEMPTS } });
    // (a second subscription for the same tenant is fine here: the unique key is the instance)
    expect(await prov.runPending()).toBe(0);
    expect((await rowOf(b.instance.id)).status).toBe('PENDING');
  });

  it('gives an ACTIVE free-plan instance without a provider a router key with the default model, and no credit', async () => {
    await prisma.plan.update({ where: { id: s.plan.id }, data: { monthlyPriceIdr: null, includedCreditNano: CREDIT } });
    const mkFree = (status: 'ACTIVE' | 'PROVISIONING' | 'DELETED') => prisma.instance.create({
      data: { tenantId: s.tenant.id, planId: s.plan.id, nodeId: s.node.id, name: 'free', idempotencyKey: crypto.randomUUID(), image: 'hermes-stub:0.2.0', status },
    });
    const active = await mkFree('ACTIVE');
    const provisioning = await mkFree('PROVISIONING');
    const deleted = await mkFree('DELETED');

    expect(await prov.runPending()).toBe(1);
    expect(await prisma.providerConfig.findUniqueOrThrow({ where: { instanceId: active.id } })).toMatchObject({ kind: 'NIBIEROUTER', model: 'model-x' });
    expect(router.keys.map((k) => k.name)).toEqual([`inst-${active.id}`]);
    expect(router.history).toEqual([]); // no subscription, so no credit even if the plan carries one
    expect(applied).toEqual([active.id]);
    expect(await rowOf(active.id)).toMatchObject({ status: 'DONE', subscriptionId: null });
    // Not yet ACTIVE, or gone: nothing recorded, nothing called.
    expect(await prisma.routerProvisioning.count({ where: { instanceId: { in: [provisioning.id, deleted.id] } } })).toBe(0);

    // Once it is ACTIVE the next tick picks it up; a second tick changes nothing.
    await prisma.instance.update({ where: { id: provisioning.id }, data: { status: 'ACTIVE' } });
    expect(await prov.runPending()).toBe(1);
    expect(await prov.runPending()).toBe(0);
    expect(router.keys).toHaveLength(2);
  });

  it('a free instance upgraded to a paid plan keeps its key and gets the plan credit once', async () => {
    const free = await prisma.plan.create({
      data: { slug: 'free', name: 'Free', cpuMillis: 500, memoryMb: 256, pids: 128, storageMb: 1024, monthlyPriceIdr: null },
    });
    const instance = await prisma.instance.create({
      data: { tenantId: s.tenant.id, planId: free.id, nodeId: s.node.id, name: 'free', idempotencyKey: crypto.randomUUID(), image: 'hermes-stub:0.2.0', status: 'ACTIVE' },
    });
    await prov.runPending();
    expect(await rowOf(instance.id)).toMatchObject({ status: 'DONE', subscriptionId: null });
    expect(router.keys).toHaveLength(1);

    await prisma.plan.update({ where: { id: s.plan.id }, data: { includedCreditNano: CREDIT } });
    const sub = await prisma.subscription.create({
      data: { tenantId: s.tenant.id, planId: s.plan.id, instanceId: instance.id, intendedName: 'free', status: 'ACTIVE', currentPeriodEnd: new Date('2027-01-01T00:00:00Z') },
    });
    expect(await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id })).toBe('done');
    expect(router.keys).toHaveLength(1);
    expect(router.history).toEqual([{ userId: 'ru-1', note: `nibie-cloud credit ${sub.id}`, delta: CREDIT }]);
    expect(await rowOf(instance.id)).toMatchObject({ status: 'DONE', subscriptionId: sub.id });

    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    expect(router.history).toHaveLength(1);
  });

  it('runNewFree attaches the key to a new free instance at once, tries each one only once, and leaves retries to runPending', async () => {
    await prisma.plan.update({ where: { id: s.plan.id }, data: { monthlyPriceIdr: null } });
    const mkFree = () => prisma.instance.create({
      data: { tenantId: s.tenant.id, planId: s.plan.id, nodeId: s.node.id, name: 'free', idempotencyKey: crypto.randomUUID(), image: 'hermes-stub:0.2.0', status: 'ACTIVE' },
    });
    const a = await mkFree();
    expect(await prov.runNewFree()).toBe(1);
    expect(await prisma.providerConfig.findUniqueOrThrow({ where: { instanceId: a.id } })).toMatchObject({ kind: 'NIBIEROUTER', model: 'model-x' });
    expect(applied).toEqual([a.id]);
    expect(await prov.runNewFree()).toBe(0);

    // A router outage: one attempt on the fast path, then nothing more there; the slow tick finishes it.
    const b = await mkFree();
    router.failNext = ['listKeys'];
    expect(await prov.runNewFree()).toBe(0);
    expect(await rowOf(b.id)).toMatchObject({ status: 'PENDING', lastError: 'router_unreachable', attempts: 1 });
    expect(await prov.runNewFree()).toBe(0);
    expect((await rowOf(b.id)).attempts).toBe(1);
    expect(await prov.runPending()).toBe(1);
    expect((await rowOf(b.id)).status).toBe('DONE');
  });

  it('never replaces a free instance\'s own provider, and does not put one back after it was provisioned once', async () => {
    await prisma.plan.update({ where: { id: s.plan.id }, data: { monthlyPriceIdr: null } });
    const own = await prisma.instance.create({
      data: { tenantId: s.tenant.id, planId: s.plan.id, nodeId: s.node.id, name: 'own', idempotencyKey: crypto.randomUUID(), image: 'hermes-stub:0.2.0', status: 'ACTIVE' },
    });
    await providers.attachNibieRouter(s.tenant.id, own.id, { apiKey: 'sk-customer-own-0123456789', model: 'their-model' });
    expect(await prov.runPending()).toBe(0);
    expect(router.calls).toEqual([]);

    const later = await prisma.instance.create({
      data: { tenantId: s.tenant.id, planId: s.plan.id, nodeId: s.node.id, name: 'later', idempotencyKey: crypto.randomUUID(), image: 'hermes-stub:0.2.0', status: 'ACTIVE' },
    });
    await prov.runPending();
    await prisma.providerConfig.delete({ where: { instanceId: later.id } });
    await prov.runPending();
    expect(router.keys.filter((k) => k.name === `inst-${later.id}`)).toHaveLength(1);
    expect(await prisma.providerConfig.count({ where: { instanceId: later.id } })).toBe(0);
  });

  it('runPending gives old instance keys the rpm limit once, keeps their other settings and leaves set limits and other keys alone', async () => {
    await prisma.tenant.update({ where: { id: s.tenant.id }, data: { routerUserId: 'ru-old' } });
    router.keys = [
      { userId: 'ru-old', id: 'old-1', name: 'inst-a', revoked: false, settings: { rpm_limit: null, max_parallel: 3, allowed_models: null } },
      { userId: 'ru-old', id: 'old-2', name: 'inst-b', revoked: false, settings: { rpm_limit: 5 } },
      { userId: 'ru-old', id: 'old-3', name: 'inst-c', revoked: true, settings: {} },
      { userId: 'ru-old', id: 'old-4', name: 'manual', revoked: false, settings: {} },
    ];
    // A router outage during the sweep: nothing breaks, the next tick tries again.
    router.failNext = ['updateKey'];
    await prov.runPending();
    expect(router.keys[0]!.settings.rpm_limit).toBeNull();

    await prov.runPending();
    expect(router.keys.map((k) => k.settings)).toEqual([
      { rpm_limit: KEY_RPM_LIMIT, max_parallel: 3, allowed_models: null }, { rpm_limit: 5 }, {}, {},
    ]);
    // Done once per process: a later tick does not list the keys again.
    const calls = router.calls.length;
    await prov.runPending();
    expect(router.calls).toHaveLength(calls);
  });

  describe('restore (back from BYOK to the NibieRouter key)', () => {
    async function onByok() {
      const { instance, sub } = await mk({ credit: null });
      await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
      await providers.put(s.tenant.id, instance.id, { baseUrl: 'https://llm.example.com/v1', model: 'own', apiKey: 'sk-own-key-0123456789' });
      applied = [];
      return instance;
    }

    it('revokes the old instance key, attaches a new one with the default model and restarts once', async () => {
      const instance = await onByok();
      const view = await prov.restore(s.tenant.id, instance.id);
      expect(view).toMatchObject({ kind: 'NIBIEROUTER', model: 'model-x', restartRequired: true });
      const name = `inst-${instance.id}`;
      expect(router.keys.map((k) => [k.name, k.revoked])).toEqual([[name, true], [name, false]]);
      expect(await prisma.providerConfig.findUniqueOrThrow({ where: { instanceId: instance.id } })).toMatchObject({ kind: 'NIBIEROUTER', model: 'model-x' });
      expect(applied).toEqual([instance.id]);
    });

    it('is a no-op when the instance is already on NibieRouter', async () => {
      const instance = await onByok();
      await prov.restore(s.tenant.id, instance.id);
      const calls = router.calls.length;
      expect(await prov.restore(s.tenant.id, instance.id)).toMatchObject({ kind: 'NIBIEROUTER' });
      expect(router.calls).toHaveLength(calls);
      expect(applied).toEqual([instance.id]);
    });

    it('works for an instance that never had a router key, and refuses another tenant\'s or a deleted instance', async () => {
      const { instance } = await mk({ credit: null });
      await providers.put(s.tenant.id, instance.id, { baseUrl: 'https://llm.example.com/v1', model: 'own', apiKey: 'sk-own-key-0123456789' });
      expect(await prov.restore(s.tenant.id, instance.id)).toMatchObject({ kind: 'NIBIEROUTER' });
      expect(router.keys).toHaveLength(1);

      await expect(prov.restore(crypto.randomUUID(), instance.id)).rejects.toThrow('Instance not found');
      await prisma.instance.update({ where: { id: instance.id }, data: { status: 'DELETED' } });
      await expect(prov.restore(s.tenant.id, instance.id)).rejects.toThrow('Instance not found');
    });

    it('does not start a stopped (or suspended) instance: the key waits for the next start', async () => {
      const instance = await onByok();
      await prisma.instance.update({ where: { id: instance.id }, data: { status: 'STOPPED' } });
      expect(await prov.restore(s.tenant.id, instance.id)).toMatchObject({ kind: 'NIBIEROUTER', restartRequired: true });
      expect(applied).toEqual([]);
    });

    it('a router outage leaves the customer\'s own key in place', async () => {
      const instance = await onByok();
      router.failNext = ['createKey'];
      await expect(prov.restore(s.tenant.id, instance.id)).rejects.toThrow(RouterUnavailableError);
      expect((await prisma.providerConfig.findUniqueOrThrow({ where: { instanceId: instance.id } })).kind).toBe('BYOK');
      expect(applied).toEqual([]);
    });
  });

  describe('revoking a key the customer replaced', () => {
    async function provisioned() {
      const { instance, sub } = await mk({ credit: null });
      await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
      return instance;
    }
    const live = (id: string) => router.keys.filter((k) => k.name === `inst-${id}` && !k.revoked);

    it('the tick revokes the instance key once BYOK replaced it, marks the row and does not call the router again', async () => {
      const instance = await provisioned();
      await providers.put(s.tenant.id, instance.id, { baseUrl: 'https://llm.example.com/v1', model: 'own', apiKey: 'sk-own-key-0123456789' });
      await prov.runPending();
      expect(live(instance.id)).toHaveLength(0);
      expect((await rowOf(instance.id)).keyRevokedAt).not.toBeNull();
      const calls = router.calls.length;
      await prov.runPending();
      expect(router.calls).toHaveLength(calls);
    });

    it('leaves the key of an instance still on NibieRouter alone, and a restored key stays live', async () => {
      const instance = await provisioned();
      await prov.runPending();
      expect(live(instance.id)).toHaveLength(1);

      await providers.put(s.tenant.id, instance.id, { baseUrl: 'https://llm.example.com/v1', model: 'own', apiKey: 'sk-own-key-0123456789' });
      await prov.runPending();
      await prov.restore(s.tenant.id, instance.id);
      expect((await rowOf(instance.id)).keyRevokedAt).toBeNull();
      await prov.runPending();
      expect(live(instance.id)).toHaveLength(1);
    });

    it('a router failure leaves the row unmarked, and the next tick revokes the key', async () => {
      const instance = await provisioned();
      await providers.put(s.tenant.id, instance.id, { baseUrl: 'https://llm.example.com/v1', model: 'own', apiKey: 'sk-own-key-0123456789' });
      router.failNext = ['revokeKey'];
      await prov.runPending();
      expect(live(instance.id)).toHaveLength(1);
      expect((await rowOf(instance.id)).keyRevokedAt).toBeNull();
      await prov.runPending();
      expect(live(instance.id)).toHaveLength(0);
    });
  });

  it('never stores the router secret in the provisioning row or leaks it in lastError', async () => {
    const { instance, sub } = await mk();
    router.failNext = ['grantCredit'];
    await prov.begin({ tenantId: s.tenant.id, instanceId: instance.id, subscriptionId: sub.id });
    const row = JSON.stringify(await rowOf(instance.id));
    expect(row).not.toContain('sk-fake');
  });
});
