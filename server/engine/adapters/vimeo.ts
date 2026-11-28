import type { AnalyzeResult, MediaFormatOption, PlatformAdapter } from '../types.ts';
import { safeFetch } from '../../security/urlGuard.ts';
import { buildAudioTranscodeOptions, qualityLabelFromHeight } from '../utils.ts';

function extractVimeoId(url: URL): string | null {
  const m = url.pathname.match(/\/(?:video\/)?(\d+)/);
  return m ? m[1] : null;
}

export const vimeoAdapter: PlatformAdapter = {
  info: {
    id: 'vimeo',
    name: 'Vimeo',
    category: 'video',
    officialMethod: 'Official Vimeo oEmbed & Vimeo REST API (creator-enabled downloads or VIMEO_ACCESS_TOKEN)',
    authRequirement: 'Optional VIMEO_ACCESS_TOKEN for creator-authorized downloads',
    supportedFormats: ['MP4', 'MP3', 'M4A', 'WAV'],
    notes: 'Only downloads videos where the creator enabled downloads via official Vimeo API.',
  },

  match(url: URL): boolean {
    const h = url.hostname.toLowerCase();
    return h === 'vimeo.com' || h.endsWith('.vimeo.com');
  },

  async analyze(url: URL): Promise<AnalyzeResult> {
    const videoId = extractVimeoId(url);
    let title = 'Vimeo Video';
    let author: string | undefined;
    let thumbnailUrl: string | undefined;
    let durationSeconds: number | undefined;

    try {
      const oembed = await safeFetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url.toString())}`, {
        timeoutMs: 10000,
      });
      if (oembed.response.ok) {
        const meta = await oembed.response.json();
        if (meta.title) title = String(meta.title);
        if (meta.author_name) author = String(meta.author_name);
        if (meta.thumbnail_url) thumbnailUrl = `/api/preview?url=${encodeURIComponent(String(meta.thumbnail_url))}`;
        if (typeof meta.duration === 'number') durationSeconds = meta.duration;
      }
    } catch {
      // Ignore oEmbed failure
    }

    const token = process.env.VIMEO_ACCESS_TOKEN?.trim();
    if (token && videoId) {
      try {
        const apiRes = await safeFetch(`https://api.vimeo.com/videos/${encodeURIComponent(videoId)}`, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.vimeo.*+json;version=3.4' },
          timeoutMs: 10000,
        });
        if (apiRes.response.ok) {
          const data = await apiRes.response.json();
          if (data.name) title = String(data.name);
          if (data.user?.name) author = String(data.user.name);
          if (typeof data.duration === 'number') durationSeconds = data.duration;

          const downloadEntries = Array.isArray(data.download) ? data.download : [];
          const formats: MediaFormatOption[] = downloadEntries
            .filter((d: Record<string, unknown>) => typeof d.link === 'string')
            .map((d: Record<string, unknown>, idx: number) => ({
              id: `vimeo-dl-${idx}`,
              kind: 'video' as const,
              format: 'MP4',
              qualityLabel: qualityLabelFromHeight(typeof d.height === 'number' ? d.height : undefined),
              resolutionHeight: typeof d.height === 'number' ? d.height : undefined,
              mimeType: String(d.type || 'video/mp4'),
              sizeBytes: typeof d.size === 'number' ? d.size : undefined,
              url: String(d.link),
              supportsRange: true,
            }));

          if (formats.length > 0) {
            formats.sort((a, b) => (b.resolutionHeight || 0) - (a.resolutionHeight || 0));
            formats.push(...buildAudioTranscodeOptions(formats[0].url, 'vimeo'));
            return {
              ok: true,
              platform: 'vimeo',
              platformName: 'Vimeo',
              sourceUrl: url.toString(),
              title,
              author,
              durationSeconds,
              thumbnailUrl,
              previewUrl: `/api/preview?url=${encodeURIComponent(formats[0].url)}`,
              previewEmbedUrl: `https://player.vimeo.com/video/${encodeURIComponent(videoId)}`,
              downloadPermitted: true,
              complianceStatus: 'permitted',
              statusMessage: 'Creator-enabled Vimeo download links retrieved via official Vimeo API.',
              officialMethodNote: 'Official Vimeo API v3.4 authorized download links.',
              formats,
            };
          }
        }
      } catch {
        // Fallback to restricted message
      }
    }

    return {
      ok: true,
      platform: 'vimeo',
      platformName: 'Vimeo',
      sourceUrl: url.toString(),
      title,
      author,
      durationSeconds,
      thumbnailUrl,
      previewEmbedUrl: videoId ? `https://player.vimeo.com/video/${encodeURIComponent(videoId)}` : undefined,
      downloadPermitted: false,
      complianceStatus: token ? 'restricted' : 'auth_required',
      statusMessage: token
        ? 'The creator has disabled downloads on this Vimeo video.'
        : 'Vimeo only permits downloading when the creator enables downloads and an authorized Vimeo API token (VIMEO_ACCESS_TOKEN) is configured on the server.',
      officialMethodNote: 'Official Vimeo oEmbed preview loaded; private/creator-restricted downloads are respected.',
      formats: [],
    };
  },
};
