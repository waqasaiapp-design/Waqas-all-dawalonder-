import type { AnalyzeResult, MediaFormatOption, PlatformAdapter } from '../types.ts';
import { safeFetch } from '../../security/urlGuard.ts';
import { buildAudioTranscodeOptions, parseHlsVariants, probeMediaHead, qualityLabelFromHeight } from '../utils.ts';

function extractDailymotionId(url: URL): string | null {
  const h = url.hostname.toLowerCase();
  if (h === 'dai.ly') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id || null;
  }
  const match = url.pathname.match(/\/video\/([a-zA-Z0-9]+)/);
  return match ? match[1] : null;
}

export const dailymotionAdapter: PlatformAdapter = {
  info: {
    id: 'dailymotion',
    name: 'Dailymotion',
    category: 'video',
    officialMethod: 'Official Dailymotion oEmbed, public progressive MP4 & unencrypted HLS metadata',
    authRequirement: 'None for public videos; private/geo-restricted/DRM videos blocked',
    supportedFormats: ['MP4', 'MP3', 'M4A', 'WAV'],
    notes: 'Extracts public MP4 or converts unencrypted public HLS playlists cleanly via FFmpeg.',
  },

  match(url: URL): boolean {
    const h = url.hostname.toLowerCase();
    return h === 'dailymotion.com' || h.endsWith('.dailymotion.com') || h === 'dai.ly';
  },

  async analyze(url: URL): Promise<AnalyzeResult> {
    const videoId = extractDailymotionId(url);
    if (!videoId) {
      return {
        ok: false,
        platform: 'dailymotion',
        platformName: 'Dailymotion',
        sourceUrl: url.toString(),
        title: 'Dailymotion Video',
        downloadPermitted: false,
        complianceStatus: 'unsupported',
        statusMessage: 'Could not detect a valid Dailymotion video ID from this URL.',
        officialMethodNote: 'Official Dailymotion oEmbed lookup.',
        formats: [],
      };
    }

    let title = `Dailymotion Video (${videoId})`;
    let author: string | undefined;
    let thumbnailUrl: string | undefined;
    let durationSeconds: number | undefined;

    try {
      const oembedRes = await safeFetch(
        `https://www.dailymotion.com/services/oembed?url=${encodeURIComponent(url.toString())}&format=json`,
        { timeoutMs: 10000 }
      );
      if (oembedRes.response.ok) {
        const meta = await oembedRes.response.json();
        if (meta.title) title = String(meta.title);
        if (meta.author_name) author = String(meta.author_name);
        if (meta.thumbnail_url) thumbnailUrl = `/api/preview?url=${encodeURIComponent(String(meta.thumbnail_url))}`;
      }
    } catch {
      // Proceed to player metadata
    }

    try {
      const metaRes = await safeFetch(
        `https://www.dailymotion.com/player/metadata/video/${encodeURIComponent(videoId)}`,
        { timeoutMs: 10000 }
      );
      if (metaRes.response.ok) {
        const pmeta = await metaRes.response.json();
        if (pmeta.title) title = String(pmeta.title);
        if (pmeta.owner?.username) author = String(pmeta.owner.username);
        if (typeof pmeta.duration === 'number') durationSeconds = pmeta.duration;
        if (pmeta.posters?.['720'] || pmeta.posters?.['480']) {
          thumbnailUrl = `/api/preview?url=${encodeURIComponent(String(pmeta.posters['720'] || pmeta.posters['480']))}`;
        }

        const formats: MediaFormatOption[] = [];
        const qualities = pmeta.qualities || {};
        let hlsMasterUrl: string | undefined;

        for (const [qKey, entries] of Object.entries(qualities)) {
          if (!Array.isArray(entries)) continue;
          for (const entry of entries) {
            if (!entry || typeof entry.url !== 'string') continue;
            if (entry.type === 'video/mp4') {
              const height = /^\d+$/.test(qKey) ? Number(qKey) : undefined;
              const head = await probeMediaHead(entry.url);
              if (head.ok) {
                formats.push({
                  id: `dm-mp4-${qKey}`,
                  kind: 'video',
                  format: 'MP4',
                  qualityLabel: qualityLabelFromHeight(height),
                  resolutionHeight: height,
                  mimeType: 'video/mp4',
                  sizeBytes: head.contentLength,
                  url: head.finalUrl,
                  supportsRange: head.supportsRange,
                });
              }
            } else if (entry.type === 'application/x-mpegURL' && !hlsMasterUrl) {
              hlsMasterUrl = entry.url;
            }
          }
        }

        if (formats.length === 0 && hlsMasterUrl) {
          const variants = await parseHlsVariants(hlsMasterUrl);
          variants.forEach((v, i) => {
            formats.push({
              id: `dm-hls-${i}`,
              kind: 'video',
              format: 'MP4',
              qualityLabel: v.label,
              resolutionHeight: v.height,
              bitrateKbps: v.bandwidth ? Math.round(v.bandwidth / 1000) : undefined,
              mimeType: 'video/mp4',
              url: v.url,
              isHls: true,
              supportsRange: false,
              note: 'Remuxed to MP4 via FFmpeg',
            });
          });
        }

        if (formats.length > 0) {
          formats.sort((a, b) => (b.resolutionHeight || 0) - (a.resolutionHeight || 0));
          const best = formats[0];
          formats.push(...buildAudioTranscodeOptions(best.url, 'dm', undefined, Boolean(best.isHls)));
          return {
            ok: true,
            platform: 'dailymotion',
            platformName: 'Dailymotion',
            sourceUrl: url.toString(),
            title,
            author,
            durationSeconds,
            thumbnailUrl,
            previewUrl: best.isHls ? undefined : `/api/preview?url=${encodeURIComponent(best.url)}`,
            previewEmbedUrl: `https://www.dailymotion.com/embed/video/${encodeURIComponent(videoId)}`,
            downloadPermitted: true,
            complianceStatus: 'permitted',
            statusMessage: 'Public Dailymotion video streams verified across available qualities.',
            officialMethodNote: best.isHls
              ? 'Public unencrypted Dailymotion HLS stream remuxed cleanly via FFmpeg.'
              : 'Dailymotion official oEmbed & public progressive MP4 metadata.',
            formats,
          };
        }
      }
    } catch {
      // Handled below
    }

    return {
      ok: true,
      platform: 'dailymotion',
      platformName: 'Dailymotion',
      sourceUrl: url.toString(),
      title,
      author,
      durationSeconds,
      thumbnailUrl,
      previewEmbedUrl: `https://www.dailymotion.com/embed/video/${encodeURIComponent(videoId)}`,
      downloadPermitted: false,
      complianceStatus: 'restricted',
      statusMessage: 'This Dailymotion video is encrypted, geo-restricted, or private and cannot be downloaded.',
      officialMethodNote: 'Official Dailymotion oEmbed preview loaded; encrypted/private streams are not bypassed.',
      formats: [],
    };
  },
};
