import React, { useRef, useState } from 'react';
import { FileUp, Loader2, Search, X } from 'lucide-react';
import type { ImportedGamePreview } from '../types/chess';
import {
  PRESET_CLASSIC_GAMES,
  appendUniqueGames,
  extractChessComArchiveYm,
  parseChessComGames,
  parseLichessNdjson,
  resolveQueriedGameOutcome,
} from '../utils/chessLogic';

const PAGE_SIZE = 20;

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onLoadPgn: (
    pgn: string,
    title?: string,
    importInfo?: {
      source: 'chesscom' | 'lichess' | 'preset' | 'pgn';
      whiteUser?: string;
      blackUser?: string;
      perspectiveColor?: 'w' | 'b';
    }
  ) => void;
  onError: (msg: string) => void;
}

type ImportTab = 'chesscom' | 'lichess' | 'pgn';

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  onClose,
  onLoadPgn,
  onError,
}) => {
  const [activeTab, setActiveTab] = useState<ImportTab>('chesscom');
  const [chesscomUser, setChesscomUser] = useState('');
  const [lichessUser, setLichessUser] = useState('');
  const [pgnText, setPgnText] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [fetchedGames, setFetchedGames] = useState<ImportedGamePreview[]>([]);
  const [fetchedFor, setFetchedFor] = useState<string>('');
  const [fetchedQueryUser, setFetchedQueryUser] = useState<string>('');
  const [fetchedSource, setFetchedSource] = useState<'chesscom' | 'lichess' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chessComBufferRef = useRef<ImportedGamePreview[]>([]);
  const chessComArchivesRef = useRef<string[]>([]);
  const chessComNextArchiveIdxRef = useRef<number>(-1);
  const queryVersionRef = useRef<number>(0);

  if (!open) return null;

  const resetFetchedState = () => {
    queryVersionRef.current++;
    setFetchedGames([]);
    setFetchedFor('');
    setFetchedQueryUser('');
    setFetchedSource(null);
    setHasMore(false);
    setLoadingMore(false);
    chessComBufferRef.current = [];
    chessComArchivesRef.current = [];
    chessComNextArchiveIdxRef.current = -1;
  };

  const fetchChessCom = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = chesscomUser.trim().toLowerCase();
    if (!user) {
      onError('请输入 Chess.com 用户名');
      return;
    }

    resetFetchedState();
    const version = queryVersionRef.current;
    setLoading(true);
    try {
      const resp = await fetch(`/api/chesscom/games/${encodeURIComponent(user)}`);
      const json = (await resp.json()) as {
        games?: unknown[];
        archives?: string[];
        archiveIndex?: number;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(json.error || `Chess.com API 请求失败 (${resp.status})`);
      }
      if (queryVersionRef.current !== version) return;

      const parsed = parseChessComGames(json.games || []);
      const archives = Array.isArray(json.archives) ? json.archives : [];
      const loadedIdx = typeof json.archiveIndex === 'number' ? json.archiveIndex : -1;
      const nextIdx = loadedIdx - 1;

      if (parsed.length === 0 && nextIdx < 0) {
        throw new Error(`用户 "${user}" 最近月份暂无带 PGN 的对局`);
      }

      const initialSlice = parsed.slice(0, PAGE_SIZE);
      const remaining = parsed.slice(PAGE_SIZE);

      chessComBufferRef.current = remaining;
      chessComArchivesRef.current = archives;
      chessComNextArchiveIdxRef.current = nextIdx;

      setFetchedGames(initialSlice);
      setFetchedFor(`Chess.com · ${user}`);
      setFetchedQueryUser(user);
      setFetchedSource('chesscom');
      setHasMore(remaining.length > 0 || nextIdx >= 0);
    } catch (err) {
      if (queryVersionRef.current !== version) return;
      const msg = err instanceof Error ? err.message : '获取 Chess.com 对局失败，请检查网络或用户名';
      onError(msg);
    } finally {
      if (queryVersionRef.current === version) setLoading(false);
    }
  };

  const fetchLichess = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = lichessUser.trim();
    if (!user) {
      onError('请输入 Lichess 用户名');
      return;
    }

    resetFetchedState();
    const version = queryVersionRef.current;
    setLoading(true);
    try {
      const resp = await fetch(`/api/lichess/games/${encodeURIComponent(user)}?max=${PAGE_SIZE}`);
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Lichess API 请求失败 (${resp.status})`);
      }

      const text = await resp.text();
      if (queryVersionRef.current !== version) return;

      const parsed = parseLichessNdjson(text);
      if (parsed.length === 0) {
        throw new Error(`Lichess 用户 "${user}" 暂无可导出的对局`);
      }

      const hasCursor = parsed.some((g) => typeof g.timestampMs === 'number');
      setFetchedGames(parsed);
      setFetchedFor(`Lichess · ${user}`);
      setFetchedQueryUser(user);
      setFetchedSource('lichess');
      setHasMore(parsed.length >= PAGE_SIZE && hasCursor);
    } catch (err) {
      if (queryVersionRef.current !== version) return;
      const msg = err instanceof Error ? err.message : '获取 Lichess 对局失败，请检查网络或用户名';
      onError(msg);
    } finally {
      if (queryVersionRef.current === version) setLoading(false);
    }
  };

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore || !fetchedSource || !fetchedQueryUser) return;
    const version = queryVersionRef.current;

    if (fetchedSource === 'chesscom') {
      // First drain remaining cached games in current month without network calls
      if (chessComBufferRef.current.length > 0) {
        const nextChunk = chessComBufferRef.current.slice(0, PAGE_SIZE);
        chessComBufferRef.current = chessComBufferRef.current.slice(PAGE_SIZE);
        setFetchedGames((prev) => appendUniqueGames(prev, nextChunk).merged);
        setHasMore(
          chessComBufferRef.current.length > 0 || chessComNextArchiveIdxRef.current >= 0
        );
        return;
      }

      // Otherwise request older archive month(s) sequentially until non-empty games appear
      setLoadingMore(true);
      try {
        let idx = chessComNextArchiveIdxRef.current;
        const archives = chessComArchivesRef.current;
        let loaded = false;

        while (idx >= 0) {
          const ym = extractChessComArchiveYm(archives[idx] || '');
          idx--;
          if (!ym) continue;

          const resp = await fetch(
            `/api/chesscom/games/${encodeURIComponent(fetchedQueryUser)}?archive=${encodeURIComponent(ym)}`
          );
          if (queryVersionRef.current !== version) return;
          if (!resp.ok) {
            const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
            throw new Error(errJson.error || `Chess.com 归档请求失败 (${resp.status})`);
          }

          const json = (await resp.json()) as { games?: unknown[] };
          const parsed = parseChessComGames(json.games || []);
          if (parsed.length === 0) continue;

          const nextChunk = parsed.slice(0, PAGE_SIZE);
          const remaining = parsed.slice(PAGE_SIZE);
          chessComBufferRef.current = remaining;
          chessComNextArchiveIdxRef.current = idx;

          setFetchedGames((prev) => appendUniqueGames(prev, nextChunk).merged);
          setHasMore(remaining.length > 0 || idx >= 0);
          loaded = true;
          break;
        }

        if (!loaded && queryVersionRef.current === version) {
          chessComNextArchiveIdxRef.current = -1;
          setHasMore(false);
        }
      } catch (err) {
        if (queryVersionRef.current !== version) return;
        const msg = err instanceof Error ? err.message : '加载更多 Chess.com 对局失败';
        onError(msg);
      } finally {
        if (queryVersionRef.current === version) setLoadingMore(false);
      }
      return;
    }

    // Lichess pagination via `until` cursor based on oldest loaded game timestamp
    let oldestMs = Infinity;
    for (const g of fetchedGames) {
      if (typeof g.timestampMs === 'number' && g.timestampMs < oldestMs) {
        oldestMs = g.timestampMs;
      }
    }
    if (!Number.isFinite(oldestMs) || oldestMs <= 1) {
      setHasMore(false);
      return;
    }

    setLoadingMore(true);
    try {
      const until = Math.floor(oldestMs) - 1;
      const resp = await fetch(
        `/api/lichess/games/${encodeURIComponent(fetchedQueryUser)}?max=${PAGE_SIZE}&until=${until}`
      );
      if (queryVersionRef.current !== version) return;
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Lichess 加载更多失败 (${resp.status})`);
      }

      const text = await resp.text();
      if (queryVersionRef.current !== version) return;
      const parsed = parseLichessNdjson(text);

      const { merged, addedCount } = appendUniqueGames(fetchedGames, parsed);
      setFetchedGames(merged);
      setHasMore(parsed.length >= PAGE_SIZE && addedCount > 0);
    } catch (err) {
      if (queryVersionRef.current !== version) return;
      const msg = err instanceof Error ? err.message : '加载更多 Lichess 对局失败';
      onError(msg);
    } finally {
      if (queryVersionRef.current === version) setLoadingMore(false);
    }
  };

  const handlePgnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pgnText.trim()) {
      onError('请先粘贴 PGN 文本或上传 .pgn 文件');
      return;
    }
    onLoadPgn(pgnText, undefined, { source: 'pgn' });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setPgnText(content);
    };
    reader.onerror = () => {
      onError('读取 PGN 文件失败');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const renderGameList = (
    games: ImportedGamePreview[],
    heading: string,
    queriedUser?: string
  ) => (
    <div className="mt-3 border border-[var(--border-subtle)] rounded bg-[var(--bg-app)] overflow-hidden">
      <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)] flex items-center justify-between">
        <span>{heading}</span>
        <span className="font-mono-tabular">{games.length} 盘对局</span>
      </div>
      <div className="max-h-[240px] overflow-y-auto divide-y divide-[var(--border-subtle)]/70">
        {games.map((g) => {
          const userOutcome = queriedUser ? resolveQueriedGameOutcome(g, queriedUser) : null;
          const outcomeClass =
            userOutcome?.outcome === 'win'
              ? 'bg-[#629924]/15 text-[#4a7719] dark:text-[#8fd147] border-[#629924]/30'
              : userOutcome?.outcome === 'loss'
                ? 'bg-[#ca3431]/15 text-[#a92623] dark:text-[#f0716e] border-[#ca3431]/30'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]';

          return (
            <button
              key={g.id}
              type="button"
              data-testid={userOutcome ? 'queried-game-row' : 'preset-game-row'}
              onClick={() =>
                onLoadPgn(g.pgn, `${g.white} vs ${g.black}`, {
                  source: g.source,
                  whiteUser: g.white,
                  blackUser: g.black,
                  perspectiveColor: userOutcome?.playerColor,
                })
              }
              className="w-full text-left px-3 py-2 hover:bg-[var(--bg-hover)] transition-colors duration-150 ease-out flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {g.white} <span className="font-mono-tabular text-[var(--text-muted)]">({g.whiteElo})</span>
                  <span className="mx-1.5 text-[var(--text-muted)]">vs</span>
                  {g.black} <span className="font-mono-tabular text-[var(--text-muted)]">({g.blackElo})</span>
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5 flex items-center gap-1.5 truncate">
                  <span className="font-mono-tabular">{g.date}</span>
                  <span aria-hidden="true">·</span>
                  <span>{g.timeControl}</span>
                  {g.opening && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{g.opening}</span>
                    </>
                  )}
                </div>
              </div>
              {userOutcome ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                    <span
                      aria-hidden="true"
                      className={`w-2.5 h-2.5 rounded-[2px] border shrink-0 ${
                        userOutcome.playerColor === 'w'
                          ? 'bg-[#faf9f7] border-[#9d9991]'
                          : 'bg-[#262421] border-[#6e6a65]'
                      }`}
                    />
                    {userOutcome.colorLabel}
                  </span>
                  <span
                    className={`min-w-[2.25rem] text-center text-[11px] font-bold px-1.5 py-0.5 rounded border ${outcomeClass}`}
                  >
                    {userOutcome.outcomeLabel}
                  </span>
                </div>
              ) : (
                <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-primary)] shrink-0">
                  {g.result}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {queriedUser && (
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-panel)]">
          {hasMore ? (
            <button
              type="button"
              data-testid="load-more-games-btn"
              disabled={loadingMore}
              onClick={handleLoadMore}
              className="w-full py-2 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] disabled:opacity-60 disabled:cursor-not-allowed transition-colors duration-150 ease-out cursor-pointer"
            >
              {loadingMore ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-muted)]" />
                  <span>加载中...</span>
                </>
              ) : (
                <span>加载更多</span>
              )}
            </button>
          ) : (
            <div
              data-testid="all-games-loaded"
              className="w-full py-2 px-3 text-center text-[11px] font-medium text-[var(--text-muted)] select-none"
            >
              已显示全部对局
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="导入棋局"
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in w-full max-w-xl rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] shadow-xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)]">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">导入对局进行复盘</h2>
          <button
            type="button"
            aria-label="关闭导入弹窗"
            onClick={onClose}
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Import Tabs */}
        <div role="tablist" className="grid grid-cols-3 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]">
          {(
            [
              { id: 'chesscom', label: 'Chess.com' },
              { id: 'lichess', label: 'Lichess' },
              { id: 'pgn', label: 'PGN 导入' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={activeTab === tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                resetFetchedState();
              }}
              className={`py-2.5 text-xs font-semibold transition-colors cursor-pointer border-b-2 ${
                activeTab === tab.id
                  ? 'border-[var(--accent-green)] text-[var(--text-primary)] bg-[var(--bg-panel)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="p-4">
          {activeTab === 'chesscom' && (
            <div>
              <form onSubmit={fetchChessCom} className="flex gap-2">
                <label className="sr-only" htmlFor="chesscom-username-input">
                  Chess.com 用户名
                </label>
                <input
                  id="chesscom-username-input"
                  type="text"
                  value={chesscomUser}
                  onChange={(e) => setChesscomUser(e.target.value)}
                  placeholder="输入 Chess.com 用户名 (如 Hikaru, MagnusCarlsen)"
                  className="flex-1 px-3 py-2 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-green)]"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-transparent bg-[var(--accent-green)] hover:bg-[var(--accent-green-hover)] active:scale-[0.98] text-white text-xs font-semibold transition-colors duration-150 ease-out disabled:opacity-60 disabled:active:scale-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  查询对局
                </button>
              </form>
              {fetchedGames.length > 0 && renderGameList(fetchedGames, fetchedFor, fetchedQueryUser)}
            </div>
          )}

          {activeTab === 'lichess' && (
            <div>
              <form onSubmit={fetchLichess} className="flex gap-2">
                <label className="sr-only" htmlFor="lichess-username-input">
                  Lichess 用户名
                </label>
                <input
                  id="lichess-username-input"
                  type="text"
                  value={lichessUser}
                  onChange={(e) => setLichessUser(e.target.value)}
                  placeholder="输入 Lichess 用户名 (如 DrNykterstein)"
                  className="flex-1 px-3 py-2 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-green)]"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-transparent bg-[var(--accent-green)] hover:bg-[var(--accent-green-hover)] active:scale-[0.98] text-white text-xs font-semibold transition-colors duration-150 ease-out disabled:opacity-60 disabled:active:scale-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  查询对局
                </button>
              </form>
              {fetchedGames.length > 0 && renderGameList(fetchedGames, fetchedFor, fetchedQueryUser)}
            </div>
          )}

          {activeTab === 'pgn' && (
            <form onSubmit={handlePgnSubmit} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="pgn-textarea" className="text-xs font-medium text-[var(--text-secondary)]">
                  粘贴 PGN 棋谱文本
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pgn,text/plain"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  上传 .pgn 文件
                </button>
              </div>
              <textarea
                id="pgn-textarea"
                rows={5}
                value={pgnText}
                onChange={(e) => setPgnText(e.target.value)}
                placeholder={'[White "Player 1"]\n[Black "Player 2"]\n\n1. e4 e5 2. Nf3 Nc6 ...'}
                className="w-full p-2.5 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)] text-xs font-mono-tabular text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-green)]"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-[var(--accent-green)] hover:bg-[var(--accent-green-hover)] text-white text-xs font-semibold cursor-pointer"
                >
                  解析并载入复盘
                </button>
              </div>
            </form>
          )}

          {/* Classic Master Presets always accessible for 1-click exploration */}
          {fetchedGames.length === 0 && renderGameList(PRESET_CLASSIC_GAMES, '经典名局推荐 (一键体验)')}
        </div>
      </div>
    </div>
  );
};
