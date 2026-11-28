import * as cheerio from 'cheerio';
import type { AnalyzeResult, MediaFormatOption, PlatformAdapter } from '../types.ts';
import { safeFetch } from '../../security/urlGuard.ts';
import { buildAudioTranscodeOptions, probeMediaHead } from '../utils.ts';

const NAV_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-Dest': 'document',
};

function unescapeJsonUrl(raw: string): string {
  return raw
    .replace(/\\u002F/gi, '/')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u0025/gi, '%')
    .replace(/\\u003D/gi, '=')
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&');
}

async function fetchMetaOembed(endpoint: string, targetUrl: string, token?: string) {
  if (!token) return null;
  try {
    const res = await safeFetch(
      `${endpoint}?url=${encodeURIComponent(targetUrl)}&access_token=${encodeURIComponent(token)}`,
      { timeoutMs: 10000 }
    );
    if (res.response.ok) return await res.response.json();
  } catch {
    return null;
  }
  return null;
}

export const instagramAdapter: PlatformAdapter = {
  info: {
    id: 'instagram',
    name: 'Instagram',
    category: 'social',
    officialMethod: 'Meta Graph oEmbed & public embed/OpenGraph video inspection',
    authRequirement: 'Public posts work when exposed; private/login-gated accounts restricted',
    supportedFormats: ['MP4', 'MP3', 'M4A', 'WAV'],
    notes: 'Extracts public Instagram Reel/Post MP4 streams when accessible without login; private accounts are never bypassed.',
  },

  match(url: URL): boolean {
    const h = url.hostname.toLowerCase();
    return h === 'instagram.com' || h.endsWith('.instagram.com') || h === 'instagr.am';
  },

  async analyze(url: URL): Promise<AnalyzeResult> {
    const token = process.env.META_ACCESS_TOKEN?.trim();
    const meta = await fetchMetaOembed('https://graph.facebook.com/v19.0/instagram_oembed', url.toString(), token);

    let title = meta?.title ? String(meta.title) : 'Instagram Media';
    const author = meta?.author_name ? String(meta.author_name) : undefined;
    let thumbnailUrl = meta?.thumbnail_url
      ? `/api/preview?url=${encodeURIComponent(String(meta.thumbnail_url))}`
      : undefined;

    const codeMatch = url.pathname.match(/\/(?:p|reel|reels|tv)\/([a-zA-Z0-9_-]+)/);
    const shortcode = codeMatch?.[1];
    const embedUrl = shortcode ? `https://www.instagram.com/p/${shortcode}/embed/captioned/` : undefined;
    const altEmbedUrl = shortcode ? `https://www.instagram.com/p/${shortcode}/embed/` : undefined;

    const candidates = new Set<string>();
    const pagesToCheck = [embedUrl, altEmbedUrl, url.toString()].filter((u): u is string => Boolean(u));

    for (const pageUrl of pagesToCheck) {
      try {
        const res = await safeFetch(pageUrl, {
          headers: NAV_HEADERS,
          timeoutMs: 12000,
        });
        if (!res.response.ok) {
          await res.response.body?.cancel();
          continue;
        }
        const html = (await res.response.text()).slice(0, 1_800_000);
        const $ = cheerio.load(html);

        const ogTitle = $('meta[property="og:title"]').attr('content')?.trim();
        if (ogTitle && title === 'Instagram Media') title = ogTitle;
        const ogImage = $('meta[property="og:image"]').attr('content');
        if (ogImage && !thumbnailUrl) thumbnailUrl = `/api/preview?url=${encodeURIComponent(ogImage)}`;

        const ogVid =
          $('meta[property="og:video:secure_url"]').attr('content') ||
          $('meta[property="og:video"]').attr('content');
        if (ogVid) candidates.add(ogVid);

        $('video source, video').each((_, el) => {
          const src = $(el).attr('src');
          if (src && src.startsWith('http')) candidates.add(src);
        });

        for (const m of html.matchAll(/"video_url":"(https?:[^"]+)"/g)) {
          candidates.add(unescapeJsonUrl(m[1]));
        }
        for (const m of html.matchAll(/"contentUrl":"(https?:[^"]+\.mp4[^"]*)"/g)) {
          candidates.add(unescapeJsonUrl(m[1]));
        }
      } catch {
        // Ignore single page check errors
      }
    }

    const formats: MediaFormatOption[] = [];
    let idx = 0;
    for (const cand of candidates) {
      const head = await probeMediaHead(cand);
      if (head.ok && (head.contentType.startsWith('video/') || cand.includes('.mp4'))) {
        formats.push({
          id: `ig-mp4-${idx++}`,
          kind: 'video',
          format: 'MP4',
          qualityLabel: idx === 1 ? 'Original MP4' : `MP4 Stream ${idx}`,
          mimeType: 'video/mp4',
          sizeBytes: head.contentLength,
          url: head.finalUrl,
          supportsRange: head.supportsRange,
        });
      }
    }

    if (formats.length > 0) {
      formats.push(...buildAudioTranscodeOptions(formats[0].url, 'ig'));
      return {
        ok: true,
        platform: 'instagram',
        platformName: 'Instagram',
        sourceUrl: url.toString(),
        title,
        author,
        thumbnailUrl,
        previewUrl: `/api/preview?url=${encodeURIComponent(formats[0].url)}`,
        previewEmbedUrl: embedUrl,
        downloadPermitted: true,
        complianceStatus: 'permitted',
        statusMessage: 'Public Instagram video stream verified and ready.',
        officialMethodNote: 'Public Instagram OpenGraph/Embed metadata inspection.',
        formats,
      };
    }

    return {
      ok: true,
      platform: 'instagram',
      platformName: 'Instagram',
      sourceUrl: url.toString(),
      title,
      author,
      thumbnailUrl,
      previewEmbedUrl: embedUrl,
      downloadPermitted: false,
      complianceStatus: 'auth_required',
      statusMessage:
        'Instagram did not expose a public video stream for this URL (it may be a private account, image post, or login-gated content).',
      officialMethodNote: 'Meta Graph API & public embed compliance enforced.',
      formats: [],
    };
  },
};

