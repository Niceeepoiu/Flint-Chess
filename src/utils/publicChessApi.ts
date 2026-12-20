import type { ImportedGamePreview } from '../types/chess';
import { extractChessComArchiveYm, parseChessComGames, parseLichessNdjson } from './chessLogic';

export interface ChessComFetchResult {
  games: ImportedGamePreview[];
  archives: string[];
  archiveIndex: number;
}

export interface LichessFetchResult {
  games: ImportedGamePreview[];
}

function isHtmlPayload(contentType: string, bodyText: string): boolean {
  const lowerCt = contentType.toLowerCase();
  if (lowerCt.includes('text/html') || lowerCt.includes('application/xhtml+xml')) {
    return true;
  }
  const trimmed = bodyText.trimStart();
  return (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html')
  );
}

function formatRawError(err: unknown): string {
  if (err instanceof Error) {
    return err.message ? `${err.name}: ${err.message}` : err.name;
  }
  return String(err);
}

export function throwForBadResponse(resp: Response, platform: string): never {
  if (resp.status === 404) {
    throw new Error(`未找到该 ${platform} 用户`);
  }
  if (resp.status === 429) {
    throw new Error('请求过于频繁（429），请稍后再试');
  }
  throw new Error(`${platform} API 请求失败 (${resp.status})`);
}

class NetworkOrCorsError extends Error {
  public readonly cause: unknown;
  public readonly detail: string;
  constructor(platform: string, cause: unknown) {
    const detail = formatRawError(cause);
    super(
      platform === 'Chess.com'
        ? `无法直连 Chess.com 接口（${detail}，常见为浏览器 CORS 或 Cloudflare 安全拦截），请稍后重试或改用 PGN 粘贴导入`
        : `无法连接 ${platform} 接口（${detail}），请检查网络或稍后重试`
    );
    this.name = 'NetworkOrCorsError';
    this.cause = cause;
    this.detail = detail;
  }
}

/**
 * Safely reads and validates a JSON response so SPA HTML fallbacks or error pages
 * never throw cryptic `Unexpected token '<'` syntax errors.
 * Note: callers pass no extra headers/credentials for Chess.com so CORS preflight is avoided.
 */
export async function fetchValidatedJson<T>(
  url: string,
  platform: string,
  init?: RequestInit
): Promise<T> {
  let resp: Response;
  try {
    resp = init ? await fetch(url, init) : await fetch(url);
  } catch (err) {
    console.error(`[Flint Chess] Failed to fetch ${platform} URL:`, url, err);
    throw new NetworkOrCorsError(platform, err);
  }

  if (!resp.ok) {
    throwForBadResponse(resp, platform);
  }

  const contentType = resp.headers.get('content-type') || '';
  const text = await resp.text();
  if (isHtmlPayload(contentType, text)) {
    const hint = platform === 'Chess.com' ? '（可能被安全验证页拦截），请稍后重试或改用 PGN 粘贴导入' : '';
    throw new Error(`${platform} 返回了非 JSON 内容${hint}`);
  }
  if (!text.trim()) {
    throw new Error(`${platform} 返回了空响应，请稍后重试`);
  }
  try {
    return JSON.parse(text) as T;
  } catch (err) {
    console.error(`[Flint Chess] Failed to parse ${platform} JSON:`, url, err);
    throw new Error(`外部棋谱接口请求失败：无法解析 ${platform} 响应数据`);
  }
}

/**
 * Safely reads and validates a Lichess NDJSON (or JSON array) response.
 */
export async function fetchValidatedLichessText(
  url: string,
  init?: RequestInit
): Promise<string> {
  let resp: Response;
  try {
    resp = init ? await fetch(url, init) : await fetch(url);
  } catch (err) {
    console.error('[Flint Chess] Failed to fetch Lichess URL:', url, err);
    throw new Error('无法连接 Lichess 接口，请检查网络或稍后重试');
  }

  if (!resp.ok) {
    throwForBadResponse(resp, 'Lichess');
  }

  const contentType = resp.headers.get('content-type') || '';
  const text = await resp.text();
  if (isHtmlPayload(contentType, text)) {
    throw new Error('外部棋谱接口请求失败：Lichess 返回了非预期页面内容');
  }
  return text;
}

interface ProxyFallbackResult<T> {
  data: T | null;
  errors: string[];
}

/**
 * Tries ordered same-origin proxy endpoints (Express `/api/chesscom/...` and
 * Netlify Functions `/.netlify/functions/chesscom-...`) when direct browser fetch
 * hits a CORS/Cloudflare challenge. Strictly rejects SPA HTML fallbacks.
 */
