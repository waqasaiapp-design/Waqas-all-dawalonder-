import { useEffect, useState } from 'react';
import { Languages, Moon, Sun } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { AppTab, DownloadTask, LanguageCode, ThemeMode } from './types/media';
import { TRANSLATIONS } from './i18n/translations';
import { useDownloadManager } from './hooks/useDownloadManager';
import { Header } from './components/Header';
import { DashboardView } from './components/DashboardView';
import { DownloadManagerView } from './components/DownloadManagerView';
import { BuiltInBrowserView } from './components/BuiltInBrowserView';
import { PlatformsView } from './components/PlatformsView';
import { AboutView, HelpView, PrivacyView } from './components/InfoViews';
import { MediaPlayerModal } from './components/MediaPlayerModal';
import { OfflineIndicator } from './components/OfflineIndicator';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('waqas-theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [lang, setLang] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem('waqas-lang');
    return saved === 'ur' ? 'ur' : 'en';
  });
  const [prefillUrl, setPrefillUrl] = useState<string | undefined>(undefined);
  const [playingTask, setPlayingTask] = useState<DownloadTask | null>(null);

  const dm = useDownloadManager();
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('waqas-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#090B0C' : '#F7F8FA');
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    localStorage.setItem('waqas-lang', lang);
  }, [lang]);

  const activeDownloadCount = dm.tasks.filter(
    (x) => x.status === 'downloading' || x.status === 'queued'
  ).length;

  const handleSendToDownloader = (url: string) => {
    setPrefillUrl(url);
    setActiveTab('dashboard');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#0F172A] dark:bg-[#090B0C] dark:text-[#F3F5F7] transition-colors duration-150">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeDownloadCount={activeDownloadCount}
        t={t}
      />

      {/* Workspace utility strip (language, theme, quick info links) */}
      <div className="border-b border-slate-200/80 dark:border-[#181D22] bg-white/60 dark:bg-[#0C0F12]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.tagline}
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'en' ? 'ur' : 'en'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#242B32] bg-white dark:bg-[#14181C] px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/40 transition-colors min-h-[32px]"
            >
              <Languages className="h-3.5 w-3.5 text-emerald-500" />
              <span>{lang === 'en' ? t.urdu : t.english}</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme((m) => (m === 'dark' ? 'light' : 'dark'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#242B32] bg-white dark:bg-[#14181C] px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-amber-500/40 transition-colors min-h-[32px]"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>{t.lightTheme}</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-slate-700" />
                  <span>{t.darkTheme}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 pb-24 md:pb-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeTab === 'dashboard' && (
              <DashboardView
                t={t}
                prefillUrl={prefillUrl}
                onClearPrefill={() => setPrefillUrl(undefined)}
                tasks={dm.tasks}
                storage={dm.storage}
                onEnqueueDownload={dm.enqueueDownload}
                onPause={dm.pauseDownload}
                onResume={dm.resumeDownload}
                onCancel={dm.cancelDownload}
                onRetry={dm.retryDownload}
                onSaveFile={dm.saveCompletedToDevice}
                onPlayTask={setPlayingTask}
                onOpenDownloadsTab={() => setActiveTab('downloads')}
              />
            )}

            {activeTab === 'downloads' && (
              <DownloadManagerView
                t={t}
                tasks={dm.tasks}
                onPause={dm.pauseDownload}
                onResume={dm.resumeDownload}
                onCancel={dm.cancelDownload}
                onRetry={dm.retryDownload}
                onRemove={dm.removeTask}
                onClearHistory={dm.clearHistory}
                onSaveFile={dm.saveCompletedToDevice}
                onPlayTask={setPlayingTask}
                getBlob={dm.getDownloadedBlob}
              />
            )}

            {activeTab === 'browser' && (
              <BuiltInBrowserView
                t={t}
                onSendToDownloader={handleSendToDownloader}
              />
            )}

            {activeTab === 'platforms' && <PlatformsView t={t} />}
            {activeTab === 'about' && <AboutView t={t} lang={lang} />}
            {activeTab === 'help' && <HelpView t={t} lang={lang} />}
            {activeTab === 'privacy' && <PrivacyView t={t} lang={lang} />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Clean Quiet Footer */}
      <footer className="hidden md:block border-t border-slate-200 dark:border-[#181D22] bg-white/50 dark:bg-[#0B0E11]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
          <span>© {new Date().getFullYear()} {t.brandName}</span>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => setActiveTab('about')} className="hover:text-slate-900 dark:hover:text-white">
              {t.navAbout}
            </button>
            <button type="button" onClick={() => setActiveTab('help')} className="hover:text-slate-900 dark:hover:text-white">
              {t.navHelp}
            </button>
            <button type="button" onClick={() => setActiveTab('privacy')} className="hover:text-slate-900 dark:hover:text-white">
              {t.navPrivacy}
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile secondary footer links above bottom nav */}
      <div className="md:hidden border-t border-slate-200 dark:border-[#181D22] px-4 py-4 pb-20 flex items-center justify-center gap-6 text-xs text-slate-500 dark:text-slate-400">
        <button type="button" onClick={() => setActiveTab('about')} className="py-1">{t.navAbout}</button>
        <button type="button" onClick={() => setActiveTab('help')} className="py-1">{t.navHelp}</button>
        <button type="button" onClick={() => setActiveTab('privacy')} className="py-1">{t.navPrivacy}</button>
      </div>

      <MediaPlayerModal
        task={playingTask}
        getBlob={dm.getDownloadedBlob}
        onSave={dm.saveCompletedToDevice}
        onClose={() => setPlayingTask(null)}
      />

      <OfflineIndicator message={t.offlineNotice} />
    </div>
  );
}
