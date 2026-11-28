import type { AnalyzeResult, PlatformAdapter } from '../types.ts';
import { safeFetch } from '../../security/urlGuard.ts';

function extractYoutubeId(url: URL): string | null {
  const h = url.hostname.toLowerCase();
  if (h === 'youtu.be') {
    return url.pathname.split('/').filter(Boolean)[0] || null;
  }
  const v = url.searchParams.get('v');
  if (v) return v;
  const match = url.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{6,})/);
  return match ? match[1] : null;
}

export const youtubeAdapter: PlatformAdapter = {
  info: {
    id: 'youtube',
    name: 'YouTube',
    category: 'video',
    officialMethod: 'Official YouTube oEmbed & YouTube Data API v3 metadata preview',
    authRequirement: 'YouTube Terms of Service restrict third-party downloading without authorization',
    supportedFormats: ['Official Preview Only'],
    notes: 'Displays official metadata & embed preview. Does not bypass YouTube stream restrictions or DRM.',
  },

  match(url: URL): boolean {
    const h = url.hostname.toLowerCase();
    return (
      h === 'youtube.com' ||
      h.endsWith('.youtube.com') ||
      h === 'youtu.be'
    );
  },

  async analyze(url: URL): Promise<AnalyzeResult> {
    const videoId = extractYoutubeId(url);
    let title = 'YouTube Video';
    let author: string | undefined;
    let thumbnailUrl: string | undefined;

    try {
      const oembed = await safeFetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url.toString())}&format=json`, {
        timeoutMs: 10000,
      });
      if (oembed.response.ok) {
        const meta = await oembed.response.json();
        if (meta.title) title = String(meta.title);
        if (meta.author_name) author = String(meta.author_name);
        if (meta.thumbnail_url) thumbnailUrl = `/api/preview?url=${encodeURIComponent(String(meta.thumbnail_url))}`;
      }
    } catch {
      // Ignore oEmbed failure
    }

    return {
      ok: true,
      platform: 'youtube',
      platformName: 'YouTube',
      sourceUrl: url.toString(),
      title,
      author,
      thumbnailUrl,
      previewEmbedUrl: videoId ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}` : undefined,
      downloadPermitted: false,
      complianceStatus: 'restricted',
      statusMessage:
        'YouTube does not permit third-party direct video or audio downloading under its Terms of Service. Official playback preview is available above; for your own uploads, use YouTube Studio export or YouTube offline features.',
      officialMethodNote: 'Official YouTube oEmbed metadata & embed player (compliant, zero restriction bypass).',
      formats: [],
    };
  },
};
