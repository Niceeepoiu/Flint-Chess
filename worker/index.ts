interface WorkerAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: WorkerAssetsBinding;
  GEMINI_API_KEY?: string;
}

const USER_AGENT = 'FlintChess/1.0 (https://github.com/flintchess)';
const USERNAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const ARCHIVE_YM_RE = /^\d{4}\/(0[1-9]|1[0-2])$/;
const MODEL_NAME_RE = /^[a-zA-Z0-9._:/-]{1,120}$/;
const NON_TEXT_GEMINI_MODEL_RE =
  /(^|[-_/])(embedding|text-embedding|aqa|imagen|veo|tts|native-audio)([-_/]|$)/i;

function buildCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Max-Age': '86400',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
  } else {
    headers['Access-Control-Allow-Origin'] = '*';
  }
  return headers;
}

function jsonResponse(
  request: Request,
  body: unknown,
  status = 200
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...buildCorsHeaders(request),
    },
  });
}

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

  // IPv4 private / loopback / link-local / metadata ranges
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

  // IPv6 unique local / link-local prefixes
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

function isGeminiHost(url: URL): boolean {
  return url.hostname.toLowerCase().includes('generativelanguage.googleapis.com');
}

function summarizeText(raw: string, maxLen = 120): string {
  const clean = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function extractUpstreamErrorMsg(contentType: string, rawText: string, status: number): string {
  if (contentType.toLowerCase().includes('json') || rawText.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawText) as {
        error?: { message?: string; status?: string } | string;
        message?: string;
      };
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim().slice(0, 200);
      }
      const errObj =
        typeof parsed?.error === 'object' && parsed.error !== null ? parsed.error : null;
      const msg = errObj?.message?.trim() || parsed?.message?.trim() || '';
      const errStatus = errObj?.status?.trim() || '';
      if (msg && errStatus && !msg.includes(errStatus)) {
        return `${errStatus}: ${msg}`.slice(0, 200);
      }
      if (msg) return msg.slice(0, 200);
    } catch {
      // fall through
    }
  }
  const summary = summarizeText(rawText, 120);
  return summary || `上游接口请求失败 (${status})`;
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

function filterGeminiTextModels(data: unknown): string[] {
  if (!data || typeof data !== 'object') return [];
  const rawModels = (data as { models?: unknown }).models;
  if (!Array.isArray(rawModels)) return [];

  const ids = new Set<string>();
  for (const item of rawModels) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { name?: unknown; supportedGenerationMethods?: unknown };
    const methods = Array.isArray(rec.supportedGenerationMethods)
      ? rec.supportedGenerationMethods
      : [];
    if (!methods.includes('generateContent')) continue;
    if (typeof rec.name !== 'string') continue;
    const id = rec.name.trim().replace(/^models\//, '');
    if (!id || NON_TEXT_GEMINI_MODEL_RE.test(id)) continue;
    ids.add(id);
  }
  return Array.from(ids).sort((a, b) => a.localeCompare(b));
}

