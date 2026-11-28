import * as cheerio from 'cheerio';
import type { AnalyzeResult, MediaFormatOption, PlatformAdapter } from '../types.ts';
import { safeFetch } from '../../security/urlGuard.ts';
import { buildAudioTranscodeOptions, parseHlsVariants, probeMediaHead } from '../utils.ts';

export const pinterestAdapter: PlatformAdapter = {
  info: {
    id: 'pinterest',
    name: 'Pinterest',
    category: 'social',
    officialMethod: 'Public Pin OpenGraph, JSON-LD & unencrypted HLS metadata',
    authRequirement: 'None for public pins; private boards restricted',
    supportedFormats: ['MP4', 'MP3', 'M4A', 'WAV'],
    notes: 'Extracts public pin MP4 or converts public unencrypted Pinterest HLS video streams via FFmpeg.',
  },

  match(url: URL): boolean {
    const h = url.hostname.toLowerCase();
    return h === 'pinterest.com' || h.endsWith('.pinterest.com') || h === 'pin.it';
  },

  async analyze(url: URL): Promise<AnalyzeResult> {
    try {
      const { response, finalUrl } = await safeFetch(url.toString(), {
        headers: { Accept: 'text/html,application/xhtml+xml' },
        timeoutMs: 12000,
      });

      if (!response.ok) {
        await response.body?.cancel();
        return {
          ok: false,
          platform: 'pinterest',
          platformName: 'Pinterest',
          sourceUrl: url.toString(),
          title: 'Pinterest Pin',
          downloadPermitted: false,
          complianceStatus: 'unsupported',
          statusMessage: `Pinterest returned status ${response.status}. The pin may be private or unavailable.`,
          officialMethodNote: 'Public Pinterest pin metadata check.',
          formats: [],
        };
      }

      const html = (await response.text()).slice(0, 1_500_000);
      const $ = cheerio.load(html);

      const title =
        $('meta[property="og:title"]').attr('content') ||
        $('title').text().trim() ||
        'Pinterest Pin';
      const image = $('meta[property="og:image"]').attr('content');
      const thumbnailUrl = image ? `/api/preview?url=${encodeURIComponent(image)}` : undefined;

      const candidateVideos = new Set<string>();
      const ogVideo =
        $('meta[property="og:video:secure_url"]').attr('content') ||
        $('meta[property="og:video"]').attr('content');
      if (ogVideo) candidateVideos.add(ogVideo);

      $('video source, video').each((_, el) => {
        const src = $(el).attr('src');
        if (src) candidateVideos.add(new URL(src, finalUrl).toString());
      });

      for (const m of html.matchAll(/"url":"(https:\/\/v1?\.pinimg\.com\/videos\/[^"]+\.(?:mp4|m3u8)[^"]*)"/g)) {
        candidateVideos.add(m[1].replace(/\\\//g, '/'));
      }

      $('script[type="application/ld+json"]').each((_, el) => {
        try {
          const parsed = JSON.parse($(el).text());
          const items = Array.isArray(parsed) ? parsed : [parsed];
          for (const item of items) {
            if (typeof item?.contentUrl === 'string') {
              candidateVideos.add(item.contentUrl);
            }
          }
        } catch {
          // Ignore malformed JSON-LD
        }
      });

      const formats: MediaFormatOption[] = [];
      let idx = 0;

      for (const vid of candidateVideos) {
        if (vid.toLowerCase().includes('.m3u8')) continue;
        const head = await probeMediaHead(vid);
        if (head.ok && (head.contentType.startsWith('video/') || vid.toLowerCase().includes('.mp4'))) {
          formats.push({
            id: `pin-mp4-${idx++}`,
            kind: 'video',
            format: 'MP4',
            qualityLabel: idx === 1 ? 'Original MP4' : `MP4 Stream ${idx}`,
            mimeType: head.contentType.split(';')[0] || 'video/mp4',
            sizeBytes: head.contentLength,
            url: head.finalUrl,
            supportsRange: head.supportsRange,
          });
        }
      }

      if (formats.length === 0) {
        for (const vid of candidateVideos) {
          if (!vid.toLowerCase().includes('.m3u8')) continue;
          const variants = await parseHlsVariants(vid);
          variants.forEach((v, i) => {
            formats.push({
              id: `pin-hls-${i}`,
              kind: 'video',
              format: 'MP4',
              qualityLabel: v.label,
              resolutionHeight: v.height,
              mimeType: 'video/mp4',
              url: v.url,
              isHls: true,
              supportsRange: false,
              note: 'Remuxed to MP4 via FFmpeg',
            });
          });
          if (formats.length > 0) break;
        }
      }

      if (formats.length > 0) {
        const best = formats[0];
        formats.push(...buildAudioTranscodeOptions(best.url, 'pin', undefined, Boolean(best.isHls)));
        return {
          ok: true,
          platform: 'pinterest',
          platformName: 'Pinterest',
          sourceUrl: url.toString(),
          title,
          thumbnailUrl,
          previewUrl: best.isHls ? undefined : `/api/preview?url=${encodeURIComponent(best.url)}`,
          downloadPermitted: true,
          complianceStatus: 'permitted',
          statusMessage: 'Public Pinterest video stream found and verified.',
          officialMethodNote: 'Public Pinterest OpenGraph & structured metadata.',
          formats,
        };
      }

      return {
        ok: true,
        platform: 'pinterest',
        platformName: 'Pinterest',
        sourceUrl: url.toString(),
        title,
        thumbnailUrl,
        downloadPermitted: false,
        complianceStatus: 'restricted',
        statusMessage:
          'This Pinterest pin appears to be an image pin or requires login and does not expose a downloadable video stream.',
        officialMethodNote: 'Public Pinterest metadata inspected.',
        formats: [],
      };
    } catch (err) {
      return {
        ok: false,
        platform: 'pinterest',
        platformName: 'Pinterest',
        sourceUrl: url.toString(),
        title: 'Pinterest Pin',
        downloadPermitted: false,
        complianceStatus: 'unsupported',
        statusMessage: err instanceof Error ? err.message : 'Unable to inspect Pinterest URL.',
        officialMethodNote: 'Public Pinterest metadata check.',
        formats: [],
      };
    }
  },
};
