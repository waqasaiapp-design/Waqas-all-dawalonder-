import type { AnalyzeResult, MediaFormatOption, PlatformAdapter } from '../types.ts';
import { safeFetch } from '../../security/urlGuard.ts';
import { buildAudioTranscodeOptions, probeMediaHead, qualityLabelFromHeight } from '../utils.ts';

function extractTweetId(url: URL): string | null {
  const m = url.pathname.match(/\/status\/(\d+)/);
  return m ? m[1] : null;
}

export const twitterAdapter: PlatformAdapter = {
  info: {
    id: 'twitter',
    name: 'X / Twitter',
    category: 'social',
    officialMethod: 'Public X oEmbed & public tweet syndication metadata',
    authRequirement: 'None for public posts; protected/NSFW/login-gated tweets restricted',
    supportedFormats: ['MP4', 'MP3', 'M4A', 'WAV'],
    notes: 'Extracts public MP4 variants when exposed by X syndication; respects protected accounts.',
  },

  match(url: URL): boolean {
    const h = url.hostname.toLowerCase();
    return h === 'x.com' || h.endsWith('.x.com') || h === 'twitter.com' || h.endsWith('.twitter.com');
  },

  async analyze(url: URL): Promise<AnalyzeResult> {
    const tweetId = extractTweetId(url);
    if (!tweetId) {
      return {
        ok: false,
        platform: 'twitter',
        platformName: 'X / Twitter',
        sourceUrl: url.toString(),
        title: 'X / Twitter Post',
        downloadPermitted: false,
        complianceStatus: 'unsupported',
        statusMessage: 'Please provide a direct post URL containing /status/<id>.',
        officialMethodNote: 'X / Twitter status URL parser.',
        formats: [],
      };
    }

    let title = `X Post (${tweetId})`;
    let author: string | undefined;
    let thumbnailUrl: string | undefined;

    try {
      const oembed = await safeFetch(`https://publish.twitter.com/oembed?url=${encodeURIComponent(url.toString())}`, {
        timeoutMs: 10000,
      });
      if (oembed.response.ok) {
        const meta = await oembed.response.json();
        if (meta.author_name) {
          author = String(meta.author_name);
          title = `${author} on X`;
        }
      }
    } catch {
      // Continue to syndication check
    }

    try {
      const syn = await safeFetch(
        `https://cdn.syndication.tweetresult.com/tweet-result?id=${encodeURIComponent(tweetId)}&token=x`,
        { timeoutMs: 10000 }
      );
      if (syn.response.ok) {
        const data = await syn.response.json();
        if (data.text) title = String(data.text).slice(0, 90);
        if (data.user?.name) author = `${data.user.name} (@${data.user.screen_name || ''})`;

        const mediaDetails = Array.isArray(data.mediaDetails) ? data.mediaDetails : [];
        const videoMedia = mediaDetails.find((m: Record<string, unknown>) => m.type === 'video' || m.type === 'animated_gif');
        if (videoMedia?.media_url_https) {
          thumbnailUrl = `/api/preview?url=${encodeURIComponent(String(videoMedia.media_url_https))}`;
        }

        const variants = Array.isArray(videoMedia?.video_info?.variants) ? videoMedia.video_info.variants : [];
        const mp4Variants = variants.filter(
          (v: Record<string, unknown>) => v.content_type === 'video/mp4' && typeof v.url === 'string'
        );

        const formats: MediaFormatOption[] = [];
        for (let i = 0; i < mp4Variants.length; i++) {
          const v = mp4Variants[i] as { url: string; bitrate?: number };
          const resMatch = v.url.match(/\/(\d+)x(\d+)\//);
          const height = resMatch ? Number(resMatch[2]) : undefined;
          const head = await probeMediaHead(v.url);
          if (head.ok) {
            formats.push({
              id: `x-mp4-${i}`,
              kind: 'video',
              format: 'MP4',
              qualityLabel: qualityLabelFromHeight(height),
              resolutionHeight: height,
              bitrateKbps: typeof v.bitrate === 'number' ? Math.round(v.bitrate / 1000) : undefined,
              mimeType: 'video/mp4',
              sizeBytes: head.contentLength,
              url: head.finalUrl,
              supportsRange: head.supportsRange,
            });
          }
        }

        if (formats.length > 0) {
          formats.sort((a, b) => (b.resolutionHeight || 0) - (a.resolutionHeight || 0));
          formats.push(...buildAudioTranscodeOptions(formats[0].url, 'x'));
          return {
            ok: true,
            platform: 'twitter',
            platformName: 'X / Twitter',
            sourceUrl: url.toString(),
            title,
            author,
            thumbnailUrl,
            previewUrl: `/api/preview?url=${encodeURIComponent(formats[0].url)}`,
            downloadPermitted: true,
            complianceStatus: 'permitted',
            statusMessage: 'Public X / Twitter video variants verified.',
            officialMethodNote: 'Public X syndication metadata.',
            formats,
          };
        }
      }
    } catch {
      // Handled below
    }

    return {
      ok: true,
      platform: 'twitter',
      platformName: 'X / Twitter',
      sourceUrl: url.toString(),
      title,
      author,
      thumbnailUrl,
      downloadPermitted: false,
      complianceStatus: 'restricted',
      statusMessage:
        'No public downloadable video stream was returned for this X post. The post may contain only images/text, be age-restricted/protected, or require authenticated X API access.',
      officialMethodNote: 'Public X oEmbed & syndication lookup.',
      formats: [],
    };
  },
};