async function handleAiModelsProxy(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(request, { error: { status: 'METHOD_NOT_ALLOWED', message: '请使用 POST 方法' } }, 405);
  }

  let body: { baseUrl?: unknown; apiKey?: unknown };
  try {
    body = (await request.json()) as { baseUrl?: unknown; apiKey?: unknown };
  } catch {
    return jsonResponse(request, { error: { status: 'BAD_REQUEST', message: '请求体必须为合法 JSON' } }, 400);
  }

  let baseUrl: URL;
  try {
    baseUrl = validateProxyBaseUrl(body.baseUrl);
  } catch (err) {
    return jsonResponse(
      request,
      { error: { status: 'INVALID_URL', message: err instanceof Error ? err.message : '接口地址无效' } },
      400
    );
  }

  const gemini = isGeminiHost(baseUrl);
  const suppliedKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const apiKey = suppliedKey || (gemini ? (env.GEMINI_API_KEY || '').trim() : '');

  if (!apiKey) {
    return jsonResponse(
      request,
      { error: { status: 'UNAUTHENTICATED', message: '缺少 API 密钥，请先填写 API Key' } },
      401
    );
  }

  const targetUrl = new URL(baseUrl.toString());
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (gemini) {
    targetUrl.pathname = `${buildGeminiBasePath(baseUrl)}/models`;
    targetUrl.search = 'pageSize=200';
    headers['x-goog-api-key'] = apiKey;
  } else {
    const cleanPath = baseUrl.pathname
      .replace(/\/+$/, '')
      .replace(/\/chat\/completions$/i, '');
    targetUrl.pathname = cleanPath.endsWith('/models') ? cleanPath : `${cleanPath}/models`;
    targetUrl.search = '';
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const upstream = await fetch(targetUrl.toString(), { method: 'GET', headers });
    const contentType = upstream.headers.get('content-type') || '';
    const rawText = await upstream.text();

    if (!upstream.ok) {
      return jsonResponse(
        request,
        {
          error: {
            status: `HTTP_${upstream.status}`,
            message: extractUpstreamErrorMsg(contentType, rawText, upstream.status),
          },
        },
        upstream.status
      );
    }

    if (!contentType.toLowerCase().includes('json')) {
      return jsonResponse(
        request,
        {
          error: {
            status: 'INVALID_CONTENT_TYPE',
            message: `上游返回了非 JSON 内容（${summarizeText(rawText, 120) || contentType || '未知'}）`,
          },
        },
        502
      );
    }

    const parsed = JSON.parse(rawText) as unknown;
    if (gemini) {
      const ids = filterGeminiTextModels(parsed);
      return jsonResponse(request, {
        models: ids.map((id) => ({
          name: `models/${id}`,
          supportedGenerationMethods: ['generateContent'],
        })),
      });
    }

    return jsonResponse(request, parsed);
  } catch (err) {
    return jsonResponse(
      request,
      {
        error: {
          status: 'UPSTREAM_ERROR',
          message: err instanceof Error ? err.message : '代理连接上游接口失败',
        },
      },
      502
    );
  }
}

async function handleAiChatProxy(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(request, { error: { status: 'METHOD_NOT_ALLOWED', message: '请使用 POST 方法' } }, 405);
  }

  let body: {
    baseUrl?: unknown;
    apiKey?: unknown;
    model?: unknown;
    system?: unknown;
    user?: unknown;
    temperature?: unknown;
    maxTokens?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse(request, { error: { status: 'BAD_REQUEST', message: '请求体必须为合法 JSON' } }, 400);
  }

  let baseUrl: URL;
  try {
    baseUrl = validateProxyBaseUrl(body.baseUrl);
  } catch (err) {
    return jsonResponse(
      request,
      { error: { status: 'INVALID_URL', message: err instanceof Error ? err.message : '接口地址无效' } },
      400
    );
  }

  const rawModel = typeof body.model === 'string' ? body.model.trim().replace(/^models\//, '') : '';
  if (!rawModel || !MODEL_NAME_RE.test(rawModel)) {
    return jsonResponse(
      request,
      { error: { status: 'BAD_REQUEST', message: '请先拉取并选择有效的模型名称' } },
      400
    );
  }

  const userText = typeof body.user === 'string' ? body.user.trim() : '';
  const systemText = typeof body.system === 'string' ? body.system.trim() : '';
  if (!userText || userText.length > 8000 || systemText.length > 4000) {
    return jsonResponse(
      request,
      { error: { status: 'BAD_REQUEST', message: '请求内容无效或超出长度限制' } },
      400
    );
  }

  const gemini = isGeminiHost(baseUrl);
  const suppliedKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const apiKey = suppliedKey || (gemini ? (env.GEMINI_API_KEY || '').trim() : '');

  if (!apiKey) {
    return jsonResponse(
      request,
      { error: { status: 'UNAUTHENTICATED', message: '缺少 API 密钥，请先填写 API Key' } },
      401
    );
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
    upstreamBody = JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: userText }] }],
      ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
      },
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
      return jsonResponse(
        request,
        {
          error: {
            status: `HTTP_${upstream.status}`,
            message: extractUpstreamErrorMsg(contentType, rawText, upstream.status),
          },
        },
        upstream.status
      );
    }

    if (!contentType.toLowerCase().includes('json')) {
      return jsonResponse(
        request,
        {
          error: {
            status: 'INVALID_CONTENT_TYPE',
            message: `上游返回了非 JSON 内容（${summarizeText(rawText, 120) || contentType || '未知'}）`,
          },
        },
        502
      );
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
      return jsonResponse(
        request,
        { error: { status: 'EMPTY_RESPONSE', message: '接口未返回有效文本，请检查模型名称' } },
        502
      );
    }

    return jsonResponse(request, { text });
  } catch (err) {
    return jsonResponse(
      request,
      {
        error: {
          status: 'UPSTREAM_ERROR',
          message: err instanceof Error ? err.message : '代理连接上游接口失败',
        },
      },
      502
    );
  }
}

