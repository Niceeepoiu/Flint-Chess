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
  return trimmed.startsWith('<!doctype') || trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html');
}

export function throwForBadResponse(resp: Response, platform: string): never {
  if (resp.status === 404) {
    throw new Error(`未找到该 ${platform} 用户或暂无公开对局`);
  }
  if (resp.status === 429) {
    throw new Error(`${platform} 请求过于频繁，请稍后重试`);
  }
  throw new Error(`${platform} API 请求失败 (${resp.status})`);
}

/**
 * Safely reads and validates a JSON response so SPA HTML fallbacks or error pages
 * never throw cryptic `Unexpected token '<'` syntax errors.
 */
export async function fetchValidatedJson<T>(
  url: string,
  platform: string,
  init?: RequestInit
): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(url, init);
  } catch {
    throw new Error(`无法连接 ${platform} 接口，请检查网络或稍后重试`);
  }

  if (!resp.ok) {
    throwForBadResponse(resp, platform);
  }

  const contentType = resp.headers.get('content-type') || '';
  const text = await resp.text();
  if (isHtmlPayload(contentType, text)) {
    throw new Error(`外部棋谱接口请求失败：${platform} 返回了非 JSON 内容`);
  }
  if (!text.trim()) {
    throw new Error(`${platform} 返回了空响应，请稍后重试`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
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
    resp = await fetch(url, init);
  } catch {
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

/**
 * Directly fetches a Chess.com user's latest non-empty monthly public games archive
 * from the official public CORS API (no backend proxy required).
 */
export async function fetchChessComLatestGames(username: string): Promise<ChessComFetchResult> {
  const user = username.trim().toLowerCase();
  if (!user) {
    throw new Error('请输入 Chess.com 用户名');
  }

  const archivesUrl = `https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`;
  const archivesJson = await fetchValidatedJson<{ archives?: unknown }>(archivesUrl, 'Chess.com');
  const archives = Array.isArray(archivesJson.archives)
    ? archivesJson.archives.filter((u): u is string => typeof u === 'string' && u.length > 0)
    : [];

  if (archives.length === 0) {
    throw new Error(`未找到该 Chess.com 用户或暂无公开对局`);
  }

  for (let idx = archives.length - 1; idx >= 0; idx--) {
    const ym = extractChessComArchiveYm(archives[idx]);
    const archiveUrl = ym
      ? `https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/${ym}`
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
}

/**
 * Directly fetches a specific YYYY/MM archive month from Chess.com public CORS API.
 */
export async function fetchChessComArchiveByYm(
  username: string,
  ym: string
): Promise<ImportedGamePreview[]> {
  const user = username.trim().toLowerCase();
  const cleanYm = ym.trim();
  const archiveUrl = `https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/${cleanYm}`;
  const monthJson = await fetchValidatedJson<{ games?: unknown[] }>(archiveUrl, 'Chess.com');
  return parseChessComGames(Array.isArray(monthJson.games) ? monthJson.games : []);
}

/**
 * Best-effort direct avatar fetch for Chess.com players.
 */
export async function fetchChessComPlayerAvatar(username: string): Promise<string | undefined> {
  const user = username.trim().toLowerCase();
  if (!user || user === '?' || user === 'white' || user === 'black') return undefined;
  try {
    const url = `https://api.chess.com/pub/player/${encodeURIComponent(user)}`;
    const json = await fetchValidatedJson<{ avatar?: unknown }>(url, 'Chess.com');
    return typeof json.avatar === 'string' && json.avatar.startsWith('http')
      ? json.avatar
      : undefined;
  } catch {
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
