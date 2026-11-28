export type PlatformId =
  | 'direct'
  | 'reddit'
  | 'dailymotion'
  | 'vimeo'
  | 'twitter'
  | 'pinterest'
  | 'youtube'
  | 'tiktok'
  | 'instagram'
  | 'facebook'
  | 'webmedia';

export type ComplianceStatus = 'permitted' | 'restricted' | 'auth_required' | 'unsupported';

export interface MediaFormatOption {
  id: string;
  kind: 'video' | 'audio';
  format: string;
  qualityLabel: string;
  resolutionHeight?: number;
  bitrateKbps?: number;
  mimeType: string;
  sizeBytes?: number;
  url: string;
  audioUrl?: string;
  ctxId?: string;
  isHls?: boolean;
  requiresTranscode?: boolean;
  transcodeTarget?: 'mp3' | 'm4a' | 'wav';
  transcodeBitrate?: number;
  supportsRange?: boolean;
  note?: string;
}

export interface AnalyzeResult {
  ok: boolean;
  platform: PlatformId;
  platformName: string;
  sourceUrl: string;
  title: string;
  author?: string;
  durationSeconds?: number;
  thumbnailUrl?: string;
  previewUrl?: string;
  previewEmbedUrl?: string;
  downloadPermitted: boolean;
  complianceStatus: ComplianceStatus;
  statusMessage: string;
  officialMethodNote: string;
  formats: MediaFormatOption[];
}

export interface PlatformInfo {
  id: PlatformId;
  name: string;
  category: 'direct' | 'social' | 'video' | 'web';
  officialMethod: string;
  authRequirement: string;
  supportedFormats: string[];
  notes: string;
}

export type DownloadStatus = 'queued' | 'downloading' | 'paused' | 'completed' | 'failed' | 'cancelled';

export interface DownloadTask {
  id: string;
  title: string;
  sourceUrl: string;
  mediaUrl: string;
  audioUrl?: string;
  ctxId?: string;
  isHls?: boolean;
  platform: PlatformId;
  platformName: string;
  kind: 'video' | 'audio';
  format: string;
  qualityLabel: string;
  mimeType: string;
  filename: string;
  requiresTranscode?: boolean;
  transcodeTarget?: 'mp3' | 'm4a' | 'wav';
  transcodeBitrate?: number;
  supportsRange: boolean;
  status: DownloadStatus;
  receivedBytes: number;
  totalBytes?: number;
  speedBps: number;
  etaSeconds?: number;
  error?: string;
  thumbnailUrl?: string;
  hasLocalBlob?: boolean;
  createdAt: number;
  completedAt?: number;
}

export type LanguageCode = 'en' | 'ur';
export type ThemeMode = 'dark' | 'light';
export type AppTab = 'dashboard' | 'downloads' | 'browser' | 'platforms' | 'about' | 'help' | 'privacy';
