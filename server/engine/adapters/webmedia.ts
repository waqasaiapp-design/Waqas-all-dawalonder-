import * as cheerio from 'cheerio';
import type { AnalyzeResult, MediaFormatOption, PlatformAdapter } from '../types.ts';
import { safeFetch } from '../../security/urlGuard.ts';
import {
  buildAudioTranscodeOptions,
  extractTitleFromUrl,
  inferExtFromMime,
  inferMediaFromPath,
  parseHlsVariants,
  probeMediaHead,
} from '../utils.ts';

export const webmediaAdapter: PlatformAdapter = {
  info: {
    id: 'webmedia',
    name: 'Open Web Media & Archives',
    category: 'web',
    officialMethod: 'Public HTML5 <video>/<audio>, OpenGraph, JSON-LD & unencrypted HLS inspection',
    authRequirement: 'None for public open websites',
    supportedFormats: ['MP4', 'WEBM', 'MP3', 'M4A', 'WAV', 'OGG'],
    notes: 'Supports Archive.org, Wikimedia Commons, open podcasts, and public HTML5/HLS media pages.',
  },

  match(_url: URL): boolean {
    return true;
  },

  async analyze(url: URL): Promise<AnalyzeResult> {
    try {
      const head = await probeMediaHead(url.toString());
      const directMime = inferExtFromMime(head.contentType);
      if (head.ok && directMime) {
        const title = head.filename ? head.filename.replace(/\.[a-z0-9]{2,5}$/i, '') : extractTitleFromUrl(url);
        const formats: MediaFormatOption[] = [
          {
            id: 'web-direct-0',
            kind: directMime.kind,
            format: directMime.ext,
            qualityLabel: 'Original Quality',
            mimeType: head.contentType.split(';')[0] || (directMime.kind === 'video' ? 'video/mp4' : 'audio/mpeg'),
            sizeBytes: head.contentLength,
            url: head.finalUrl,
            supportsRange: head.supportsRange,
          },
          ...buildAudioTranscodeOptions(head.finalUrl, 'web'),
        ];
        return {
          ok: true,
          platform: 'direct',
          platformName: 'Direct Media Stream',
          sourceUrl: url.toString(),
          title,
          previewUrl: `/api/preview?url=${encodeURIComponent(head.finalUrl)}`,
          downloadPermitted: true,
          complianceStatus: 'permitted',
          statusMessage: `Direct ${directMime.ext} stream verified.`,
          officialMethodNote: 'Direct media HTTP response.',
          formats,
        };
      }

      if (url.pathname.toLowerCase().endsWith('.m3u8')) {
        const variants = await parseHlsVariants(url.toString());
        if (variants.length > 0) {
          const formats: MediaFormatOption[] = variants.map((v, i) => ({
            id: `web-hls-${i}`,
            kind: 'video',
            format: 'MP4',
            qualityLabel: v.label,
            resolutionHeight: v.height,
            mimeType: 'video/mp4',
            url: v.url,
            isHls: true,
            supportsRange: false,
            note: 'Remuxed to MP4 via FFmpeg',
          }));
          formats.push(...buildAudioTranscodeOptions(variants[0].url, 'web-hls', undefined, true));
          return {
            ok: true,
            platform: 'webmedia',
            platformName: url.hostname,
            sourceUrl: url.toString(),
            title: extractTitleFromUrl(url, 'HLS Stream'),
            downloadPermitted: true,
            complianceStatus: 'permitted',
            statusMessage: `Found ${variants.length} unencrypted HLS quality variant(s).`,
            officialMethodNote: 'Public unencrypted HLS stream remuxed via FFmpeg.',
            formats,
          };
        }
      }

      const { response, finalUrl } = await safeFetch(url.toString(), {
        headers: { Accept: 'text/html,application/xhtml+xml' },
        timeoutMs: 12000,
      });

      if (!response.ok) {
        await response.body?.cancel();
        return {
          ok: false,
          platform: 'webmedia',
          platformName: 'Web Media',
          sourceUrl: url.toString(),
          title: extractTitleFromUrl(url),
          downloadPermitted: false,
          complianceStatus: response.status === 401 || response.status === 403 ? 'auth_required' : 'unsupported',
          statusMessage: `Website responded with HTTP ${response.status}. Protected or login-required pages cannot be accessed.`,
          officialMethodNote: 'Public webpage media inspection.',
          formats: [],
        };
      }

      const ctype = response.headers.get('content-type') || '';
      if (!ctype.includes('html') && !ctype.includes('xml')) {
        await response.body?.cancel();
        return {
          ok: false,
          platform: 'webmedia',
          platformName: 'Web Media',
          sourceUrl: url.toString(),
          title: extractTitleFromUrl(url),
          downloadPermitted: false,
          complianceStatus: 'unsupported',
          statusMessage: `Unsupported content type (${ctype || 'unknown'}).`,
          officialMethodNote: 'Public webpage media inspection.',
          formats: [],
        };
      }

      const html = (await response.text()).slice(0, 1_800_000);
      const $ = cheerio.load(html);

      const title =
        $('meta[property="og:title"]').attr('content')?.trim() ||
        $('title').text().trim() ||
        extractTitleFromUrl(finalUrl);
      const author =
        $('meta[name="author"]').attr('content')?.trim() ||
        $('meta[property="og:site_name"]').attr('content')?.trim() ||
        finalUrl.hostname;
      const ogImage = $('meta[property="og:image"]').attr('content');
      const thumbnailUrl = ogImage
        ? `/api/preview?url=${encodeURIComponent(new URL(ogImage, finalUrl).toString())}`
        : undefined;

      const discovered = new Set<string>();
      const metaSelectors = [
        'meta[property="og:video:secure_url"]',
        'meta[property="og:video:url"]',
        'meta[property="og:video"]',
        'meta[property="og:audio:secure_url"]',
        'meta[property="og:audio"]',
        'meta[name="twitter:player:stream"]',
      ];
      for (const sel of metaSelectors) {
        const val = $(sel).attr('content');
        if (val) {
          try {
            discovered.add(new URL(val, finalUrl).toString());
          } catch {
            // ignore invalid URL
          }
        }
      }

      $('video, video source, audio, audio source').each((_, el) => {
        const src = $(el).attr('src');
        if (src && !src.startsWith('blob:') && !src.startsWith('data:')) {
          try {
            discovered.add(new URL(src, finalUrl).toString());
          } catch {
            // ignore
          }
        }
      });

      $('a[href]').each((_, el) => {
        const href = $(el).attr('href');
        if (!href) return;
        try {
          const resolved = new URL(href, finalUrl);
          if (inferMediaFromPath(resolved) || resolved.pathname.toLowerCase().endsWith('.m3u8')) {
            discovered.add(resolved.toString());
          }
        } catch {
          // ignore
        }
      });

      $('script[type="application/ld+json"]').each((_, el) => {
        try {
          const parsed = JSON.parse($(el).text());
          const list = Array.isArray(parsed) ? parsed : [parsed];
          for (const item of list) {
            if (typeof item?.contentUrl === 'string') {
              discovered.add(new URL(item.contentUrl, finalUrl).toString());
            }
          }
        } catch {
          // ignore
        }
      });

      const formats: MediaFormatOption[] = [];
      let idx = 0;

      for (const candidate of Array.from(discovered).slice(0, 12)) {
        if (candidate.toLowerCase().includes('.mpd')) continue;
        if (candidate.toLowerCase().includes('.m3u8')) {
          const variants = await parseHlsVariants(candidate);
          variants.forEach((v, vi) => {
            formats.push({
              id: `webmedia-hls-${idx}-${vi}`,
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
          idx++;
          continue;
        }

        const p = await probeMediaHead(candidate);
        if (!p.ok) continue;
        const parsedCand = new URL(p.finalUrl);
        const pathInfo = inferMediaFromPath(parsedCand);
        const mInfo = inferExtFromMime(p.contentType) ?? pathInfo;
        if (!mInfo) continue;

        formats.push({
          id: `webmedia-${idx++}`,
          kind: mInfo.kind,
          format: mInfo.ext,
          qualityLabel: idx === 1 ? 'Original' : `Stream ${idx}`,
          mimeType: p.contentType.split(';')[0] || pathInfo?.mime || (mInfo.kind === 'video' ? 'video/mp4' : 'audio/mpeg'),
          sizeBytes: p.contentLength,
          url: p.finalUrl,
          supportsRange: p.supportsRange,
        });
      }

      if (formats.length > 0) {
        const firstVideo = formats.find((f) => f.kind === 'video') || formats[0];
        if (firstVideo.kind === 'video') {
          formats.push(...buildAudioTranscodeOptions(firstVideo.url, 'webmedia', undefined, Boolean(firstVideo.isHls)));
        }
        return {
          ok: true,
          platform: 'webmedia',
          platformName: finalUrl.hostname,
          sourceUrl: url.toString(),
          title,
          author,
          thumbnailUrl,
          previewUrl: firstVideo.isHls ? undefined : `/api/preview?url=${encodeURIComponent(firstVideo.url)}`,
          downloadPermitted: true,
          complianceStatus: 'permitted',
          statusMessage: `Found ${formats.filter((f) => !f.requiresTranscode).length} public media stream(s) on ${finalUrl.hostname}.`,
          officialMethodNote: 'Public HTML5, OpenGraph, JSON-LD & HLS media discovery.',
          formats,
        };
      }

      return {
        ok: true,
        platform: 'webmedia',
        platformName: finalUrl.hostname,
        sourceUrl: url.toString(),
        title,
        author,
        thumbnailUrl,
        downloadPermitted: false,
        complianceStatus: 'unsupported',
        statusMessage:
          'No unencrypted public video or audio streams were found on this webpage. Embedded DRM players or login-gated media are not bypassed.',
        officialMethodNote: 'Public HTML5 & OpenGraph inspection.',
        formats: [],
      };
    } catch (err) {
      return {
        ok: false,
        platform: 'webmedia',
        platformName: 'Web Media',
        sourceUrl: url.toString(),
        title: extractTitleFromUrl(url),
        downloadPermitted: false,
        complianceStatus: 'unsupported',
        statusMessage: err instanceof Error ? err.message : 'Unable to analyze webpage.',
        officialMethodNote: 'Public webpage inspection.',
        formats: [],
      };
    }
  },
};