async function handleGeminiServerShortcut(
  request: Request,
  env: WorkerEnv,
  mode: 'models' | 'test' | 'commentary'
): Promise<Response> {
  if (mode === 'models') {
    const fakeReq = new Request(request.url, {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify({
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        apiKey: (env.GEMINI_API_KEY || '').trim(),
      }),
    });
    return handleAiModelsProxy(fakeReq, env);
  }

  let body: { model?: unknown; system?: unknown; user?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse(request, { error: { status: 'BAD_REQUEST', message: '请求体必须为合法 JSON' } }, 400);
  }

  const fakeReq = new Request(request.url, {
    method: 'POST',
    headers: request.headers,
    body: JSON.stringify({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      apiKey: (env.GEMINI_API_KEY || '').trim(),
      model: body.model,
      system:
        mode === 'test'
          ? '你是一个连通性测试助手，请只回复「连接正常」。'
          : body.system,
      user: mode === 'test' ? '测试连接' : body.user,
      temperature: mode === 'test' ? 0 : 0.65,
      maxTokens: mode === 'test' ? 32 : 280,
    }),
  });
  return handleAiChatProxy(fakeReq, env);
}

async function handleChessComGames(request: Request, url: URL): Promise<Response> {
  const match = url.pathname.match(/^\/api\/chesscom\/games\/([^/]+)$/);
  const rawUser = decodeURIComponent(match?.[1] || '').trim().toLowerCase();
  if (!USERNAME_RE.test(rawUser)) {
    return jsonResponse(request, { error: 'Chess.com 用户名格式无效' }, 400);
  }
  const rawArchive = (url.searchParams.get('archive') || '').trim();
  const headers = { 'User-Agent': USER_AGENT, Accept: 'application/json' };

  try {
    if (rawArchive) {
      if (!ARCHIVE_YM_RE.test(rawArchive)) {
        return jsonResponse(request, { error: '归档月份格式无效' }, 400);
      }
      const resp = await fetch(
        `https://api.chess.com/pub/player/${encodeURIComponent(rawUser)}/games/${rawArchive}`,
        { headers }
      );
      if (resp.status === 404) return jsonResponse(request, { games: [] });
      if (!resp.ok) return jsonResponse(request, { error: `Chess.com 归档请求失败 (${resp.status})` }, resp.status);
      const data = (await resp.json()) as { games?: unknown[] };
      return jsonResponse(request, { games: Array.isArray(data.games) ? data.games : [] });
    }

    const archivesResp = await fetch(
      `https://api.chess.com/pub/player/${encodeURIComponent(rawUser)}/games/archives`,
      { headers }
    );
    if (archivesResp.status === 404) {
      return jsonResponse(request, { error: `未找到 Chess.com 用户 "${rawUser}"` }, 404);
    }
    if (!archivesResp.ok) {
      return jsonResponse(request, { error: `Chess.com API 请求失败 (${archivesResp.status})` }, archivesResp.status);
    }
    const archivesJson = (await archivesResp.json()) as { archives?: string[] };
    const archives = Array.isArray(archivesJson.archives)
      ? archivesJson.archives.filter(
          (u): u is string =>
            typeof u === 'string' && u.startsWith('https://api.chess.com/pub/player/')
        )
      : [];
    for (let i = archives.length - 1; i >= Math.max(0, archives.length - 12); i--) {
      const monthResp = await fetch(archives[i], { headers });
      if (!monthResp.ok) continue;
      const monthJson = (await monthResp.json()) as { games?: unknown[] };
      if (Array.isArray(monthJson.games) && monthJson.games.length > 0) {
        return jsonResponse(request, { games: monthJson.games, archives, archiveIndex: i });
      }
    }
    return jsonResponse(request, { games: [], archives, archiveIndex: -1 });
  } catch {
    return jsonResponse(request, { error: '连接 Chess.com API 失败，请稍后重试' }, 502);
  }
}

