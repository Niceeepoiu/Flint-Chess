import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  Edit3,
  Eye,
  Flag,
  Handshake,
  History,
  Loader2,
  LogOut,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  Shuffle,
  Swords,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import type {
  BoardThemeId,
  EndgameOutcome,
  EndgameReason,
  EngineArrow,
  EngineEval,
  MoveInputMode,
  MoveReviewData,
  ParsedMove,
  PieceColor,
  PieceStyleId,
  PieceType,
  PositionAnalysis,
} from '../types/chess';
import {
  AI_DIFFICULTY_TIERS,
  AI_ELO_MAX,
  AI_ELO_MIN,
  DEFAULT_AI_ELO,
  clampAiElo,
  classifyMove,
  computeMaterialFromFen,
  countLegalMoves,
  formatEvalScore,
  getBotThinkDelayMs,
  isMaterialSacrifice,
  mapEloToStockfishOptions,
  uciListToSan,
} from '../utils/chessLogic';
import { sharedStockfish } from '../utils/stockfishEngine';
import { playMoveFeedback } from '../utils/sound';
import { useAnimatedPresence, useAnimatedValue } from '../hooks/useAnimatedPresence';
import {
  CUSTOM_INCREMENT_MAX,
  CUSTOM_INCREMENT_MIN,
  CUSTOM_MINUTES_MAX,
  CUSTOM_MINUTES_MIN,
  DEFAULT_CUSTOM_INCREMENT_SEC,
  DEFAULT_CUSTOM_MINUTES,
  DEFAULT_LAN_ROOM_CONFIG,
  ROOM_ICON_PIECES,
  ROOM_ICON_STYLES,
  ROOM_NAME_MAX_LENGTH,
  TIME_CONTROLS,
  TIME_CONTROL_CATEGORIES,
  buildPgnFromMoves,
  clampCustomTime,
  filterVisibleChatMessages,
  formatClockMs,
  formatColorModeLabel,
  formatTimeControlLabel,
  getDeterministicRoomIcon,
  getTimeControlOption,
  normalizeRoomName,
  type CustomTimeControl,
  type LanColorMode,
  type LanGamePhase,
  type LanParticipantRole,
  type LanRoomConfig,
  type LanRoomIcon,
  type TimeControlId,
} from '../utils/lanProtocol';
import { type LobbyConnectionState } from '../utils/lanLobby';
import { useLanSession } from '../contexts/LanSessionContext';
import { ChessBoard } from './ChessBoard';
import { ChessPieceSvg, preloadPieceStyle } from './ChessPieces';
import { EndgameKingBadge } from './EndgameKingBadge';
import { EvalBar } from './EvalBar';
import { MoveList } from './MoveList';
import { OpponentThemeSweepOverlay } from './OpponentThemeSweepOverlay';
import { PlayerBar } from './PlayerBar';
import { CustomPlayPanel } from './CustomPlayPanel';
import type { PlayMode } from './PlaceholderPage';

export interface SavedAiGameSnapshot {
  elo: number;
  playerColor: PieceColor;
  timeControl: TimeControlId;
  customMinInput: string;
  customIncInput: string;
  fen: string;
  moves: string[];
  lastMove: { from: string; to: string } | null;
  resultText: string | null;
  resultCode: '1-0' | '0-1' | '1/2-1/2' | '*';
  endgameReason: EndgameReason | null;
  whiteMs: number;
  blackMs: number;
  started: boolean;
}

export interface ReviewReturnTarget {
  mode: PlayMode;
  label: string;
  aiSnapshot?: SavedAiGameSnapshot;
}

interface PlayViewProps {
  playMode: PlayMode;
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  moveInputMode: MoveInputMode;
  showEngineArrows: boolean;
  showOpponentTheme: boolean;
  enablePremove?: boolean;
  restoreAiSnapshot?: SavedAiGameSnapshot | null;
  onConsumeAiSnapshot?: () => void;
  onChangePlayMode: (mode: PlayMode) => void;
  onOpenReviewWithPgn: (
    pgn: string,
    title: string,
    returnTarget?: ReviewReturnTarget,
    initialTab?: 'review' | 'info'
  ) => void;
  onNotify: (text: string, type?: 'error' | 'success' | 'info') => void;
}

const ROOM_ICON_PIECE_LABELS: Record<PieceType, string> = {
  k: '王',
  q: '后',
  r: '车',
  b: '象',
  n: '马',
  p: '兵',
};

const ROOM_ICON_STYLE_LABELS: Record<PieceStyleId, string> = {
  cburnett: 'Cburnett',
  merida: 'Merida',
  alpha: 'Alpha',
};

function makeRandomRoomIcon(): LanRoomIcon {
  const piece = ROOM_ICON_PIECES[Math.floor(Math.random() * ROOM_ICON_PIECES.length)];
  const color: PieceColor = Math.random() < 0.5 ? 'w' : 'b';
  const style = ROOM_ICON_STYLES[Math.floor(Math.random() * ROOM_ICON_STYLES.length)];
  return { piece, color, style };
}

interface ActiveOpeningSweep {
  key: string;
  fen: string;
  flipped: boolean;
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
}

const LOBBY_STATE_LABELS: Record<LobbyConnectionState, string> = {
  connecting: '正在连接大厅…',
  coordinator: '大厅已就绪',
  connected: '大厅已连接',
  offline: '离线模式（可用房间号直连）',
};

function makeInitialAiMs(tc: TimeControlId, custom?: CustomTimeControl): number {
  const opt = getTimeControlOption(tc, custom);
  return opt.unlimited ? 0 : opt.initialSec * 1000;
}

function buildEndgameOutcome(
  resultCode: '1-0' | '0-1' | '1/2-1/2' | '*',
  reason: EndgameReason | null | undefined
): EndgameOutcome | null {
  if (resultCode === '*') return null;
  const resolvedReason: EndgameReason = reason ?? 'other';
  if (resultCode === '1/2-1/2') {
    return { result: '1/2-1/2', winner: null, loser: null, reason: resolvedReason };
  }
  if (resultCode === '1-0') {
    return { result: '1-0', winner: 'w', loser: 'b', reason: resolvedReason };
  }
  return { result: '0-1', winner: 'b', loser: 'w', reason: resolvedReason };
}

function RoomPieceIcon({
  icon,
  variant = 'card',
  testId,
}: {
  icon: LanRoomIcon;
  variant?: 'card' | 'header' | 'preview';
  testId?: string;
}) {
  const cls =
    variant === 'preview'
      ? 'lan-room-icon-badge is-preview'
      : variant === 'header'
        ? 'lan-room-icon-badge is-header'
        : 'lan-room-icon-badge';
  return (
    <span className={cls} data-testid={testId} aria-hidden="true">
      <ChessPieceSvg color={icon.color} type={icon.piece} styleOverride={icon.style} />
    </span>
  );
}

function buildParsedMovesFromLan(moves: {
  from: string;
  to: string;
  promotion?: PieceType;
  san: string;
  uci: string;
  fen: string;
  color: PieceColor;
  captured?: PieceType;
  isCheck: boolean;
  isCheckmate: boolean;
}[]): ParsedMove[] {
  const initialFen = new Chess().fen();
  return moves.map((m, idx) => ({
    ply: idx + 1,
    moveNumber: Math.floor(idx / 2) + 1,
    color: m.color,
    san: m.san,
    uci: m.uci,
    from: m.from,
    to: m.to,
    piece: 'p',
    captured: m.captured,
    promotion: m.promotion,
    flags: '',
    fen: m.fen,
    fenBefore: idx === 0 ? initialFen : moves[idx - 1].fen,
    isCheck: m.isCheck,
    isCheckmate: m.isCheckmate,
  }));
}

