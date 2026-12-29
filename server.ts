import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Audio TTS requires v1beta (@google/genai 3.x defaults to v1).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const MAX_TTS_TEXT_LENGTH = 260;
const MAX_CACHE_ENTRIES = 60;
const ttsCache = new Map<string, Buffer>();

// Lightweight per-IP rate limit (30 requests per 60 seconds)
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 30;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  if (bucket.count >= RATE_MAX_REQUESTS) {
    return true;
  }
  bucket.count += 1;
  return false;
}

function cacheTtsAudio(key: string, wavBuffer: Buffer): void {
  if (ttsCache.has(key)) {
    ttsCache.delete(key);
  }
  ttsCache.set(key, wavBuffer);
  if (ttsCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey) {
      ttsCache.delete(oldestKey);
    }
  }
}

const RADAR_CACHE_TTL_MS = 10 * 60_000;
const MAX_RADAR_CACHE_ENTRIES = 40;
interface CachedRadarEntry {
  fetchedAt: number;
  radars: Array<{
    id: string;
    lat: number;
    lng: number;
    speedLimitKmh: number;
    recommendedSpeedKmh: number;
    label?: string;
  }>;
}
const radarCache = new Map<string, CachedRadarEntry>();

function parseMaxSpeedKmh(raw?: string): number {
  if (!raw) return 60;
  const match = raw.match(/(\d{2,3})/);
  if (!match) return 60;
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed) || parsed < 20 || parsed > 180) return 60;
  return parsed;
}

async function createServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, ttsConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.get('/api/radars', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({ error: 'تم تجاوز عدد الطلبات المسموح بها مؤقتاً.' });
      return;
    }

    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const rawRadius = Number(req.query.radius);
    const radius = Number.isFinite(rawRadius)
      ? Math.min(25000, Math.max(1000, Math.round(rawRadius)))
      : 12000;

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({ error: 'إحداثيات الموقع غير صالحة.' });
      return;
    }

    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)},${Math.round(radius / 1000)}`;
    const existing = radarCache.get(cacheKey);
    if (existing && Date.now() - existing.fetchedAt < RADAR_CACHE_TTL_MS) {
      res.json({ radars: existing.radars, cached: true });
      return;
    }

    const query = `[out:json][timeout:6];node["highway"="speed_camera"](around:${radius},${lat.toFixed(5)},${lng.toFixed(5)});out body 60;`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const resp = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'ji-oil-stations-app/1.0',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      if (!resp.ok) {
        res.json({ radars: [], upstreamUnavailable: true });
        return;
      }
      const data = (await resp.json()) as {
        elements?: Array<{
          id?: number;
          lat?: number;
          lon?: number;
          tags?: { maxspeed?: string; name?: string; ref?: string };
        }>;
      };

      const radars = (data.elements ?? [])
        .filter(
          (el) =>
            typeof el.id === 'number' &&
            typeof el.lat === 'number' &&
            typeof el.lon === 'number'
        )
        .map((el) => {
          const speedLimitKmh = parseMaxSpeedKmh(el.tags?.maxspeed);
          const recommendedSpeedKmh = Math.max(20, speedLimitKmh - 5);
          const label =
            el.tags?.name?.trim() ||
            (el.tags?.ref ? `رادار ${el.tags.ref.trim()}` : undefined);
          return {
            id: `osm_${el.id}`,
            lat: el.lat!,
            lng: el.lon!,
            speedLimitKmh,
            recommendedSpeedKmh,
            ...(label ? { label: label.slice(0, 100) } : {}),
          };
        });

      if (radarCache.size >= MAX_RADAR_CACHE_ENTRIES) {
        const oldest = radarCache.keys().next().value;
        if (oldest) radarCache.delete(oldest);
      }
      radarCache.set(cacheKey, { fetchedAt: Date.now(), radars });
      res.json({ radars });
    } catch {
      res.json({ radars: [], upstreamUnavailable: true });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/tts', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'تم تجاوز عدد طلبات الصوت المسموح بها مؤقتاً. يرجى الانتظار قليلاً.',
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'خدمة النطق الصوتي غير مفعّلة حالياً على الخادم.',
      });
      return;
    }

    const rawText =
      req.body && typeof req.body.text === 'string' ? req.body.text : '';
    const text = rawText
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_TTS_TEXT_LENGTH);

    if (!text) {
      res.status(400).json({ error: 'يرجى إرسال نص التوجيه الصوتي.' });
      return;
    }

    const cacheKey = `eg:${text}`;
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(cached);
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style:
                  'Speak loudly, clearly, warmly, and naturally like a close Egyptian friend sitting in the passenger seat chatting casually with the driver in authentic Cairo Egyptian Arabic (Masri). Sound upbeat, relaxed, smiling, and supportive — never formal or robotic — with crisp articulation that is easy to hear over road noise.',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'ar-EG',
              voice: 'Puck',
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({
          error: 'لم يصل صوت من خدمة النطق الصوتي. يرجى المحاولة مرة أخرى.',
        });
        return;
      }

      const wavBuffer = Buffer.from(audio.data, 'base64');
      cacheTtsAudio(cacheKey, wavBuffer);

      res.setHeader('Content-Type', audio.mime_type || 'audio/wav');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(wavBuffer);
    } catch (err) {
      console.error('TTS generation error:', err);
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const clientStatus = status >= 400 && status < 600 ? status : 500;
      res.status(clientStatus).json({
        error: 'تعذر توليد الصوت المصري حالياً. يرجى المحاولة مرة أخرى.',
      });
    }
  });

  if (IS_PRODUCTION) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

void createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
