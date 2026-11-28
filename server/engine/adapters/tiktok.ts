import * as cheerio from 'cheerio';
import type { AnalyzeResult, MediaFormatOption, PlatformAdapter } from '../types.ts';
import { safeFetch } from '../../security/urlGuard.ts';
import { createStreamContext } from '../streamContext.ts';
import { buildAudioTranscodeOptions, probeMediaHead, qualityLabelFromHeight } from '../utils.ts';

const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

function extractTikTokVideoId(url: URL): string | null {
  const m = url.pathname.match(/\/(?:video|photo)\/(\d+)/);
  return m ? m[1] : null;
}

function unescapeTikTokUrl(raw: string): string {
  return raw
    .replace(/\\u002F/g, '/')
    .replace(/\\u0026/g, '&')
    .replace(/\\\//g, '/');
}

export const tiktokAdapter: PlatformAdapter = {
  info: {
    id: 'tiktok',
    name: 'TikTok',
    category: 'social',
    officialMethod: 'TikTok oEmbed & public video page SSR media discovery',
    authRequirement: 'None for public non-restricted posts; private/login-gated accounts restricted',
    supportedFormats: ['MP4', 'MP3', 'M4A', 'WAV'],
    notes: 'Retrieves public TikTok video streams and audio when exposed without login walls.',
  },

  match(url: URL): boolean {
    const h = url.hostname.toLowerCase();
    return h === 'tiktok.com' || h.endsWith('.tiktok.com');
  },

  async analyze(url: URL): Promise<AnalyzeResult> {
    let resolvedUrl = url;
    let title = 'TikTok Video';
    let author: string | undefined;
    let thumbnailUrl: string | undefined;
    let durationSeconds: number | undefined;

    try {
      const head = await safeFetch(url.toString(), {
        method: 'GET',
        headers: {
          'User-Agent': MOBILE_UA,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        timeoutMs: 12000,
      });
      resolvedUrl = head.finalUrl;
      const cookies = head.response.headers.getSetCookie ? head.response.headers.getSetCookie() : [];
      const cookieHeader = cookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
      const html = (await head.response.text()).slice(0, 1_800_000);
      const $ = cheerio.load(html);

      const ogTitle = $('meta[property="og:title"]').attr('content')?.trim();
      if (ogTitle) title = ogTitle;

      try {
        const oembed = await safeFetch(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(resolvedUrl.toString())}`,
          { timeoutMs: 8000 }
        );
        if (oembed.response.ok) {
          const meta = await oembed.response.json();
          if (meta.title) title = String(meta.title);
          if (meta.author_name) author = String(meta.author_name);
          if (meta.thumbnail_url) {
            thumbnailUrl = `/api/preview?url=${encodeURIComponent(String(meta.thumbnail_url))}`;
          }
        }
      } catch {
        // Ignore oEmbed failure
      }

      const videoId = extractTikTokVideoId(resolvedUrl);
      const embedUrl = videoId ? `https://www.tiktok.com/embed/v2/${encodeURIComponent(videoId)}` : undefined;

      if (/"privateItem":true/i.test(html)) {
        return {
          ok: true,
          platform: 'tiktok',
          platformName: 'TikTok',
          sourceUrl: url.toString(),
          title,
          author,
          thumbnailUrl,
          previewEmbedUrl: embedUrl,
          downloadPermitted: false,
          complianceStatus: 'auth_required',
          statusMessage: 'This TikTok video is marked private by the creator and cannot be downloaded.',
          officialMethodNote: 'Public TikTok SSR inspection.',
          formats: [],
        };
      }

      const candidates: Array<{ url: string; label: string; height?: number }> = [];

      // Try structured hydration JSON first
      const univText = $('#__UNIVERSAL_DATA_FOR_REHYDRATION__').text();
      if (univText) {
        try {
          const parsed = JSON.parse(univText);
          const scope = parsed?.['__DEFAULT_SCOPE__'] || {};
          const detail = scope['webapp.video-detail'] || scope['webapp.reflow.video.detail'];
          const item = detail?.itemInfo?.itemStruct;
          if (item) {
            if (item.desc && title === 'TikTok Video') title = String(item.desc).slice(0, 110);
            if (!author && item.author?.nickname) author = String(item.author.nickname);
            if (typeof item.video?.duration === 'number') durationSeconds = item.video.duration;
            if (!thumbnailUrl && item.video?.cover) {
              thumbnailUrl = `/api/preview?url=${encodeURIComponent(String(item.video.cover))}`;
            }
            if (typeof item.video?.downloadAddr === 'string') {
              candidates.push({ url: item.video.downloadAddr, label: 'Original MP4', height: item.video.height });
            }
            if (typeof item.video?.playAddr === 'string') {
              candidates.push({ url: item.video.playAddr, label: 'HD MP4', height: item.video.height });
            }
            if (Array.isArray(item.video?.bitrateInfo)) {
              for (const b of item.video.bitrateInfo) {
                const u = b?.PlayAddr?.UrlList?.[0];
                if (typeof u === 'string') {
                  candidates.push({
                    url: u,
                    label: qualityLabelFromHeight(typeof b.PlayAddr?.Height === 'number' ? b.PlayAddr.Height : undefined),
                    height: typeof b.PlayAddr?.Height === 'number' ? b.PlayAddr.Height : undefined,
                  });
                }
              }
            }
          }
        } catch {
          // Fallback to regex extraction below
        }
      }

      for (const m of html.matchAll(/"downloadAddr":"(https:[^"]+)"/g)) {
        candidates.push({ url: unescapeTikTokUrl(m[1]), label: 'Original MP4' });
      }
      for (const m of html.matchAll(/"playAddr":"(https:[^"]+)"/g)) {
        candidates.push({ url: unescapeTikTokUrl(m[1]), label: 'HD MP4' });
      }
      const musicMatches = [...html.matchAll(/"playUrl":"(https:[^"]+)"/g)].map((m) => unescapeTikTokUrl(m[1]));

      const ctxId = createStreamContext({
        referer: 'https://www.tiktok.com/',
        cookie: cookieHeader || undefined,
        userAgent: MOBILE_UA,
      });
      const streamHeaders: Record<string, string> = {
        Referer: 'https://www.tiktok.com/',
        'User-Agent': MOBILE_UA,
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      };

      const formats: MediaFormatOption[] = [];
      const seenUrls = new Set<string>();
      let idx = 0;

      for (const cand of candidates.slice(0, 5)) {
        if (!cand.url || seenUrls.has(cand.url)) continue;
        seenUrls.add(cand.url);
        const probe = await probeMediaHead(cand.url, streamHeaders);
        if (probe.ok && (probe.contentType.includes('video') || probe.contentLength)) {
          formats.push({
            id: `tiktok-mp4-${idx++}`,
            kind: 'video',
            format: 'MP4',
            qualityLabel: cand.label,
            resolutionHeight: cand.height,
            mimeType: 'video/mp4',
            sizeBytes: probe.contentLength,
            url: cand.url,
            ctxId,
            supportsRange: probe.supportsRange,
            note: probe.supportsRange ? 'Supports pause & resume' : 'Public TikTok stream',
          });
        }
      }

      if (formats.length > 0) {
        formats.push(...buildAudioTranscodeOptions(formats[0].url, 'tiktok', ctxId, false));
        if (musicMatches[0]) {
          const mHead = await probeMediaHead(musicMatches[0], streamHeaders);
          if (mHead.ok) {
            formats.push({
              id: 'tiktok-music-original',
              kind: 'audio',
              format: 'MP3',
              qualityLabel: 'Original Sound Track',
              mimeType: mHead.contentType.split(';')[0] || 'audio/mpeg',
              sizeBytes: mHead.contentLength,
              url: musicMatches[0],
              ctxId,
              supportsRange: mHead.supportsRange,
              note: 'Direct TikTok audio track',
            });
          }
        }

        return {
          ok: true,
          platform: 'tiktok',
          platformName: 'TikTok',
          sourceUrl: url.toString(),
          title,
          author,
          durationSeconds,
          thumbnailUrl,
          previewUrl: `/api/preview?url=${encodeURIComponent(formats[0].url)}&ctx=${encodeURIComponent(ctxId)}`,
          previewEmbedUrl: embedUrl,
          downloadPermitted: true,
          complianceStatus: 'permitted',
          statusMessage: 'Public TikTok video stream verified and ready to download.',
          officialMethodNote: 'Public TikTok SSR media extraction with oEmbed metadata.',
          formats,
        };
      }

      return {
        ok: true,
        platform: 'tiktok',
        platformName: 'TikTok',
        sourceUrl: url.toString(),
        title,
        author,
        durationSeconds,
        thumbnailUrl,
        previewEmbedUrl: embedUrl,
        downloadPermitted: false,
        complianceStatus: 'auth_required',
        statusMessage:
          'TikTok did not expose an unauthenticated direct stream for this link (the post may be private, creator-restricted, or protected by a TikTok verification challenge).',
        officialMethodNote: 'TikTok oEmbed & official preview loaded.',
        formats: [],
      };
    } catch (err) {
      return {
        ok: false,
        platform: 'tiktok',
        platformName: 'TikTok',
        sourceUrl: url.toString(),
        title,
        author,
        thumbnailUrl,
        downloadPermitted: false,
        complianceStatus: 'unsupported',
        statusMessage: err instanceof Error ? err.message : 'Unable to analyze TikTok link.',
        officialMethodNote: 'TikTok metadata inspection.',
        formats: [],
      };
    }
  },
};