async function handleChessComPlayer(request: Request, url: URL): Promise<Response> {
  const match = url.pathname.match(/^\/api\/chesscom\/player\/([^/]+)$/);
  const rawUser = decodeURIComponent(match?.[1] || '').trim().toLowerCase();
  if (!USERNAME_RE.test(rawUser)) {
    return jsonResponse(request, { error: 'Invalid username', avatar: null }, 400);
  }
  try {
    const resp = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(rawUser)}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    if (!resp.ok) return jsonResponse(request, { avatar: null }, resp.status);
    const data = (await resp.json()) as { username?: string; avatar?: string };
    return jsonResponse(request, {
      username: data.username ?? rawUser,
      avatar: typeof data.avatar === 'string' ? data.avatar : null,
    });
  } catch {
    return jsonResponse(request, { avatar: null }, 502);
  }
}

async function handleLichessGames(request: Request, url: URL): Promise<Response> {
  const match = url.pathname.match(/^\/api\/lichess\/games\/([^/]+)$/);
  const rawUser = decodeURIComponent(match?.[1] || '').trim();
  if (!USERNAME_RE.test(rawUser)) {
    return jsonResponse(request, { error: 'Lichess 用户名格式无效' }, 400);
  }
  const parsedMax = Number(url.searchParams.get('max'));
  const max = Number.isFinite(parsedMax) && parsedMax > 0 ? Math.min(50, Math.floor(parsedMax)) : 20;
  const rawUntil = url.searchParams.get('until') || '';
  const params = new URLSearchParams({ max: String(max), pgnInJson: 'true', opening: 'true' });
  if (/^\d+$/.test(rawUntil)) params.set('until', rawUntil);

  try {
    const resp = await fetch(
      `https://lichess.org/api/games/user/${encodeURIComponent(rawUser)}?${params.toString()}`,
      { headers: { Accept: 'application/x-ndjson', 'User-Agent': USER_AGENT } }
    );
    if (resp.status === 404) {
      return jsonResponse(request, { error: `未找到 Lichess 用户 "${rawUser}"` }, 404);
    }
    if (!resp.ok) {
      return jsonResponse(request, { error: `Lichess API 请求失败 (${resp.status})` }, resp.status);
    }
    const text = await resp.text();
    return new Response(text, {
      status: 200,
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        ...buildCorsHeaders(request),
      },
    });
  } catch {
    return jsonResponse(request, { error: '连接 Lichess API 失败，请稍后重试' }, 502);
  }
}

function isSpaNavigationRoute(pathname: string): boolean {
  if (pathname.startsWith('/api/')) return false;
  const lastSegment = pathname.split('/').pop() || '';
  return !lastSegment.includes('.');
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
      }
      if (pathname === '/api/ai/models') return handleAiModelsProxy(request, env);
      if (pathname === '/api/ai/chat') return handleAiChatProxy(request, env);
      if (pathname === '/api/gemini/models' && request.method === 'GET') {
        return handleGeminiServerShortcut(request, env, 'models');
      }
      if (pathname === '/api/gemini/test' && request.method === 'POST') {
        return handleGeminiServerShortcut(request, env, 'test');
      }
      if (pathname === '/api/gemini/commentary' && request.method === 'POST') {
        return handleGeminiServerShortcut(request, env, 'commentary');
      }
      if (pathname.startsWith('/api/chesscom/games/')) return handleChessComGames(request, url);
      if (pathname.startsWith('/api/chesscom/player/')) return handleChessComPlayer(request, url);
      if (pathname.startsWith('/api/lichess/games/')) return handleLichessGames(request, url);

      // Unknown API paths always return JSON 404 (never HTML SPA fallback)
      return jsonResponse(
        request,
        { error: { status: 'NOT_FOUND', message: `未找到 API 路由：${pathname}` } },
        404
      );
    }

    const assetResponse = await env.ASSETS.fetch(request);
    if (
      assetResponse.status === 404 &&
      (request.method === 'GET' || request.method === 'HEAD') &&
      isSpaNavigationRoute(pathname)
    ) {
      const indexUrl = new URL('/index.html', url.origin);
      const indexResp = await env.ASSETS.fetch(new Request(indexUrl.toString(), request));
      return new Response(indexResp.body, {
        status: 200,
        headers: indexResp.headers,
      });
    }

    return assetResponse;
  },
};
