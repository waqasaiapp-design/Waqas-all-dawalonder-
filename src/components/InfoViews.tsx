import React from 'react';
import { HelpCircle, Info, Shield } from 'lucide-react';
import type { LanguageCode } from '../types/media';

export const AboutView: React.FC<{ t: Record<string, string>; lang: LanguageCode }> = ({ t, lang }) => (
  <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-6 sm:p-8 space-y-5">
    <div className="flex items-start gap-3">
      <Info className="h-6 w-6 text-emerald-500 shrink-0 mt-0.5" />
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {t.aboutTitle}
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {t.aboutLead}
        </p>
      </div>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-3 border-t border-slate-100 dark:border-[#1E2429]">
      <div className="space-y-2">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          {lang === 'ur' ? 'انجن اور ٹیکنالوجی' : 'Modular Engine & Architecture'}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {lang === 'ur'
            ? 'یہ ایپلیکیشن ماڈیولر ایڈاپٹرز، حقیقی اسٹریمنگ، HTTP Range پاز/ریزیوم، اور FFmpeg آڈیو کنورژن کے ساتھ کام کرتی ہے۔'
            : 'Built with separate platform adapters, real HTTP Range pause/resume streaming, FFmpeg audio extraction (MP3, M4A, WAV), and IndexedDB offline media storage.'}
        </p>
      </div>
      <div className="space-y-2">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          {lang === 'ur' ? 'پالیسی اور پابندیاں' : 'Compliance & Transparency'}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {lang === 'ur'
            ? 'ہم DRM، انکرپشن، پرائیویٹ اکاؤنٹس یا کسی ویب سائٹ کی پابندیوں کو بائی پاس نہیں کرتے۔'
            : 'WAQAS ALL VIDEO DOWNLOADER never bypasses DRM, encryption, paywalls, private accounts, or website download restrictions. When a source restricts downloading, the app states the reason clearly.'}
        </p>
      </div>
    </div>
  </section>
);

export const HelpView: React.FC<{ t: Record<string, string>; lang: LanguageCode }> = ({ t, lang }) => (
  <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-6 sm:p-8 space-y-5">
    <div className="flex items-start gap-3">
      <HelpCircle className="h-6 w-6 text-amber-500 shrink-0 mt-0.5" />
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {t.helpTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {lang === 'ur'
            ? 'ایپ استعمال کرنے اور مسائل حل کرنے کے لیے رہنمائی۔'
            : 'Quick guide for analyzing links, managing downloads, and installing as an app.'}
        </p>
      </div>
    </div>

    <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-[#1E2429] text-sm text-slate-600 dark:text-slate-300">
      <div>
        <h2 className="font-bold text-slate-900 dark:text-white">
          {lang === 'ur' ? '1. لنک کیسے ڈاؤن لوڈ کریں؟' : '1. How to analyze and download media'}
        </h2>
        <p className="mt-1 text-slate-600 dark:text-slate-400">
          {lang === 'ur'
            ? 'ڈیش بورڈ پر لنک پیسٹ کریں، "لنک چیک کریں" دبائیں، ویڈیو یا آڈیو فارمیٹ منتخب کریں اور ڈاؤن لوڈ شروع کریں۔'
            : 'Paste a supported URL on the Dashboard, click Analyze Link, choose Video or Audio Only (MP4, WEBM, MP3, M4A, WAV), and click Start Download.'}
        </p>
      </div>

      <div>
        <h2 className="font-bold text-slate-900 dark:text-white">
          {lang === 'ur' ? '2. پاز اور ریزیوم' : '2. Pause, Resume & Batch Downloads'}
        </h2>
        <p className="mt-1 text-slate-600 dark:text-slate-400">
          {lang === 'ur'
            ? 'اگر سرور Range سپورٹ کرتا ہو تو آپ ڈاؤن لوڈ روک کر وہیں سے دوبارہ شروع کر سکتے ہیں۔'
            : 'Active downloads support live pause and resume when the upstream media server supports HTTP Range requests. Use Batch mode to analyze up to 15 links at once.'}
        </p>
      </div>

      <div>
        <h2 className="font-bold text-slate-900 dark:text-white">
          {lang === 'ur' ? '3. موبائل اور ڈیسک ٹاپ PWA انسٹالیشن' : '3. Installing on Android, iPhone, Windows & Mac'}
        </h2>
        <p className="mt-1 text-slate-600 dark:text-slate-400">
          {lang === 'ur'
            ? 'اوپر دیے گئے Install App بٹن پر کلک کریں، یا iPhone Safari میں Share -> Add to Home Screen استعمال کریں۔'
            : 'Click Install App in the top bar on Chrome, Edge, or Android. On iPhone or iPad Safari, tap Share and choose Add to Home Screen.'}
        </p>
      </div>
    </div>
  </section>
);

export const PrivacyView: React.FC<{ t: Record<string, string>; lang: LanguageCode }> = ({ t, lang }) => (
  <section className="rounded-2xl border border-slate-200 dark:border-[#1E2429] bg-white dark:bg-[#111417] p-6 sm:p-8 space-y-5">
    <div className="flex items-start gap-3">
      <Shield className="h-6 w-6 text-emerald-500 shrink-0 mt-0.5" />
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {t.privacyTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t.guestModeNote}
        </p>
      </div>
    </div>

    <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-[#1E2429] text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
      <p>
        {lang === 'ur'
          ? 'آپ کی ڈاؤن لوڈ ہسٹری اور محفوظ کردہ میڈیا فائلیں صرف آپ کے براؤزر کی مقامی IndexedDB اسٹوریج میں رہتی ہیں۔'
          : '1. Local Storage Only: Your download history and cached media files are stored locally on your device using browser IndexedDB. No account registration is required.'}
      </p>
      <p>
        {lang === 'ur'
          ? 'سرور صرف آپ کی درخواست پر عوامی لنکس کی جانچ اور اسٹریمنگ کرتا ہے اور کوئی ذاتی فائل محفوظ نہیں رکھتا۔'
          : '2. Ephemeral Proxy & Processing: Our backend validates URLs strictly against private-network access, streams media on demand, and immediately deletes any temporary conversion files after transfer.'}
      </p>
      <p>
        {lang === 'ur'
          ? 'آپ ڈاؤن لوڈ مینیجر میں "ہسٹری صاف کریں" بٹن کے ذریعے کسی بھی وقت تمام ریکارڈ اور فائلیں حذف کر سکتے ہیں۔'
          : '3. Full User Control: You can delete individual items or wipe all locally stored history and media blobs anytime via Clear History in the Download Manager.'}
      </p>
    </div>
  </section>
);