async function tryChessComProxyFallbacks<T>(paths: string[]): Promise<ProxyFallbackResult<T>> {
  const errors: string[] = [];

  for (const path of paths) {
    try {
      const resp = await fetch(path);
      if (resp.status === 404) {
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
          throwForBadResponse(resp, 'Chess.com');
        }
        errors.push(`${path} -> HTTP 404`);
        continue;
      }
      if (resp.status === 429) {
        throwForBadResponse(resp, 'Chess.com');
      }
      if (!resp.ok) {
        errors.push(`${path} -> HTTP ${resp.status}`);
        continue;
      }
      const contentType = resp.headers.get('content-type') || '';
      const text = await resp.text();
      if (isHtmlPayload(contentType, text)) {
        errors.push(`${path} -> SPA 回退 HTML`);
        continue;
      }
      if (!text.trim()) {
        errors.push(`${path} -> 空响应`);
        continue;
      }
      return { data: JSON.parse(text) as T, errors };
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message.includes('未找到该 Chess.com 用户') || err.message.includes('请求过于频繁'))
      ) {
        throw err;
      }
      const detail = formatRawError(err);
      errors.push(`${path} -> ${detail}`);
      console.error('[Flint Chess] Chess.com proxy fallback failed:', path, err);
    }
  }

  return { data: null, errors };
}

function buildChessComFallbackError(directDetail: string, proxyErrors: string[]): Error {
  const allReasons = [`直连: ${directDetail}`, ...proxyErrors].join('；');
  console.error('[Flint Chess] All Chess.com fetch tiers failed:', allReasons);
  const summary = proxyErrors.length > 0 ? `${directDetail}；代理: ${proxyErrors.join(' / ')}` : directDetail;
  return new Error(
    `Chess.com 直连及代理均失败（${summary}，常见为浏览器 CORS 或 Cloudflare 安全拦截），请稍后重试或改用 PGN 粘贴导入`
  );
}

/**
 * Directly fetches a Chess.com user's latest non-empty monthly public games archive
 * using a clean `fetch(url)` (no custom headers / credentials to prevent CORS preflight).
 * Falls back cleanly to same-origin `/api/chesscom/games/...` and Netlify Function
 * `/.netlify/functions/chesscom-games?username=...` if the browser is blocked by Cloudflare / CORS.
 */
export async function fetchChessComLatestGames(username: string): Promise<ChessComFetchResult> {
  const user = username.trim().toLowerCase();
  if (!user) {
    throw new Error('请输入 Chess.com 用户名');
  }

  const encodedUser = encodeURIComponent(user);
  const archivesUrl = `https://api.chess.com/pub/player/${encodedUser}/games/archives`;

  try {
    const archivesJson = await fetchValidatedJson<{ archives?: unknown }>(archivesUrl, 'Chess.com');
    const archives = Array.isArray(archivesJson.archives)
      ? archivesJson.archives.filter((u): u is string => typeof u === 'string' && u.length > 0)
      : [];

    if (archives.length === 0) {
      throw new Error('该 Chess.com 用户暂无公开对局');
    }

    for (let idx = archives.length - 1; idx >= 0; idx--) {
      const ym = extractChessComArchiveYm(archives[idx]);
      const archiveUrl = ym
        ? `https://api.chess.com/pub/player/${encodedUser}/games/${ym}`
        : archives[idx];
      const monthJson = await fetchValidatedJson<{ games?: unknown[] }>(archiveUrl, 'Chess.com');
      const parsed = parseChessComGames(Array.isArray(monthJson.games) ? monthJson.games : []);
      if (parsed.length > 0) {
        return {
          games: parsed,
          archives,
          archiveIndex: idx,
        };
      }
    }

    return {
      games: [],
      archives,
      archiveIndex: -1,
    };
  } catch (err) {
    if (err instanceof NetworkOrCorsError) {
      const fallback = await tryChessComProxyFallbacks<{
        games?: unknown[];
        archives?: string[];
        archiveIndex?: number;
      }>([
        `/api/chesscom/games/${encodedUser}`,
        `/.netlify/functions/chesscom-games?username=${encodedUser}`,
      ]);
      if (fallback.data) {
        const archives = Array.isArray(fallback.data.archives) ? fallback.data.archives : [];
        const parsed = parseChessComGames(Array.isArray(fallback.data.games) ? fallback.data.games : []);
        if (archives.length === 0 && parsed.length === 0) {
          throw new Error('该 Chess.com 用户暂无公开对局');
        }
        return {
          games: parsed,
          archives,
          archiveIndex: typeof fallback.data.archiveIndex === 'number' ? fallback.data.archiveIndex : -1,
        };
      }
      throw buildChessComFallbackError(err.detail, fallback.errors);
    }
    throw err;
  }
}

