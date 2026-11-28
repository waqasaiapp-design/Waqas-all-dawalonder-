import type { MediaFormatOption } from './types.ts';
import { safeFetch } from '../security/urlGuard.ts';

export const MEDIA_EXT_MAP: Record<string, { ext: string; mime: string; kind: 'video' | 'audio' }> = {
  '.mp4': { ext: 'MP4', mime: 'video/mp4', kind: 'video' },
  '.m4v': { ext: 'MP4', mime: 'video/mp4', kind: 'video' },
  '.webm': { ext: 'WEBM', mime: 'video/webm', kind: 'video' },
  '.mov': { ext: 'MOV', mime: 'video/quicktime', kind: 'video' },
  '.mkv': { ext: 'MKV', mime: 'video/x-matroska', kind: 'video' },
  '.mp3': { ext: 'MP3', mime: 'audio/mpeg', kind: 'audio' },
  '.m4a': { ext: 'M4A', mime: 'audio/mp4', kind: 'audio' },
  '.wav': { ext: 'WAV', mime: 'audio/wav', kind: 'audio' },
  '.ogg': { ext: 'OGG', mime: 'audio/ogg', kind: 'audio' },
  '.oga': { ext: 'OGG', mime: 'audio/ogg', kind: 'audio' },
  '.flac': { ext: 'FLAC', mime: 'audio/flac', kind: 'audio' },
  '.aac': { ext: 'AAC', mime: 'audio/aac', kind: 'audio' },
  '.opus': { ext: 'OPUS', mime: 'audio/opus', kind: 'audio' },
};

export function inferMediaFromPath(url: URL): { ext: string; mime: string; kind: 'video' | 'audio' } | null {
  const pathname = url.pathname.toLowerCase();
  for (const [suffix, info] of Object.entries(MEDIA_EXT_MAP)) {
    if (pathname.endsWith(suffix)) {
      return info;
    }
  }
  return null;
}

export function inferExtFromMime(mimeType: string): { ext: string; kind: 'video' | 'audio' } | null {
  const lower = mimeType.split(';')[0].trim().toLowerCase();
  if (lower === 'video/mp4') return { ext: 'MP4', kind: 'video' };
  if (lower === 'video/webm') return { ext: 'WEBM', kind: 'video' };
  if (lower === 'video/quicktime') return { ext: 'MOV', kind: 'video' };
  if (lower === 'video/x-matroska') return { ext: 'MKV', kind: 'video' };
  if (lower.startsWith('video/')) return { ext: lower.replace('video/', '').toUpperCase(), kind: 'video' };
  if (lower === 'audio/mpeg' || lower === 'audio/mp3') return { ext: 'MP3', kind: 'audio' };
  if (lower === 'audio/mp4' || lower === 'audio/x-m4a') return { ext: 'M4A', kind: 'audio' };
  if (lower === 'audio/wav' || lower === 'audio/x-wav' || lower === 'audio/wave') return { ext: 'WAV', kind: 'audio' };
  if (lower === 'audio/ogg') return { ext: 'OGG', kind: 'audio' };
  if (lower === 'audio/flac') return { ext: 'FLAC', kind: 'audio' };
  if (lower === 'audio/aac') return { ext: 'AAC', kind: 'audio' };
  if (lower.startsWith('audio/')) return { ext: lower.replace('audio/', '').toUpperCase(), kind: 'audio' };
  return null;
}

export function qualityLabelFromHeight(height?: number): string {
  if (!height) return 'Original';
  if (height >= 2160) return '4K (2160p)';
  if (height >= 1440) return '1440p';
  if (height >= 1080) return '1080p';
  if (height >= 720) return '720p';
  if (height >= 480) return '480p';
  if (height >= 360) return '360p';
  if (height >= 240) return '240p';
  if (height >= 144) return '144p';
  return `${height}p`;
}

export interface HeadProbeResult {
  ok: boolean;
  finalUrl: string;
  contentType: string;
  contentLength?: number;
  supportsRange: boolean;
  filename?: string;
}

export async function probeMediaHead(
  rawUrl: string,
  extraHeaders: Record<string, string> = {}
): Promise<HeadProbeResult> {
  try {
    let { response, finalUrl } = await safeFetch(rawUrl, {
      method: 'HEAD',
      headers: extraHeaders,
      timeoutMs: 10000,
    });
    if (response.status === 405 || response.status === 403 || response.status === 501) {
      const ranged = await safeFetch(rawUrl, {
        method: 'GET',
        headers: { Range: 'bytes=0-1023', ...extraHeaders },
        timeoutMs: 10000,
      });
      response = ranged.response;
      finalUrl = ranged.finalUrl;
      await response.body?.cancel();
    }

    const contentType = response.headers.get('content-type') || '';
    const lenHeader = response.headers.get('content-length');
    const contentRange = response.headers.get('content-range');
    let contentLength: number | undefined;
    if (contentRange) {
      const m = contentRange.match(/\/(\d+)$/);
      if (m) contentLength = Number(m[1]);
    } else if (lenHeader && /^\d+$/.test(lenHeader)) {
      contentLength = Number(lenHeader);
    }

    const acceptRanges = (response.headers.get('accept-ranges') || '').toLowerCase();
    const supportsRange = acceptRanges.includes('bytes') || response.status === 206;

    let filename: string | undefined;
    const disp = response.headers.get('content-disposition');
    if (disp) {
      const match = disp.match(/filename\*?=(?:UTF-8'')?"?([^";\r\n]+)"?/i);
      if (match) {
        try {
          filename = decodeURIComponent(match[1]);
        } catch {
          filename = match[1];
        }
      }
    }

    return {
      ok: response.ok || response.status === 206,
      finalUrl: finalUrl.toString(),
      contentType,
      contentLength,
      supportsRange,
      filename,
    };
  } catch {
    return {
      ok: false,
      finalUrl: rawUrl,
      contentType: '',
      supportsRange: false,
    };
  }
}

