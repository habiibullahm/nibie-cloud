/** What the instance's own Webapp listener says about itself, read on the host's loopback port. */
export type WebappProbe =
  | { ok: true }
  | { ok: false; reason: 'webapp_unreachable' | 'webapp_error' | 'sign_in_not_enforced' | 'nous_sign_in_missing' };

export type WebappProber = (hostPort: number) => Promise<WebappProbe>;

/** Listener health only. This cannot verify ownership, revocation or the registered redirect URI. */
export function createWebappProber(timeoutMs = 2000): WebappProber {
  return async (hostPort) => {
    let res: Response;
    try {
      res = await fetch(`http://127.0.0.1:${hostPort}/api/status`, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      return { ok: false, reason: 'webapp_unreachable' };
    }
    if (res.status !== 200 || !res.body) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: false, reason: 'webapp_error' };
    }
    let body: unknown;
    try {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > 65_536) {
          await reader.cancel();
          return { ok: false, reason: 'webapp_error' };
        }
        chunks.push(chunk.value);
      }
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return { ok: false, reason: 'webapp_error' };
    }
    return readStatus(body);
  };
}

export function readStatus(body: unknown): WebappProbe {
  if (!body || typeof body !== 'object') return { ok: false, reason: 'webapp_error' };
  const s = body as { auth_required?: unknown; auth_providers?: unknown };
  if (s.auth_required !== true) return { ok: false, reason: 'sign_in_not_enforced' };
  const providers = s.auth_providers;
  return Array.isArray(providers) && providers.length === 1 && providers[0] === 'nous'
    ? { ok: true }
    : { ok: false, reason: 'nous_sign_in_missing' };
}
