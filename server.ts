import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import * as cheerio from 'cheerio';
import { analyzeMediaUrl, listPlatforms } from './server/engine/index.ts';
import { getStreamHeaders, verifyUnencryptedHls } from './server/engine/streamContext.ts';
import { inferMediaFromPath } from './server/engine/utils.ts';
import { assertSafePublicUrl, safeFetch, sanitizeFilename } from './server/security/urlGuard.ts';

const PORT = Number(process.env.PORT) || 3000;
const FFMPEG_CANDIDATES = ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg'];

function resolveFfmpegBin(): string {
  for (const candidate of FFMPEG_CANDIDATES) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // ignore
    }
  }
  return 'ffmpeg';
}

const FFMPEG_BIN = resolveFfmpegBin();

function hasFfmpeg(): boolean {
  if (FFMPEG_BIN === 'ffmpeg') return false;
  try {
    return fs.existsSync(FFMPEG_BIN);
  } catch {
    return false;
  }
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG_BIN, args, { shell: false, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 4096) stderr += chunk.toString();
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-300)}`));
    });
  });
}

function buildFfmpegHeaderArg(headers: Record<string, string>): string | null {
  const entries = Object.entries(headers)
    .filter(([k, v]) => k && v && !/[\r\n]/.test(k) && !/[\r\n]/.test(v))
    .map(([k, v]) => `${k}: ${v}`);
  if (entries.length === 0) return null;
  return `${entries.join('\r\n')}\r\n`;
}

async function createServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, ffmpegAvailable: hasFfmpeg() });
  });

  app.get('/api/platforms', (_req: Request, res: Response) => {
    res.json({ ok: true, platforms: listPlatforms() });
  });

  app.post('/api/analyze', async (req: Request, res: Response) => {
    try {
      const { url, urls } = req.body as { url?: unknown; urls?: unknown };

      if (Array.isArray(urls)) {
        const cleanList = urls
          .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
          .slice(0, 15);
        if (cleanList.length === 0) {
          res.status(400).json({ ok: false, error: 'Provide at least one valid URL.' });
          return;
        }
        const results = await Promise.all(
          cleanList.map(async (item) => {
            try {
              return await analyzeMediaUrl(item);
            } catch (err) {
              return {
                ok: false,
                platform: 'webmedia',
                platformName: 'Unknown',
                sourceUrl: item,
                title: item,
                downloadPermitted: false,
                complianceStatus: 'unsupported',
                statusMessage: err instanceof Error ? err.message : 'Invalid URL',
                officialMethodNote: 'URL validation check.',
                formats: [],
              };
            }
          })
        );
        res.json({ ok: true, results });
        return;
      }

      if (typeof url !== 'string' || !url.trim()) {
        res.status(400).json({ ok: false, error: 'Please provide a URL to analyze.' });
        return;
      }

      const result = await analyzeMediaUrl(url);
      res.json({ ok: true, result });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to analyze URL.',
      });
    }
  });

  app.get('/api/preview', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const ctxId = typeof req.query.ctx === 'string' ? req.query.ctx : undefined;
    if (!rawUrl) {
      res.status(400).send('Missing url parameter');
      return;
    }

    try {
      const headers: Record<string, string> = {
        ...getStreamHeaders(ctxId),
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const { response } = await safeFetch(rawUrl, { headers, timeoutMs: 15000 });
      const contentType = response.headers.get('content-type') || '';

      if (
        !contentType.startsWith('image/') &&
        !contentType.startsWith('video/') &&
        !contentType.startsWith('audio/')
      ) {
        await response.body?.cancel();
        res.status(415).send('Unsupported preview media type');
        return;
      }

      res.status(response.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=300');
      const len = response.headers.get('content-length');
      if (len) res.setHeader('Content-Length', len);
      const acceptRanges = response.headers.get('accept-ranges');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      const contentRange = response.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (!response.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(response.body as unknown as WebReadableStream);
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } catch (err) {
      res.status(400).send(err instanceof Error ? err.message : 'Preview unavailable');
    }
  });

  app.get('/api/download', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const rawAudioUrl = typeof req.query.audioUrl === 'string' ? req.query.audioUrl : '';
    const ctxId = typeof req.query.ctx === 'string' ? req.query.ctx : undefined;
    const isHls = req.query.hls === '1' || rawUrl.toLowerCase().includes('.m3u8');
    const transcode = typeof req.query.transcode === 'string' ? req.query.transcode.toLowerCase() : '';
    const bitrateParam = Number(req.query.bitrate) || 192;
    const safeBitrate = [128, 192, 256, 320].includes(bitrateParam) ? bitrateParam : 192;
    const rawFilename = typeof req.query.filename === 'string' ? req.query.filename : 'waqas-media';
    const extQuery = typeof req.query.ext === 'string' ? req.query.ext.replace(/[^a-z0-9]/gi, '').toLowerCase() : '';

    if (!rawUrl) {
      res.status(400).json({ ok: false, error: 'Missing url parameter.' });
      return;
    }

    try {
      const verifiedUrl = await assertSafePublicUrl(rawUrl);
      const verifiedAudioUrl = rawAudioUrl ? await assertSafePublicUrl(rawAudioUrl) : null;
      const ctxHeaders = getStreamHeaders(ctxId);

      // Case 1: FFmpeg audio extraction, video+audio muxing, or unencrypted HLS remuxing
      if (transcode || verifiedAudioUrl || isHls) {
        if (!hasFfmpeg()) {
          res.status(503).json({ ok: false, error: 'FFmpeg media processor is not available on this server.' });
          return;
        }

        if (isHls) {
          const safeHls = await verifyUnencryptedHls(verifiedUrl.toString(), ctxHeaders);
          if (!safeHls) {
            res.status(403).json({
              ok: false,
              error: 'This HLS stream uses encryption/DRM or is unavailable and cannot be bypassed.',
            });
            return;
          }
        }

        const tempId = crypto.randomUUID();
        let targetExt = 'mp4';
        let mime = 'video/mp4';
        const args: string[] = ['-y'];

        const hdrArg = buildFfmpegHeaderArg(ctxHeaders);
        if (hdrArg) {
          args.push('-headers', hdrArg);
        }

        args.push('-i', verifiedUrl.toString());

        if (verifiedAudioUrl && !transcode) {
          args.push('-i', verifiedAudioUrl.toString(), '-c:v', 'copy', '-c:a', 'aac', '-movflags', '+faststart');
          targetExt = 'mp4';
          mime = 'video/mp4';
        } else if (isHls && !transcode) {
          args.push('-c', 'copy', '-bsf:a', 'aac_adtstoasc', '-movflags', '+faststart');
          targetExt = 'mp4';
          mime = 'video/mp4';
        } else if (transcode === 'mp3') {
          args.push('-vn', '-acodec', 'libmp3lame', '-b:a', `${safeBitrate}k`);
          targetExt = 'mp3';
          mime = 'audio/mpeg';
        } else if (transcode === 'm4a') {
          args.push('-vn', '-acodec', 'aac', '-b:a', `${safeBitrate}k`, '-movflags', '+faststart');
          targetExt = 'm4a';
          mime = 'audio/mp4';
        } else if (transcode === 'wav') {
          args.push('-vn', '-acodec', 'pcm_s16le');
          targetExt = 'wav';
          mime = 'audio/wav';
        } else {
          res.status(400).json({ ok: false, error: 'Unsupported transcode target.' });
          return;
        }

        const outPath = path.join(os.tmpdir(), `waqas-${tempId}.${targetExt}`);
        args.push(outPath);

        try {
          await runFfmpeg(args);
          const stat = await fs.promises.stat(outPath);
          const safeBase = sanitizeFilename(rawFilename);
          const fullName = `${safeBase}.${targetExt}`;

          res.setHeader('Content-Type', mime);
          res.setHeader('Content-Length', String(stat.size));
          res.setHeader('Accept-Ranges', 'none');
          res.setHeader('Content-Disposition', `attachment; filename="${fullName}"`);

          const stream = fs.createReadStream(outPath);
          const cleanup = () => {
            fs.promises.unlink(outPath).catch(() => undefined);
          };
          res.on('close', cleanup);
          stream.on('error', cleanup);
          stream.pipe(res);
          return;
        } catch (err) {
          await fs.promises.unlink(outPath).catch(() => undefined);
          res.status(502).json({
            ok: false,
            error: err instanceof Error ? err.message : 'Media conversion failed.',
          });
          return;
        }
      }

      // Case 2: Direct pass-through stream with HTTP Range support (real Pause & Resume)
      const headers: Record<string, string> = {
        ...ctxHeaders,
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const { response, finalUrl } = await safeFetch(verifiedUrl.toString(), {
        headers,
        timeoutMs: 30000,
      });

      if (!response.ok && response.status !== 206) {
        await response.body?.cancel();
        res.status(response.status).json({
          ok: false,
          error: `Upstream media server responded with HTTP ${response.status}.`,
        });
        return;
      }

      const contentType = response.headers.get('content-type') || 'application/octet-stream';
      const inferred = inferMediaFromPath(finalUrl);
      const outExt = extQuery || (inferred ? inferred.ext.toLowerCase() : 'mp4');
      const safeBase = sanitizeFilename(rawFilename);
      const fullName = `${safeBase}.${outExt}`;

      res.status(response.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${fullName}"`);

      const contentLength = response.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const acceptRanges = response.headers.get('accept-ranges');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      const contentRange = response.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (!response.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(response.body as unknown as WebReadableStream);
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to stream media.',
      });
    }
  });

  // Built-in Browser server-assisted page & media inspector
  app.post('/api/browser/inspect', async (req: Request, res: Response) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ ok: false, error: 'Please enter a valid URL.' });
      return;
    }

    try {
      const { response, finalUrl } = await safeFetch(rawUrl, {
        headers: { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
        timeoutMs: 12000,
      });

      const contentType = response.headers.get('content-type') || '';
      if (contentType.startsWith('video/') || contentType.startsWith('audio/')) {
        await response.body?.cancel();
        res.json({
          ok: true,
          finalUrl: finalUrl.toString(),
          title: finalUrl.pathname.split('/').pop() || finalUrl.hostname,
          description: `Direct ${contentType} stream`,
          mediaLinks: [{ url: finalUrl.toString(), label: 'Direct Media Stream', type: contentType }],
          pageLinks: [],
        });
        return;
      }

      const html = (await response.text()).slice(0, 1_500_000);
      const $ = cheerio.load(html);

      const title = $('meta[property="og:title"]').attr('content')?.trim() || $('title').text().trim() || finalUrl.hostname;
      const description =
        $('meta[property="og:description"]').attr('content')?.trim() ||
        $('meta[name="description"]').attr('content')?.trim() ||
        '';

      const mediaMap = new Map<string, { url: string; label: string; type: string }>();

      const addMedia = (raw: string | undefined, label: string, type: string) => {
        if (!raw || raw.startsWith('blob:') || raw.startsWith('data:')) return;
        try {
          const resolved = new URL(raw, finalUrl);
          if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
            const key = resolved.toString();
            if (!mediaMap.has(key)) {
              mediaMap.set(key, { url: key, label, type });
            }
          }
        } catch {
          // ignore
        }
      };

      addMedia($('meta[property="og:video:secure_url"]').attr('content'), 'OpenGraph Video', 'video');
      addMedia($('meta[property="og:video"]').attr('content'), 'OpenGraph Video', 'video');
      addMedia($('meta[property="og:audio"]').attr('content'), 'OpenGraph Audio', 'audio');
      addMedia($('meta[name="twitter:player:stream"]').attr('content'), 'Stream Media', 'video');

      $('video, video source').each((i, el) => {
        addMedia($(el).attr('src'), `HTML5 Video #${i + 1}`, $(el).attr('type') || 'video');
      });

      $('audio, audio source').each((i, el) => {
        addMedia($(el).attr('src'), `HTML5 Audio #${i + 1}`, $(el).attr('type') || 'audio');
      });

      const pageLinks: Array<{ url: string; label: string }> = [];
      const seenLinks = new Set<string>();

      $('a[href]').each((_, el) => {
        const href = $(el).attr('href');
        if (!href) return;
        try {
          const resolved = new URL(href, finalUrl);
          if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
          const str = resolved.toString();
          const text = $(el).text().replace(/\s+/g, ' ').trim();
          if (inferMediaFromPath(resolved)) {
            addMedia(str, text || resolved.pathname.split('/').pop() || 'Media File', 'direct');
          } else if (text.length > 2 && pageLinks.length < 36 && !seenLinks.has(str)) {
            seenLinks.add(str);
            pageLinks.push({ url: str, label: text.slice(0, 72) });
          }
        } catch {
          // ignore
        }
      });

      res.json({
        ok: true,
        finalUrl: finalUrl.toString(),
        title,
        description,
        mediaLinks: Array.from(mediaMap.values()).slice(0, 30),
        pageLinks,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to load webpage in browser.',
      });
    }
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'API route not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const candidateDirs = [
      typeof import.meta.dirname === 'string' ? path.resolve(import.meta.dirname, 'dist') : '',
      path.resolve(process.cwd(), 'dist'),
    ].filter(Boolean);
    const distDir =
      candidateDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ||
      candidateDirs[0] ||
      path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distDir, 'index.html');

    app.use(express.static(distDir, { index: 'index.html' }));
    app.get('*', (_req: Request, res: Response) => {
      if (!fs.existsSync(indexPath)) {
        res.status(500).type('text/plain').send('Production build missing (dist/index.html not found). Run npm run build.');
        return;
      }
      res.sendFile(indexPath);
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`WAQAS ALL VIDEO DOWNLOADER listening on http://0.0.0.0:${PORT}`);
  });
}

createServer();