export interface HlsVariant {
  url: string;
  height?: number;
  bandwidth?: number;
  label: string;
}

export async function parseHlsVariants(
  masterUrl: string,
  extraHeaders: Record<string, string> = {}
): Promise<HlsVariant[]> {
  try {
    const { response, finalUrl } = await safeFetch(masterUrl, {
      headers: extraHeaders,
      timeoutMs: 10000,
    });
    if (!response.ok) {
      await response.body?.cancel();
      return [];
    }
    const text = (await response.text()).slice(0, 512_000);
    if (!text.includes('#EXTM3U')) return [];
    const keyLines = text.match(/#EXT-X-KEY:[^\r\n]+/gi) || [];
    for (const line of keyLines) {
      if (!/METHOD\s*=\s*NONE/i.test(line)) return [];
    }

    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const variants: HlsVariant[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startsWith('#EXT-X-STREAM-INF:')) {
        const info = lines[i];
        const nextUrl = lines[i + 1];
        if (!nextUrl || nextUrl.startsWith('#')) continue;
        const resolved = new URL(nextUrl, finalUrl).toString();
        if (seen.has(resolved)) continue;
        seen.add(resolved);

        const resMatch = info.match(/RESOLUTION=(\d+)x(\d+)/i);
        const nameMatch = info.match(/NAME="([^"]+)"/i);
        const bwMatch = info.match(/BANDWIDTH=(\d+)/i);
        const height = resMatch ? Number(resMatch[2]) : nameMatch && /^\d+$/.test(nameMatch[1]) ? Number(nameMatch[1]) : undefined;
        const bandwidth = bwMatch ? Number(bwMatch[1]) : undefined;

        variants.push({
          url: resolved,
          height,
          bandwidth,
          label: qualityLabelFromHeight(height),
        });
      }
    }

    if (variants.length === 0 && text.includes('#EXTINF:')) {
      variants.push({ url: finalUrl.toString(), label: 'Original' });
    }

    variants.sort((a, b) => (b.height || 0) - (a.height || 0) || (b.bandwidth || 0) - (a.bandwidth || 0));
    return variants;
  } catch {
    return [];
  }
}

export function buildAudioTranscodeOptions(
  mediaUrl: string,
  idPrefix = 'audio',
  ctxId?: string,
  isHls?: boolean
): MediaFormatOption[] {
  return [
    {
      id: `${idPrefix}-mp3-320`,
      kind: 'audio',
      format: 'MP3',
      qualityLabel: '320 kbps',
      bitrateKbps: 320,
      mimeType: 'audio/mpeg',
      url: mediaUrl,
      ctxId,
      isHls,
      requiresTranscode: true,
      transcodeTarget: 'mp3',
      transcodeBitrate: 320,
      supportsRange: false,
      note: 'Extracted via FFmpeg',
    },
    {
      id: `${idPrefix}-mp3-192`,
      kind: 'audio',
      format: 'MP3',
      qualityLabel: '192 kbps',
      bitrateKbps: 192,
      mimeType: 'audio/mpeg',
      url: mediaUrl,
      ctxId,
      isHls,
      requiresTranscode: true,
      transcodeTarget: 'mp3',
      transcodeBitrate: 192,
      supportsRange: false,
      note: 'Extracted via FFmpeg',
    },
    {
      id: `${idPrefix}-mp3-128`,
      kind: 'audio',
      format: 'MP3',
      qualityLabel: '128 kbps',
      bitrateKbps: 128,
      mimeType: 'audio/mpeg',
      url: mediaUrl,
      ctxId,
      isHls,
      requiresTranscode: true,
      transcodeTarget: 'mp3',
      transcodeBitrate: 128,
      supportsRange: false,
      note: 'Extracted via FFmpeg',
    },
    {
      id: `${idPrefix}-m4a-192`,
      kind: 'audio',
      format: 'M4A',
      qualityLabel: '192 kbps AAC',
      bitrateKbps: 192,
      mimeType: 'audio/mp4',
      url: mediaUrl,
      ctxId,
      isHls,
      requiresTranscode: true,
      transcodeTarget: 'm4a',
      transcodeBitrate: 192,
      supportsRange: false,
      note: 'Extracted via FFmpeg',
    },
    {
      id: `${idPrefix}-wav-lossless`,
      kind: 'audio',
      format: 'WAV',
      qualityLabel: 'Lossless PCM',
      mimeType: 'audio/wav',
      url: mediaUrl,
      ctxId,
      isHls,
      requiresTranscode: true,
      transcodeTarget: 'wav',
      supportsRange: false,
      note: 'Uncompressed PCM audio',
    },
  ];
}

export function extractTitleFromUrl(url: URL, fallback = 'Media File'): string {
  const seg = url.pathname.split('/').filter(Boolean).pop();
  if (!seg) return fallback;
  try {
    return decodeURIComponent(seg).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim() || fallback;
  } catch {
    return seg;
  }
}
