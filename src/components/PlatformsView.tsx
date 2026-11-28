import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import type { PlatformInfo } from '../types/media';

interface PlatformsViewProps {
  t: Record<string, string>;
}

export const PlatformsView: React.FC<PlatformsViewProps> = ({ t }) => {
  const [platforms, setPlatforms] = useState<PlatformInfo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/platforms')
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok && Array.isArray(data.platforms)) {
          setPlatforms(data.platforms);
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-6 w-6 text-emerald-500 shrink-0 mt-0.5" />
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {t.platformsTitle}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.platformsSubtitle}
            </p>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-36 rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {platforms.map((p) => {
            const requiresAuth = p.authRequirement.toLowerCase().includes('token') || p.authRequirement.toLowerCase().includes('restrict');
            return (
              <article
                key={p.id}
                className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {p.name}
                    </h2>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {requiresAuth ? (
                        <Lock className="h-3.5 w-3.5 text-amber-500" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      )}
                      <span>{p.category.toUpperCase()}</span>
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    <strong>Method:</strong> {p.officialMethod}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    <strong>Access:</strong> {p.authRequirement}
                  </p>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                    {p.notes}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-[#1E2429] text-xs font-mono text-slate-500 dark:text-slate-400">
                  Formats: {p.supportedFormats.join(' · ')}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
