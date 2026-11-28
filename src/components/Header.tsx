import React from 'react';
import { Compass, Download, Globe2, Home, Layers } from 'lucide-react';
import type { AppTab } from '../types/media';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  activeDownloadCount: number;
  t: Record<string, string>;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  activeDownloadCount,
  t,
}) => {
  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: 'dashboard', label: t.navDashboard },
    { id: 'downloads', label: activeDownloadCount > 0 ? `${t.navDownloads} (${activeDownloadCount})` : t.navDownloads },
    { id: 'browser', label: t.navBrowser },
    { id: 'platforms', label: t.navPlatforms },
    { id: 'about', label: t.navAbout },
  ];

  const mobileTabs: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: t.navDashboard, icon: <Home className="h-5 w-5" /> },
    { id: 'downloads', label: t.navDownloads, icon: <Download className="h-5 w-5" /> },
    { id: 'browser', label: t.navBrowser, icon: <Compass className="h-5 w-5" /> },
    { id: 'platforms', label: t.navPlatforms, icon: <Layers className="h-5 w-5" /> },
  ];

  const fallbackCta = (
    <button
      type="button"
      onClick={() => onSelectTab('downloads')}
      className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap shrink-0 min-h-[40px]"
    >
      <Download className="h-3.5 w-3.5" />
      <span>{t.navDownloads}</span>
    </button>
  );

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-[#1E2429] bg-white/95 dark:bg-[#090B0C]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 md:gap-8 px-3 sm:px-6">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('dashboard')}
            className="flex min-w-0 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-md"
          >
            <img src="/icon.svg" alt="" className="h-7 w-7 rounded-md shrink-0" />
            <span className="font-display text-sm sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-[#F3F5F7] truncate">
              WAQAS <span className="text-emerald-600 dark:text-emerald-400">ALL VIDEO</span>{' '}
              <span className="hidden sm:inline text-amber-600 dark:text-[#D4AF37]">DOWNLOADER</span>
              <span className="sm:hidden text-amber-600 dark:text-[#D4AF37]">DL</span>
            </span>
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Primary Navigation">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-emerald-500" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <PWAInstallButton
              installLabel={t.installApp}
              installIOSLabel={t.installIOS}
              fallbackAction={fallbackCta}
            />
          </div>
        </div>
      </header>

      {/* Mobile bottom tab bar (compact, <= 15% viewport height, 44px+ hit targets) */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-[#1E2429] bg-white/95 dark:bg-[#0B0E11]/95 backdrop-blur-md md:hidden pb-safe"
        aria-label="Mobile Navigation"
      >
        <div className="grid grid-cols-4 h-14">
          {mobileTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`relative flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {tab.icon}
                <span className="mt-0.5 truncate max-w-[76px]">{tab.label}</span>
                {tab.id === 'downloads' && activeDownloadCount > 0 && (
                  <span className="absolute top-1.5 right-5 text-[10px] font-mono font-bold text-amber-500">
                    {activeDownloadCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};

export const GlobeIconHelper = Globe2;