export const facebookAdapter: PlatformAdapter = {
  info: {
    id: 'facebook',
    name: 'Facebook',
    category: 'social',
    officialMethod: 'Meta Graph oEmbed & Facebook public video embed/OpenGraph metadata',
    authRequirement: 'Public videos work when exposed; private/friends-only posts restricted',
    supportedFormats: ['MP4', 'MP3', 'M4A', 'WAV'],
    notes: 'Extracts HD/SD MP4 streams from public Facebook videos and reels; private posts are never bypassed.',
  },

  match(url: URL): boolean {
    const h = url.hostname.toLowerCase();
    return h === 'facebook.com' || h.endsWith('.facebook.com') || h === 'fb.watch';
  },

  async analyze(url: URL): Promise<AnalyzeResult> {
    const token = process.env.META_ACCESS_TOKEN?.trim();
    const meta = await fetchMetaOembed('https://graph.facebook.com/v19.0/oembed_video', url.toString(), token);

    let title = meta?.title ? String(meta.title) : 'Facebook Video';
    const author = meta?.author_name ? String(meta.author_name) : undefined;
    let thumbnailUrl: string | undefined;
    let resolvedUrl = url.toString();

    const candidates: Array<{ url: string; label: string; height?: number }> = [];

    const inspectHtml = (html: string) => {
      const $ = cheerio.load(html);
      const ogTitle = $('meta[property="og:title"]').attr('content')?.trim() || $('title').text().trim();
      if (ogTitle && ogTitle !== 'Facebook' && title === 'Facebook Video') title = ogTitle;
      const ogImage = $('meta[property="og:image"]').attr('content');
      if (ogImage && !thumbnailUrl) thumbnailUrl = `/api/preview?url=${encodeURIComponent(ogImage)}`;

      const ogVid =
        $('meta[property="og:video:secure_url"]').attr('content') ||
        $('meta[property="og:video"]').attr('content');
      if (ogVid) candidates.push({ url: ogVid, label: 'Original MP4' });

      const hdRegexes = [
        /"hd_src_no_ratelimit":"(https?:[^"]+)"/g,
        /"hd_src":"(https?:[^"]+)"/g,
        /"browser_native_hd_url":"(https?:[^"]+)"/g,
        /"playable_url_quality_hd":"(https?:[^"]+)"/g,
      ];
      for (const re of hdRegexes) {
        for (const m of html.matchAll(re)) {
          candidates.push({ url: unescapeJsonUrl(m[1]), label: 'HD (720p+)', height: 720 });
        }
      }

      const sdRegexes = [
        /"sd_src_no_ratelimit":"(https?:[^"]+)"/g,
        /"sd_src":"(https?:[^"]+)"/g,
        /"browser_native_sd_url":"(https?:[^"]+)"/g,
        /"playable_url":"(https?:[^"]+)"/g,
      ];
      for (const re of sdRegexes) {
        for (const m of html.matchAll(re)) {
          candidates.push({ url: unescapeJsonUrl(m[1]), label: 'SD (360p)', height: 360 });
        }
      }
    };

    try {
      const res = await safeFetch(url.toString(), {
        headers: NAV_HEADERS,
        timeoutMs: 12000,
      });
      resolvedUrl = res.finalUrl.toString();
      if (res.response.ok) {
        const html = (await res.response.text()).slice(0, 1_800_000);
        inspectHtml(html);
      } else {
        await res.response.body?.cancel();
      }
    } catch {
      // Try embed plugin below
    }

    const pluginUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(resolvedUrl)}`;
    if (candidates.length === 0) {
      try {
        const pRes = await safeFetch(pluginUrl, {
          headers: NAV_HEADERS,
          timeoutMs: 12000,
        });
        if (pRes.response.ok) {
          const pHtml = (await pRes.response.text()).slice(0, 1_500_000);
          inspectHtml(pHtml);
        } else {
          await pRes.response.body?.cancel();
        }
      } catch {
        // Handled below
      }
    }

    const formats: MediaFormatOption[] = [];
    const seen = new Set<string>();
    let idx = 0;

    for (const cand of candidates) {
      if (!cand.url || seen.has(cand.url)) continue;
      seen.add(cand.url);
      const head = await probeMediaHead(cand.url);
      if (head.ok && (head.contentType.startsWith('video/') || cand.url.includes('.mp4'))) {
        formats.push({
          id: `fb-mp4-${idx++}`,
          kind: 'video',
          format: 'MP4',
          qualityLabel: cand.label,
          resolutionHeight: cand.height,
          mimeType: 'video/mp4',
          sizeBytes: head.contentLength,
          url: head.finalUrl,
          supportsRange: head.supportsRange,
        });
      }
    }

    if (formats.length > 0) {
      formats.sort((a, b) => (b.resolutionHeight || 0) - (a.resolutionHeight || 0));
      formats.push(...buildAudioTranscodeOptions(formats[0].url, 'fb'));
      return {
        ok: true,
        platform: 'facebook',
        platformName: 'Facebook',
        sourceUrl: url.toString(),
        title,
        author,
        thumbnailUrl,
        previewUrl: `/api/preview?url=${encodeURIComponent(formats[0].url)}`,
        previewEmbedUrl: `${pluginUrl}&show_text=0`,
        downloadPermitted: true,
        complianceStatus: 'permitted',
        statusMessage: 'Public Facebook video streams verified and ready.',
        officialMethodNote: 'Public Facebook video embed & metadata extraction.',
        formats,
      };
    }

    return {
      ok: true,
      platform: 'facebook',
      platformName: 'Facebook',
      sourceUrl: url.toString(),
      title,
      author,
      thumbnailUrl,
      previewEmbedUrl: `${pluginUrl}&show_text=0`,
      downloadPermitted: false,
      complianceStatus: 'auth_required',
      statusMessage:
        'Facebook requires login or Meta Graph API authorization (META_ACCESS_TOKEN) for this video. Private, friends-only, or login-gated posts are not bypassed.',
      officialMethodNote: 'Meta Graph API compliance enforced.',
      formats: [],
    };
  },
};
