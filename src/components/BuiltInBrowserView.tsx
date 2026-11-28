import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Film,
  Loader2,
  RotateCw,
} from 'lucide-react';

interface BrowserInspectResult {
  ok: boolean;
  finalUrl: string;
  title: string;
  description: string;
  mediaLinks: Array<{ url: string; label: string; type: string }>;
  pageLinks: Array<{ url: string; label: string }>;
  error?: string;
}

interface BuiltInBrowserViewProps {
  t: Record<string, string>;
  onSendToDownloader: (url: string) => void;
}

const QUICK_BOOKMARKS = [
  { label: 'Internet Archive Videos', url: 'https://archive.org/details/movies' },
  { label: 'Wikimedia Commons Video', url: 'https://commons.wikimedia.org/wiki/Category:Videos' },
  { label: 'Reddit Videos', url: 'https://www.reddit.com/r/videos/' },
  { label: 'Dailymotion', url: 'https://www.dailymotion.com/' },
  { label: 'Vimeo', url: 'https://vimeo.com/watch' },
  { label: 'Pinterest', url: 'https://www.pinterest.com/' },
  { label: 'X / Twitter', url: 'https://x.com/' },
  { label: 'YouTube', url: 'https://www.youtube.com/' },
];

export const BuiltInBrowserView: React.FC<BuiltInBrowserViewProps> = ({
  t,
  onSendToDownloader,
}) => {
  const [addressInput, setAddressInput] = useState('https://archive.org/details/movies');
  const [historyStack, setHistoryStack] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [viewMode, setViewMode] = useState<'inspector' | 'frame'>('inspector');
  const [isLoading, setIsLoading] = useState(false);
  const [pageData, setPageData] = useState<BrowserInspectResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const navigateTo = async (targetUrl: string, pushHistory = true) => {
    const clean = targetUrl.trim();
    if (!clean) return;
    const normalized = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    setAddressInput(normalized);
    setErrorMsg(null);
    setIsLoading(true);

    if (pushHistory) {
      const nextStack = [...historyStack.slice(0, historyIndex + 1), normalized];
      setHistoryStack(nextStack);
      setHistoryIndex(nextStack.length - 1);
    }

    try {
      const res = await fetch('/api/browser/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: normalized }),
      });
      const data = (await res.json()) as BrowserInspectResult;
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not inspect this webpage.');
      }
      setPageData(data);
      setAddressInput(data.finalUrl);
    } catch (err) {
      setPageData(null);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load webpage.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleBack = () => {
    if (historyIndex <= 0) return;
    const prevIndex = historyIndex - 1;
    setHistoryIndex(prevIndex);
    navigateTo(historyStack[prevIndex], false);
  };

  const handleForward = () => {
    if (historyIndex >= historyStack.length - 1) return;
    const nextIndex = historyIndex + 1;
    setHistoryIndex(nextIndex);
    navigateTo(historyStack[nextIndex], false);
  };

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl((c) => (c === url ? null : c)), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {t.browserTitle}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {t.browserSubtitle}
            </p>
          </div>

          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#242B32] bg-slate-100 dark:bg-[#0B0E11] p-1 self-start">
            <button
              type="button"
              onClick={() => setViewMode('inspector')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'inspector'
                  ? 'bg-white dark:bg-[#1A2026] text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.inspectorMode}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('frame')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'frame'
                  ? 'bg-white dark:bg-[#1A2026] text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.embedMode}
            </button>
          </div>
        </div>

        {/* Browser Navigation Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateTo(addressInput);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleBack}
              disabled={historyIndex <= 0}
              aria-label="Back"
              className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-slate-200 dark:border-[#262E35] text-slate-600 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#1A2026]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleForward}
              disabled={historyIndex >= historyStack.length - 1}
              aria-label="Forward"
              className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-slate-200 dark:border-[#262E35] text-slate-600 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#1A2026]"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => navigateTo(addressInput, false)}
              aria-label="Reload"
              className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-slate-200 dark:border-[#262E35] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A2026]"
            >
              <RotateCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <input
            type="text"
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            placeholder={t.browserPlaceholder}
            className="flex-1 min-w-[200px] rounded-xl border border-slate-300 dark:border-[#262E35] bg-slate-50 dark:bg-[#0B0E11] px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none min-h-[42px]"
          />

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 min-h-[42px]"
            >
              {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Compass className="h-3.5 w-3.5" />}
              <span>{t.go}</span>
            </button>
            <button
              type="button"
              onClick={() => onSendToDownloader(addressInput)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-amber-700 dark:text-[#D4AF37] hover:bg-amber-500/20 min-h-[42px]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.sendToDownloader}</span>
            </button>
          </div>
        </form>

        {/* Quick Bookmarks */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {QUICK_BOOKMARKS.map((bm) => (
            <button
              key={bm.url}
              type="button"
              onClick={() => navigateTo(bm.url)}
              className="rounded-lg border border-slate-200 dark:border-[#242B32] bg-slate-50 dark:bg-[#0D1013] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-emerald-500/50 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors"
            >
              {bm.label}
            </button>
          ))}
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-300 flex flex-wrap items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <a
            href={addressInput}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>{t.openNewTab}</span>
          </a>
        </div>
      )}

      {/* Browser Viewport */}
      {viewMode === 'frame' ? (
        <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1E2429] px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">
            <span>Note: Some websites block embedded frames via X-Frame-Options. Switch to {t.inspectorMode} if blank.</span>
            <a
              href={addressInput}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{t.openNewTab}</span>
            </a>
          </div>
          <iframe
            src={addressInput}
            title="Built-in Browser Frame"
            sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
            className="w-full h-[520px] bg-white"
          />
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Detected Media Links */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {t.detectedMedia}
              </h2>
              <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                {pageData?.mediaLinks.length ?? 0}
              </span>
            </div>

            {!pageData ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Click any bookmark above or enter a public webpage URL and click <strong>{t.go}</strong> to inspect media links inside the built-in browser.
              </p>
            ) : pageData.mediaLinks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                No direct video or audio tags found on this specific page. Browse the links on the right to navigate deeper, or send the page URL directly to the Downloader.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1E2429] max-h-[420px] overflow-y-auto">
                {pageData.mediaLinks.map((m) => (
                  <div key={m.url} className="py-3 space-y-2">
                    <div className="flex items-start gap-2">
                      <Film className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {m.label}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {m.url}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSendToDownloader(m.url)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(m.url)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-[#262E35] px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                      >
                        {copiedUrl === m.url ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedUrl === m.url ? t.copied : t.copyLink}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Page Content & Links */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-[#1E2429] pb-3">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {pageData?.title || t.pageLinks}
                </h2>
                {pageData?.description && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                    {pageData.description}
                  </p>
                )}
              </div>
              {pageData && (
                <a
                  href={pageData.finalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>{t.openNewTab}</span>
                </a>
              )}
            </div>

            {pageData && pageData.pageLinks.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[380px] overflow-y-auto pr-1">
                {pageData.pageLinks.map((lnk) => (
                  <button
                    key={lnk.url}
                    type="button"
                    onClick={() => navigateTo(lnk.url)}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-[#222930] bg-slate-50/70 dark:bg-[#0D1013] px-3 py-2 text-left hover:border-emerald-500/40 transition-colors min-h-[40px]"
                  >
                    <span className="truncate text-xs font-medium text-slate-700 dark:text-slate-300">
                      {lnk.label}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                Open a webpage above to browse links and discover downloadable media.
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
