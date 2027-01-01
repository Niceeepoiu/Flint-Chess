import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USER_AGENT = 'FlintChess/1.0 (https://github.com/flintchess)';
const USERNAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const MODEL_NAME_RE = /^[a-zA-Z0-9._-]{1,80}$/;
const DEFAULT_GEMINI_MODEL = 'gemini-helium';

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGeminiClient;
}

function sanitizeGeminiModel(rawModel: unknown): string {
  if (typeof rawModel !== 'string') return DEFAULT_GEMINI_MODEL;
  const cleaned = rawModel.trim().replace(/^models\//, '');
  if (!cleaned || !MODEL_NAME_RE.test(cleaned)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return cleaned;
}

function extractUpstreamError(err: unknown): { status: number; message: string } {
  const fallback = { status: 502, message: 'Gemini 服务请求失败，请稍后重试' };
  if (!err || typeof err !== 'object') return fallback;
  const rec = err as { status?: number; statusCode?: number; message?: string };
  const rawStatus = Number(rec.status ?? rec.statusCode);
  const status =
    Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 502;
  const rawMsg = typeof rec.message === 'string' ? rec.message.trim() : '';
  return {
    status,
    message: rawMsg || fallback.message,
  };
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  app.use(express.json({ limit: '1mb' }));

  // Server-side Gemini move commentary route using process.env.GEMINI_API_KEY
  app.post('/api/gemini/commentary', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(500).json({
        error: '服务端未配置 GEMINI_API_KEY，请在 Settings > Secrets 中设置后重试',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      model?: unknown;
      system?: unknown;
      user?: unknown;
    };

    const userText = typeof body.user === 'string' ? body.user.trim() : '';
    const systemText = typeof body.system === 'string' ? body.system.trim() : '';
    if (!userText || userText.length > 8000 || systemText.length > 4000) {
      res.status(400).json({ error: '请求内容无效或超出长度限制' });
      return;
    }

    const model = sanitizeGeminiModel(body.model);

    try {
      const interaction = await ai.interactions.create({
        model,
        input: userText,
        ...(systemText ? { system_instruction: systemText } : {}),
        store: false,
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Gemini 未返回有效文本内容，请检查模型名称' });
        return;
      }

      res.json({ text });
    } catch (err) {
      const { status, message } = extractUpstreamError(err);
      res.status(status).json({ error: `HTTP ${status}：${message}` });
    }
  });

  // Server-side Gemini connectivity test route using process.env.GEMINI_API_KEY
  app.post('/api/gemini/test', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(500).json({
        error: '服务端未配置 GEMINI_API_KEY，请在 Settings > Secrets 中设置后重试',
      });
      return;
    }

    const body = (req.body ?? {}) as { model?: unknown };
    const model = sanitizeGeminiModel(body.model);

    try {
      const interaction = await ai.interactions.create({
        model,
        input: '测试连接',
        system_instruction: '你是一个连通性测试助手，请只回复「连接正常」。',
        store: false,
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Gemini 未返回有效文本内容，请检查模型名称' });
        return;
      }

      res.json({ text });
    } catch (err) {
      const { status, message } = extractUpstreamError(err);
      res.status(status).json({ error: `HTTP ${status}：${message}` });
    }
  });

  // Server-side Gemini model listing route using process.env.GEMINI_API_KEY
  app.get('/api/gemini/models', async (_req: Request, res: Response) => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(401).json({
        error: {
          status: 'UNAUTHENTICATED',
          message: '服务端未配置 GEMINI_API_KEY，请在 Settings > Secrets 中设置后重试',
        },
      });
      return;
    }

    try {
      const upstream = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
        {
          method: 'GET',
          headers: {
            'x-goog-api-key': apiKey,
            'User-Agent': 'aistudio-build',
            Accept: 'application/json',
          },
        }
      );

      const contentType = upstream.headers.get('content-type') || '';
      const rawText = await upstream.text();

      if (!upstream.ok) {
        if (contentType.toLowerCase().includes('json')) {
          res.status(upstream.status).type('application/json').send(rawText);
          return;
        }
        res.status(upstream.status).json({
          error: {
            status: `HTTP_${upstream.status}`,
            message: rawText.trim().slice(0, 200) || `Gemini 模型列表请求失败 (${upstream.status})`,
          },
        });
        return;
      }

      if (!contentType.toLowerCase().includes('json')) {
        res.status(502).json({
          error: {
            status: 'INVALID_CONTENT_TYPE',
            message: `Gemini 返回了非 JSON 响应 (${contentType || 'unknown'})`,
          },
        });
        return;
      }

      res.type('application/json').send(rawText);
    } catch (err) {
      const { status, message } = extractUpstreamError(err);
      res.status(status).json({ error: { status: `HTTP_${status}`, message } });
    }
  });

  // Proxy Chess.com recent & archived games (supports ?archive=YYYY/MM pagination)
  app.get('/api/chesscom/games/:username', async (req: Request, res: Response) => {
    const rawUser = String(req.params.username || '').trim().toLowerCase();
    if (!USERNAME_RE.test(rawUser)) {
      res.status(400).json({ error: 'Chess.com 用户名格式无效' });
      return;
    }

    const rawArchive = typeof req.query.archive === 'string' ? req.query.archive.trim() : '';

    try {
      // Load a specific older month archive when requested
      if (rawArchive) {
        if (!/^\d{4}\/(0[1-9]|1[0-2])$/.test(rawArchive)) {
          res.status(400).json({ error: '归档月份格式无效' });
          return;
        }
        const monthUrl = `https://api.chess.com/pub/player/${encodeURIComponent(rawUser)}/games/${rawArchive}`;
        const monthResp = await fetch(monthUrl, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        });
        if (monthResp.status === 404) {
          res.json({ games: [] });
          return;
        }
        if (!monthResp.ok) {
          res.status(monthResp.status).json({ error: `Chess.com 归档请求失败 (${monthResp.status})` });
          return;
        }
        const monthJson = (await monthResp.json()) as { games?: unknown[] };
        res.json({ games: Array.isArray(monthJson.games) ? monthJson.games : [] });
        return;
      }

      const archivesResp = await fetch(
        `https://api.chess.com/pub/player/${encodeURIComponent(rawUser)}/games/archives`,
        { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } }
      );

      if (archivesResp.status === 404) {
        res.status(404).json({ error: `未找到 Chess.com 用户 "${rawUser}"` });
        return;
      }
      if (!archivesResp.ok) {
        res.status(archivesResp.status).json({ error: `Chess.com API 请求失败 (${archivesResp.status})` });
        return;
      }

      const archivesJson = (await archivesResp.json()) as { archives?: string[] };
      const archives = Array.isArray(archivesJson.archives)
        ? archivesJson.archives.filter(
            (u): u is string =>
              typeof u === 'string' && u.startsWith('https://api.chess.com/pub/player/')
          )
        : [];
      if (archives.length === 0) {
        res.json({ games: [], archives: [], archiveIndex: -1 });
        return;
      }

      for (let i = archives.length - 1; i >= Math.max(0, archives.length - 12); i--) {
        const archiveUrl = archives[i];
        const monthResp = await fetch(archiveUrl, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        });
        if (!monthResp.ok) continue;
        const monthJson = (await monthResp.json()) as { games?: unknown[] };
        if (Array.isArray(monthJson.games) && monthJson.games.length > 0) {
          res.json({ games: monthJson.games, archives, archiveIndex: i });
          return;
        }
      }

      res.json({ games: [], archives, archiveIndex: -1 });
    } catch {
      res.status(502).json({ error: '连接 Chess.com API 失败，请稍后重试' });
    }
  });

  // Proxy Chess.com player profile for avatar URL
  app.get('/api/chesscom/player/:username', async (req: Request, res: Response) => {
    const rawUser = String(req.params.username || '').trim().toLowerCase();
    if (!USERNAME_RE.test(rawUser)) {
      res.status(400).json({ error: 'Invalid username' });
      return;
    }

    try {
      const resp = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(rawUser)}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      });
      if (!resp.ok) {
        res.status(resp.status).json({ avatar: null });
        return;
      }
      const data = (await resp.json()) as { username?: string; avatar?: string };
      res.json({
        username: data.username ?? rawUser,
        avatar: typeof data.avatar === 'string' ? data.avatar : null,
      });
    } catch {
      res.status(502).json({ avatar: null });
    }
  });

  // Proxy Lichess recent & paginated games NDJSON (supports ?max=20&until=<ms>)
  app.get('/api/lichess/games/:username', async (req: Request, res: Response) => {
    const rawUser = String(req.params.username || '').trim();
    if (!USERNAME_RE.test(rawUser)) {
      res.status(400).json({ error: 'Lichess 用户名格式无效' });
      return;
    }

    const parsedMax = Number(req.query.max);
    const max = Number.isFinite(parsedMax) && parsedMax > 0 ? Math.min(50, Math.floor(parsedMax)) : 20;
    const rawUntil = req.query.until;
    const parsedUntil = typeof rawUntil === 'string' && /^\d+$/.test(rawUntil) ? Number(rawUntil) : NaN;

    const params = new URLSearchParams({
      max: String(max),
      pgnInJson: 'true',
      opening: 'true',
    });
    if (Number.isFinite(parsedUntil) && parsedUntil > 0) {
      params.set('until', String(parsedUntil));
    }

    try {
      const resp = await fetch(
        `https://lichess.org/api/games/user/${encodeURIComponent(rawUser)}?${params.toString()}`,
        {
          headers: {
            Accept: 'application/x-ndjson',
            'User-Agent': USER_AGENT,
          },
        }
      );

      if (resp.status === 404) {
        res.status(404).json({ error: `未找到 Lichess 用户 "${rawUser}"` });
        return;
      }
      if (!resp.ok) {
        res.status(resp.status).json({ error: `Lichess API 请求失败 (${resp.status})` });
        return;
      }

      const text = await resp.text();
      res.type('application/x-ndjson').send(text);
    } catch {
      res.status(502).json({ error: '连接 Lichess API 失败，请稍后重试' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Flint Chess server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