export const PlayView: React.FC<PlayViewProps> = ({
  playMode,
  boardTheme,
  pieceStyle,
  moveInputMode,
  showEngineArrows,
  showOpponentTheme,
  enablePremove = true,
  restoreAiSnapshot = null,
  onConsumeAiSnapshot,
  onChangePlayMode,
  onOpenReviewWithPgn,
  onNotify,
}) => {
  // ======================= AI GAME STATE =======================
  const [aiElo, setAiElo] = useState<number>(DEFAULT_AI_ELO);
  const [aiEloInput, setAiEloInput] = useState<string>(String(DEFAULT_AI_ELO));
  const [aiPlayerColor, setAiPlayerColor] = useState<PieceColor>('w');
  const [aiTimeControl, setAiTimeControl] = useState<TimeControlId>('10+0');
  const [aiCustomMinInput, setAiCustomMinInput] = useState(String(DEFAULT_CUSTOM_MINUTES));
  const [aiCustomIncInput, setAiCustomIncInput] = useState(String(DEFAULT_CUSTOM_INCREMENT_SEC));
  const [aiStarted, setAiStarted] = useState(false);
  const [aiGameKey, setAiGameKey] = useState(0);
  const aiChessRef = useRef(new Chess());
  const [aiFen, setAiFen] = useState(() => new Chess().fen());
  const [aiMoves, setAiMoves] = useState<string[]>([]);
  const [aiLastMove, setAiLastMove] = useState<{ from: string; to: string } | null>(null);
  const [aiThinking, setAiThinking] = useState(false);
  const [aiResultText, setAiResultText] = useState<string | null>(null);
  const [aiResultCode, setAiResultCode] = useState<'1-0' | '0-1' | '1/2-1/2' | '*'>('*');
  const [aiEndgameReason, setAiEndgameReason] = useState<EndgameReason | null>(null);
  const [aiWhiteMs, setAiWhiteMs] = useState(() => makeInitialAiMs('10+0'));
  const [aiBlackMs, setAiBlackMs] = useState(() => makeInitialAiMs('10+0'));
  const aiLastTickRef = useRef<number | null>(null);
  const aiSessionRef = useRef(0);
  const aiDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [aiUndoAvailable, setAiUndoAvailable] = useState(false);
  const [aiUndoSeq, setAiUndoSeq] = useState(0);

  const clearAiDelayTimer = useCallback(() => {
    if (aiDelayTimerRef.current) {
      clearTimeout(aiDelayTimerRef.current);
      aiDelayTimerRef.current = null;
    }
  }, []);

  // Restore finished AI game settlement state when returning from one-click Review
  useEffect(() => {
    if (!restoreAiSnapshot) return;
    clearAiDelayTimer();
    aiSessionRef.current++;
    const restoredChess = new Chess();
    try {
      restoredChess.load(restoreAiSnapshot.fen);
    } catch {
      // keep initial board if malformed
    }
    aiChessRef.current = restoredChess;
    setAiElo(restoreAiSnapshot.elo);
    setAiEloInput(String(restoreAiSnapshot.elo));
    setAiPlayerColor(restoreAiSnapshot.playerColor);
    setAiTimeControl(restoreAiSnapshot.timeControl);
    setAiCustomMinInput(restoreAiSnapshot.customMinInput);
    setAiCustomIncInput(restoreAiSnapshot.customIncInput);
    setAiFen(restoreAiSnapshot.fen);
    setAiMoves(restoreAiSnapshot.moves);
    setAiLastMove(restoreAiSnapshot.lastMove);
    setAiResultText(restoreAiSnapshot.resultText);
    setAiResultCode(restoreAiSnapshot.resultCode);
    setAiEndgameReason(restoreAiSnapshot.endgameReason);
    setAiWhiteMs(restoreAiSnapshot.whiteMs);
    setAiBlackMs(restoreAiSnapshot.blackMs);
    setAiStarted(restoreAiSnapshot.started);
    setAiThinking(false);
    setAiUndoAvailable(false);
    setAiGameKey((k) => k + 1);
    onConsumeAiSnapshot?.();
  }, [restoreAiSnapshot, onConsumeAiSnapshot, clearAiDelayTimer]);

  const aiCustomSpec = useMemo<CustomTimeControl>(
    () => {
      const clamped = clampCustomTime({
        customMinutes: aiCustomMinInput === '' ? DEFAULT_CUSTOM_MINUTES : Number(aiCustomMinInput),
        customIncrementSec: aiCustomIncInput === '' ? DEFAULT_CUSTOM_INCREMENT_SEC : Number(aiCustomIncInput),
      });
      return { customMinutes: clamped.minutes, customIncrementSec: clamped.incrementSec };
    },
    [aiCustomMinInput, aiCustomIncInput]
  );

  // ======================= PERSISTENT LAN CONTEXT =======================
  const {
    lobbyState,
    lobbyRooms,
    lobbyLoading,
    lobbyRefreshing,
    creatingRoom,
    cancelCreating,
    joiningRoom,
    cancelJoining,
    nickname,
    setNickname,
    roomSnapshot,
    selfInfo,
    duplicateConflict,
    clearDuplicateConflict,
    ensureLobbyStarted,
    refreshLobby,
    createRoom,
    joinRoom,
    updateRoomConfig,
    syncAppearance,
    leaveRoom,
    tryMove,
    setReady,
    resign,
    resetGame,
    respondReset,
    offerDraw,
    respondDraw,
    offerTakeback,
    respondTakeback,
    offerSwap,
    respondSwap,
    sendChat,
  } = useLanSession();

  const [manualRoomCode, setManualRoomCode] = useState('');
  const [manualRole, setManualRole] = useState<LanParticipantRole>('player');
  const [roomModalMode, setRoomModalMode] = useState<'create' | 'edit' | null>(null);
  const [roomConfigDraft, setRoomConfigDraft] = useState<LanRoomConfig>(DEFAULT_LAN_ROOM_CONFIG);
  const [roomCustomMinInput, setRoomCustomMinInput] = useState(String(DEFAULT_CUSTOM_MINUTES));
  const [roomCustomIncInput, setRoomCustomIncInput] = useState(String(DEFAULT_CUSTOM_INCREMENT_SEC));
  const [pendingNicknameAction, setPendingNicknameAction] = useState<
    | { kind: 'create' }
    | { kind: 'join'; roomId: string; role: LanParticipantRole }
    | null
  >(null);
  const [nicknameDraft, setNicknameDraft] = useState('');
  const [retryNickname, setRetryNickname] = useState('');
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const [spectatorsExpanded, setSpectatorsExpanded] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const roomModalPresence = useAnimatedValue(roomModalMode, 140);
  const creatingRoomPresence = useAnimatedPresence(creatingRoom, 140);
  const joiningRoomPresence = useAnimatedValue(joiningRoom, 140);
  const nicknameModalPresence = useAnimatedValue(pendingNicknameAction, 140);
  const duplicateModalPresence = useAnimatedValue(duplicateConflict, 140);

  // Local display tick for smooth LAN clocks
  const [clockNow, setClockNow] = useState(() => Date.now());

  // Spectator live Stockfish analysis & incremental move classifications
  const [spectatorAnalysis, setSpectatorAnalysis] = useState<PositionAnalysis | null>(null);
  const [spectatorEvalByFen, setSpectatorEvalByFen] = useState<Record<string, PositionAnalysis>>({});
  const [spectatorReviewByPly, setSpectatorReviewByPly] = useState<Record<number, MoveReviewData>>({});
  const lastSpectatorGameIdRef = useRef<string | null>(null);

  // Opening-moment opponent theme sweep state (LAN PK only; strictly unmounted on finish)
  const [lanSweep, setLanSweep] = useState<ActiveOpeningSweep | null>(null);
  const lastLanPhaseByGameRef = useRef<Map<string, LanGamePhase>>(new Map());
  const playedLanSweepGameIdsRef = useRef<Set<string>>(new Set());

  // Clean up any pending AI move delay timer on unmount
  useEffect(() => {
    return () => {
      clearAiDelayTimer();
    };
  }, [clearAiDelayTimer]);

  // Lazily start lobby when user visits LAN PK tab; NEVER tear down on tab/page switch!
  useEffect(() => {
    if (playMode === 'lan') {
      ensureLobbyStarted();
    }
  }, [playMode, ensureLobbyStarted]);

  // Keep local board theme & piece style synced with LAN host/client peers
  useEffect(() => {
    syncAppearance(boardTheme, pieceStyle);
  }, [boardTheme, pieceStyle, syncAppearance]);

  // Clear active sweep immediately if user disables showOpponentTheme
  useEffect(() => {
    if (!showOpponentTheme) {
      setLanSweep(null);
    }
  }, [showOpponentTheme]);

  // Preload opponent piece style during waiting phase & trigger LAN opening sweep
  // strictly on the waiting -> playing transition (when BOTH players click Ready),
  // and skip completely when opponent uses the exact same board theme & piece style.
  useEffect(() => {
    if (!roomSnapshot) {
      setLanSweep(null);
      lastLanPhaseByGameRef.current.clear();
      return;
    }

    const gameId = roomSnapshot.gameId;
    const prevPhase = lastLanPhaseByGameRef.current.get(gameId);
    const nextPhase = roomSnapshot.gamePhase;
    lastLanPhaseByGameRef.current.set(gameId, nextPhase);

    if (!selfInfo || selfInfo.role === 'spectator') {
      return;
    }

    const selfMember = roomSnapshot.members.find((m) => m.peerId === selfInfo.peerId);
    const effectiveColor = selfMember?.color ?? selfInfo.color;
    if (!effectiveColor) {
      return;
    }

    const oppTheme =
      effectiveColor === 'w' ? roomSnapshot.blackBoardTheme : roomSnapshot.whiteBoardTheme;
    const oppPieceStyle =
      effectiveColor === 'w' ? roomSnapshot.blackPieceStyle : roomSnapshot.whitePieceStyle;

    if (showOpponentTheme && oppPieceStyle) {
      preloadPieceStyle(oppPieceStyle);
    }

    if (nextPhase === 'waiting') {
      setLanSweep(null);
      return;
    }

    const resolvedOppTheme = oppTheme ?? boardTheme;
    const resolvedOppPieceStyle = oppPieceStyle ?? pieceStyle;
    const isSameAppearance =
      resolvedOppTheme === boardTheme && resolvedOppPieceStyle === pieceStyle;

    const transitionedToPlaying = prevPhase === 'waiting' && nextPhase === 'playing';
    if (
      showOpponentTheme &&
      transitionedToPlaying &&
      !isSameAppearance &&
      roomSnapshot.moves.length === 0 &&
      !roomSnapshot.resultText &&
      !playedLanSweepGameIdsRef.current.has(gameId)
    ) {
      playedLanSweepGameIdsRef.current.add(gameId);
      setLanSweep({
        key: `${roomSnapshot.roomId}-${gameId}`,
        fen: roomSnapshot.fen,
        flipped: effectiveColor === 'b',
        boardTheme: resolvedOppTheme,
        pieceStyle: resolvedOppPieceStyle,
      });
    }
  }, [roomSnapshot, selfInfo, showOpponentTheme, boardTheme, pieceStyle]);

  // Sync retry nickname input whenever duplicate conflict modal opens
  useEffect(() => {
    if (duplicateConflict) {
      setRetryNickname(duplicateConflict.attemptedName);
    }
  }, [duplicateConflict]);

  // Smooth local clock ticking for active LAN room
  useEffect(() => {
    if (
      !roomSnapshot ||
      roomSnapshot.gamePhase !== 'playing' ||
      roomSnapshot.resultText ||
      roomSnapshot.clock.unlimited ||
      !roomSnapshot.clock.activeColor
    ) {
      return;
    }
    const id = setInterval(() => setClockNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [roomSnapshot]);

  // Auto-scroll chat feed when new messages arrive
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [roomSnapshot?.chat.length]);

  // ======================= AI LOGIC =======================
  const evaluateAiStatus = useCallback(
    (chess: Chess): { text: string; code: '1-0' | '0-1' | '1/2-1/2'; reason: EndgameReason } | null => {
      if (chess.isCheckmate()) {
        const whiteWon = chess.turn() === 'b';
        return {
          text: whiteWon ? '白方将杀获胜' : '黑方将杀获胜',
          code: whiteWon ? '1-0' : '0-1',
          reason: 'checkmate',
        };
      }
      if (chess.isStalemate()) return { text: '逼和', code: '1/2-1/2', reason: 'stalemate' };
      if (chess.isDraw()) return { text: '和棋', code: '1/2-1/2', reason: 'draw' };
      return null;
    },
    []
  );

  // Shared post-move updater for both AI replies and player moves
  const applyAiMoveUpdate = useCallback(
    (chess: Chess, moveObj: { from: string; to: string; color: PieceColor; san: string; captured?: string; flags: string; promotion?: string }) => {
      const tcOpt = getTimeControlOption(aiTimeControl, aiCustomSpec);
      if (!tcOpt.unlimited && tcOpt.incrementSec > 0) {
        const incMs = tcOpt.incrementSec * 1000;
        if (moveObj.color === 'w') setAiWhiteMs((ms) => ms + incMs);
        else setAiBlackMs((ms) => ms + incMs);
      }
      const isCheckmate = chess.isCheckmate();
      const isGameOver = chess.isGameOver();
      setAiFen(chess.fen());
      setAiLastMove({ from: moveObj.from, to: moveObj.to });
      setAiMoves((prev) => [...prev, moveObj.san]);
      const end = evaluateAiStatus(chess);
      if (end) {
        clearAiDelayTimer();
        setAiUndoAvailable(false);
        setAiResultText(end.text);
        setAiResultCode(end.code);
        setAiEndgameReason(end.reason);
      }
      playMoveFeedback({
        isCheckmate,
        isGameOver,
        isCapture: Boolean(moveObj.captured),
        isCheck: chess.inCheck(),
        isCastle: moveObj.flags.includes('k') || moveObj.flags.includes('q'),
        isPromotion: Boolean(moveObj.promotion),
      });
    },
    [aiTimeControl, aiCustomSpec, evaluateAiStatus, clearAiDelayTimer]
  );

  // Reset AI board to "Ready" state — NEVER auto-starts Stockfish until user clicks 开始对局!
  const resetAiToReady = useCallback(
    (opts?: { color?: PieceColor; elo?: number; timeControl?: TimeControlId; custom?: CustomTimeControl }) => {
      clearAiDelayTimer();
      aiSessionRef.current++;
      const nextTc = opts?.timeControl ?? aiTimeControl;
      const nextCustom = opts?.custom ?? aiCustomSpec;
      if (opts?.color) setAiPlayerColor(opts.color);
      if (opts?.elo !== undefined) {
        const clamped = clampAiElo(opts.elo);
        setAiElo(clamped);
        setAiEloInput(String(clamped));
      }
      if (opts?.timeControl) setAiTimeControl(opts.timeControl);
      const fresh = new Chess();
      aiChessRef.current = fresh;
      setAiFen(fresh.fen());
      setAiMoves([]);
      setAiLastMove(null);
      setAiResultText(null);
      setAiResultCode('*');
      setAiEndgameReason(null);
      setAiThinking(false);
      setAiStarted(false);
      setAiUndoAvailable(false);
      setAiWhiteMs(makeInitialAiMs(nextTc, nextCustom));
      setAiBlackMs(makeInitialAiMs(nextTc, nextCustom));
      aiLastTickRef.current = null;
      setAiGameKey((k) => k + 1);
    },
    [aiTimeControl, aiCustomSpec, clearAiDelayTimer]
  );

  const handleStartAiGame = useCallback(() => {
    clearAiDelayTimer();
    const tcOpt = getTimeControlOption(aiTimeControl, aiCustomSpec);
    setAiCustomMinInput(String(clampCustomTime(aiCustomSpec).minutes));
    setAiCustomIncInput(String(clampCustomTime(aiCustomSpec).incrementSec));
    setAiWhiteMs(tcOpt.unlimited ? 0 : tcOpt.initialSec * 1000);
    setAiBlackMs(tcOpt.unlimited ? 0 : tcOpt.initialSec * 1000);
    setAiResultText(null);
    setAiResultCode('*');
    setAiEndgameReason(null);
    setAiUndoAvailable(false);
    aiLastTickRef.current = tcOpt.unlimited ? null : Date.now();
    setAiStarted(true);
  }, [aiTimeControl, aiCustomSpec, clearAiDelayTimer]);

  // AI countdown timer (runs strictly after aiStarted === true!)
  useEffect(() => {
    if (playMode !== 'ai' || !aiStarted || aiResultText) return;
    const tcOpt = getTimeControlOption(aiTimeControl, aiCustomSpec);
    if (tcOpt.unlimited) return;

    aiLastTickRef.current = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const prev = aiLastTickRef.current ?? now;
      aiLastTickRef.current = now;
      const elapsed = Math.max(0, now - prev);
      const turn = aiChessRef.current.turn();

      if (turn === 'w') {
        setAiWhiteMs((ms) => {
          const next = Math.max(0, ms - elapsed);
          if (next <= 0) {
            clearAiDelayTimer();
            aiSessionRef.current++;
            setAiThinking(false);
            setAiUndoAvailable(false);
            setAiResultText('白方超时，黑方获胜');
            setAiResultCode('0-1');
            setAiEndgameReason('timeout');
          }
          return next;
        });
      } else {
        setAiBlackMs((ms) => {
          const next = Math.max(0, ms - elapsed);
          if (next <= 0) {
            clearAiDelayTimer();
            aiSessionRef.current++;
            setAiThinking(false);
            setAiUndoAvailable(false);
            setAiResultText('黑方超时，白方获胜');
            setAiResultCode('1-0');
            setAiEndgameReason('timeout');
          }
          return next;
        });
      }
    }, 200);

    return () => clearInterval(id);
  }, [playMode, aiStarted, aiResultText, aiTimeControl, aiCustomSpec, clearAiDelayTimer]);

  // Trigger Stockfish reply ONLY when aiStarted is explicitly true, with human-like dynamic delay!
  useEffect(() => {
    if (playMode !== 'ai' || !aiStarted || aiResultText) return;
    const chess = aiChessRef.current;
    if (chess.isGameOver()) return;
    const aiColor: PieceColor = aiPlayerColor === 'w' ? 'b' : 'w';
    if (chess.turn() !== aiColor) return;

    clearAiDelayTimer();
    const sessionId = ++aiSessionRef.current;
    const searchStartedAt = Date.now();
    const currentMoveCount = chess.history().length;
    setAiThinking(true);
    const fenToSearch = chess.fen();
    const strength = mapEloToStockfishOptions(aiElo);

    sharedStockfish
      .analyzePosition(fenToSearch, {
        depth: strength.depth,
        multiPv: 1,
        limitStrength: strength.limitStrength,
        uciElo: strength.uciElo,
        skillLevel: strength.skillLevel,
      })
      .then((res) => {
        if (aiSessionRef.current !== sessionId) return;
        const bestUci = res.bestMoveUci || res.lines[0]?.pvUci[0];
        if (!bestUci || bestUci.length < 4) {
          setAiThinking(false);
          return;
        }
        const from = bestUci.slice(0, 2);
        const to = bestUci.slice(2, 4);
        const promo = bestUci.length > 4 ? (bestUci[4] as PieceType) : undefined;

        let isCapture = false;
        let isCheck = false;
        try {
          const probe = new Chess(fenToSearch);
          const simulated = probe.move({ from, to, promotion: promo || 'q' });
          if (simulated) {
            isCapture = Boolean(simulated.captured);
            isCheck = probe.inCheck();
          }
        } catch {
          // ignore probe errors
        }

        const targetDelayMs = getBotThinkDelayMs(aiElo, {
          isCapture,
          isCheck,
          moveCount: currentMoveCount,
        });
        const elapsedMs = Date.now() - searchStartedAt;
        const remainingMs = Math.max(0, targetDelayMs - elapsedMs);

        aiDelayTimerRef.current = setTimeout(() => {
          aiDelayTimerRef.current = null;
          if (aiSessionRef.current !== sessionId) return;
          const moveObj = aiChessRef.current.move({ from, to, promotion: promo || 'q' });
          if (moveObj) {
            applyAiMoveUpdate(aiChessRef.current, moveObj);
          }
          setAiThinking(false);
        }, remainingMs);
      })
      .catch(() => {
        if (aiSessionRef.current === sessionId) {
          setAiThinking(false);
        }
      });

    return () => {
      clearAiDelayTimer();
      if (aiSessionRef.current === sessionId) {
        aiSessionRef.current++;
      }
    };
  }, [playMode, aiStarted, aiFen, aiPlayerColor, aiElo, aiResultText, applyAiMoveUpdate, clearAiDelayTimer]);

  const handleAiUndo = useCallback(() => {
    if (!aiStarted || aiResultText || aiMoves.length === 0 || !aiUndoAvailable) return;
    clearAiDelayTimer();
    aiSessionRef.current++;
    setAiThinking(false);

    const chess = aiChessRef.current;
    const pliesToUndo = chess.turn() === aiPlayerColor && aiMoves.length >= 2 ? 2 : 1;
    let undoneCount = 0;
    for (let i = 0; i < pliesToUndo; i++) {
      if (chess.undo()) undoneCount++;
    }
    if (undoneCount === 0) return;

    const historyVerbose = chess.history({ verbose: true });
    const prevMove = historyVerbose.length > 0 ? historyVerbose[historyVerbose.length - 1] : null;
    setAiFen(chess.fen());
    setAiMoves(historyVerbose.map((m) => m.san));
    setAiLastMove(prevMove ? { from: prevMove.from, to: prevMove.to } : null);
    setAiUndoAvailable(false);
    setAiUndoSeq((n) => n + 1);
  }, [aiStarted, aiResultText, aiMoves.length, aiUndoAvailable, aiPlayerColor, clearAiDelayTimer]);

  const handleAiBoardMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (!aiStarted || aiResultText || aiThinking) return false;
      const chess = aiChessRef.current;
      if (chess.turn() !== aiPlayerColor) return false;
      try {
        const moveObj = chess.move({ from, to, promotion: promotion || 'q' });
        if (!moveObj) return false;
        setAiUndoAvailable(true);
        applyAiMoveUpdate(chess, moveObj);
        return true;
      } catch {
        return false;
      }
    },
    [aiStarted, aiPlayerColor, aiResultText, aiThinking, applyAiMoveUpdate]
  );

  // ======================= SPECTATOR LIVE ANALYSIS =======================
  useEffect(() => {
    if (!roomSnapshot || selfInfo?.role !== 'spectator') return;
    if (lastSpectatorGameIdRef.current !== roomSnapshot.gameId) {
      lastSpectatorGameIdRef.current = roomSnapshot.gameId;
      setSpectatorEvalByFen({});
      setSpectatorReviewByPly({});
      setSpectatorAnalysis(null);
    }
  }, [roomSnapshot, selfInfo?.role]);

  useEffect(() => {
    if (playMode !== 'lan' || !roomSnapshot || selfInfo?.role !== 'spectator') {
      return;
    }
    let cancelled = false;
    const targetFen = roomSnapshot.fen;
    sharedStockfish
      .analyzePosition(targetFen, {
        depth: 10,
        multiPv: 2,
        onUpdate: (analysis) => {
          if (!cancelled) setSpectatorAnalysis(analysis);
        },
      })
      .then((finalAnalysis) => {
        if (cancelled) return;
        setSpectatorAnalysis(finalAnalysis);
        setSpectatorEvalByFen((prev) => ({ ...prev, [targetFen]: finalAnalysis }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [playMode, roomSnapshot?.fen, selfInfo?.role]);

  // Incrementally classify spectator moves whenever before/after evaluations exist
  useEffect(() => {
    if (!roomSnapshot || selfInfo?.role !== 'spectator' || roomSnapshot.moves.length === 0) return;
    const initialFen = new Chess().fen();
    const updates: Record<number, MoveReviewData> = {};
    let changed = false;

    for (let i = 0; i < roomSnapshot.moves.length; i++) {
      const ply = i + 1;
      if (spectatorReviewByPly[ply]) continue;
      const move = roomSnapshot.moves[i];
      const fenBefore = i === 0 ? initialFen : roomSnapshot.moves[i - 1].fen;
      const beforeAnalysis = spectatorEvalByFen[fenBefore];
      const afterAnalysis = spectatorEvalByFen[move.fen];
      if (!beforeAnalysis?.lines[0] || !afterAnalysis?.lines[0]) continue;

      const evalBefore = beforeAnalysis.lines[0];
      const evalAfter = afterAnalysis.lines[0];
      const secondBestEval = beforeAnalysis.lines[1] ?? null;
      const bestMoveUci = beforeAnalysis.bestMoveUci || evalBefore.pvUci[0] || null;
      const bestMoveSan = bestMoveUci ? uciListToSan(fenBefore, [bestMoveUci])[0] || bestMoveUci : null;
      const classified = classifyMove({
        evalBefore,
        evalAfter,
        color: move.color,
        playedUci: move.uci,
        bestMoveUci,
        secondBestEval,
        moveNumber: Math.floor(i / 2) + 1,
        legalMoveCount: countLegalMoves(fenBefore),
        isSacrifice: isMaterialSacrifice(fenBefore, move.fen, move.color, {
          capturedByMover: move.captured,
          nextOpponentCaptured: roomSnapshot.moves[i + 1]?.captured,
          movedToSquare: move.to,
        }),
        isCheck: move.isCheck,
        prevOpponentClassification: null,
        prevOpponentWinLoss: 0,
      });

      updates[ply] = {
        ply,
        classification: classified.classification,
        evalBefore,
        evalAfter,
        bestMoveUci,
        bestMoveSan,
        winPctBefore: classified.winPctBefore,
        winPctAfter: classified.winPctAfter,
        winLoss: classified.winLoss,
        cpLoss: classified.cpLoss,
        accuracy: classified.accuracy,
      };
      changed = true;
    }

    if (changed) {
      setSpectatorReviewByPly((prev) => ({ ...prev, ...updates }));
    }
  }, [roomSnapshot, selfInfo?.role, spectatorEvalByFen, spectatorReviewByPly]);

  const spectatorEval: EngineEval | undefined = spectatorAnalysis?.lines[0];
  const spectatorArrows: EngineArrow[] = useMemo(() => {
    if (!showEngineArrows || selfInfo?.role !== 'spectator' || !spectatorAnalysis) return [];
    const out: EngineArrow[] = [];
    for (const line of spectatorAnalysis.lines.slice(0, 2)) {
      const uci = line.pvUci[0];
      if (!uci || uci.length < 4) continue;
      out.push({ uci, from: uci.slice(0, 2), to: uci.slice(2, 4), pvIndex: line.multipv || out.length + 1 });
    }
    return out;
  }, [showEngineArrows, selfInfo?.role, spectatorAnalysis]);

  const aiMaterial = useMemo(() => computeMaterialFromFen(aiFen), [aiFen]);
  const lanMaterial = useMemo(
    () => computeMaterialFromFen(roomSnapshot?.fen || new Chess().fen()),
    [roomSnapshot?.fen]
  );

  // Memoize endgame outcomes and last move object so 100ms clock ticks never trigger ChessBoard re-renders
  const aiEndgameOutcomeMemo = useMemo(
    () => buildEndgameOutcome(aiResultCode, aiEndgameReason),
    [aiResultCode, aiEndgameReason]
  );
  const lanResultCode = roomSnapshot?.resultCode ?? '*';
  const lanResultReason = roomSnapshot?.resultReason ?? null;
  const lanEndgameOutcomeMemo = useMemo(
    () => buildEndgameOutcome(lanResultCode, lanResultReason),
    [lanResultCode, lanResultReason]
  );
  const lanLastMoveRaw =
    roomSnapshot && roomSnapshot.moves.length > 0
      ? roomSnapshot.moves[roomSnapshot.moves.length - 1]
      : null;
  const lanLastMoveFrom = lanLastMoveRaw?.from ?? null;
  const lanLastMoveTo = lanLastMoveRaw?.to ?? null;
  const lanLastMoveObj = useMemo(
    () =>
      lanLastMoveFrom && lanLastMoveTo
        ? { from: lanLastMoveFrom, to: lanLastMoveTo }
        : null,
    [lanLastMoveFrom, lanLastMoveTo]
  );

  const prevLanMoveCountRef = useRef(0);
  const [lanUndoSeq, setLanUndoSeq] = useState(0);
  const lanMoveCount = roomSnapshot?.moves.length ?? 0;
  useEffect(() => {
    if (lanMoveCount < prevLanMoveCountRef.current) {
      setLanUndoSeq((n) => n + 1);
    }
    prevLanMoveCountRef.current = lanMoveCount;
  }, [lanMoveCount]);

  const handleCopyRoomCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedRoomCode(true);
    setTimeout(() => setCopiedRoomCode(false), 1600);
  };

  const handleOpenAiReview = () => {
    const aiName = `Stockfish (${aiElo})`;
    const white = aiPlayerColor === 'w' ? '我方' : aiName;
    const black = aiPlayerColor === 'b' ? '我方' : aiName;
    const pgn = buildPgnFromMoves({
      event: `Flint Chess 人机对战 (ELO ${aiElo})`,
      white,
      black,
      result: aiResultCode,
      terminationReason: aiEndgameReason,
      timeControl: aiTimeControl,
      customMinutes: aiCustomSpec.customMinutes,
      customIncrementSec: aiCustomSpec.customIncrementSec,
      movesSan: aiMoves,
    });
    const aiSnapshot: SavedAiGameSnapshot = {
      elo: aiElo,
      playerColor: aiPlayerColor,
      timeControl: aiTimeControl,
      customMinInput: aiCustomMinInput,
      customIncInput: aiCustomIncInput,
      fen: aiFen,
      moves: aiMoves,
      lastMove: aiLastMove,
      resultText: aiResultText,
      resultCode: aiResultCode,
      endgameReason: aiEndgameReason,
      whiteMs: aiWhiteMs,
      blackMs: aiBlackMs,
      started: aiStarted,
    };
    onOpenReviewWithPgn(pgn, `${white} vs ${black}`, {
      mode: 'ai',
      label: '返回对局',
      aiSnapshot,
    });
  };

  const handleOpenLanReview = () => {
    if (!roomSnapshot) return;
    const pgn = buildPgnFromMoves({
      event: `Flint Chess 局域网对局 #${roomSnapshot.roomId}`,
      white: roomSnapshot.whiteName,
      black: roomSnapshot.blackName,
      result: roomSnapshot.resultCode,
      terminationReason: roomSnapshot.resultReason ?? null,
      timeControl: roomSnapshot.config.timeControl,
      customMinutes: roomSnapshot.config.customMinutes,
      customIncrementSec: roomSnapshot.config.customIncrementSec,
      date: roomSnapshot.startedAt,
      movesSan: roomSnapshot.moves.map((m) => m.san),
    });
    onOpenReviewWithPgn(pgn, `${roomSnapshot.whiteName} vs ${roomSnapshot.blackName}`, {
      mode: 'lan',
      label: '返回房间',
    });
  };

  const openCreateRoomModal = () => {
    setRoomConfigDraft({
      ...DEFAULT_LAN_ROOM_CONFIG,
      roomName: normalizeRoomName(undefined, nickname.trim() || '房主'),
      icon: makeRandomRoomIcon(),
    });
    setRoomCustomMinInput(String(DEFAULT_CUSTOM_MINUTES));
    setRoomCustomIncInput(String(DEFAULT_CUSTOM_INCREMENT_SEC));
    setRoomModalMode('create');
  };

  const openEditRoomSettings = () => {
    if (!roomSnapshot) return;
    const cfg = roomSnapshot.config;
    const hostMemberName =
      roomSnapshot.members.find((m) => m.peerId === roomSnapshot.hostPeerId)?.name || '房主';
    setRoomConfigDraft({
      ...cfg,
      roomName: normalizeRoomName(cfg.roomName, hostMemberName),
      icon: cfg.icon ? { ...cfg.icon } : getDeterministicRoomIcon(roomSnapshot.roomId),
    });
    setRoomCustomMinInput(String(cfg.customMinutes ?? DEFAULT_CUSTOM_MINUTES));
    setRoomCustomIncInput(String(cfg.customIncrementSec ?? DEFAULT_CUSTOM_INCREMENT_SEC));
    setRoomModalMode('edit');
  };

  const requestCreateRoom = () => {
    if (!nickname.trim()) {
      setNicknameDraft('');
      setPendingNicknameAction({ kind: 'create' });
      return;
    }
    openCreateRoomModal();
  };

  const requestJoinRoom = (roomId: string, role: LanParticipantRole) => {
    if (joiningRoom) return;
    if (!nickname.trim()) {
      setNicknameDraft('');
      setPendingNicknameAction({ kind: 'join', roomId, role });
      return;
    }
    joinRoom(roomId, role);
  };

  const handleConfirmNicknameModal = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nicknameDraft.trim().slice(0, 18);
    if (!clean || !pendingNicknameAction) return;
    const action = pendingNicknameAction;
    setNickname(clean);
    setPendingNicknameAction(null);
    if (action.kind === 'create') {
      openCreateRoomModal();
    } else {
      joinRoom(action.roomId, action.role, clean);
    }
  };

  const renderResultPill = (
    resultText: string,
    outcome: EndgameOutcome,
    perspectiveColor: PieceColor | null,
    testId: string
  ) => {
    const role: 'winner' | 'loser' | 'draw' =
      outcome.winner === null
        ? 'draw'
        : perspectiveColor === null || outcome.winner === perspectiveColor
          ? 'winner'
          : 'loser';
    return (
      <span className="play-result-pill animate-badge-pop" data-testid={testId}>
        <span className="play-result-badge-icon">
          <EndgameKingBadge role={role} reason={outcome.reason} />
        </span>
        <span>{resultText}</span>
      </span>
    );
  };

  const isEditRoomModal = roomModalPresence.value === 'edit';
  const roomConfigModal = roomModalPresence.value ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditRoomModal ? '房间设置' : '创建房间设置'}
      data-testid={isEditRoomModal ? 'lan-room-settings-modal' : 'lan-create-modal'}
      className={`lan-modal-backdrop ${
        roomModalPresence.isExiting ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'
      }`}
      onClick={(e) => {
        if (!roomModalPresence.isExiting && e.target === e.currentTarget) setRoomModalMode(null);
      }}
    >
      <div
        className={`lan-modal-card lan-modal-wide ${
          roomModalPresence.isExiting ? 'animate-modal-out' : 'animate-modal-in'
        }`}
      >
        <div className="lan-modal-header">
          <h2 className="lan-modal-title-sans">{isEditRoomModal ? '房间设置' : '创建房间设置'}</h2>
          <button
            type="button"
            className="lan-icon-mini"
            aria-label="关闭弹窗"
            onClick={() => setRoomModalMode(null)}
          >
            <X size={15} />
          </button>
        </div>

        <div className="lan-modal-body">
          <div className="lan-config-section">
            <label htmlFor="lan-room-name-input" className="lan-field-label">
              房间名称
            </label>
            <input
              id="lan-room-name-input"
              type="text"
              maxLength={ROOM_NAME_MAX_LENGTH}
              data-testid="create-room-name-input"
              value={roomConfigDraft.roomName ?? ''}
              placeholder={`${nickname.trim() || '房主'} 的对局`}
              className="lan-input lan-room-name-input"
              onChange={(e) =>
                setRoomConfigDraft((prev) => ({ ...prev, roomName: e.target.value }))
              }
            />
          </div>

          <div className="lan-config-section">
            <span className="lan-field-label">对局时间</span>
            <div className="lan-tc-groups">
              {TIME_CONTROL_CATEGORIES.map((cat) => (
                <div key={cat.id} className="lan-tc-group">
                  <span className="lan-tc-cat-label">{cat.label}</span>
                  <div className="lan-tc-btn-row">
                    {cat.items.map((tcId) => {
                      const opt = TIME_CONTROLS[tcId];
                      const active = roomConfigDraft.timeControl === tcId;
                      return (
                        <button
                          key={tcId}
                          type="button"
                          data-testid={`create-tc-${tcId}`}
                          aria-pressed={active}
                          className={`play-tc-chip ${active ? 'is-active' : ''}`}
                          onClick={() =>
                            setRoomConfigDraft((prev) => ({ ...prev, timeControl: tcId }))
                          }
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            {roomConfigDraft.timeControl === 'custom' && (
              <div className="lan-custom-tc-row" data-testid="create-custom-tc-inputs">
                <label className="lan-custom-tc-field">
                  <span>初始时间（分钟）</span>
                  <div className="num-stepper lan-custom-tc-stepper">
                    <input
                      type="number"
                      min={CUSTOM_MINUTES_MIN}
                      max={CUSTOM_MINUTES_MAX}
                      value={roomCustomMinInput}
                      data-testid="create-custom-minutes-input"
                      className="lan-input lan-custom-tc-input tabular-nums"
                      onChange={(e) => setRoomCustomMinInput(e.target.value)}
                      onBlur={() => {
                        const clamped = clampCustomTime({
                          customMinutes: Number(roomCustomMinInput),
                          customIncrementSec: Number(roomCustomIncInput),
                        });
                        setRoomCustomMinInput(String(clamped.minutes));
                      }}
                    />
                    <div className="num-stepper-btns">
                      <button
                        type="button"
                        className="num-stepper-btn"
                        aria-label="增加初始分钟"
                        onClick={() => {
                          const cur = Number(roomCustomMinInput);
                          const next = clampCustomTime({
                            customMinutes: (Number.isFinite(cur) ? cur : DEFAULT_CUSTOM_MINUTES) + 1,
                          }).minutes;
                          setRoomCustomMinInput(String(next));
                        }}
                      >
                        <ChevronUp size={10} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="num-stepper-btn"
                        aria-label="减少初始分钟"
                        onClick={() => {
                          const cur = Number(roomCustomMinInput);
                          const next = clampCustomTime({
                            customMinutes: (Number.isFinite(cur) ? cur : DEFAULT_CUSTOM_MINUTES) - 1,
                          }).minutes;
                          setRoomCustomMinInput(String(next));
                        }}
                      >
                        <ChevronDown size={10} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </label>
                <label className="lan-custom-tc-field">
                  <span>每步加时（秒）</span>
                  <div className="num-stepper lan-custom-tc-stepper">
                    <input
                      type="number"
                      min={CUSTOM_INCREMENT_MIN}
                      max={CUSTOM_INCREMENT_MAX}
                      value={roomCustomIncInput}
                      data-testid="create-custom-increment-input"
                      className="lan-input lan-custom-tc-input tabular-nums"
                      onChange={(e) => setRoomCustomIncInput(e.target.value)}
                      onBlur={() => {
                        const clamped = clampCustomTime({
                          customMinutes: Number(roomCustomMinInput),
                          customIncrementSec: Number(roomCustomIncInput),
                        });
                        setRoomCustomIncInput(String(clamped.incrementSec));
                      }}
                    />
                    <div className="num-stepper-btns">
                      <button
                        type="button"
                        className="num-stepper-btn"
                        aria-label="增加每步加时"
                        onClick={() => {
                          const cur = Number(roomCustomIncInput);
                          const next = clampCustomTime({
                            customIncrementSec: (Number.isFinite(cur) ? cur : DEFAULT_CUSTOM_INCREMENT_SEC) + 1,
                          }).incrementSec;
                          setRoomCustomIncInput(String(next));
                        }}
                      >
                        <ChevronUp size={10} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="num-stepper-btn"
                        aria-label="减少每步加时"
                        onClick={() => {
                          const cur = Number(roomCustomIncInput);
                          const next = clampCustomTime({
                            customIncrementSec: (Number.isFinite(cur) ? cur : DEFAULT_CUSTOM_INCREMENT_SEC) - 1,
                          }).incrementSec;
                          setRoomCustomIncInput(String(next));
                        }}
                      >
                        <ChevronDown size={10} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </label>
              </div>
            )}
          </div>

          <div className="lan-config-section" data-testid="lan-color-mode-section">
            <span className="lan-field-label">执棋颜色</span>
            <div className="play-seg-row" role="group" aria-label="执棋颜色分配">
              {(
                [
                  { id: 'random', label: '随机' },
                  { id: 'white', label: '白棋' },
                  { id: 'black', label: '黑棋' },
                ] as Array<{ id: LanColorMode; label: string }>
              ).map((opt) => {
                const active = (roomConfigDraft.colorMode ?? 'random') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`create-color-${opt.id}`}
                    aria-pressed={active}
                    className={`play-seg-btn ${active ? 'is-active' : ''}`}
                    onClick={() =>
                      setRoomConfigDraft((prev) => ({ ...prev, colorMode: opt.id }))
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lan-config-switches">
            <label className="lan-switch-row">
              <span>启用房间聊天</span>
              <input
                type="checkbox"
                data-testid="create-allow-chat"
                checked={roomConfigDraft.allowChat}
                onChange={(e) =>
                  setRoomConfigDraft((prev) => ({ ...prev, allowChat: e.target.checked }))
                }
              />
            </label>

            <label className={`lan-switch-row ${!roomConfigDraft.allowChat ? 'is-disabled' : ''}`}>
              <span>允许玩家看到观众的聊天</span>
              <input
                type="checkbox"
                data-testid="create-players-see-spec-chat"
                disabled={!roomConfigDraft.allowChat}
                checked={roomConfigDraft.playersSeeSpectatorChat}
                onChange={(e) =>
                  setRoomConfigDraft((prev) => ({
                    ...prev,
                    playersSeeSpectatorChat: e.target.checked,
                  }))
                }
              />
            </label>
          </div>

          {/* Room Piece Icon Picker */}
          <div className="lan-config-section" data-testid="lan-icon-picker-section">
            <span className="lan-field-label">房间图标</span>
            {(() => {
              const draftIcon: LanRoomIcon =
                roomConfigDraft.icon ?? getDeterministicRoomIcon(roomSnapshot?.roomId ?? '1000');
              return (
                <div className="lan-icon-picker">
                  <div className="lan-icon-picker-preview-col">
                    <RoomPieceIcon
                      icon={draftIcon}
                      variant="preview"
                      testId="lan-icon-picker-preview"
                    />
                    <button
                      type="button"
                      className="lan-icon-rand-btn"
                      data-testid="lan-icon-random-btn"
                      onClick={() =>
                        setRoomConfigDraft((prev) => ({
                          ...prev,
                          icon: makeRandomRoomIcon(),
                        }))
                      }
                    >
                      <Shuffle size={11} aria-hidden="true" />
                      <span>随机</span>
                    </button>
                  </div>
                  <div className="lan-icon-picker-controls">
                    <div className="lan-icon-picker-row" role="group" aria-label="棋子类型">
                      {ROOM_ICON_PIECES.map((p) => {
                        const active = draftIcon.piece === p;
                        return (
                          <button
                            key={p}
                            type="button"
                            data-testid={`lan-icon-piece-${p}`}
                            aria-pressed={active}
                            className={`lan-icon-picker-chip ${active ? 'is-active' : ''}`}
                            onClick={() =>
                              setRoomConfigDraft((prev) => ({
                                ...prev,
                                icon: { ...draftIcon, piece: p },
                              }))
                            }
                          >
                            {ROOM_ICON_PIECE_LABELS[p]}
                          </button>
                        );
                      })}
                    </div>
                    <div className="lan-icon-picker-row" role="group" aria-label="棋子颜色">
                      {(['w', 'b'] as PieceColor[]).map((c) => {
                        const active = draftIcon.color === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            data-testid={`lan-icon-color-${c}`}
                            aria-pressed={active}
                            className={`lan-icon-picker-chip ${active ? 'is-active' : ''}`}
                            onClick={() =>
                              setRoomConfigDraft((prev) => ({
                                ...prev,
                                icon: { ...draftIcon, color: c },
                              }))
                            }
                          >
                            {c === 'w' ? '白棋' : '黑棋'}
                          </button>
                        );
                      })}
                    </div>
                    <div className="lan-icon-picker-row" role="group" aria-label="棋子样式">
                      {ROOM_ICON_STYLES.map((st) => {
                        const active = draftIcon.style === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            data-testid={`lan-icon-style-${st}`}
                            aria-pressed={active}
                            className={`lan-icon-picker-chip ${active ? 'is-active' : ''}`}
                            onClick={() =>
                              setRoomConfigDraft((prev) => ({
                                ...prev,
                                icon: { ...draftIcon, style: st },
                              }))
                            }
                          >
                            {ROOM_ICON_STYLE_LABELS[st]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="lan-modal-actions-row">
            <button
              type="button"
              className="lan-btn"
              disabled={!isEditRoomModal && creatingRoom}
              onClick={() => setRoomModalMode(null)}
            >
              取消
            </button>
            <button
              type="button"
              data-testid={isEditRoomModal ? 'lan-save-room-settings-btn' : 'lan-confirm-create-btn'}
              className="lan-btn lan-btn-primary"
              disabled={!isEditRoomModal && creatingRoom}
              onClick={() => {
                const clamped = clampCustomTime({
                  customMinutes:
                    roomCustomMinInput === '' ? DEFAULT_CUSTOM_MINUTES : Number(roomCustomMinInput),
                  customIncrementSec:
                    roomCustomIncInput === ''
                      ? DEFAULT_CUSTOM_INCREMENT_SEC
                      : Number(roomCustomIncInput),
                });
                const fallbackHostName = isEditRoomModal
                  ? roomSnapshot?.members.find((m) => m.peerId === roomSnapshot.hostPeerId)?.name ||
                    '房主'
                  : nickname.trim() || '房主';
                const normalizedName = normalizeRoomName(
                  roomConfigDraft.roomName,
                  fallbackHostName
                );
                const finalConfig: LanRoomConfig =
                  roomConfigDraft.timeControl === 'custom'
                    ? {
                        ...roomConfigDraft,
                        roomName: normalizedName,
                        customMinutes: clamped.minutes,
                        customIncrementSec: clamped.incrementSec,
                      }
                    : {
                        ...roomConfigDraft,
                        roomName: normalizedName,
                      };
                setRoomCustomMinInput(String(clamped.minutes));
                setRoomCustomIncInput(String(clamped.incrementSec));
                if (isEditRoomModal) {
                  updateRoomConfig(finalConfig);
                  setRoomModalMode(null);
                } else {
                  setRoomModalMode(null);
                  createRoom(finalConfig);
                }
              }}
            >
              {!isEditRoomModal && creatingRoom ? (
                <>
                  <Loader2 size={14} className="lan-spinner" aria-hidden="true" />
                  <span>正在创建房间…</span>
                </>
              ) : isEditRoomModal ? (
                '保存'
              ) : (
                '创建并进入房间'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  const handleSendChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    sendChat(text);
    setChatInput('');
  };

  // Top mode switcher shared across AI & LAN views
  const modeTabs = (
    <div className="play-mode-tabs-bar">
      <div className="play-mode-tabs" role="tablist" aria-label="对弈模式">
        <button
          type="button"
          role="tab"
          data-testid="play-tab-ai"
          aria-selected={playMode === 'ai'}
          className={`play-mode-tab ${playMode === 'ai' ? 'is-active' : ''}`}
          onClick={() => onChangePlayMode('ai')}
        >
          <Cpu size={14} aria-hidden="true" />
          <span>人机对战</span>
        </button>
        <button
          type="button"
          role="tab"
          data-testid="play-tab-lan"
          aria-selected={playMode === 'lan'}
          className={`play-mode-tab ${playMode === 'lan' ? 'is-active' : ''}`}
          onClick={() => onChangePlayMode('lan')}
        >
          <Users size={14} aria-hidden="true" />
          <span>局域网 PK</span>
          {roomSnapshot && <span className="play-tab-active-dot" aria-label="当前在房间中" />}
        </button>
        <button
          type="button"
          role="tab"
          data-testid="play-tab-custom"
          aria-selected={playMode === 'custom'}
          className={`play-mode-tab ${playMode === 'custom' ? 'is-active' : ''}`}
          onClick={() => onChangePlayMode('custom')}
        >
          <Edit3 size={14} aria-hidden="true" />
          <span>自定义推演</span>
        </button>
      </div>
    </div>
  );

  // ======================= RENDER: CUSTOM SELF-PLAY MODE =======================
  if (playMode === 'custom') {
    return (
      <section className="play-workspace" aria-label="自定义推演" data-testid="page-play">
        {modeTabs}
        <CustomPlayPanel
          boardTheme={boardTheme}
          moveInputMode={moveInputMode}
          onOpenReviewWithPgn={onOpenReviewWithPgn}
          onNotify={onNotify}
        />
      </section>
    );
  }

  // ======================= RENDER: AI MODE =======================
  if (playMode === 'ai') {
    const flipped = aiPlayerColor === 'b';
    const topColor: PieceColor = flipped ? 'w' : 'b';
    const bottomColor: PieceColor = flipped ? 'b' : 'w';
    const turn = (aiFen.split(' ')[1] as PieceColor) || 'w';
    const aiName = 'Stockfish';
    const tcOpt = getTimeControlOption(aiTimeControl, aiCustomSpec);
    const whiteClockText = formatClockMs(aiWhiteMs, tcOpt.unlimited);
    const blackClockText = formatClockMs(aiBlackMs, tcOpt.unlimited);
    const aiEndgameOutcome = aiEndgameOutcomeMemo;

    return (
      <section className="play-workspace" aria-label="人机对战" data-testid="page-play">
        {modeTabs}

        <div className="play-board-layout">
          <div className="play-board-col">
            <PlayerBar
              name={topColor === aiPlayerColor ? '我方' : aiName}
              elo={topColor === aiPlayerColor ? '—' : String(aiElo)}
              color={topColor}
              capturedPieces={topColor === 'w' ? aiMaterial.whiteCaptured : aiMaterial.blackCaptured}
              materialAdvantage={topColor === 'w' ? aiMaterial.whiteAdvantage : -aiMaterial.whiteAdvantage}
              isTurn={aiStarted && turn === topColor && !aiResultText}
              clockText={topColor === 'w' ? whiteClockText : blackClockText}
              clockLow={!tcOpt.unlimited && (topColor === 'w' ? aiWhiteMs : aiBlackMs) < 15_000}
            />

            <div className="play-board-frame">
              <ChessBoard
                fen={aiFen}
                boardKey={`ai-${aiGameKey}`}
                flipped={flipped}
                boardTheme={boardTheme}
                moveInputMode={moveInputMode}
                enablePremove={enablePremove}
                premoveColor={aiPlayerColor}
                isGameActive={aiStarted && !aiResultText}
                premoveResetKey={aiUndoSeq}
                interactive={aiStarted && !aiResultText && !aiThinking && turn === aiPlayerColor}
                lastMove={aiLastMove}
                endgameOutcome={aiEndgameOutcome}
                onMove={handleAiBoardMove}
              />
            </div>

            <PlayerBar
              name={bottomColor === aiPlayerColor ? '我方' : aiName}
              elo={bottomColor === aiPlayerColor ? '—' : String(aiElo)}
              color={bottomColor}
              capturedPieces={bottomColor === 'w' ? aiMaterial.whiteCaptured : aiMaterial.blackCaptured}
              materialAdvantage={bottomColor === 'w' ? aiMaterial.whiteAdvantage : -aiMaterial.whiteAdvantage}
              isTurn={aiStarted && turn === bottomColor && !aiResultText}
              clockText={bottomColor === 'w' ? whiteClockText : blackClockText}
              clockLow={!tcOpt.unlimited && (bottomColor === 'w' ? aiWhiteMs : aiBlackMs) < 15_000}
            />
          </div>

          <aside className="play-side-panel" aria-label="对局设置与记录">
            <div className="play-panel-header">
              <h2 className="play-panel-title">人机对战</h2>
              {aiResultText && aiEndgameOutcome ? (
                renderResultPill(aiResultText, aiEndgameOutcome, aiPlayerColor, 'ai-status-tag')
              ) : (
                <span className="play-status-tag" data-testid="ai-status-tag">
                  {!aiStarted
                    ? '准备就绪'
                    : aiThinking
                      ? '引擎思考中…'
                      : turn === aiPlayerColor
                        ? '轮到你落子'
                        : '等待应着'}
                </span>
              )}
            </div>

            <div className="play-control-group">
              <span className="play-control-label">难度等级</span>
              <div className="play-seg-row" role="group" aria-label="AI 难度等级" data-testid="ai-level-tiers">
                {AI_DIFFICULTY_TIERS.map((tier) => {
                  const active = aiElo >= tier.minElo && aiElo <= tier.maxElo;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      data-testid={`ai-level-${tier.id}`}
                      aria-pressed={active}
                      className={`play-seg-btn ${active ? 'is-active' : ''}`}
                      onClick={() => resetAiToReady({ elo: tier.elo })}
                    >
                      {tier.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="play-control-group">
              <div className="play-elo-header">
                <label htmlFor="ai-elo-input" className="play-control-label">
                  目标 ELO
                </label>
                <div className="num-stepper">
                  <input
                    id="ai-elo-input"
                    data-testid="ai-elo-input"
                    type="number"
                    min={AI_ELO_MIN}
                    max={AI_ELO_MAX}
                    step={25}
                    value={aiEloInput}
                    className="lan-input play-elo-input tabular-nums"
                    onChange={(e) => {
                      const val = e.target.value;
                      setAiEloInput(val);
                      const num = Number(val);
                      if (val !== '' && Number.isFinite(num) && num >= AI_ELO_MIN && num <= AI_ELO_MAX) {
                        resetAiToReady({ elo: num });
                      }
                    }}
                    onBlur={() => {
                      const clamped = clampAiElo(aiEloInput === '' ? aiElo : Number(aiEloInput));
                      resetAiToReady({ elo: clamped });
                    }}
                  />
                  <div className="num-stepper-btns">
                    <button
                      type="button"
                      className="num-stepper-btn"
                      aria-label="提高 ELO"
                      disabled={aiElo >= AI_ELO_MAX}
                      onClick={() => resetAiToReady({ elo: clampAiElo(aiElo + 25) })}
                    >
                      <ChevronUp size={10} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="num-stepper-btn"
                      aria-label="降低 ELO"
                      disabled={aiElo <= AI_ELO_MIN}
                      onClick={() => resetAiToReady({ elo: clampAiElo(aiElo - 25) })}
                    >
                      <ChevronDown size={10} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
              <input
                type="range"
                aria-label="调整 Stockfish ELO"
                data-testid="ai-elo-slider"
                min={AI_ELO_MIN}
                max={AI_ELO_MAX}
                step={25}
                value={aiElo}
                className="play-elo-slider"
                onChange={(e) => resetAiToReady({ elo: Number(e.target.value) })}
              />
            </div>

            <div className="play-control-group">
              <label className="play-control-label">时间控制</label>
              <div className="lan-tc-groups" data-testid="ai-tc-groups">
                {TIME_CONTROL_CATEGORIES.map((cat) => (
                  <div key={cat.id} className="lan-tc-group">
                    <span className="lan-tc-cat-label">{cat.label}</span>
                    <div className="lan-tc-btn-row">
                      {cat.items.map((tcId) => {
                        const opt = TIME_CONTROLS[tcId];
                        const active = aiTimeControl === tcId;
                        return (
                          <button
                            key={tcId}
                            type="button"
                            data-testid={`ai-tc-${tcId}`}
                            aria-pressed={active}
                            className={`play-tc-chip ${active ? 'is-active' : ''}`}
                            onClick={() => resetAiToReady({ timeControl: tcId })}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              {aiTimeControl === 'custom' && (
                <div className="lan-custom-tc-row" data-testid="ai-custom-tc-inputs">
                  <label className="lan-custom-tc-field">
                    <span>初始时间（分钟）</span>
                    <div className="num-stepper lan-custom-tc-stepper">
                      <input
                        type="number"
                        min={CUSTOM_MINUTES_MIN}
                        max={CUSTOM_MINUTES_MAX}
                        value={aiCustomMinInput}
                        data-testid="ai-custom-minutes-input"
                        className="lan-input lan-custom-tc-input tabular-nums"
                        onChange={(e) => {
                          const val = e.target.value;
                          setAiCustomMinInput(val);
                          const num = Number(val);
                          if (val !== '' && Number.isFinite(num)) {
                            const clamped = clampCustomTime({ customMinutes: num, customIncrementSec: aiCustomSpec.customIncrementSec });
                            resetAiToReady({ timeControl: 'custom', custom: { customMinutes: clamped.minutes, customIncrementSec: clamped.incrementSec } });
                          }
                        }}
                        onBlur={() => {
                          const clamped = clampCustomTime({ customMinutes: Number(aiCustomMinInput), customIncrementSec: aiCustomSpec.customIncrementSec });
                          setAiCustomMinInput(String(clamped.minutes));
                          resetAiToReady({ timeControl: 'custom', custom: { customMinutes: clamped.minutes, customIncrementSec: clamped.incrementSec } });
                        }}
                      />
                      <div className="num-stepper-btns">
                        <button
                          type="button"
                          className="num-stepper-btn"
                          aria-label="增加初始分钟"
                          onClick={() => {
                            const cur = Number(aiCustomMinInput);
                            const clamped = clampCustomTime({
                              customMinutes: (Number.isFinite(cur) ? cur : DEFAULT_CUSTOM_MINUTES) + 1,
                              customIncrementSec: aiCustomSpec.customIncrementSec,
                            });
                            setAiCustomMinInput(String(clamped.minutes));
                            resetAiToReady({ timeControl: 'custom', custom: { customMinutes: clamped.minutes, customIncrementSec: clamped.incrementSec } });
                          }}
                        >
                          <ChevronUp size={10} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="num-stepper-btn"
                          aria-label="减少初始分钟"
                          onClick={() => {
                            const cur = Number(aiCustomMinInput);
                            const clamped = clampCustomTime({
                              customMinutes: (Number.isFinite(cur) ? cur : DEFAULT_CUSTOM_MINUTES) - 1,
                              customIncrementSec: aiCustomSpec.customIncrementSec,
                            });
                            setAiCustomMinInput(String(clamped.minutes));
                            resetAiToReady({ timeControl: 'custom', custom: { customMinutes: clamped.minutes, customIncrementSec: clamped.incrementSec } });
                          }}
                        >
                          <ChevronDown size={10} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </label>
                  <label className="lan-custom-tc-field">
                    <span>每步加时（秒）</span>
                    <div className="num-stepper lan-custom-tc-stepper">
                      <input
                        type="number"
                        min={CUSTOM_INCREMENT_MIN}
                        max={CUSTOM_INCREMENT_MAX}
                        value={aiCustomIncInput}
                        data-testid="ai-custom-increment-input"
                        className="lan-input lan-custom-tc-input tabular-nums"
                        onChange={(e) => {
                          const val = e.target.value;
                          setAiCustomIncInput(val);
                          const num = Number(val);
                          if (val !== '' && Number.isFinite(num)) {
                            const clamped = clampCustomTime({ customMinutes: aiCustomSpec.customMinutes, customIncrementSec: num });
                            resetAiToReady({ timeControl: 'custom', custom: { customMinutes: clamped.minutes, customIncrementSec: clamped.incrementSec } });
                          }
                        }}
                        onBlur={() => {
                          const clamped = clampCustomTime({ customMinutes: aiCustomSpec.customMinutes, customIncrementSec: Number(aiCustomIncInput) });
                          setAiCustomIncInput(String(clamped.incrementSec));
                          resetAiToReady({ timeControl: 'custom', custom: { customMinutes: clamped.minutes, customIncrementSec: clamped.incrementSec } });
                        }}
                      />
                      <div className="num-stepper-btns">
                        <button
                          type="button"
                          className="num-stepper-btn"
                          aria-label="增加每步加时"
                          onClick={() => {
                            const cur = Number(aiCustomIncInput);
                            const clamped = clampCustomTime({
                              customMinutes: aiCustomSpec.customMinutes,
                              customIncrementSec: (Number.isFinite(cur) ? cur : DEFAULT_CUSTOM_INCREMENT_SEC) + 1,
                            });
                            setAiCustomIncInput(String(clamped.incrementSec));
                            resetAiToReady({ timeControl: 'custom', custom: { customMinutes: clamped.minutes, customIncrementSec: clamped.incrementSec } });
                          }}
                        >
                          <ChevronUp size={10} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="num-stepper-btn"
                          aria-label="减少每步加时"
                          onClick={() => {
                            const cur = Number(aiCustomIncInput);
                            const clamped = clampCustomTime({
                              customMinutes: aiCustomSpec.customMinutes,
                              customIncrementSec: (Number.isFinite(cur) ? cur : DEFAULT_CUSTOM_INCREMENT_SEC) - 1,
                            });
                            setAiCustomIncInput(String(clamped.incrementSec));
                            resetAiToReady({ timeControl: 'custom', custom: { customMinutes: clamped.minutes, customIncrementSec: clamped.incrementSec } });
                          }}
                        >
                          <ChevronDown size={10} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </label>
                </div>
              )}
            </div>

            <div className="play-control-group">
              <label className="play-control-label">执子</label>
              <div className="play-seg-row">
                <button
                  type="button"
                  data-testid="ai-color-white"
                  aria-pressed={aiPlayerColor === 'w'}
                  className={`play-seg-btn ${aiPlayerColor === 'w' ? 'is-active' : ''}`}
                  onClick={() => resetAiToReady({ color: 'w' })}
                >
                  执白先行
                </button>
                <button
                  type="button"
                  data-testid="ai-color-black"
                  aria-pressed={aiPlayerColor === 'b'}
                  className={`play-seg-btn ${aiPlayerColor === 'b' ? 'is-active' : ''}`}
                  onClick={() => resetAiToReady({ color: 'b' })}
                >
                  执黑后行
                </button>
              </div>
            </div>

            <div className="play-action-row">
              {!aiStarted ? (
                <button
                  type="button"
                  data-testid="ai-start-btn"
                  className="lan-btn lan-btn-primary play-btn-grow"
                  onClick={handleStartAiGame}
                >
                  <Play size={14} aria-hidden="true" />
                  <span>开始对局</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="ai-restart-btn"
                    className="lan-btn lan-btn-primary"
                    onClick={() => resetAiToReady()}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>重新开始</span>
                  </button>
                  <button
                    type="button"
                    className="lan-btn"
                    data-testid="ai-undo-btn"
                    disabled={Boolean(aiResultText) || aiMoves.length === 0 || !aiUndoAvailable}
                    onClick={handleAiUndo}
                  >
                    <Undo2 size={14} aria-hidden="true" />
                    <span>悔棋</span>
                  </button>
                  <button
                    type="button"
                    className="lan-btn"
                    disabled={Boolean(aiResultText) || aiMoves.length === 0}
                    onClick={() => {
                      clearAiDelayTimer();
                      aiSessionRef.current++;
                      setAiThinking(false);
                      setAiUndoAvailable(false);
                      setAiResultText(aiPlayerColor === 'w' ? '你已认输，黑方获胜' : '你已认输，白方获胜');
                      setAiResultCode(aiPlayerColor === 'w' ? '0-1' : '1-0');
                      setAiEndgameReason('resignation');
                    }}
                  >
                    <Flag size={14} aria-hidden="true" />
                    <span>认输</span>
                  </button>
                </>
              )}
            </div>

            {aiResultText && (
              <button
                type="button"
                data-testid="ai-one-click-review"
                className="lan-btn lan-btn-review"
                onClick={handleOpenAiReview}
              >
                <History size={15} aria-hidden="true" />
                <span>一键复盘</span>
              </button>
            )}

            <div className="lan-moves-panel">
              <div className="lan-moves-title">着法记录</div>
              {aiMoves.length === 0 ? (
                <div className="lan-moves-empty">
                  {aiStarted ? '对局已开始，请落子' : '选好设置后点击「开始对局」'}
                </div>
              ) : (
                <div className="lan-moves-grid">
                  {Array.from({ length: Math.ceil(aiMoves.length / 2) }, (_, i) => (
                    <div key={i} className="lan-move-pair">
                      <span className="lan-move-num">{i + 1}.</span>
                      <span className="lan-move-san">{aiMoves[i * 2]}</span>
                      <span className="lan-move-san">{aiMoves[i * 2 + 1] ?? ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </section>
    );
  }

  // ======================= RENDER: LAN IN-ROOM VIEW =======================
  if (roomSnapshot && selfInfo) {
    const isSpectator = selfInfo.role === 'spectator';
    const colorsRevealed = roomSnapshot.colorsRevealed !== false;
    const isPlayingPhase = roomSnapshot.gamePhase === 'playing';
    const isWaitingPhase = roomSnapshot.gamePhase === 'waiting';
    const hideColorsNow = isWaitingPhase && !colorsRevealed;
    const flipped = !hideColorsNow && selfInfo.role === 'player' && selfInfo.color === 'b';
    const topColor: PieceColor = flipped ? 'w' : 'b';
    const bottomColor: PieceColor = flipped ? 'b' : 'w';
    const turn = (roomSnapshot.fen.split(' ')[1] as PieceColor) || 'w';
    const lastLanMove = roomSnapshot.moves.length > 0 ? roomSnapshot.moves[roomSnapshot.moves.length - 1] : null;
    const seatedPlayers = roomSnapshot.members.filter((m) => m.role === 'player');
    const bothSeated = Boolean(roomSnapshot.whitePeerId && roomSnapshot.blackPeerId);
    const myReady =
      !isSpectator && selfInfo.color
        ? selfInfo.color === 'w'
          ? roomSnapshot.ready.white
          : roomSnapshot.ready.black
        : false;
    const canMove =
      !isSpectator &&
      !roomSnapshot.resultText &&
      isPlayingPhase &&
      selfInfo.color === turn;

    const spectatorsList = roomSnapshot.members.filter((m) => m.role === 'spectator');
    const visibleChat = filterVisibleChatMessages(roomSnapshot.chat, selfInfo.role, roomSnapshot.config);
    const isHost = selfInfo.peerId === roomSnapshot.hostPeerId;
    const isPreGame = isWaitingPhase && roomSnapshot.moves.length === 0 && !roomSnapshot.resultText;
    const canEditRoomConfig = isHost && isPreGame;
    const lanEndgameOutcome = lanEndgameOutcomeMemo;

    // Compute smooth live remaining clock values without mutating snapshot
    const elapsedSinceTick =
      isPlayingPhase &&
      !roomSnapshot.resultText &&
      !roomSnapshot.clock.unlimited &&
      roomSnapshot.clock.lastTickAt !== null &&
      roomSnapshot.clock.activeColor !== null
        ? Math.max(0, clockNow - roomSnapshot.clock.lastTickAt)
        : 0;

    const liveWhiteMs =
      roomSnapshot.clock.activeColor === 'w'
        ? Math.max(0, roomSnapshot.clock.whiteMs - elapsedSinceTick)
        : roomSnapshot.clock.whiteMs;
    const liveBlackMs =
      roomSnapshot.clock.activeColor === 'b'
        ? Math.max(0, roomSnapshot.clock.blackMs - elapsedSinceTick)
        : roomSnapshot.clock.blackMs;

    const whiteClockText = formatClockMs(liveWhiteMs, roomSnapshot.clock.unlimited);
    const blackClockText = formatClockMs(liveBlackMs, roomSnapshot.clock.unlimited);

    const incomingDrawOffer =
      !isSpectator &&
      !roomSnapshot.resultText &&
      roomSnapshot.drawOffer &&
      roomSnapshot.drawOffer.fromPeerId !== selfInfo.peerId
        ? roomSnapshot.drawOffer
        : null;
    const myDrawOfferPending =
      !isSpectator &&
      !roomSnapshot.resultText &&
      roomSnapshot.drawOffer?.fromPeerId === selfInfo.peerId;
    const incomingTakebackOffer =
      !isSpectator &&
      !roomSnapshot.resultText &&
      roomSnapshot.takebackOffer &&
      roomSnapshot.takebackOffer.fromPeerId !== selfInfo.peerId
        ? roomSnapshot.takebackOffer
        : null;
    const myTakebackOfferPending =
      !isSpectator &&
      !roomSnapshot.resultText &&
      roomSnapshot.takebackOffer?.fromPeerId === selfInfo.peerId;
    const incomingResetOffer =
      !isSpectator &&
      !roomSnapshot.resultText &&
      isPlayingPhase &&
      roomSnapshot.resetOffer &&
      roomSnapshot.resetOffer.fromPeerId !== selfInfo.peerId
        ? roomSnapshot.resetOffer
        : null;
    const myResetOfferPending =
      !isSpectator &&
      !roomSnapshot.resultText &&
      isPlayingPhase &&
      roomSnapshot.resetOffer?.fromPeerId === selfInfo.peerId;
    const incomingSwapOffer =
      !isSpectator &&
      !roomSnapshot.resultText &&
      isWaitingPhase &&
      colorsRevealed &&
      roomSnapshot.swapOffer &&
      roomSnapshot.swapOffer.fromPeerId !== selfInfo.peerId
        ? roomSnapshot.swapOffer
        : null;
    const mySwapOfferPending =
      !isSpectator &&
      !roomSnapshot.resultText &&
      isWaitingPhase &&
      colorsRevealed &&
      roomSnapshot.swapOffer?.fromPeerId === selfInfo.peerId;
    const needsResetConsent =
      isPlayingPhase && !roomSnapshot.resultText && roomSnapshot.moves.length > 0 && bothSeated;
    const currentRoomIcon: LanRoomIcon =
      roomSnapshot.config.icon ?? getDeterministicRoomIcon(roomSnapshot.roomId);

    const hiddenTopPlayer =
      isSpectator
        ? seatedPlayers[0]
        : seatedPlayers.find((p) => p.peerId !== selfInfo.peerId);
    const hiddenBottomPlayer =
      isSpectator
        ? seatedPlayers[1]
        : seatedPlayers.find((p) => p.peerId === selfInfo.peerId);

    const chatSection = (
      <div className="lan-chat-panel" data-testid="lan-chat-panel">
        <div className="lan-chat-header">
          <MessageSquare size={13} aria-hidden="true" />
          <span>房间聊天</span>
          {!roomSnapshot.config.allowChat && <span className="lan-chat-note">已关闭</span>}
          {roomSnapshot.config.allowChat && !isSpectator && !roomSnapshot.config.playersSeeSpectatorChat && (
            <span className="lan-chat-note">已隐藏观众发言</span>
          )}
        </div>

        {!roomSnapshot.config.allowChat ? (
          <div className="lan-chat-disabled">房主已关闭本房间聊天</div>
        ) : (
          <>
            <div ref={chatScrollRef} className="lan-chat-messages">
              {visibleChat.length === 0 ? (
                <div className="lan-chat-empty">暂无消息，打个招呼吧</div>
              ) : (
                visibleChat.map((m) => {
                  const isSpec = m.senderRole === 'spectator';
                  const roleLabel = isSpec ? '观众' : m.senderColor === 'w' ? '白方' : '黑方';
                  const roleClass = isSpec ? 'is-spec' : m.senderColor === 'w' ? 'is-white' : 'is-black';
                  return (
                    <div key={m.id} className="lan-chat-msg">
                      <span className="lan-chat-sender">{m.senderName}</span>
                      <span className={`lan-chat-role-pill ${roleClass}`}>{roleLabel}</span>
                      <span className="lan-chat-text">{m.text}</span>
                    </div>
                  );
                })
              )}
            </div>
            <form className="lan-chat-form" onSubmit={handleSendChatSubmit}>
              <input
                type="text"
                maxLength={200}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="发送消息…"
                className="lan-input lan-chat-input"
              />
              <button
                type="submit"
                className="lan-btn lan-chat-send"
                aria-label="发送聊天消息"
                disabled={!chatInput.trim()}
              >
                <Send size={13} />
              </button>
            </form>
          </>
        )}
      </div>
    );

    const participantsBox = (
      <div className="lan-meta-list">
        <div className="lan-meta-item">
          <span>时间控制</span>
          <strong className="tabular-nums">
            {formatTimeControlLabel(roomSnapshot.config.timeControl, roomSnapshot.config)}
          </strong>
        </div>
        <div className="lan-meta-item">
          <span>房间名称</span>
          <strong>
            {normalizeRoomName(
              roomSnapshot.config.roomName,
              roomSnapshot.members.find((m) => m.peerId === roomSnapshot.hostPeerId)?.name || '房主'
            )}
          </strong>
        </div>
        <div className="lan-meta-item">
          <span>执棋分配</span>
          <strong>{formatColorModeLabel(roomSnapshot.config.colorMode)}</strong>
        </div>
        {hideColorsNow ? (
          <>
            <div className="lan-meta-item">
              <span>席位 1</span>
              <strong>{seatedPlayers[0]?.name ?? '等待加入'}</strong>
            </div>
            <div className="lan-meta-item">
              <span>席位 2</span>
              <strong>{seatedPlayers[1]?.name ?? '等待加入'}</strong>
            </div>
          </>
        ) : (
          <>
            <div className="lan-meta-item">
              <span>白棋玩家</span>
              <strong>{roomSnapshot.whiteName}</strong>
            </div>
            <div className="lan-meta-item">
              <span>黑棋玩家</span>
              <strong>{roomSnapshot.blackName}</strong>
            </div>
          </>
        )}
        <button
          type="button"
          className="lan-spectator-toggle"
          aria-expanded={spectatorsExpanded}
          onClick={() => setSpectatorsExpanded((v) => !v)}
        >
          <span>
            <Eye size={13} aria-hidden="true" />
            <span>观众 ({spectatorsList.length})</span>
          </span>
          {spectatorsExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
        {spectatorsExpanded && (
          <div className="lan-spectator-names" data-testid="lan-spectator-list">
            {spectatorsList.length === 0 ? (
              <span className="lan-moves-empty">暂无观众</span>
            ) : (
              spectatorsList.map((sp) => (
                <span key={sp.peerId} className="lan-spectator-chip">
                  {sp.name}
                </span>
              ))
            )}
          </div>
        )}
        {isPreGame && (
          <div className="lan-meta-settings-row">
            <span className="lan-meta-readonly-hint">
              {canEditRoomConfig
                ? '开局前可调整设置'
                : !roomSnapshot.config.allowChat
                  ? '聊天已关闭'
                  : !roomSnapshot.config.playersSeeSpectatorChat
                    ? '仅房主可改 · 已隐藏观众发言'
                    : '仅房主可修改开局前设置'}
            </span>
            {canEditRoomConfig && (
              <button
                type="button"
                className="lan-btn lan-btn-sm"
                data-testid="lan-room-settings-btn"
                onClick={openEditRoomSettings}
              >
                <Settings2 size={12} aria-hidden="true" />
                <span>房间设置</span>
              </button>
            )}
          </div>
        )}
      </div>
    );

    const spectatorParsedMoves = isSpectator ? buildParsedMovesFromLan(roomSnapshot.moves) : [];

    return (
      <section className="play-workspace" aria-label="局域网 PK 房间" data-testid="page-play">
        {modeTabs}

        <div className={`play-board-layout ${isSpectator ? 'is-spectator-review' : ''}`}>
          <div className="play-board-col">
            <div className={isSpectator ? 'play-bar-inset' : ''}>
              <PlayerBar
                name={
                  hideColorsNow
                    ? hiddenTopPlayer?.name ?? '等待加入'
                    : topColor === 'w'
                      ? roomSnapshot.whiteName
                      : roomSnapshot.blackName
                }
                elo={hideColorsNow ? '' : topColor === 'w' ? '白棋' : '黑棋'}
                color={topColor}
                unknownColor={hideColorsNow}
                capturedPieces={topColor === 'w' ? lanMaterial.whiteCaptured : lanMaterial.blackCaptured}
                materialAdvantage={topColor === 'w' ? lanMaterial.whiteAdvantage : -lanMaterial.whiteAdvantage}
                isTurn={isPlayingPhase && turn === topColor && !roomSnapshot.resultText}
                clockText={topColor === 'w' ? whiteClockText : blackClockText}
                clockLow={!roomSnapshot.clock.unlimited && (topColor === 'w' ? liveWhiteMs : liveBlackMs) < 15_000}
              />
            </div>

            <div className="play-board-row">
              {isSpectator && <EvalBar evalObj={spectatorEval} flipped={flipped} />}
              <div className="play-board-frame">
                <ChessBoard
                  fen={roomSnapshot.fen}
                  boardKey={`lan-${roomSnapshot.gameId}`}
                  flipped={flipped}
                  boardTheme={boardTheme}
                  moveInputMode={moveInputMode}
                  enablePremove={enablePremove}
                  premoveColor={selfInfo.role === 'player' ? selfInfo.color ?? null : null}
                  isGameActive={isPlayingPhase && !roomSnapshot.resultText}
                  premoveResetKey={lanUndoSeq}
                  interactive={canMove}
                  lastMove={lanLastMoveObj}
                  engineArrows={spectatorArrows}
                  showBestMoveArrow={spectatorArrows.length > 0}
                  classification={
                    isSpectator && roomSnapshot.moves.length > 0
                      ? spectatorReviewByPly[roomSnapshot.moves.length]?.classification ?? null
                      : null
                  }
                  classificationKey={roomSnapshot.moves.length}
                  endgameOutcome={lanEndgameOutcome}
                  onMove={tryMove}
                />
                {showOpponentTheme && lanSweep && (
                  <OpponentThemeSweepOverlay
                    key={lanSweep.key}
                    fen={lanSweep.fen}
                    flipped={lanSweep.flipped}
                    opponentBoardTheme={lanSweep.boardTheme}
                    opponentPieceStyle={lanSweep.pieceStyle}
                    onComplete={() => setLanSweep(null)}
                  />
                )}
              </div>
            </div>

            <div className={isSpectator ? 'play-bar-inset' : ''}>
              <PlayerBar
                name={
                  hideColorsNow
                    ? hiddenBottomPlayer?.name ?? '等待加入'
                    : bottomColor === 'w'
                      ? roomSnapshot.whiteName
                      : roomSnapshot.blackName
                }
                elo={hideColorsNow ? '' : bottomColor === 'w' ? '白棋' : '黑棋'}
                color={bottomColor}
                unknownColor={hideColorsNow}
                capturedPieces={bottomColor === 'w' ? lanMaterial.whiteCaptured : lanMaterial.blackCaptured}
                materialAdvantage={bottomColor === 'w' ? lanMaterial.whiteAdvantage : -lanMaterial.whiteAdvantage}
                isTurn={isPlayingPhase && turn === bottomColor && !roomSnapshot.resultText}
                clockText={bottomColor === 'w' ? whiteClockText : blackClockText}
                clockLow={!roomSnapshot.clock.unlimited && (bottomColor === 'w' ? liveWhiteMs : liveBlackMs) < 15_000}
              />
            </div>
          </div>

          <aside
            className={`play-side-panel ${isSpectator ? 'is-spectator-panel' : ''}`}
            aria-label="房间信息"
          >
            <div className="play-panel-header">
              <div className="lan-room-code-head">
                <RoomPieceIcon
                  icon={currentRoomIcon}
                  variant="header"
                  testId="lan-room-header-icon"
                />
                <span className="lan-room-code-badge">{roomSnapshot.roomId}</span>
                <button
                  type="button"
                  className="lan-icon-mini"
                  aria-label="复制房间号"
                  onClick={() => handleCopyRoomCode(roomSnapshot.roomId)}
                >
                  {copiedRoomCode ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
              {roomSnapshot.resultText && lanEndgameOutcome ? (
                renderResultPill(
                  roomSnapshot.resultText,
                  lanEndgameOutcome,
                  isSpectator ? null : (selfInfo.color ?? null),
                  'lan-status-tag'
                )
              ) : (
                <span className="play-status-tag" data-testid="lan-status-tag">
                  {isSpectator
                    ? isWaitingPhase
                      ? '等待双方准备后开始'
                      : '观众模式'
                    : isWaitingPhase
                      ? bothSeated
                        ? '等待双方准备后开始'
                        : '等待对手加入'
                      : canMove
                        ? '轮到你落子'
                        : '等待对方落子'}
                </span>
              )}
            </div>

            {isWaitingPhase && (
              <div className="lan-ready-panel" data-testid="lan-ready-panel">
                {hideColorsNow ? (
                  <>
                    {[0, 1].map((slotIdx) => {
                      const player = seatedPlayers[slotIdx];
                      const isReady =
                        player?.color === 'w'
                          ? roomSnapshot.ready.white
                          : player?.color === 'b'
                            ? roomSnapshot.ready.black
                            : false;
                      return (
                        <div key={slotIdx} className="lan-ready-row">
                          <span className="lan-ready-player">
                            <span
                              className="player-color-swatch-random"
                              aria-label="随机阵营"
                              data-testid={`lan-ready-swatch-random-${slotIdx}`}
                            />
                            <span>{player ? player.name : '等待加入'}</span>
                          </span>
                          <span
                            className={`lan-ready-pill ${isReady ? 'is-ready' : 'is-pending'}`}
                            data-testid={`lan-ready-status-slot-${slotIdx}`}
                          >
                            {isReady ? '已准备' : '未准备'}
                          </span>
                        </div>
                      );
                    })}
                  </>
                ) : (
                  <>
                    <div className="lan-ready-row">
                      <span className="lan-ready-player">
                        <span className="lan-chat-role-pill is-white">白方</span>
                        <span>{roomSnapshot.whiteName}</span>
                      </span>
                      <span
                        className={`lan-ready-pill ${roomSnapshot.ready.white ? 'is-ready' : 'is-pending'}`}
                        data-testid="lan-ready-status-white"
                      >
                        {roomSnapshot.ready.white ? '已准备' : '未准备'}
                      </span>
                    </div>
                    <div className="lan-ready-row">
                      <span className="lan-ready-player">
                        <span className="lan-chat-role-pill is-black">黑方</span>
                        <span>{roomSnapshot.blackName}</span>
                      </span>
                      <span
                        className={`lan-ready-pill ${roomSnapshot.ready.black ? 'is-ready' : 'is-pending'}`}
                        data-testid="lan-ready-status-black"
                      >
                        {roomSnapshot.ready.black ? '已准备' : '未准备'}
                      </span>
                    </div>
                  </>
                )}
                {!isSpectator && selfInfo.color ? (
                  <div className="lan-ready-actions">
                    <button
                      type="button"
                      data-testid="lan-ready-btn"
                      className={`lan-btn lan-ready-btn ${myReady ? '' : 'lan-btn-primary'}`}
                      onClick={() => setReady(!myReady)}
                    >
                      {myReady ? '取消准备' : '准备'}
                    </button>
                    {bothSeated && colorsRevealed && (
                      <button
                        type="button"
                        data-testid="lan-swap-btn"
                        className="lan-btn"
                        disabled={mySwapOfferPending}
                        onClick={() => {
                          offerSwap();
                          onNotify('已向对手发送换边请求', 'info');
                        }}
                      >
                        <ArrowLeftRight size={13} aria-hidden="true" />
                        <span>{mySwapOfferPending ? '等待对方回应' : '请求换边'}</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="lan-ready-hint">等待双方准备后开始</div>
                )}
              </div>
            )}

            {/* Non-blocking swap sides offer banner */}
            {incomingSwapOffer && (
              <div className="lan-draw-banner" role="status" data-testid="lan-swap-banner">
                <span className="lan-draw-text">
                  <ArrowLeftRight size={14} aria-hidden="true" />
                  <span>对方请求互换黑白方，是否同意？</span>
                </span>
                <div className="lan-draw-actions">
                  <button
                    type="button"
                    data-testid="lan-swap-accept-btn"
                    className="lan-btn lan-btn-primary lan-btn-sm"
                    onClick={() => respondSwap(true)}
                  >
                    同意
                  </button>
                  <button
                    type="button"
                    data-testid="lan-swap-decline-btn"
                    className="lan-btn lan-btn-sm"
                    onClick={() => respondSwap(false)}
                  >
                    拒绝
                  </button>
                </div>
              </div>
            )}

            {/* Non-blocking reset offer banner */}
            {incomingResetOffer && (
              <div className="lan-draw-banner" role="status" data-testid="lan-reset-banner">
                <span className="lan-draw-text">
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>对方请求重新开始对局，是否同意？</span>
                </span>
                <div className="lan-draw-actions">
                  <button
                    type="button"
                    data-testid="lan-reset-accept-btn"
                    className="lan-btn lan-btn-primary lan-btn-sm"
                    onClick={() => respondReset(true)}
                  >
                    同意
                  </button>
                  <button
                    type="button"
                    data-testid="lan-reset-decline-btn"
                    className="lan-btn lan-btn-sm"
                    onClick={() => respondReset(false)}
                  >
                    拒绝
                  </button>
                </div>
              </div>
            )}

            {/* Non-blocking draw offer banner */}
            {incomingDrawOffer && (
              <div className="lan-draw-banner" role="status" data-testid="lan-draw-banner">
                <span className="lan-draw-text">
                  <Handshake size={14} aria-hidden="true" />
                  <span>{incomingDrawOffer.fromName} 请求和棋</span>
                </span>
                <div className="lan-draw-actions">
                  <button
                    type="button"
                    className="lan-btn lan-btn-primary lan-btn-sm"
                    onClick={() => respondDraw(true)}
                  >
                    接受
                  </button>
                  <button
                    type="button"
                    className="lan-btn lan-btn-sm"
                    onClick={() => respondDraw(false)}
                  >
                    拒绝
                  </button>
                </div>
              </div>
            )}

            {/* Non-blocking takeback offer banner */}
            {incomingTakebackOffer && (
              <div className="lan-draw-banner" role="status" data-testid="lan-takeback-banner">
                <span className="lan-draw-text">
                  <Undo2 size={14} aria-hidden="true" />
                  <span>对方请求悔上一步，是否同意？</span>
                </span>
                <div className="lan-draw-actions">
                  <button
                    type="button"
                    data-testid="lan-takeback-accept-btn"
                    className="lan-btn lan-btn-primary lan-btn-sm"
                    onClick={() => respondTakeback(true)}
                  >
                    同意
                  </button>
                  <button
                    type="button"
                    data-testid="lan-takeback-decline-btn"
                    className="lan-btn lan-btn-sm"
                    onClick={() => respondTakeback(false)}
                  >
                    拒绝
                  </button>
                </div>
              </div>
            )}

            {participantsBox}

            {isSpectator && (
              <div className="lan-spectator-eval" data-testid="spectator-eval-box">
                <div className="lan-spectator-eval-head">
                  <Eye size={14} aria-hidden="true" />
                  <span>实时引擎分析</span>
                  <span className="lan-spectator-score">
                    {formatEvalScore(spectatorEval)}
                  </span>
                </div>
                {spectatorEval?.pvSan && spectatorEval.pvSan.length > 0 && (
                  <div className="lan-spectator-pv">
                    推荐：{spectatorEval.pvSan.slice(0, 5).join(' ')}
                  </div>
                )}
              </div>
            )}

            <div className={`lan-room-actions-grid ${isSpectator ? 'is-single' : ''}`}>
              {!isSpectator && (
                <>
                  <button
                    type="button"
                    className="lan-btn"
                    data-testid="lan-takeback-btn"
                    disabled={
                      Boolean(roomSnapshot.resultText) ||
                      !isPlayingPhase ||
                      roomSnapshot.moves.length === 0 ||
                      roomSnapshot.lastMoveUndoUsed ||
                      myTakebackOfferPending
                    }
                    onClick={() => {
                      offerTakeback();
                      onNotify('已向对手发送悔棋请求', 'info');
                    }}
                  >
                    <Undo2 size={14} aria-hidden="true" />
                    <span>{myTakebackOfferPending ? '等待对方回应' : '悔棋'}</span>
                  </button>
                  <button
                    type="button"
                    className="lan-btn"
                    data-testid="lan-offer-draw-btn"
                    disabled={
                      Boolean(roomSnapshot.resultText) ||
                      !isPlayingPhase ||
                      roomSnapshot.moves.length === 0 ||
                      myDrawOfferPending
                    }
                    onClick={() => {
                      offerDraw();
                      onNotify('已向对手发送和棋请求', 'info');
                    }}
                  >
                    <Handshake size={14} aria-hidden="true" />
                    <span>{myDrawOfferPending ? '等待对方回应' : '请求和棋'}</span>
                  </button>
                  <button
                    type="button"
                    className="lan-btn"
                    disabled={Boolean(roomSnapshot.resultText) || !isPlayingPhase || roomSnapshot.moves.length === 0}
                    onClick={resign}
                  >
                    <Flag size={14} aria-hidden="true" />
                    <span>认输</span>
                  </button>
                  <button
                    type="button"
                    className="lan-btn"
                    data-testid="lan-restart-btn"
                    disabled={myResetOfferPending}
                    onClick={() => {
                      resetGame();
                      if (needsResetConsent) {
                        onNotify('已向对手发送重新开始请求', 'info');
                      }
                    }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>{myResetOfferPending ? '等待对方回应' : '重新开始'}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                className={`lan-btn ${!isSpectator ? 'lan-btn-span-2' : ''}`}
                data-testid="lan-leave-room-btn"
                onClick={leaveRoom}
              >
                <LogOut size={14} aria-hidden="true" />
                <span>离开房间</span>
              </button>
            </div>

            {roomSnapshot.resultText && (
              <button
                type="button"
                data-testid="lan-one-click-review"
                className="lan-btn lan-btn-review"
                onClick={handleOpenLanReview}
              >
                <History size={15} aria-hidden="true" />
                <span>一键复盘</span>
              </button>
            )}

            {isSpectator ? (
              <div className="lan-spectator-movelist">
                <MoveList
                  moves={spectatorParsedMoves}
                  currentPly={spectatorParsedMoves.length}
                  reviewByPly={spectatorReviewByPly}
                  variationMoves={[]}
                  onSelectPly={() => {}}
                  onExitVariation={() => {}}
                />
              </div>
            ) : (
              <div className="lan-moves-panel">
                <div className="lan-moves-title">着法记录</div>
                {roomSnapshot.moves.length === 0 ? (
                  <div className="lan-moves-empty">
                    {isWaitingPhase
                      ? bothSeated
                        ? '等待双方准备后开始'
                        : '等待另一位玩家加入房间…'
                      : '对局已开始，等待首着'}
                  </div>
                ) : (
                  <div className="lan-moves-grid">
                    {Array.from({ length: Math.ceil(roomSnapshot.moves.length / 2) }, (_, i) => (
                      <div key={i} className="lan-move-pair">
                        <span className="lan-move-num">{i + 1}.</span>
                        <span className="lan-move-san">{roomSnapshot.moves[i * 2].san}</span>
                        <span className="lan-move-san">{roomSnapshot.moves[i * 2 + 1]?.san ?? ''}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {chatSection}
          </aside>
        </div>

        {roomConfigModal}
      </section>
    );
  }

  // ======================= RENDER: LAN LOBBY VIEW =======================
  return (
    <section className="play-workspace" aria-label="局域网 PK 大厅" data-testid="page-play">
      {modeTabs}

      <div className="lan-lobby">
        <header className="lan-lobby-header">
          <div>
            <h1 className="lan-lobby-title">局域网 PK 大厅</h1>
            <p className="lan-lobby-subtitle" data-testid="lan-lobby-status">
              {LOBBY_STATE_LABELS[lobbyState]}
            </p>
          </div>
          <div className="lan-lobby-actions">
            <button
              type="button"
              className="lan-btn"
              data-testid="lan-refresh-btn"
              disabled={lobbyLoading || lobbyRefreshing}
              onClick={refreshLobby}
            >
              <RefreshCw
                size={14}
                aria-hidden="true"
                className={lobbyLoading || lobbyRefreshing ? 'lan-spinner' : undefined}
              />
              <span>{lobbyRefreshing ? '刷新中…' : '刷新'}</span>
            </button>
            <button
              type="button"
              className="lan-btn lan-btn-primary"
              data-testid="lan-create-room-btn"
              disabled={creatingRoom}
              onClick={requestCreateRoom}
            >
              {creatingRoom ? (
                <Loader2 size={14} className="lan-spinner" aria-hidden="true" />
              ) : (
                <Plus size={14} aria-hidden="true" />
              )}
              <span>{creatingRoom ? '正在创建房间…' : '创建房间'}</span>
            </button>
          </div>
        </header>

        {/* Balanced compact two-column lobby bar */}
        <div className="lan-toolbar-grid">
          <div className="lan-toolbar-card">
            <label htmlFor="lan-nickname-input" className="lan-field-label">
              我的昵称
            </label>
            <input
              id="lan-nickname-input"
              data-testid="lan-nickname-input"
              type="text"
              maxLength={18}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="输入昵称（自动保存）"
              className="lan-input"
            />
          </div>

          <form
            className="lan-toolbar-card"
            onSubmit={(e) => {
              e.preventDefault();
              requestJoinRoom(manualRoomCode, manualRole);
            }}
          >
            <label htmlFor="lan-manual-code" className="lan-field-label">
              房间号直连
            </label>
            <div className="lan-manual-row">
              <input
                id="lan-manual-code"
                data-testid="lan-manual-code-input"
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={manualRoomCode}
                onChange={(e) => setManualRoomCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4位数字"
                className="lan-input"
              />
              <div className="lan-role-seg" role="group" aria-label="直连身份">
                <button
                  type="button"
                  aria-pressed={manualRole === 'player'}
                  className={`lan-role-seg-btn ${manualRole === 'player' ? 'is-active' : ''}`}
                  onClick={() => setManualRole('player')}
                >
                  对战
                </button>
                <button
                  type="button"
                  aria-pressed={manualRole === 'spectator'}
                  className={`lan-role-seg-btn ${manualRole === 'spectator' ? 'is-active' : ''}`}
                  onClick={() => setManualRole('spectator')}
                >
                  观众
                </button>
              </div>
              <button
                type="submit"
                className="lan-btn"
                data-testid="lan-manual-join-btn"
                disabled={Boolean(joiningRoom)}
              >
                {joiningRoom && joiningRoom.roomId === manualRoomCode ? (
                  <>
                    <Loader2 size={13} className="lan-spinner" aria-hidden="true" />
                    <span>连接中…</span>
                  </>
                ) : (
                  '加入'
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Discovered room list */}
        <div className="lan-room-section">
          <div className="lan-room-section-head">
            <span>活跃房间</span>
            <span className="lan-room-count">{lobbyRooms.length}</span>
          </div>

          {(lobbyLoading && lobbyRooms.length === 0) || lobbyRefreshing ? (
            <div className="lan-empty-card lan-empty-loading" data-testid="lan-loading-rooms">
              <Loader2 size={16} className="lan-spinner" aria-hidden="true" />
              <p>{lobbyRefreshing ? '正在刷新房间列表…' : '正在加载房间列表…'}</p>
            </div>
          ) : lobbyRooms.length === 0 ? (
            <div className="lan-empty-card" data-testid="lan-empty-rooms">
              <p>当前大厅暂无活跃房间</p>
              <p className="lan-empty-hint">可点击右上角「创建房间」，或使用上方 4 位房间号直连</p>
            </div>
          ) : (
            <div className="lan-room-grid" data-testid="lan-room-list">
              {lobbyRooms.map((room) => {
                const isFull = room.playersCount >= 2;
                const isJoiningPlay =
                  joiningRoom?.roomId === room.roomId && joiningRoom.role === 'player';
                const isJoiningWatch =
                  joiningRoom?.roomId === room.roomId && joiningRoom.role === 'spectator';
                return (
                  <div
                    key={room.roomId}
                    data-testid={`lan-room-card-${room.roomId}`}
                    className="lan-room-card"
                  >
                    <div className="lan-room-card-top">
                      <span className="lan-room-code-badge">{room.roomId}</span>
                      <span className="lan-tc-tag">
                        <Clock size={11} aria-hidden="true" />
                        <span>{formatTimeControlLabel(room.config?.timeControl, room.config)}</span>
                      </span>
                      <span className={`lan-badge ${room.status === 'waiting' ? 'is-waiting' : 'is-playing'}`}>
                        {room.status === 'waiting' ? '等待中' : '对局中'}
                      </span>
                    </div>

                    <div className="lan-room-host-row">
                      <RoomPieceIcon
                        icon={room.config?.icon ?? getDeterministicRoomIcon(room.roomId)}
                        testId={`lan-room-icon-${room.roomId}`}
                      />
                      <div className="lan-room-title-stack">
                        <div className="lan-room-host" data-testid={`lan-room-name-${room.roomId}`}>
                          {normalizeRoomName(room.config?.roomName || room.roomName, room.hostName)}
                        </div>
                        <div className="lan-room-host-sub">房主：{room.hostName}</div>
                      </div>
                    </div>

                    <div className="lan-room-card-footer">
                      <div className="lan-room-stats">
                        <span>玩家 {room.playersCount}/2</span>
                        <span>观众 {room.spectatorsCount}</span>
                      </div>

                      <div className="lan-room-card-actions">
                        <button
                          type="button"
                          data-testid={`lan-room-play-${room.roomId}`}
                          disabled={isFull || Boolean(joiningRoom)}
                          className="lan-btn lan-btn-primary lan-btn-sm"
                          onClick={() => requestJoinRoom(room.roomId, 'player')}
                        >
                          {isJoiningPlay ? (
                            <Loader2 size={13} className="lan-spinner" aria-hidden="true" />
                          ) : (
                            <Swords size={13} aria-hidden="true" />
                          )}
                          <span>{isJoiningPlay ? '连接中…' : '对战'}</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`lan-room-watch-${room.roomId}`}
                          disabled={Boolean(joiningRoom)}
                          className="lan-btn lan-btn-sm"
                          onClick={() => requestJoinRoom(room.roomId, 'spectator')}
                        >
                          {isJoiningWatch ? (
                            <Loader2 size={13} className="lan-spinner" aria-hidden="true" />
                          ) : (
                            <Eye size={13} aria-hidden="true" />
                          )}
                          <span>{isJoiningWatch ? '连接中…' : '观战'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Shared Create / Edit Room Settings Modal */}
      {roomConfigModal}

      {/* Creating Room Loading Overlay */}
      {creatingRoomPresence.rendered && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="正在创建房间"
          data-testid="lan-creating-overlay"
          className={`lan-modal-backdrop ${
            creatingRoomPresence.isExiting ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'
          }`}
        >
          <div
            className={`lan-modal-card lan-joining-card ${
              creatingRoomPresence.isExiting ? 'animate-modal-out' : 'animate-modal-in'
            }`}
          >
            <Loader2 size={22} className="lan-spinner" aria-hidden="true" />
            <h2 className="lan-joining-title">正在创建房间…</h2>
            <p className="lan-joining-subtitle">正在分配房间号并建立联机通道</p>
            <button
              type="button"
              className="lan-btn lan-btn-sm"
              data-testid="lan-cancel-create-btn"
              onClick={cancelCreating}
            >
              取消创建
            </button>
          </div>
        </div>
      )}

      {/* Joining Room Loading Overlay */}
      {joiningRoomPresence.value && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={joiningRoomPresence.value.role === 'spectator' ? '正在进入观战席' : '正在进入房间'}
          data-testid="lan-joining-overlay"
          className={`lan-modal-backdrop ${
            joiningRoomPresence.isExiting ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'
          }`}
        >
          <div
            className={`lan-modal-card lan-joining-card ${
              joiningRoomPresence.isExiting ? 'animate-modal-out' : 'animate-modal-in'
            }`}
          >
            <Loader2 size={22} className="lan-spinner" aria-hidden="true" />
            <h2 className="lan-joining-title">
              {joiningRoomPresence.value.role === 'spectator' ? '正在进入观战席…' : '正在进入房间…'}
            </h2>
            <p className="lan-joining-subtitle tabular-nums">房间号 #{joiningRoomPresence.value.roomId}</p>
            <button
              type="button"
              className="lan-btn lan-btn-sm"
              data-testid="lan-cancel-join-btn"
              onClick={cancelJoining}
            >
              取消连接
            </button>
          </div>
        </div>
      )}

      {/* Required Nickname Modal when user has not set a nickname */}
      {nicknameModalPresence.value && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="设置昵称"
          data-testid="lan-nickname-modal"
          className={`lan-modal-backdrop ${
            nicknameModalPresence.isExiting ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'
          }`}
          onClick={(e) => {
            if (!nicknameModalPresence.isExiting && e.target === e.currentTarget) {
              setPendingNicknameAction(null);
            }
          }}
        >
          <div
            className={`lan-modal-card ${
              nicknameModalPresence.isExiting ? 'animate-modal-out' : 'animate-modal-in'
            }`}
          >
            <div className="lan-modal-header">
              <h2 className="lan-modal-title-sans">设置昵称</h2>
              <button
                type="button"
                className="lan-icon-mini"
                aria-label="关闭弹窗"
                onClick={() => setPendingNicknameAction(null)}
              >
                <X size={15} />
              </button>
            </div>
            <form className="lan-modal-body" onSubmit={handleConfirmNicknameModal}>
              <p className="lan-conflict-hint">
                进入房间前请先设置昵称，保存后无需重复填写。
              </p>
              <div className="lan-field">
                <label htmlFor="lan-required-nickname" className="lan-field-label">
                  我的昵称
                </label>
                <input
                  id="lan-required-nickname"
                  data-testid="lan-required-nickname-input"
                  type="text"
                  maxLength={18}
                  autoFocus
                  placeholder="输入昵称"
                  value={nicknameDraft}
                  onChange={(e) => setNicknameDraft(e.target.value)}
                  className="lan-input"
                />
              </div>
              <div className="lan-modal-actions-row">
                <button
                  type="button"
                  className="lan-btn"
                  onClick={() => setPendingNicknameAction(null)}
                >
                  取消
                </button>
                <button
                  type="submit"
                  data-testid="lan-required-nickname-confirm"
                  className="lan-btn lan-btn-primary"
                  disabled={!nicknameDraft.trim()}
                >
                  确认并继续
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Duplicate Nickname Conflict Modal (ONLY triggered on real conflict!) */}
      {duplicateModalPresence.value && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="昵称冲突"
          data-testid="lan-duplicate-modal"
          className={`lan-modal-backdrop ${
            duplicateModalPresence.isExiting ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'
          }`}
          onClick={(e) => {
            if (!duplicateModalPresence.isExiting && e.target === e.currentTarget) {
              clearDuplicateConflict();
            }
          }}
        >
          <div
            className={`lan-modal-card ${
              duplicateModalPresence.isExiting ? 'animate-modal-out' : 'animate-modal-in'
            }`}
          >
            <div className="lan-modal-header">
              <h2 className="lan-modal-title-sans">昵称已被占用</h2>
              <button
                type="button"
                className="lan-icon-mini"
                aria-label="关闭弹窗"
                onClick={clearDuplicateConflict}
              >
                <X size={15} />
              </button>
            </div>
            <form
              className="lan-modal-body"
              onSubmit={(e) => {
                e.preventDefault();
                const next = retryNickname.trim();
                if (!next || !duplicateConflict || duplicateModalPresence.isExiting) return;
                joinRoom(duplicateConflict.roomId, duplicateConflict.role, next);
              }}
            >
              <p className="lan-conflict-hint">{duplicateModalPresence.value.message}</p>
              <div className="lan-field">
                <label htmlFor="lan-retry-nickname" className="lan-field-label">
                  新昵称
                </label>
                <input
                  id="lan-retry-nickname"
                  data-testid="lan-retry-nickname-input"
                  type="text"
                  maxLength={18}
                  autoFocus
                  value={retryNickname}
                  onChange={(e) => setRetryNickname(e.target.value)}
                  className="lan-input"
                />
              </div>
              <div className="lan-modal-actions-row">
                <button type="button" className="lan-btn" onClick={clearDuplicateConflict}>
                  取消
                </button>
                <button
                  type="submit"
                  className="lan-btn lan-btn-primary"
                  disabled={!retryNickname.trim()}
                >
                  修改并重试
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
