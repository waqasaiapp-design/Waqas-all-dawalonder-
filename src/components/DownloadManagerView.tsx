import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Film,
  Music,
  Pause,
  Play,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { DownloadTask } from '../types/media';
import { formatBytes, formatEta, formatSpeed } from '../utils/formatters';

interface DownloadManagerViewProps {
  t: Record<string, string>;
  tasks: DownloadTask[];
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  onClearHistory: () => void;
  onSaveFile: (task: DownloadTask) => void;
  onPlayTask: (task: DownloadTask) => void;
  getBlob: (id: string) => Promise<Blob | null>;
}

type FilterKey = 'all' | 'active' | 'completed' | 'paused' | 'failed';

export const DownloadManagerView: React.FC<DownloadManagerViewProps> = ({
  t,
  tasks,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onRemove,
  onClearHistory,
  onSaveFile,
  onPlayTask,
  getBlob,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (filter === 'active' && task.status !== 'downloading' && task.status !== 'queued') return false;
      if (filter === 'completed' && task.status !== 'completed') return false;
      if (filter === 'paused' && task.status !== 'paused') return false;
      if (filter === 'failed' && task.status !== 'failed' && task.status !== 'cancelled') return false;
      if (!q) return true;
      return (
        task.title.toLowerCase().includes(q) ||
        task.platformName.toLowerCase().includes(q) ||
        task.format.toLowerCase().includes(q)
      );
    });
  }, [tasks, filter, search]);

  const handleCopyLink = async (task: DownloadTask) => {
    try {
      await navigator.clipboard.writeText(task.sourceUrl);
      setCopiedId(task.id);
      setTimeout(() => setCopiedId((c) => (c === task.id ? null : c)), 1800);
    } catch {
      // ignore
    }
  };

  const handleShare = async (task: DownloadTask) => {
    setShareNote(null);
    try {
      const blob = await getBlob(task.id);
      if (blob && navigator.canShare) {
        const file = new File([blob], task.filename, { type: task.mimeType || blob.type });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ title: task.title, files: [file] });
          return;
        }
      }
      if (navigator.share) {
        await navigator.share({ title: task.title, url: task.sourceUrl });
        return;
      }
      await navigator.clipboard.writeText(task.sourceUrl);
      setShareNote(`Copied link for "${task.title}" to clipboard.`);
    } catch {
      // User cancelled share or unsupported
    }
  };

  const filterButtons: Array<{ id: FilterKey; label: string }> = [
    { id: 'all', label: t.filterAll },
    { id: 'active', label: t.filterActive },
    { id: 'completed', label: t.filterCompleted },
    { id: 'paused', label: t.filterPaused },
    { id: 'failed', label: t.filterFailed },
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-xl border border-slate-300 dark:border-[#262E35] bg-slate-50 dark:bg-[#0B0E11] pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none min-h-[44px]"
            />
          </div>

          {tasks.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/5 px-4 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 min-h-[44px]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t.clearHistory}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClearHistory();
                      setConfirmClear(false);
                    }}
                    className="rounded-xl bg-rose-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-rose-500 min-h-[44px]"
                  >
                    {t.confirmClear}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-xl border border-slate-300 dark:border-[#262E35] px-3.5 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 min-h-[44px]"
                  >
                    {t.cancel}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilter(btn.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[36px] ${
                filter === btn.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 dark:bg-[#171C21] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {shareNote && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            {shareNote}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] overflow-hidden">
        {filteredTasks.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.emptyHistory}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1E2429]">
            {filteredTasks.map((task) => {
              const pct =
                task.totalBytes && task.totalBytes > 0
                  ? Math.min(100, Math.round((task.receivedBytes / task.totalBytes) * 100))
                  : null;

              return (
                <div key={task.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 dark:border-[#242B32] bg-slate-50 dark:bg-[#0B0E11] shrink-0">
                        {task.kind === 'audio' ? (
                          <Music className="h-5 w-5 text-amber-500" />
                        ) : (
                          <Film className="h-5 w-5 text-emerald-500" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {task.title}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{task.platformName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                            {task.format} {task.qualityLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatBytes(task.receivedBytes)}
                            {task.totalBytes ? ` / ${formatBytes(task.totalBytes)}` : ''}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              task.status === 'completed'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : task.status === 'failed' || task.status === 'cancelled'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-[#D4AF37]'
                            }`}
                          >
                            {task.status.toUpperCase()}
                          </span>
                        </div>

                        {task.status === 'downloading' && (
                          <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                            <span>{pct !== null ? `${pct}%` : 'Streaming...'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatSpeed(task.speedBps)}</span>
                            {task.etaSeconds !== undefined && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>ETA {formatEta(task.etaSeconds)}</span>
                              </>
                            )}
                          </div>
                        )}

                        {task.error && (
                          <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{task.error}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {task.status === 'downloading' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onPause(task.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#2A333B] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1B2127] min-h-[40px]"
                          >
                            <Pause className="h-3.5 w-3.5" />
                            <span>{t.pause}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onCancel(task.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 min-h-[40px]"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>{t.cancel}</span>
                          </button>
                        </>
                      )}

                      {task.status === 'paused' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onResume(task.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 min-h-[40px]"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>{t.resume}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onCancel(task.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 min-h-[40px]"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>{t.cancel}</span>
                          </button>
                        </>
                      )}

                      {(task.status === 'failed' || task.status === 'cancelled') && (
                        <button
                          type="button"
                          onClick={() => onRetry(task.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-500 min-h-[40px]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>{t.retry}</span>
                        </button>
                      )}

                      {task.status === 'completed' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onPlayTask(task)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 min-h-[40px]"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>{t.playPreview}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSaveFile(task)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#2A333B] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1B2127] min-h-[40px]"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>{t.saveFile}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleShare(task)}
                            aria-label={t.shareFile}
                            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-300 dark:border-[#2A333B] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1B2127]"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => handleCopyLink(task)}
                        aria-label={t.copyLink}
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-300 dark:border-[#2A333B] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1B2127]"
                      >
                        {copiedId === task.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemove(task.id)}
                        aria-label={t.delete}
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 dark:border-[#242B32] text-slate-500 hover:text-rose-500 hover:border-rose-500/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {(task.status === 'downloading' || task.status === 'paused') && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1C2228]">
                      {pct !== null ? (
                        <div
                          className={`h-full transition-all duration-150 ${
                            task.status === 'paused' ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      ) : (
                        <div className="h-full w-1/3 bg-emerald-500/80 animate-pulse" />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
