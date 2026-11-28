# WAQAS ALL VIDEO DOWNLOADER

**Tagline:** Download Everything. One Place.

A full-stack, responsive Progressive Web App (PWA) built with React, TypeScript, Tailwind CSS, Express, and FFmpeg for analyzing, previewing, and downloading permitted media from supported websites and direct media URLs.

## Features
- **Modular Download Engine**: Dedicated platform adapters (`server/engine/adapters/`) for Direct Media URLs, Reddit, Dailymotion, Vimeo, X/Twitter, Pinterest, YouTube (compliant oEmbed preview), TikTok, Instagram, Facebook, and general OpenGraph/HTML5 web media.
- **Video & Audio Formats**: Supports original video resolutions (144p–4K when exposed by the source) in MP4/WEBM plus FFmpeg audio extraction to MP3 (128/192/320 kbps), M4A, and lossless WAV.
- **Smart Download Manager**: Real fetch-stream progress, live throughput speed, ETA, HTTP Range pause/resume, cancel, retry, batch queue, IndexedDB offline storage, in-app playback, Web Share API, and search/filter.
- **Built-in Media Browser**: Inspect public pages for `<video>`, `<audio>`, and OpenGraph media streams or open embed-friendly sites and send links directly to the downloader.
- **Bilingual & Dual Theme**: English & Urdu (with full RTL layout) plus Dark (default obsidian/emerald/gold) and Light themes.
- **PWA Installable**: Works across Android, iOS, Windows, macOS, and modern browsers.

## Setup & Running
1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional platform API tokens (configure in `.env` or environment secrets, never exposed to client):
   - `VIMEO_ACCESS_TOKEN`: Enables creator-authorized Vimeo API download links.
   - `META_ACCESS_TOKEN`: Enables Meta Graph oEmbed lookups for Instagram and Facebook.
   - `YOUTUBE_API_KEY`: Optional YouTube Data API key.
3. Development server:
   ```bash
   npm run dev
   ```
4. Production build & start:
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```
