import crypto from 'node:crypto';
import { safeFetch } from '../security/urlGuard.ts';

export interface StreamHeadersContext {
  referer?: string;
  cookie?: string;
  userAgent?: string;
  expiresAt: number;
}

const CONTEXT_STORE = new Map<string, StreamHeadersContext>();
const TTL_MS = 15 * 60 * 1000;

export function createStreamContext(ctx: Omit<StreamHeadersContext, 'expiresAt'>): string {
  const now = Date.now();
  if (CONTEXT_STORE.size > 200) {
    for (const [k, v] of CONTEXT_STORE) {
      if (v.expiresAt <= now) CONTEXT_STORE.delete(k);
    }
    if (CONTEXT_STORE.size > 250) {
      const oldest = CONTEXT_STORE.keys().next().value;
      if (oldest) CONTEXT_STORE.delete(oldest);
    }
  }
  const id = crypto.randomUUID();
  CONTEXT_STORE.set(id, { ...ctx, expiresAt: now + TTL_MS });
  return id;
}

export function getStreamHeaders(ctxId?: string): Record<string, string> {
  if (!ctxId) return {};
  const item = CONTEXT_STORE.get(ctxId);
  if (!item || item.expiresAt <= Date.now()) {
    if (item) CONTEXT_STORE.delete(ctxId);
    return {};
  }
  const headers: Record<string, string> = {};
  if (item.referer) headers.Referer = item.referer;
  if (item.cookie) headers.Cookie = item.cookie;
  if (item.userAgent) headers['User-Agent'] = item.userAgent;
  return headers;
}

export async function verifyUnencryptedHls(
  playlistUrl: string,
  headers: Record<string, string> = {}
): Promise<boolean> {
  const { response } = await safeFetch(playlistUrl, { headers, timeoutMs: 10000 });
  if (!response.ok) {
    await response.body?.cancel();
    return false;
  }
  const text = (await response.text()).slice(0, 512_000);
  if (!text.includes('#EXTM3U')) return false;
  // Reject DRM or encrypted HLS keys (allow only METHOD=NONE if present)
  const keyLines = text.match(/#EXT-X-KEY:[^\r\n]+/gi) || [];
  for (const line of keyLines) {
    if (!/METHOD\s*=\s*NONE/i.test(line)) {
      return false;
    }
  }
  if (/#EXT-X-SESSION-KEY:/i.test(text)) {
    return false;
  }
  return true;
}
