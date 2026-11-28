import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import type { DownloadTask } from '../types/media';

interface Props {
  task: DownloadTask | null;
  getBlob: (id: string) => Promise<Blob | null>;
  onSave: (task: DownloadTask) => void;
  onClose: () => void;
}

export const MediaPlayerModal: React.FC<Props> = ({ task, getBlob, onSave, onClose }) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!task) {
      setObjectUrl(null);
      setMissing(false);
      return;
    }

    let revoked = false;
    let createdUrl: string | null = null;

    getBlob(task.id).then((blob) => {
      if (revoked) return;
      if (blob) {
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
        setMissing(false);
      } else {
        setMissing(true);
      }
    });

    return () => {
      revoked = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [task, getBlob]);

  if (!task) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 dark:border-[#242B32] bg-white dark:bg-[#111417] shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-[#1E2429] px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
              {task.title}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {task.platformName} · {task.format} · {task.qualityLabel}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSave(task)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors min-h-[36px]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close player"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1A2026]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="bg-black p-4 flex items-center justify-center min-h-[260px]">
          {missing && (
            <p className="text-sm text-slate-300 text-center max-w-md">
              This file was saved to your device downloads folder or cleared from browser cache.
            </p>
          )}
          {objectUrl && task.kind === 'video' && (
            <video
              src={objectUrl}
              controls
              autoPlay
              className="max-h-[65vh] w-full rounded-lg bg-black"
            />
          )}
          {objectUrl && task.kind === 'audio' && (
            <div className="w-full max-w-lg py-10 px-4">
              <audio src={objectUrl} controls autoPlay className="w-full" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
