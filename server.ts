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

  const NON_TEXT_GEMINI_MODEL_RE =
    /(^|[-_/])(embedding|text-embedding|aqa|imagen|veo|tts|native-audio)([-_/]|$)/i;

  function isBlockedPrivateHost(hostname: string): boolean {
    const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return true;
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return true;
    }
    const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      ) {
        return true;
      }
    }
    if (
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:') ||
      host.startsWith('::ffff:127.') ||
      host.startsWith('::ffff:10.') ||
      host.startsWith('::ffff:169.254.') ||
      host.startsWith('::ffff:192.168.')
    ) {
      return true;
    }
    return false;
  }

  function validateProxyBaseUrl(rawUrl: unknown): URL {
    if (typeof rawUrl !== 'string') {
      throw new Error('请先填写完整的 API 接口地址（必须以 http:// 或 https:// 开头）');
    }
    const trimmed = rawUrl.trim();
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
      throw new Error('API 接口地址格式无效，必须以 http:// 或 https:// 开头');
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('API 接口地址格式无效，必须以 http:// 或 https:// 开头');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('仅支持 http:// 或 https:// 协议的接口地址');
    }
    if (isBlockedPrivateHost(parsed.hostname)) {
      throw new Error('代理出于安全限制不允许访问本地或内网地址');
    }
    return parsed;
  }

  function summarizeUpstreamText(raw: string, maxLen = 120): string {
    const clean = raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return '';
    return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1).trimEnd()}…`;
  }

  function buildGeminiBasePath(url: URL): string {
    const cleaned = url.pathname
      .replace(/\/+$/, '')
      .replace(/\/openai\/chat\/completions$/i, '')
      .replace(/\/chat\/completions$/i, '')
      .replace(/\/openai$/i, '')
      .replace(/\/models(?:\/[^/]+:generateContent)?$/i, '');
    return cleaned || '/v1beta';
  }

  // Same-origin AI model listing proxy (matches Cloudflare Worker /api/ai/models contract)
  app.post('/api/ai/models', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { baseUrl?: unknown; apiKey?: unknown };
    let baseUrl: URL;
    try {
      baseUrl = validateProxyBaseUrl(body.baseUrl);
    } catch (err) {
      res.status(400).json({
        error: { status: 'INVALID_URL', message: err instanceof Error ? err.message : '接口地址无效' },
      });
      return;
    }

    const gemini = baseUrl.hostname.toLowerCase().includes('generativelanguage.googleapis.com');
    const suppliedKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const apiKey = suppliedKey || (gemini ? (process.env.GEMINI_API_KEY || '').trim() : '');
    if (!apiKey) {
      res.status(401).json({
        error: { status: 'UNAUTHENTICATED', message: '缺少 API 密钥，请先填写 API Key' },
      });
      return;
    }

    const targetUrl = new URL(baseUrl.toString());
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (gemini) {
      targetUrl.pathname = `${buildGeminiBasePath(baseUrl)}/models`;
      targetUrl.search = 'pageSize=200';
      headers['x-goog-api-key'] = apiKey;
      headers['User-Agent'] = 'aistudio-build';
    } else {
      const cleanPath = baseUrl.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
      targetUrl.pathname = cleanPath.endsWith('/models') ? cleanPath : `${cleanPath}/models`;
      targetUrl.search = '';
      headers.Authorization = `Bearer ${apiKey}`;
    }

    try {
      const upstream = await fetch(targetUrl.toString(), { method: 'GET', headers });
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
            message: summarizeUpstreamText(rawText, 120) || `上游请求失败 (${upstream.status})`,
          },
        });
        return;
      }
      if (!contentType.toLowerCase().includes('json')) {
        res.status(502).json({
          error: {
            status: 'INVALID_CONTENT_TYPE',
            message: `上游返回了非 JSON 内容（${summarizeUpstreamText(rawText, 120) || contentType || '未知'}）`,
          },
        });
        return;
      }
      const parsed = JSON.parse(rawText) as { models?: Array<{ name?: string; supportedGenerationMethods?: string[] }> };
      if (gemini) {
        const ids = new Set<string>();
        for (const item of Array.isArray(parsed.models) ? parsed.models : []) {
          if (!Array.isArray(item?.supportedGenerationMethods) || !item.supportedGenerationMethods.includes('generateContent')) {
            continue;
          }
          const id = typeof item?.name === 'string' ? item.name.trim().replace(/^models\//, '') : '';
          if (!id || NON_TEXT_GEMINI_MODEL_RE.test(id)) continue;
          ids.add(id);
        }
        res.json({
          models: Array.from(ids)
            .sort((a, b) => a.localeCompare(b))
            .map((id) => ({ name: `models/${id}`, supportedGenerationMethods: ['generateContent'] })),
        });
        return;
      }
      res.json(parsed);
    } catch (err) {
      res.status(502).json({
        error: {
          status: 'UPSTREAM_ERROR',
          message: err instanceof Error ? err.message : '代理连接上游接口失败',
        },
      });
    }
  });

  // Same-origin AI chat/commentary proxy (matches Cloudflare Worker /api/ai/chat contract)
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      baseUrl?: unknown;
      apiKey?: unknown;
      model?: unknown;
      system?: unknown;
      user?: unknown;
      temperature?: unknown;
      maxTokens?: unknown;
    };
    let baseUrl: URL;
    try {
      baseUrl = validateProxyBaseUrl(body.baseUrl);
    } catch (err) {
      res.status(400).json({
        error: { status: 'INVALID_URL', message: err instanceof Error ? err.message : '接口地址无效' },
      });
      return;
    }

    const rawModel = typeof body.model === 'string' ? body.model.trim().replace(/^models\//, '') : '';
    if (!rawModel || !/^[a-zA-Z0-9._:/-]{1,120}$/.test(rawModel)) {
      res.status(400).json({ error: { status: 'BAD_REQUEST', message: '请先拉取并选择有效的模型名称' } });
      return;
    }

    const userText = typeof body.user === 'string' ? body.user.trim() : '';
    const systemText = typeof body.system === 'string' ? body.system.trim() : '';
    if (!userText || userText.length > 8000 || systemText.length > 4000) {
      res.status(400).json({ error: { status: 'BAD_REQUEST', message: '请求内容无效或超出长度限制' } });
      return;
    }

    const gemini = baseUrl.hostname.toLowerCase().includes('generativelanguage.googleapis.com');
    const suppliedKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const apiKey = suppliedKey || (gemini ? (process.env.GEMINI_API_KEY || '').trim() : '');
    if (!apiKey) {
      res.status(401).json({
        error: { status: 'UNAUTHENTICATED', message: '缺少 API 密钥，请先填写 API Key' },
      });
      return;
    }

    const temperature =
      typeof body.temperature === 'number' && Number.isFinite(body.temperature)
        ? Math.min(2, Math.max(0, body.temperature))
        : 0.65;
    const maxTokens =
      typeof body.maxTokens === 'number' && Number.isFinite(body.maxTokens)
        ? Math.min(2048, Math.max(16, Math.round(body.maxTokens)))
        : 280;

    const targetUrl = new URL(baseUrl.toString());
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    let upstreamBody: string;

    if (gemini) {
      targetUrl.pathname = `${buildGeminiBasePath(baseUrl)}/models/${encodeURIComponent(rawModel)}:generateContent`;
      targetUrl.search = '';
      headers['x-goog-api-key'] = apiKey;
      headers['User-Agent'] = 'aistudio-build';
      upstreamBody = JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
        generationConfig: { temperature, maxOutputTokens: maxTokens },
      });
    } else {
      const cleanPath = baseUrl.pathname.replace(/\/+$/, '');
      targetUrl.pathname = cleanPath.endsWith('/chat/completions')
        ? cleanPath
        : `${cleanPath}/chat/completions`;
      targetUrl.search = '';
      headers.Authorization = `Bearer ${apiKey}`;
      upstreamBody = JSON.stringify({
        model: rawModel,
        temperature,
        max_tokens: maxTokens,
        messages: [
          ...(systemText ? [{ role: 'system', content: systemText }] : []),
          { role: 'user', content: userText },
        ],
      });
    }

    try {
      const upstream = await fetch(targetUrl.toString(), {
        method: 'POST',
        headers,
        body: upstreamBody,
      });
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
            message: summarizeUpstreamText(rawText, 120) || `上游请求失败 (${upstream.status})`,
          },
        });
        return;
      }
      if (!contentType.toLowerCase().includes('json')) {
        res.status(502).json({
          error: {
            status: 'INVALID_CONTENT_TYPE',
            message: `上游返回了非 JSON 内容（${summarizeUpstreamText(rawText, 120) || contentType || '未知'}）`,
          },
        });
        return;
      }
      const data = JSON.parse(rawText) as {
        choices?: Array<{ message?: { content?: string } }>;
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = gemini
        ? (data?.candidates?.[0]?.content?.parts || [])
            .map((p) => (typeof p?.text === 'string' ? p.text : ''))
            .join('')
            .trim()
        : (data?.choices?.[0]?.message?.content || '').trim();
      if (!text) {
        res.status(502).json({
          error: { status: 'EMPTY_RESPONSE', message: '接口未返回有效文本，请检查模型名称' },
        });
        return;
      }
      res.json({ text });
    } catch (err) {
      res.status(502).json({
        error: {
          status: 'UPSTREAM_ERROR',
          message: err instanceof Error ? err.message : '代理连接上游接口失败',
        },
      });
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
