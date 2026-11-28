import type { AnalyzeResult, PlatformAdapter, PlatformInfo } from './types.ts';
import { assertSafePublicUrl } from '../security/urlGuard.ts';
import { directAdapter } from './adapters/direct.ts';
import { redditAdapter } from './adapters/reddit.ts';
import { dailymotionAdapter } from './adapters/dailymotion.ts';
import { vimeoAdapter } from './adapters/vimeo.ts';
import { youtubeAdapter } from './adapters/youtube.ts';
import { twitterAdapter } from './adapters/twitter.ts';
import { tiktokAdapter } from './adapters/tiktok.ts';
import { instagramAdapter, facebookAdapter } from './adapters/meta.ts';
import { pinterestAdapter } from './adapters/pinterest.ts';
import { webmediaAdapter } from './adapters/webmedia.ts';

const ADAPTERS: PlatformAdapter[] = [
  directAdapter,
  youtubeAdapter,
  redditAdapter,
  dailymotionAdapter,
  vimeoAdapter,
  twitterAdapter,
  tiktokAdapter,
  instagramAdapter,
  facebookAdapter,
  pinterestAdapter,
  webmediaAdapter, // Fallback for general open web pages
];

export function listPlatforms(): PlatformInfo[] {
  return ADAPTERS.map((a) => a.info);
}

export async function analyzeMediaUrl(rawUrl: string): Promise<AnalyzeResult> {
  const url = await assertSafePublicUrl(rawUrl);
  const adapter = ADAPTERS.find((a) => a.match(url)) ?? webmediaAdapter;
  return adapter.analyze(url);
}
