import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  Film,
  HardDrive,
  Info,
  Loader2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { AnalyzeResult, DownloadTask, MediaFormatOption } from '../types/media';
import { formatBytes, formatDuration, formatEta, formatSpeed } from '../utils/formatters';

interface DashboardViewProps {
  t: Record<string, string>;
  prefillUrl?: string;
  onClearPrefill?: () => void;
  tasks: DownloadTask[];
  storage: {
    savedBlobBytes: number;
    browserUsageBytes?: number;
    browserQuotaBytes?: number;
  };
  onEnqueueDownload: (analysis: AnalyzeResult, formatOpt: MediaFormatOption) => string;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onSaveFile: (task: DownloadTask) => void;
  onPlayTask: (task: DownloadTask) => void;
  onOpenDownloadsTab: () => void;
}

function extractUrlFromText(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  return match ? match[0] : trimmed;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  t,
  prefillUrl,
  onClearPrefill,
  tasks,
  storage,
  onEnqueueDownload,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onSaveFile,
  onPlayTask,
  onOpenDownloadsTab,
}) => {
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [urlInput, setUrlInput] = useState('');
  const [batchInput, setBatchInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [results, setResults] = useState<AnalyzeResult[]>([]);
  const [selectedMediaKind, setSelectedMediaKind] = useState<'video' | 'audio'>('video');
  const [selectedFormatIds, setSelectedFormatIds] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeCardTaskId, setActiveCardTaskId] = useState<string | null>(null);

  const analyzeSingleUrl = async (rawTarget: string) => {
    const clean = extractUrlFromText(rawTarget);
    if (!clean) {
      setErrorMsg('Please enter or paste a media URL first.');
      return;
    }
    setErrorMsg(null);
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: clean }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to analyze URL.');
      }
      const arr = [data.result as AnalyzeResult];
      setResults(arr);
      initializeSelections(arr);
    } catch (err) {
      setResults([]);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to analyze URL.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  useEffect(() => {
    if (prefillUrl) {
      setMode('single');
      setUrlInput(prefillUrl);
      onClearPrefill?.();
      analyzeSingleUrl(prefillUrl);
    }
  }, [prefillUrl, onClearPrefill]);

  const initializeSelections = (items: AnalyzeResult[]) => {
    const map: Record<string, string> = {};
    for (const item of items) {
      const firstVideo = item.formats.find((f) => f.kind === 'video') || item.formats[0];
      if (firstVideo) map[item.sourceUrl] = firstVideo.id;
    }
    setSelectedFormatIds(map);
    if (items[0]) {
      const hasVideo = items[0].formats.some((f) => f.kind === 'video');
      setSelectedMediaKind(hasVideo ? 'video' : 'audio');
    }
  };

  const handlePaste = async () => {
    setErrorMsg(null);
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setErrorMsg('Clipboard is empty.');
        return;
      }
      if (mode === 'single') {
        const clean = extractUrlFromText(text);
        setUrlInput(clean);
      } else {
        setBatchInput((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
      }
    } catch {
      setErrorMsg('Clipboard permission was denied by the browser. Please paste manually with Ctrl+V / Cmd+V.');
    }
  };

  const handleAnalyze = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);

    if (mode === 'single') {
      await analyzeSingleUrl(urlInput);
    } else {
      const lines = batchInput
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 15);
      if (lines.length === 0) {
        setErrorMsg('Please enter at least one URL in Batch mode.');
        return;
      }
      setIsAnalyzing(true);
      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls: lines }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Batch analysis failed.');
        }
        const arr = data.results as AnalyzeResult[];
        setResults(arr);
        initializeSelections(arr);
      } catch (err) {
        setResults([]);
        setErrorMsg(err instanceof Error ? err.message : 'Unable to analyze batch URLs.');
      } finally {
        setIsAnalyzing(false);
      }
    }
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      setErrorMsg('Unable to copy to clipboard.');
    }
  };

  const handleDownloadSingle = (item: AnalyzeResult) => {
    const selectedId = selectedFormatIds[item.sourceUrl];
    const fmt = item.formats.find((f) => f.id === selectedId) || item.formats[0];
    if (!fmt) return;
    const taskId = onEnqueueDownload(item, fmt);
    setActiveCardTaskId(taskId);
  };

  const handleDownloadAllBatch = () => {
    for (const item of results) {
      if (!item.downloadPermitted || item.formats.length === 0) continue;
      const selectedId = selectedFormatIds[item.sourceUrl];
      const fmt = item.formats.find((f) => f.id === selectedId) || item.formats[0];
      if (fmt) onEnqueueDownload(item, fmt);
    }
    onOpenDownloadsTab();
  };

  const activeCardTask = activeCardTaskId ? tasks.find((x) => x.id === activeCardTaskId) : undefined;

  const activeTasks = tasks.filter((x) => x.status === 'downloading' || x.status === 'queued');
  const completedCount = tasks.filter((x) => x.status === 'completed').length;
  const pausedFailedCount = tasks.filter((x) => x.status === 'paused' || x.status === 'failed').length;

  const primaryResult = results.length === 1 ? results[0] : null;
  const permittedBatchCount = results.filter((r) => r.downloadPermitted && r.formats.length > 0).length;

  return (
    <div className="space-y-6">
      {/* Main Hero Input Surface */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white text-balance">
              {t.brandName}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.tagline} · {t.guestModeNote}
            </p>
          </div>

          {/* Interactive Single / Batch segmented control */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#242B32] bg-slate-100 dark:bg-[#0B0E11] p-1 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setMode('single')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[36px] ${
                mode === 'single'
                  ? 'bg-white dark:bg-[#1A2026] text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.singleUrlMode}
            </button>
            <button
              type="button"
              onClick={() => setMode('batch')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[36px] ${
                mode === 'batch'
                  ? 'bg-white dark:bg-[#1A2026] text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.batchUrlMode}
            </button>
          </div>
        </div>

        <form onSubmit={handleAnalyze} className="mt-5 space-y-3">
          {mode === 'single' ? (
            <div className="flex flex-col lg:flex-row gap-3">
              <div className="relative flex-1">
                <input
                  type="text"
                  inputMode="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder={t.urlPlaceholder}
                  className="w-full rounded-xl border border-slate-300 dark:border-[#262E35] bg-slate-50 dark:bg-[#0B0E11] px-4 py-3.5 pr-10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 min-h-[48px]"
                />
                {urlInput && (
                  <button
                    type="button"
                    onClick={() => setUrlInput('')}
                    aria-label={t.clearInput}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handlePaste}
                  className="inline-flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A333B] bg-white dark:bg-[#161B20] px-4 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1D232A] transition-colors whitespace-nowrap min-h-[48px]"
                >
                  <ClipboardPaste className="h-4 w-4 text-amber-600 dark:text-[#D4AF37]" />
                  <span>{t.pasteLink}</span>
                </button>

                <button
                  type="submit"
                  disabled={isAnalyzing}
                  className="inline-flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 transition-colors whitespace-nowrap min-h-[48px]"
                >
                  {isAnalyzing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  <span>{isAnalyzing ? t.analyzing : t.analyzeLink}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={4}
                value={batchInput}
                onChange={(e) => setBatchInput(e.target.value)}
                placeholder={t.batchPlaceholder}
                className="w-full rounded-xl border border-slate-300 dark:border-[#262E35] bg-slate-50 dark:bg-[#0B0E11] px-4 py-3 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePaste}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A333B] bg-white dark:bg-[#161B20] px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1D232A] transition-colors min-h-[44px]"
                  >
                    <ClipboardPaste className="h-4 w-4 text-amber-600 dark:text-[#D4AF37]" />
                    <span>{t.pasteLink}</span>
                  </button>
                  {batchInput && (
                    <button
                      type="button"
                      onClick={() => setBatchInput('')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#242B32] px-3.5 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white min-h-[44px]"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>{t.clearInput}</span>
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isAnalyzing}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 transition-colors min-h-[44px]"
                >
                  {isAnalyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  <span>{isAnalyzing ? t.analyzing : t.analyzeLink}</span>
                </button>
              </div>
            </div>
          )}
        </form>

        {errorMsg && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm text-rose-700 dark:text-rose-300">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Single Analysis Result Panel */}
      {primaryResult && (
        <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-5 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left: Preview & Media Info */}
            <div className="lg:col-span-5 flex flex-col justify-between space-y-4">
              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-[#222930] bg-black aspect-video flex items-center justify-center relative">
                {primaryResult.previewUrl ? (
                  primaryResult.formats[0]?.kind === 'audio' ? (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-[#0D1013] p-6 gap-4">
                      <Music className="h-10 w-10 text-emerald-400" />
                      <audio src={primaryResult.previewUrl} controls className="w-full" />
                    </div>
                  ) : (
                    <video
                      src={primaryResult.previewUrl}
                      poster={primaryResult.thumbnailUrl}
                      controls
                      preload="metadata"
                      className="h-full w-full object-contain bg-black"
                    />
                  )
                ) : primaryResult.previewEmbedUrl ? (
                  <iframe
                    src={primaryResult.previewEmbedUrl}
                    title={primaryResult.title}
                    className="h-full w-full border-0"
                    allow="autoplay; encrypted-media; picture-in-picture"
                    allowFullScreen
                  />
                ) : primaryResult.thumbnailUrl ? (
                  <img
                    src={primaryResult.thumbnailUrl}
                    alt={primaryResult.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-500 gap-2 p-6 text-center">
                    <Film className="h-9 w-9 text-amber-500/80" />
                    <span className="text-xs">{primaryResult.platformName}</span>
                  </div>
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {primaryResult.platformName}
                  </span>
                  {primaryResult.author && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{primaryResult.author}</span>
                    </>
                  )}
                  {primaryResult.durationSeconds ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{formatDuration(primaryResult.durationSeconds)}</span>
                    </>
                  ) : null}
                </div>

                <h2 className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white leading-snug">
                  {primaryResult.title}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {primaryResult.officialMethodNote}
                </p>
              </div>
            </div>

            {/* Right: Format & Quality Selector */}
            <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
              {primaryResult.downloadPermitted && primaryResult.formats.length > 0 ? (
                <>
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {t.selectQuality}
                      </span>

                      <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#242B32] bg-slate-100 dark:bg-[#0B0E11] p-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMediaKind('video');
                            const first = primaryResult.formats.find((f) => f.kind === 'video');
                            if (first) {
                              setSelectedFormatIds((p) => ({ ...p, [primaryResult.sourceUrl]: first.id }));
                            }
                          }}
                          disabled={!primaryResult.formats.some((f) => f.kind === 'video')}
                          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 whitespace-nowrap ${
                            selectedMediaKind === 'video'
                              ? 'bg-white dark:bg-[#1A2026] text-emerald-700 dark:text-emerald-400 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <Film className="h-3.5 w-3.5" />
                          <span>{t.videoTab}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMediaKind('audio');
                            const first = primaryResult.formats.find((f) => f.kind === 'audio');
                            if (first) {
                              setSelectedFormatIds((p) => ({ ...p, [primaryResult.sourceUrl]: first.id }));
                            }
                          }}
                          disabled={!primaryResult.formats.some((f) => f.kind === 'audio')}
                          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 whitespace-nowrap ${
                            selectedMediaKind === 'audio'
                              ? 'bg-white dark:bg-[#1A2026] text-amber-700 dark:text-[#D4AF37] shadow-sm'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <Music className="h-3.5 w-3.5" />
                          <span>{t.audioTab}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[260px] overflow-y-auto pr-1">
                      {primaryResult.formats
                        .filter((f) => f.kind === selectedMediaKind)
                        .map((fmt) => {
                          const isSelected = selectedFormatIds[primaryResult.sourceUrl] === fmt.id;
                          return (
                            <button
                              key={fmt.id}
                              type="button"
                              onClick={() =>
                                setSelectedFormatIds((prev) => ({
                                  ...prev,
                                  [primaryResult.sourceUrl]: fmt.id,
                                }))
                              }
                              className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors min-h-[56px] ${
                                isSelected
                                  ? 'border-emerald-500 bg-emerald-500/10 dark:bg-emerald-500/10'
                                  : 'border-slate-200 dark:border-[#222930] bg-slate-50/60 dark:bg-[#0D1013] hover:border-slate-300 dark:hover:border-[#323B44]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                                    {fmt.format}
                                  </span>
                                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                    {fmt.qualityLabel}
                                  </span>
                                </div>
                                <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                                  {fmt.note || fmt.mimeType}
                                </div>
                              </div>
                              <span className="font-mono text-xs text-slate-600 dark:text-slate-300 shrink-0">
                                {fmt.sizeBytes ? formatBytes(fmt.sizeBytes) : 'Stream'}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-[#1E2429]">
                    <button
                      type="button"
                      onClick={() => handleDownloadSingle(primaryResult)}
                      className="inline-flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors min-h-[46px]"
                    >
                      <Download className="h-4 w-4" />
                      <span>{t.downloadNow}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const fmt =
                          primaryResult.formats.find((f) => f.id === selectedFormatIds[primaryResult.sourceUrl]) ||
                          primaryResult.formats[0];
                        if (fmt) handleCopy(fmt.url, 'primary-fmt');
                      }}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A333B] px-4 py-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#171C21] transition-colors min-h-[46px]"
                    >
                      {copiedId === 'primary-fmt' ? (
                        <Check className="h-4 w-4 text-emerald-500" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                      <span>{copiedId === 'primary-fmt' ? t.copied : t.copyLink}</span>
                    </button>
                  </div>

                  {activeCardTask && (
                    <div className="rounded-xl border border-slate-200 dark:border-[#242B32] bg-slate-50 dark:bg-[#0D1013] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">
                            {activeCardTask.format} · {activeCardTask.qualityLabel} ·{' '}
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {activeCardTask.status.toUpperCase()}
                            </span>
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatBytes(activeCardTask.receivedBytes)}
                            {activeCardTask.totalBytes ? ` / ${formatBytes(activeCardTask.totalBytes)}` : ''}
                            {activeCardTask.status === 'downloading' && ` · ${formatSpeed(activeCardTask.speedBps)}`}
                            {activeCardTask.status === 'downloading' &&
                              activeCardTask.etaSeconds !== undefined &&
                              ` · ETA ${formatEta(activeCardTask.etaSeconds)}`}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {activeCardTask.status === 'downloading' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onPause(activeCardTask.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A333B] px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[36px]"
                              >
                                <Pause className="h-3.5 w-3.5" />
                                <span>{t.pause}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onCancel(activeCardTask.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1.5 text-xs font-semibold text-rose-500 min-h-[36px]"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>{t.cancel}</span>
                              </button>
                            </>
                          )}
                          {activeCardTask.status === 'paused' && (
                            <button
                              type="button"
                              onClick={() => onResume(activeCardTask.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white min-h-[36px]"
                            >
                              <Play className="h-3.5 w-3.5" />
                              <span>{t.resume}</span>
                            </button>
                          )}
                          {activeCardTask.status === 'failed' && (
                            <button
                              type="button"
                              onClick={() => onRetry(activeCardTask.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white min-h-[36px]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>{t.retry}</span>
                            </button>
                          )}
                          {activeCardTask.status === 'completed' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onPlayTask(activeCardTask)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white min-h-[36px]"
                              >
                                <Play className="h-3.5 w-3.5" />
                                <span>{t.playPreview}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onSaveFile(activeCardTask)}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-[#D4AF37] min-h-[36px]"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>{t.saveFile}</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {activeCardTask.error && (
                        <p className="text-xs text-rose-500">{activeCardTask.error}</p>
                      )}

                      {(activeCardTask.status === 'downloading' || activeCardTask.status === 'paused') && (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1C2228]">
                          {activeCardTask.totalBytes && activeCardTask.totalBytes > 0 ? (
                            <div
                              className="h-full bg-emerald-500 transition-all duration-150"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.round((activeCardTask.receivedBytes / activeCardTask.totalBytes) * 100)
                                )}%`,
                              }}
                            />
                          ) : (
                            <div className="h-full w-1/3 bg-emerald-500/80 animate-pulse" />
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-col justify-center rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 h-full">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {t.restrictedTitle}
                      </h3>
                      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {primaryResult.statusMessage}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleCopy(primaryResult.sourceUrl, 'source-copy')}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-[#2A333B] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A2026] min-h-[40px]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>{copiedId === 'source-copy' ? t.copied : t.copyLink}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Batch Analysis Results */}
      {results.length > 1 && (
        <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Batch Analysis ({results.length} URLs)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {permittedBatchCount} permitted for download · {results.length - permittedBatchCount} restricted or unsupported
              </p>
            </div>
            {permittedBatchCount > 0 && (
              <button
                type="button"
                onClick={handleDownloadAllBatch}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors min-h-[40px]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t.downloadAll}</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-[#1E2429]">
            {results.map((item) => (
              <div key={item.sourceUrl} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">{item.platformName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate font-mono">{item.sourceUrl}</span>
                  </div>
                  <p className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </p>
                  {!item.downloadPermitted && (
                    <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">{item.statusMessage}</p>
                  )}
                </div>

                {item.downloadPermitted && item.formats.length > 0 && (
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={selectedFormatIds[item.sourceUrl] || item.formats[0].id}
                      onChange={(e) =>
                        setSelectedFormatIds((p) => ({ ...p, [item.sourceUrl]: e.target.value }))
                      }
                      className="rounded-lg border border-slate-300 dark:border-[#262E35] bg-slate-50 dark:bg-[#0B0E11] px-2.5 py-2 text-xs text-slate-900 dark:text-white min-h-[40px]"
                    >
                      {item.formats.map((fmt) => (
                        <option key={fmt.id} value={fmt.id}>
                          {fmt.format} · {fmt.qualityLabel}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleDownloadSingle(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 min-h-[40px]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4-Column KPI & Storage Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.activeDownloads}</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {activeTasks.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.completedDownloads}</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {completedCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.pausedFailed}</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-amber-600 dark:text-[#D4AF37] tabular-nums">
            {pausedFailedCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{t.storageUsed}</span>
            <HardDrive className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatBytes(storage.savedBlobBytes)}
          </div>
          {storage.browserQuotaBytes ? (
            <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
              Quota {formatBytes(storage.browserQuotaBytes)}
            </div>
          ) : null}
        </div>
      </section>

      {/* Live Active Transfers Preview */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {t.activeDownloads}
          </h2>
          <button
            type="button"
            onClick={onOpenDownloadsTab}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
          >
            Open Download Manager
          </button>
        </div>

        {tasks.filter((x) => x.status !== 'completed' && x.status !== 'cancelled').length === 0 ? (
          <div className="mt-4 flex items-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
            <Info className="h-4 w-4 shrink-0" />
            <span>{t.emptyQueue}</span>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 dark:divide-[#1E2429]">
            {tasks
              .filter((x) => x.status !== 'completed' && x.status !== 'cancelled')
              .slice(0, 5)
              .map((task) => {
                const pct =
                  task.totalBytes && task.totalBytes > 0
                    ? Math.min(100, Math.round((task.receivedBytes / task.totalBytes) * 100))
                    : null;
                return (
                  <div key={task.id} className="py-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {task.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {task.format} · {task.qualityLabel} · {task.status.toUpperCase()}
                          {task.status === 'downloading' && ` · ${formatSpeed(task.speedBps)}`}
                          {task.status === 'downloading' && task.etaSeconds !== undefined && ` · ETA ${formatEta(task.etaSeconds)}`}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {task.status === 'downloading' && (
                          <button
                            type="button"
                            onClick={() => onPause(task.id)}
                            aria-label={t.pause}
                            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 dark:border-[#262E35] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1B2127]"
                          >
                            <Pause className="h-4 w-4" />
                          </button>
                        )}
                        {task.status === 'paused' && (
                          <button
                            type="button"
                            onClick={() => onResume(task.id)}
                            aria-label={t.resume}
                            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                          >
                            <Play className="h-4 w-4" />
                          </button>
                        )}
                        {task.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => onRetry(task.id)}
                            aria-label={t.retry}
                            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onCancel(task.id)}
                          aria-label={t.cancel}
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 dark:border-[#262E35] text-rose-500 hover:bg-rose-500/10"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1C2228]">
                      {pct !== null ? (
                        <div
                          className="h-full bg-emerald-500 transition-all duration-150"
                          style={{ width: `${pct}%` }}
                        />
                      ) : (
                        <div className="h-full w-1/3 bg-emerald-500/80 animate-pulse" />
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </section>
    </div>
  );
};
