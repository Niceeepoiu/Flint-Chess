const USER_AGENT = 'FlintChess/1.0 (https://github.com/flintchess)';
const USERNAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const ARCHIVE_YM_RE = /^\d{4}\/(0[1-9]|1[0-2])$/;

const CORS_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: CORS_HEADERS });
}

export default async function handler(req) {
  const url = new URL(req.url);
  const queryUser = url.searchParams.get('username') || '';
  const pathMatch = url.pathname.match(/\/api\/chesscom\/games\/([^/?#]+)/);
  const rawUser = decodeURIComponent(queryUser || pathMatch?.[1] || '')
    .trim()
    .toLowerCase();

  if (!USERNAME_RE.test(rawUser)) {
    return jsonResponse({ error: 'Chess.com 用户名格式无效' }, 400);
  }

  const rawArchive = (url.searchParams.get('archive') || '').trim();
  const headers = { 'User-Agent': USER_AGENT, Accept: 'application/json' };

  try {
    if (rawArchive) {
      if (!ARCHIVE_YM_RE.test(rawArchive)) {
        return jsonResponse({ error: '归档月份格式无效' }, 400);
      }
      const monthUrl = `https://api.chess.com/pub/player/${encodeURIComponent(rawUser)}/games/${rawArchive}`;
      const monthResp = await fetch(monthUrl, { headers });
      if (monthResp.status === 404) {
        return jsonResponse({ games: [] }, 200);
      }
      if (!monthResp.ok) {
        return jsonResponse({ error: `Chess.com 归档请求失败 (${monthResp.status})` }, monthResp.status);
      }
      const monthJson = await monthResp.json();
      return jsonResponse({ games: Array.isArray(monthJson?.games) ? monthJson.games : [] }, 200);
    }

    const archivesResp = await fetch(
      `https://api.chess.com/pub/player/${encodeURIComponent(rawUser)}/games/archives`,
      { headers }
    );
    if (archivesResp.status === 404) {
      return jsonResponse({ error: `未找到 Chess.com 用户 "${rawUser}"` }, 404);
    }
    if (archivesResp.status === 429) {
      return jsonResponse({ error: '请求过于频繁，请稍后再试' }, 429);
    }
    if (!archivesResp.ok) {
      return jsonResponse({ error: `Chess.com API 请求失败 (${archivesResp.status})` }, archivesResp.status);
    }

    const archivesJson = await archivesResp.json();
    const archives = Array.isArray(archivesJson?.archives)
      ? archivesJson.archives.filter(
          (u) => typeof u === 'string' && u.startsWith('https://api.chess.com/pub/player/')
        )
      : [];

    if (archives.length === 0) {
      return jsonResponse({ games: [], archives: [], archiveIndex: -1 }, 200);
    }

    for (let i = archives.length - 1; i >= Math.max(0, archives.length - 12); i--) {
      const monthResp = await fetch(archives[i], { headers });
      if (!monthResp.ok) continue;
      const monthJson = await monthResp.json();
      if (Array.isArray(monthJson?.games) && monthJson.games.length > 0) {
        return jsonResponse({ games: monthJson.games, archives, archiveIndex: i }, 200);
      }
    }

    return jsonResponse({ games: [], archives, archiveIndex: -1 }, 200);
  } catch (err) {
    return jsonResponse(
      { error: `代理连接 Chess.com 失败: ${err instanceof Error ? err.message : String(err)}` },
      502
    );
  }
}
