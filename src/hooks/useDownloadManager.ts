import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnalyzeResult, DownloadTask, MediaFormatOption } from '../types/media';
import {
  clearAllHistoryAndBlobs,
  deleteTaskAndBlob,
  getDownloadedBlob,
  getStorageMetrics,
  loadAllHistory,
  saveDownloadedBlob,
  saveTaskRecord,
} from '../storage/downloadDb';
import { triggerBlobDownload } from '../utils/formatters';

interface ActiveTransfer {
  controller: AbortController;
  chunks: Uint8Array[];
  receivedBytes: number;
  pausedByUser: boolean;
  cancelledByUser: boolean;
}

const MAX_CONCURRENT = 3;

export function useDownloadManager() {
  const [tasks, setTasks] = useState<DownloadTask[]>([]);
  const [storage, setStorage] = useState<{
    savedBlobBytes: number;
    browserUsageBytes?: number;
    browserQuotaBytes?: number;
  }>({ savedBlobBytes: 0 });

  const transfersRef = useRef<Map<string, ActiveTransfer>>(new Map());
  const tasksRef = useRef<DownloadTask[]>([]);
  tasksRef.current = tasks;

  const refreshStorage = useCallback(async () => {
    const metrics = await getStorageMetrics();
    setStorage(metrics);
  }, []);

  useEffect(() => {
    loadAllHistory().then((loaded) => {
      // Any task left in downloading/queued state from an abrupt page close becomes paused/interrupted
      const normalized = loaded.map((t) =>
        t.status === 'downloading' || t.status === 'queued'
          ? { ...t, status: 'paused' as const, speedBps: 0, etaSeconds: undefined }
          : t
      );
      setTasks(normalized);
      refreshStorage();
    });
  }, [refreshStorage]);

  const updateTask = useCallback((id: string, patch: Partial<DownloadTask>, persist = true) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const next = { ...t, ...patch };
        if (persist) {
          saveTaskRecord(next);
        }
        return next;
      })
    );
  }, []);

  const buildDownloadEndpoint = (task: DownloadTask): string => {
    const params = new URLSearchParams();
    params.set('url', task.mediaUrl);
    params.set('filename', task.filename.replace(/\.[a-z0-9]{2,5}$/i, ''));
    params.set('ext', task.format.toLowerCase());
    if (task.audioUrl) params.set('audioUrl', task.audioUrl);
    if (task.ctxId) params.set('ctx', task.ctxId);
    if (task.isHls) params.set('hls', '1');
    if (task.requiresTranscode && task.transcodeTarget) {
      params.set('transcode', task.transcodeTarget);
      if (task.transcodeBitrate) {
        params.set('bitrate', String(task.transcodeBitrate));
      }
    }
    return `/api/download?${params.toString()}`;
  };

  const executeTransfer = useCallback(
    async (task: DownloadTask, resumeFromMemory: boolean) => {
      const existing = transfersRef.current.get(task.id);
      const controller = new AbortController();
      const chunks: Uint8Array[] = resumeFromMemory && existing ? [...existing.chunks] : [];
      let receivedBytes = resumeFromMemory && existing ? existing.receivedBytes : 0;

      const transfer: ActiveTransfer = {
        controller,
        chunks,
        receivedBytes,
        pausedByUser: false,
        cancelledByUser: false,
      };
      transfersRef.current.set(task.id, transfer);

      updateTask(task.id, {
        status: 'downloading',
        speedBps: 0,
        error: undefined,
        receivedBytes,
      });

      try {
        const headers: Record<string, string> = {};
        if (receivedBytes > 0 && task.supportsRange) {
          headers.Range = `bytes=${receivedBytes}-`;
        } else if (receivedBytes > 0 && !task.supportsRange) {
          // Server does not support byte-range resumption; restart cleanly from 0
          transfer.chunks = [];
          transfer.receivedBytes = 0;
          receivedBytes = 0;
        }

        const response = await fetch(buildDownloadEndpoint(task), {
          headers,
          signal: controller.signal,
        });

        if (!response.ok && response.status !== 206) {
          let errMsg = `HTTP ${response.status}`;
          try {
            const j = await response.json();
            if (j?.error) errMsg = j.error;
          } catch {
            // ignore
          }
          throw new Error(errMsg);
        }

        // If server responded 200 instead of 206 despite Range header, reset buffer
        if (receivedBytes > 0 && response.status === 200) {
          transfer.chunks = [];
          transfer.receivedBytes = 0;
          receivedBytes = 0;
        }

        const contentLenHeader = response.headers.get('content-length');
        const contentRangeHeader = response.headers.get('content-range');
        let totalBytes = task.totalBytes;

        if (contentRangeHeader) {
          const m = contentRangeHeader.match(/\/(\d+)$/);
          if (m) totalBytes = Number(m[1]);
        } else if (contentLenHeader && /^\d+$/.test(contentLenHeader)) {
          totalBytes = receivedBytes + Number(contentLenHeader);
        }

        const acceptRanges = (response.headers.get('accept-ranges') || '').toLowerCase();
        const serverSupportsRange = acceptRanges.includes('bytes') || response.status === 206;

        updateTask(task.id, {
          totalBytes,
          supportsRange: task.supportsRange || serverSupportsRange,
        });

        if (!response.body) {
          throw new Error('Server returned an empty response stream.');
        }

        const reader = response.body.getReader();
        let lastUiUpdate = performance.now();
        let windowStart = performance.now();
        let windowBytes = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;

          transfer.chunks.push(value);
          transfer.receivedBytes += value.byteLength;
          windowBytes += value.byteLength;

          const now = performance.now();
          const elapsedUi = now - lastUiUpdate;
          if (elapsedUi >= 180) {
            const windowSecs = Math.max((now - windowStart) / 1000, 0.05);
            const speedBps = windowBytes / windowSecs;
            const remainingBytes = totalBytes ? Math.max(0, totalBytes - transfer.receivedBytes) : undefined;
            const etaSeconds =
              remainingBytes !== undefined && speedBps > 0 ? remainingBytes / speedBps : undefined;

            updateTask(
              task.id,
              {
                receivedBytes: transfer.receivedBytes,
                totalBytes,
                speedBps,
                etaSeconds,
              },
              false
            );

            lastUiUpdate = now;
            if (windowSecs > 1.5) {
              windowStart = now;
              windowBytes = 0;
            }
          }
        }

        // Complete! Assemble blob, save to IndexedDB, trigger browser save
        const blobParts = transfer.chunks.map((c) => new Uint8Array(c));
        const blob = new Blob(blobParts, { type: task.mimeType || 'application/octet-stream' });
        await saveDownloadedBlob(task.id, blob);
        triggerBlobDownload(blob, task.filename);

        transfersRef.current.delete(task.id);
        updateTask(task.id, {
          status: 'completed',
          receivedBytes: blob.size,
          totalBytes: blob.size,
          speedBps: 0,
          etaSeconds: 0,
          hasLocalBlob: true,
          completedAt: Date.now(),
        });
        await refreshStorage();
      } catch (err) {
        if (transfer.cancelledByUser) {
          transfersRef.current.delete(task.id);
          updateTask(task.id, {
            status: 'cancelled',
            speedBps: 0,
            etaSeconds: undefined,
          });
          return;
        }
        if (transfer.pausedByUser) {
          updateTask(task.id, {
            status: 'paused',
            receivedBytes: transfer.receivedBytes,
            speedBps: 0,
            etaSeconds: undefined,
          });
          return;
        }

        transfersRef.current.delete(task.id);
        updateTask(task.id, {
          status: 'failed',
          speedBps: 0,
          etaSeconds: undefined,
          error: err instanceof Error ? err.message : 'Download interrupted.',
        });
      }
    },
    [refreshStorage, updateTask]
  );

  // Schedule queued downloads up to MAX_CONCURRENT
  useEffect(() => {
    const activeCount = tasks.filter((t) => t.status === 'downloading').length;
    if (activeCount >= MAX_CONCURRENT) return;
    const nextQueued = tasks.find((t) => t.status === 'queued');
    if (nextQueued) {
      executeTransfer(nextQueued, false);
    }
  }, [tasks, executeTransfer]);

  const enqueueDownload = useCallback(
    (analysis: AnalyzeResult, formatOpt: MediaFormatOption) => {
      const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const cleanTitle = analysis.title
        .replace(/[<>:"/\\|?*\r\n]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 90) || 'waqas-media';
      const ext = formatOpt.format.toLowerCase();
      const filename = `${cleanTitle}.${ext}`;

      const task: DownloadTask = {
        id,
        title: analysis.title,
        sourceUrl: analysis.sourceUrl,
        mediaUrl: formatOpt.url,
        audioUrl: formatOpt.audioUrl,
        ctxId: formatOpt.ctxId,
        isHls: formatOpt.isHls,
        platform: analysis.platform,
        platformName: analysis.platformName,
        kind: formatOpt.kind,
        format: formatOpt.format,
        qualityLabel: formatOpt.qualityLabel,
        mimeType: formatOpt.mimeType,
        filename,
        requiresTranscode: formatOpt.requiresTranscode,
        transcodeTarget: formatOpt.transcodeTarget,
        transcodeBitrate: formatOpt.transcodeBitrate,
        supportsRange: Boolean(formatOpt.supportsRange),
        status: 'queued',
        receivedBytes: 0,
        totalBytes: formatOpt.sizeBytes,
        speedBps: 0,
        thumbnailUrl: analysis.thumbnailUrl,
        createdAt: Date.now(),
      };

      saveTaskRecord(task);
      setTasks((prev) => [task, ...prev]);
      return id;
    },
    []
  );

  const pauseDownload = useCallback((id: string) => {
    const transfer = transfersRef.current.get(id);
    if (transfer) {
      transfer.pausedByUser = true;
      transfer.controller.abort();
    } else {
      updateTask(id, { status: 'paused', speedBps: 0, etaSeconds: undefined });
    }
  }, [updateTask]);

  const resumeDownload = useCallback(
    (id: string) => {
      const task = tasksRef.current.find((t) => t.id === id);
      if (!task) return;
      const hasChunks = transfersRef.current.has(id);
      executeTransfer(task, hasChunks && task.supportsRange);
    },
    [executeTransfer]
  );

  const cancelDownload = useCallback(
    (id: string) => {
      const transfer = transfersRef.current.get(id);
      if (transfer) {
        transfer.cancelledByUser = true;
        transfer.controller.abort();
      } else {
        updateTask(id, { status: 'cancelled', speedBps: 0, etaSeconds: undefined });
      }
    },
    [updateTask]
  );

  const retryDownload = useCallback(
    (id: string) => {
      const task = tasksRef.current.find((t) => t.id === id);
      if (!task) return;
      transfersRef.current.delete(id);
      executeTransfer({ ...task, receivedBytes: 0 }, false);
    },
    [executeTransfer]
  );

  const removeTask = useCallback(
    async (id: string) => {
      const transfer = transfersRef.current.get(id);
      if (transfer) {
        transfer.cancelledByUser = true;
        transfer.controller.abort();
        transfersRef.current.delete(id);
      }
      await deleteTaskAndBlob(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
      await refreshStorage();
    },
    [refreshStorage]
  );

  const clearHistory = useCallback(async () => {
    for (const [, transfer] of transfersRef.current) {
      transfer.cancelledByUser = true;
      transfer.controller.abort();
    }
    transfersRef.current.clear();
    await clearAllHistoryAndBlobs();
    setTasks([]);
    await refreshStorage();
  }, [refreshStorage]);

  const saveCompletedToDevice = useCallback(async (task: DownloadTask) => {
    const blob = await getDownloadedBlob(task.id);
    if (blob) {
      triggerBlobDownload(blob, task.filename);
      return true;
    }
    return false;
  }, []);

  return {
    tasks,
    storage,
    enqueueDownload,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    retryDownload,
    removeTask,
    clearHistory,
    saveCompletedToDevice,
    getDownloadedBlob,
  };
}