/**
 * Directly fetches a specific YYYY/MM archive month from Chess.com public API,
 * with clean fallback to same-origin `/api/chesscom/games/...` and Netlify Function
 * when CORS/Cloudflare blocks the browser.
 */
export async function fetchChessComArchiveByYm(
  username: string,
  ym: string
): Promise<ImportedGamePreview[]> {
  const user = username.trim().toLowerCase();
  const cleanYm = ym.trim();
  const encodedUser = encodeURIComponent(user);
  const encodedYm = encodeURIComponent(cleanYm);
  const archiveUrl = `https://api.chess.com/pub/player/${encodedUser}/games/${cleanYm}`;
  try {
    const monthJson = await fetchValidatedJson<{ games?: unknown[] }>(archiveUrl, 'Chess.com');
    return parseChessComGames(Array.isArray(monthJson.games) ? monthJson.games : []);
  } catch (err) {
    if (err instanceof NetworkOrCorsError) {
      const fallback = await tryChessComProxyFallbacks<{ games?: unknown[] }>([
        `/api/chesscom/games/${encodedUser}?archive=${encodedYm}`,
        `/.netlify/functions/chesscom-games?username=${encodedUser}&archive=${encodedYm}`,
      ]);
      if (fallback.data) {
        return parseChessComGames(Array.isArray(fallback.data.games) ? fallback.data.games : []);
      }
      throw buildChessComFallbackError(err.detail, fallback.errors);
    }
    throw err;
  }
}

/**
 * Best-effort avatar fetch for Chess.com players (pure direct fetch first, silent fallback to proxy).
 */
export async function fetchChessComPlayerAvatar(username: string): Promise<string | undefined> {
  const user = username.trim().toLowerCase();
  if (!user || user === '?' || user === 'white' || user === 'black') return undefined;
  const encodedUser = encodeURIComponent(user);
  try {
    const url = `https://api.chess.com/pub/player/${encodedUser}`;
    const json = await fetchValidatedJson<{ avatar?: unknown }>(url, 'Chess.com');
    return typeof json.avatar === 'string' && json.avatar.startsWith('http')
      ? json.avatar
      : undefined;
  } catch (err) {
    if (err instanceof NetworkOrCorsError) {
      const fallback = await tryChessComProxyFallbacks<{ avatar?: unknown }>([
        `/api/chesscom/player/${encodedUser}`,
        `/.netlify/functions/chesscom-player?username=${encodedUser}`,
      ]);
      if (fallback.data && typeof fallback.data.avatar === 'string' && fallback.data.avatar.startsWith('http')) {
        return fallback.data.avatar;
      }
    }
    return undefined;
  }
}

/**
 * Parses either NDJSON lines or a JSON array response returned by Lichess.
 */
export function parseLichessGamesPayload(rawText: string): ImportedGamePreview[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed) as unknown[];
      if (Array.isArray(arr)) {
        return parseLichessNdjson(arr.map((item) => JSON.stringify(item)).join('\n'));
      }
    } catch {
      return [];
    }
  }
  return parseLichessNdjson(rawText);
}

/**
 * Directly fetches public games for a Lichess user via the official CORS API.
 */
export async function fetchLichessPublicGames(
  username: string,
  opts: { max?: number; until?: number } = {}
): Promise<LichessFetchResult> {
  const user = username.trim();
  if (!user) {
    throw new Error('请输入 Lichess 用户名');
  }
  const max = Math.min(100, Math.max(1, Math.round(opts.max ?? 20)));
  const params = new URLSearchParams({
    max: String(max),
    pgnInJson: 'true',
    opening: 'true',
    clocks: 'true',
  });
  if (typeof opts.until === 'number' && Number.isFinite(opts.until) && opts.until > 0) {
    params.set('until', String(Math.floor(opts.until)));
  }

  const url = `https://lichess.org/api/games/user/${encodeURIComponent(user)}?${params.toString()}`;
  const text = await fetchValidatedLichessText(url, {
    headers: { Accept: 'application/x-ndjson' },
  });
  return {
    games: parseLichessGamesPayload(text),
  };
}
