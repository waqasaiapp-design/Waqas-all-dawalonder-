import type { AnalyzeResult, MediaFormatOption, PlatformAdapter } from '../types.ts';
import {
  buildAudioTranscodeOptions,
  extractTitleFromUrl,
  inferExtFromMime,
  inferMediaFromPath,
  probeMediaHead,
} from '../utils.ts';

export const directAdapter: PlatformAdapter = {
  info: {
    id: 'direct',
    name: 'Direct Media URLs',
    category: 'direct',
    officialMethod: 'Standard HTTP/HTTPS streaming with Range (Pause/Resume) & FFmpeg audio extraction',
    authRequirement: 'None for public URLs',
    supportedFormats: ['MP4', 'WEBM', 'MOV', 'MP3', 'M4A', 'WAV', 'OGG', 'FLAC'],
    notes: 'Supports any publicly accessible direct video or audio file URL.',
  },

  match(url: URL): boolean {
    return inferMediaFromPath(url) !== null;
  },

  async analyze(url: URL): Promise<AnalyzeResult> {
    const pathInfo = inferMediaFromPath(url);
    const probe = await probeMediaHead(url.toString());

    if (!probe.ok) {
      return {
        ok: false,
        platform: 'direct',
        platformName: 'Direct Media URL',
        sourceUrl: url.toString(),
        title: extractTitleFromUrl(url),
        downloadPermitted: false,
        complianceStatus: 'unsupported',
        statusMessage: 'Unable to access this direct media URL. The server may require authentication, block automated access, or the file may no longer exist.',
        officialMethodNote: 'Direct HTTP/HTTPS HEAD probe failed.',
        formats: [],
      };
    }

    const mimeInfo = inferExtFromMime(probe.contentType) ?? pathInfo;
    if (!mimeInfo) {
      return {
        ok: false,
        platform: 'direct',
        platformName: 'Direct Media URL',
        sourceUrl: url.toString(),
        title: probe.filename || extractTitleFromUrl(url),
        downloadPermitted: false,
        complianceStatus: 'unsupported',
        statusMessage: `The URL responded with "${probe.contentType || 'unknown'}" rather than a supported video or audio media stream.`,
        officialMethodNote: 'Direct HTTP/HTTPS stream verification.',
        formats: [],
      };
    }

    const title = probe.filename ? probe.filename.replace(/\.[a-z0-9]{2,5}$/i, '') : extractTitleFromUrl(url);
    const formats: MediaFormatOption[] = [
      {
        id: `direct-original-${mimeInfo.ext.toLowerCase()}`,
        kind: mimeInfo.kind,
        format: mimeInfo.ext,
        qualityLabel: 'Original Quality',
        mimeType: probe.contentType.split(';')[0] || (mimeInfo.kind === 'video' ? 'video/mp4' : 'audio/mpeg'),
        sizeBytes: probe.contentLength,
        url: probe.finalUrl,
        supportsRange: probe.supportsRange,
        note: probe.supportsRange ? 'Supports pause & resume' : 'Direct stream',
      },
      ...buildAudioTranscodeOptions(probe.finalUrl, 'direct'),
    ];

    return {
      ok: true,
      platform: 'direct',
      platformName: 'Direct Media URL',
      sourceUrl: url.toString(),
      title,
      previewUrl: `/api/preview?url=${encodeURIComponent(probe.finalUrl)}`,
      downloadPermitted: true,
      complianceStatus: 'permitted',
      statusMessage: `Direct ${mimeInfo.ext} ${mimeInfo.kind} stream verified and ready for download.`,
      officialMethodNote: 'Standard HTTP/HTTPS media stream with optional FFmpeg audio extraction.',
      formats,
    };
  },
};
