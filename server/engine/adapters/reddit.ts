import type { AnalyzeResult, MediaFormatOption, PlatformAdapter } from '../types.ts';
import { safeFetch } from '../../security/urlGuard.ts';
import { buildAudioTranscodeOptions, probeMediaHead, qualityLabelFromHeight } from '../utils.ts';

function isRedditHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'reddit.com' || h.endsWith('.reddit.com') || h === 'redd.it' || h === 'v.redd.it';
}

export const redditAdapter: PlatformAdapter = {
  info: {
    id: 'reddit',
    name: 'Reddit',
    category: 'social',
    officialMethod: 'Public Reddit Post JSON API (.json) for public posts',
    authRequirement: 'None for public posts; private/quarantined communities restricted',
    supportedFormats: ['MP4', 'MP3', 'M4A', 'WAV'],
    notes: 'Muxes public v.redd.it video and audio tracks cleanly via FFmpeg when separate tracks exist.',
  },

  match(url: URL): boolean {
    return isRedditHost(url.hostname);
  },

  async analyze(url: URL): Promise<AnalyzeResult> {
    try {
      let targetUrl = url;
      if (url.hostname.toLowerCase() === 'redd.it' || url.hostname.toLowerCase() === 'v.redd.it') {
        const resolved = await safeFetch(url.toString(), { method: 'HEAD', timeoutMs: 10000 });
        await resolved.response.body?.cancel();
        targetUrl = resolved.finalUrl;
      }

      const cleanPath = targetUrl.pathname.replace(/\/+$/, '');
      const jsonUrl = `https://www.reddit.com${cleanPath}.json?raw_json=1`;

      const { response } = await safeFetch(jsonUrl, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'WaqasMediaUtility/1.0 (+https://waqas-downloader.local)',
        },
        timeoutMs: 12000,
      });

      if (!response.ok) {
        return {
          ok: false,
          platform: 'reddit',
          platformName: 'Reddit',
          sourceUrl: url.toString(),
          title: 'Reddit Post',
          downloadPermitted: false,
          complianceStatus: response.status === 403 || response.status === 401 ? 'auth_required' : 'unsupported',
          statusMessage: `Reddit returned status ${response.status}. Private, quarantined, or rate-limited posts cannot be accessed without authorization.`,
          officialMethodNote: 'Public Reddit JSON metadata lookup.',
          formats: [],
        };
      }

      const data = await response.json();
      const post = Array.isArray(data) ? data[0]?.data?.children?.[0]?.data : data?.data?.children?.[0]?.data;

      if (!post) {
        return {
          ok: false,
          platform: 'reddit',
          platformName: 'Reddit',
          sourceUrl: url.toString(),
          title: 'Reddit Post',
          downloadPermitted: false,
          complianceStatus: 'unsupported',
          statusMessage: 'Could not locate a public Reddit post at this URL.',
          officialMethodNote: 'Public Reddit JSON metadata lookup.',
          formats: [],
        };
      }

      const title = String(post.title || 'Reddit Media');
      const author = post.author ? `u/${post.author}` : undefined;
      const thumb = typeof post.thumbnail === 'string' && post.thumbnail.startsWith('http')
        ? `/api/preview?url=${encodeURIComponent(post.thumbnail)}`
        : undefined;

      const media = post.secure_media?.reddit_video || post.media?.reddit_video || post.crosspost_parent_list?.[0]?.secure_media?.reddit_video;
      const previewMp4 = post.preview?.reddit_video_preview?.fallback_url;
      const videoUrl: string | undefined = media?.fallback_url || previewMp4;

      if (!videoUrl) {
        return {
          ok: false,
          platform: 'reddit',
          platformName: 'Reddit',
          sourceUrl: url.toString(),
          title,
          author,
          thumbnailUrl: thumb,
          downloadPermitted: false,
          complianceStatus: 'unsupported',
          statusMessage: 'This Reddit post does not contain a direct downloadable video stream (it may be a text post, image, or external embed).',
          officialMethodNote: 'Public Reddit JSON metadata lookup.',
          formats: [],
        };
      }

      const cleanVideoUrl = videoUrl.split('?')[0];
      const basePath = cleanVideoUrl.substring(0, cleanVideoUrl.lastIndexOf('/'));
      const audioCandidates = [
        `${basePath}/CMAF_AUDIO_128.mp4`,
        `${basePath}/DASH_AUDIO_128.mp4`,
        `${basePath}/DASH_audio.mp4`,
        `${basePath}/audio`,
      ];

      let detectedAudioUrl: string | undefined;
      for (const candidate of audioCandidates) {
        const audioHead = await probeMediaHead(candidate);
        if (audioHead.ok && audioHead.contentType.includes('audio')) {
          detectedAudioUrl = audioHead.finalUrl;
          break;
        }
      }

      const height = typeof media?.height === 'number' ? media.height : undefined;
      const durationSeconds = typeof media?.duration === 'number' ? media.duration : undefined;
      const videoHead = await probeMediaHead(cleanVideoUrl);

      const formats: MediaFormatOption[] = [
        {
          id: 'reddit-mp4-main',
          kind: 'video',
          format: 'MP4',
          qualityLabel: qualityLabelFromHeight(height),
          resolutionHeight: height,
          mimeType: 'video/mp4',
          sizeBytes: detectedAudioUrl ? undefined : videoHead.contentLength,
          url: cleanVideoUrl,
          audioUrl: detectedAudioUrl,
          supportsRange: !detectedAudioUrl && videoHead.supportsRange,
          note: detectedAudioUrl ? 'Video + audio muxed via FFmpeg' : 'Direct MP4 (video track)',
        },
      ];

      if (detectedAudioUrl) {
        formats.push(...buildAudioTranscodeOptions(detectedAudioUrl, 'reddit'));
      }

      return {
        ok: true,
        platform: 'reddit',
        platformName: 'Reddit',
        sourceUrl: url.toString(),
        title,
        author,
        durationSeconds,
        thumbnailUrl: thumb,
        previewUrl: `/api/preview?url=${encodeURIComponent(cleanVideoUrl)}`,
        downloadPermitted: true,
        complianceStatus: 'permitted',
        statusMessage: detectedAudioUrl
          ? 'Public Reddit video and audio tracks verified and ready.'
          : 'Public Reddit video verified (no separate audio track found on this post).',
        officialMethodNote: 'Public Reddit JSON metadata endpoint.',
        formats,
      };
    } catch (err) {
      return {
        ok: false,
        platform: 'reddit',
        platformName: 'Reddit',
        sourceUrl: url.toString(),
        title: 'Reddit Post',
        downloadPermitted: false,
        complianceStatus: 'unsupported',
        statusMessage: err instanceof Error ? err.message : 'Failed to inspect Reddit URL.',
        officialMethodNote: 'Public Reddit JSON metadata lookup.',
        formats: [],
      };
    }
  },
};
