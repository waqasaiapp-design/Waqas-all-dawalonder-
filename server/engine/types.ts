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

export interface PlatformAdapter {
  info: PlatformInfo;
  match(url: URL): boolean;
  analyze(url: URL): Promise<AnalyzeResult>;
}
