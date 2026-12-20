const USER_AGENT = 'FlintChess/1.0 (https://github.com/flintchess)';
const USERNAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;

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
  const pathMatch = url.pathname.match(/\/api\/chesscom\/player\/([^/?#]+)/);
  const rawUser = decodeURIComponent(queryUser || pathMatch?.[1] || '')
    .trim()
    .toLowerCase();

  if (!USERNAME_RE.test(rawUser)) {
    return jsonResponse({ error: 'Invalid username', avatar: null }, 400);
  }

  try {
    const resp = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(rawUser)}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    if (!resp.ok) {
      return jsonResponse({ avatar: null }, resp.status);
    }
    const data = await resp.json();
    return jsonResponse(
      {
        username: data?.username ?? rawUser,
        avatar: typeof data?.avatar === 'string' ? data.avatar : null,
      },
      200
    );
  } catch {
    return jsonResponse({ avatar: null }, 502);
  }
}
