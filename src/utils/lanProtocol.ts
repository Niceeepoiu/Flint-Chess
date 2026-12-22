import { Chess } from 'chess.js';
import type { BoardThemeId, EndgameReason, PieceColor, PieceStyleId, PieceType } from '../types/chess';

export const LAN_LOBBY_PEER_ID = 'flint-chess-classroom-lobby';
export const LAN_ROOM_PEER_PREFIX = 'flint-chess-room-';
export const LAN_ROOM_TTL_MS = 20_000;
export const LAN_HEARTBEAT_MS = 5_000;

export type LanRoomStatus = 'waiting' | 'playing';
export type LanGamePhase = 'waiting' | 'playing' | 'ended';
export type LanParticipantRole = 'player' | 'spectator';

export interface LanReadyState {
  white: boolean;
  black: boolean;
}

export type TimeControlCategory = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'custom';
export type TimeControlId =
  | '1+0'
  | '2+1'
  | '3+0'
  | '3+2'
  | '5+0'
  | '10+0'
  | '15+10'
  | '30+0'
  | 'unlimited'
  | 'custom';

export interface CustomTimeControl {
  customMinutes?: number;
  customIncrementSec?: number;
}

export const CUSTOM_MINUTES_MIN = 1;
export const CUSTOM_MINUTES_MAX = 180;
export const CUSTOM_INCREMENT_MIN = 0;
export const CUSTOM_INCREMENT_MAX = 120;
export const DEFAULT_CUSTOM_MINUTES = 10;
export const DEFAULT_CUSTOM_INCREMENT_SEC = 0;

export function clampCustomTime(custom?: CustomTimeControl): {
  minutes: number;
  incrementSec: number;
} {
  const rawMin = Number(custom?.customMinutes);
  const rawInc = Number(custom?.customIncrementSec);
  const minutes = Number.isFinite(rawMin)
    ? Math.min(CUSTOM_MINUTES_MAX, Math.max(CUSTOM_MINUTES_MIN, Math.round(rawMin)))
    : DEFAULT_CUSTOM_MINUTES;
  const incrementSec = Number.isFinite(rawInc)
    ? Math.min(CUSTOM_INCREMENT_MAX, Math.max(CUSTOM_INCREMENT_MIN, Math.round(rawInc)))
    : DEFAULT_CUSTOM_INCREMENT_SEC;
  return { minutes, incrementSec };
}

export interface TimeControlOption {
  id: TimeControlId;
  category: TimeControlCategory;
  categoryLabel: string;
  label: string;
  initialSec: number;
  incrementSec: number;
  unlimited: boolean;
}

export const TIME_CONTROL_CATEGORIES: Array<{
  id: TimeControlCategory;
  label: string;
  items: TimeControlId[];
}> = [
  { id: 'bullet', label: '子弹棋', items: ['1+0', '2+1'] },
  { id: 'blitz', label: '超快棋', items: ['3+0', '3+2', '5+0'] },
  { id: 'rapid', label: '快棋', items: ['10+0', '15+10'] },
  { id: 'classical', label: '慢棋 / 不限时', items: ['30+0', 'unlimited', 'custom'] },
];

export const TIME_CONTROLS: Record<TimeControlId, TimeControlOption> = {
  '1+0': { id: '1+0', category: 'bullet', categoryLabel: '子弹棋', label: '1+0', initialSec: 60, incrementSec: 0, unlimited: false },
  '2+1': { id: '2+1', category: 'bullet', categoryLabel: '子弹棋', label: '2+1', initialSec: 120, incrementSec: 1, unlimited: false },
  '3+0': { id: '3+0', category: 'blitz', categoryLabel: '超快棋', label: '3+0', initialSec: 180, incrementSec: 0, unlimited: false },
  '3+2': { id: '3+2', category: 'blitz', categoryLabel: '超快棋', label: '3+2', initialSec: 180, incrementSec: 2, unlimited: false },
  '5+0': { id: '5+0', category: 'blitz', categoryLabel: '超快棋', label: '5+0', initialSec: 300, incrementSec: 0, unlimited: false },
  '10+0': { id: '10+0', category: 'rapid', categoryLabel: '快棋', label: '10+0', initialSec: 600, incrementSec: 0, unlimited: false },
  '15+10': { id: '15+10', category: 'rapid', categoryLabel: '快棋', label: '15+10', initialSec: 900, incrementSec: 10, unlimited: false },
  '30+0': { id: '30+0', category: 'classical', categoryLabel: '慢棋', label: '30+0', initialSec: 1800, incrementSec: 0, unlimited: false },
  unlimited: { id: 'unlimited', category: 'classical', categoryLabel: '不限时', label: '不限时', initialSec: 0, incrementSec: 0, unlimited: true },
  custom: { id: 'custom', category: 'custom', categoryLabel: '自定义', label: '自定义', initialSec: DEFAULT_CUSTOM_MINUTES * 60, incrementSec: DEFAULT_CUSTOM_INCREMENT_SEC, unlimited: false },
};

export function getTimeControlOption(
  id?: string,
  custom?: CustomTimeControl
): TimeControlOption {
  if (id === 'custom') {
    const { minutes, incrementSec } = clampCustomTime(custom);
    return {
      id: 'custom',
      category: 'custom',
      categoryLabel: '自定义',
      label: `${minutes}+${incrementSec}`,
      initialSec: minutes * 60,
      incrementSec,
      unlimited: false,
    };
  }
  if (id && id in TIME_CONTROLS) {
    return TIME_CONTROLS[id as TimeControlId];
  }
  return TIME_CONTROLS['3+2'];
}

export function formatTimeControlLabel(
  id?: string,
  custom?: CustomTimeControl
): string {
  const opt = getTimeControlOption(id, custom);
  if (opt.unlimited) return '不限时';
  return `${opt.categoryLabel} ${opt.label}`;
}

export function formatClockMs(ms: number, unlimited = false): string {
  if (unlimited) return '∞';
  const clamped = Math.max(0, Math.floor(ms));
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (clamped < 10_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}:${String(remMins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export interface LanRoomIcon {
  piece: PieceType;
  color: PieceColor;
  style: PieceStyleId;
}

export const ROOM_ICON_PIECES: PieceType[] = ['k', 'q', 'r', 'b', 'n', 'p'];
export const ROOM_ICON_STYLES: PieceStyleId[] = ['cburnett', 'merida', 'alpha'];

export function getDeterministicRoomIcon(roomId: string): LanRoomIcon {
  const seed = String(roomId || '0000').trim() || '0000';
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const h = hash >>> 0;
  const piece = ROOM_ICON_PIECES[h % ROOM_ICON_PIECES.length];
  const color: PieceColor = ((h >>> 4) & 1) === 0 ? 'w' : 'b';
  const style = ROOM_ICON_STYLES[(h >>> 7) % ROOM_ICON_STYLES.length];
  return { piece, color, style };
}

export type LanColorMode = 'random' | 'white' | 'black';

export const ROOM_NAME_MAX_LENGTH = 24;

export function normalizeRoomName(raw?: string, fallbackHostName = '房主'): string {
  const cleaned = String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, ROOM_NAME_MAX_LENGTH);
  if (cleaned) return cleaned;
  const host = String(fallbackHostName ?? '').trim() || '房主';
  return `${host} 的对局`.slice(0, ROOM_NAME_MAX_LENGTH);
}

export interface LanRoomConfig extends CustomTimeControl {
  roomName?: string;
  timeControl: TimeControlId;
  allowChat: boolean;
  playersSeeSpectatorChat: boolean;
  colorMode?: LanColorMode;
  icon?: LanRoomIcon;
}

export const DEFAULT_LAN_ROOM_CONFIG: LanRoomConfig = {
  timeControl: '3+2',
  customMinutes: DEFAULT_CUSTOM_MINUTES,
  customIncrementSec: DEFAULT_CUSTOM_INCREMENT_SEC,
  allowChat: true,
  playersSeeSpectatorChat: true,
  colorMode: 'random',
};

export function resolveInitialHostColor(
  mode: LanColorMode = 'random',
  rng: () => number = Math.random
): PieceColor {
  if (mode === 'white') return 'w';
  if (mode === 'black') return 'b';
  return rng() < 0.5 ? 'w' : 'b';
}

export function formatColorModeLabel(mode?: LanColorMode): string {
  if (mode === 'white') return '房主执白';
  if (mode === 'black') return '房主执黑';
  return '随机分配';
}

export function createInitialClock(
  source: TimeControlId | Pick<LanRoomConfig, 'timeControl' | 'customMinutes' | 'customIncrementSec'>
): LanClockState {
  const opt =
    typeof source === 'string'
      ? getTimeControlOption(source)
      : getTimeControlOption(source.timeControl, source);
  const initialMs = opt.unlimited ? 0 : opt.initialSec * 1000;
  return {
    whiteMs: initialMs,
    blackMs: initialMs,
    activeColor: null,
    lastTickAt: null,
    unlimited: opt.unlimited,
  };
}

export interface LanClockState {
  whiteMs: number;
  blackMs: number;
  activeColor: PieceColor | null;
  lastTickAt: number | null;
  unlimited: boolean;
}

export interface LanRoomInfo {
  roomId: string;
  roomName?: string;
  hostName: string;
  playersCount: number;
  spectatorsCount: number;
  status: LanRoomStatus;
  config: LanRoomConfig;
  updatedAt: number;
}

export interface LanMember {
  peerId: string;
  name: string;
  role: LanParticipantRole;
  color?: PieceColor;
  boardTheme?: BoardThemeId;
  pieceStyle?: PieceStyleId;
}

export interface LanMoveRecord {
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
  isGameOver: boolean;
}

export interface LanChatMessage {
  id: string;
  senderPeerId: string;
  senderName: string;
  senderRole: LanParticipantRole;
  senderColor?: PieceColor;
  text: string;
  createdAt: number;
}

export interface LanDrawOffer {
  fromPeerId: string;
  fromColor: PieceColor;
  fromName: string;
}

export interface LanTakebackOffer {
  fromPeerId: string;
  fromColor: PieceColor;
  fromName: string;
}

export interface LanResetOffer {
  fromPeerId: string;
  fromColor: PieceColor;
  fromName: string;
}

export interface LanSwapOffer {
  fromPeerId: string;
  fromColor?: PieceColor;
  fromName: string;
}

export interface LanRoomSnapshot {
  roomId: string;
  gameId: string;
  hostPeerId: string;
  fen: string;
  status: LanRoomStatus;
  gamePhase: LanGamePhase;
  ready: LanReadyState;
  colorsRevealed?: boolean;
  config: LanRoomConfig;
  whiteName: string;
  blackName: string;
  whitePeerId: string | null;
  blackPeerId: string | null;
  whiteBoardTheme?: BoardThemeId;
  blackBoardTheme?: BoardThemeId;
  whitePieceStyle?: PieceStyleId;
  blackPieceStyle?: PieceStyleId;
  spectatorsCount: number;
  members: LanMember[];
  moves: LanMoveRecord[];
  chat: LanChatMessage[];
  drawOffer: LanDrawOffer | null;
  takebackOffer: LanTakebackOffer | null;
  resetOffer: LanResetOffer | null;
  swapOffer: LanSwapOffer | null;
  lastMoveUndoUsed: boolean;
  clock: LanClockState;
  resultText: string | null;
  resultCode: '1-0' | '0-1' | '1/2-1/2' | '*';
  resultReason?: EndgameReason | null;
  startedAt: string;
}

export type LanRoomErrorCode = 'duplicate-nickname' | 'room-full' | 'invalid' | 'other';

export type LobbyWireMessage =
  | { type: 'lobby:request' }
  | { type: 'lobby:list'; rooms: LanRoomInfo[] }
  | { type: 'lobby:upsert'; room: LanRoomInfo }
  | { type: 'lobby:remove'; roomId: string };

export type RoomWireMessage =
  | {
      type: 'room:join';
      peerId: string;
      name: string;
      role: LanParticipantRole;
      boardTheme?: BoardThemeId;
      pieceStyle?: PieceStyleId;
    }
  | {
      type: 'room:joined';
      selfPeerId: string;
      selfName: string;
      selfRole: LanParticipantRole;
      selfColor?: PieceColor;
      snapshot: LanRoomSnapshot;
    }
  | { type: 'room:error'; message: string; code?: LanRoomErrorCode }
  | { type: 'room:state'; snapshot: LanRoomSnapshot }
  | { type: 'room:move'; move: LanMoveRecord; snapshot: LanRoomSnapshot }
  | { type: 'room:try-move'; peerId: string; from: string; to: string; promotion?: PieceType }
  | { type: 'room:resign'; peerId: string }
  | { type: 'room:reset'; peerId: string }
  | { type: 'room:chat'; peerId: string; text: string }
  | { type: 'room:chat-msg'; message: LanChatMessage }
  | { type: 'room:draw-offer'; peerId: string }
  | { type: 'room:draw-response'; peerId: string; accepted: boolean }
  | { type: 'room:takeback-offer'; peerId: string }
  | { type: 'room:takeback-response'; peerId: string; accepted: boolean }
  | { type: 'room:reset-response'; peerId: string; accepted: boolean }
  | { type: 'room:swap-offer'; peerId: string }
  | { type: 'room:swap-response'; peerId: string; accepted: boolean }
  | { type: 'room:notice'; text: string; level?: 'info' | 'error' | 'success' }
  | { type: 'room:ready'; peerId: string; ready: boolean }
  | { type: 'room:theme'; peerId: string; boardTheme?: BoardThemeId; pieceStyle?: PieceStyleId }
  | { type: 'room:update-config'; peerId: string; config: LanRoomConfig }
  | { type: 'room:leave'; peerId: string }
  | { type: 'room:host-leaving' };

export function resolveAbandonmentResult(leaverColor: PieceColor): {
  resultCode: '1-0' | '0-1';
  resultReason: EndgameReason;
  resultText: string;
} {
  if (leaverColor === 'w') {
    return {
      resultCode: '0-1',
      resultReason: 'abandonment',
      resultText: '白方离开/断网，黑方获胜',
    };
  }
  return {
    resultCode: '1-0',
    resultReason: 'abandonment',
    resultText: '黑方离开/断网，白方获胜',
  };
}

/**
 * Transitions an in-progress room snapshot into an ended abandonment state
 * when the specified seated player leaves, closes their tab, or disconnects.
 */
export function applyAbandonmentToSnapshot(
  snapshot: LanRoomSnapshot,
  leaverColor: PieceColor
): LanRoomSnapshot {
  if (snapshot.gamePhase !== 'playing' || snapshot.resultText) {
    return snapshot;
  }
  const outcome = resolveAbandonmentResult(leaverColor);
  return {
    ...snapshot,
    status: 'waiting',
    gamePhase: 'ended',
    resultCode: outcome.resultCode,
    resultReason: outcome.resultReason,
    resultText: outcome.resultText,
    drawOffer: null,
    takebackOffer: null,
    resetOffer: null,
    swapOffer: null,
    clock: {
      ...snapshot.clock,
      activeColor: null,
      lastTickAt: null,
    },
  };
}

export function getRoomPeerId(roomId: string): string {
  return `${LAN_ROOM_PEER_PREFIX}${roomId.trim()}`;
}

export function isValidRoomCode(input: string): boolean {
  return /^\d{4}$/.test(input.trim());
}

export function generateRoomCode(existingIds: Iterable<string> = []): string {
  const taken = new Set(existingIds);
  for (let i = 0; i < 40; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!taken.has(code)) return code;
  }
  return String(Math.floor(1000 + (Date.now() % 9000)));
}

export function normalizeNickname(raw: string, fallback = '棋手'): string {
  return raw.trim().slice(0, 18) || fallback;
}

/**
 * Checks whether a requested nickname already exists in the room (case-insensitive).
 * Never mutates or appends numeric suffixes.
 */
export function hasDuplicateNickname(requested: string, existingNames: string[]): boolean {
  const target = requested.trim().toLowerCase();
  if (!target) return false;
  return existingNames.some((n) => n.trim().toLowerCase() === target);
}

/**
 * Filters chat messages strictly according to room settings and viewer role.
 */
export function filterVisibleChatMessages(
  messages: LanChatMessage[],
  viewerRole: LanParticipantRole,
  config: LanRoomConfig
): LanChatMessage[] {
  if (!config.allowChat) return [];
  if (viewerRole === 'player' && !config.playersSeeSpectatorChat) {
    return messages.filter((m) => m.senderRole !== 'spectator');
  }
  return messages;
}

export function pruneStaleRooms(
  rooms: LanRoomInfo[],
  nowMs: number = Date.now(),
  ttlMs: number = LAN_ROOM_TTL_MS
): LanRoomInfo[] {
  return rooms.filter((r) => isValidRoomCode(r.roomId) && nowMs - r.updatedAt <= ttlMs);
}

export function sortLobbyRooms(rooms: LanRoomInfo[]): LanRoomInfo[] {
  return [...rooms].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'waiting' ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
}

export function upsertLobbyRoom(
  rooms: LanRoomInfo[],
  incoming: LanRoomInfo,
  nowMs: number = Date.now()
): LanRoomInfo[] {
  const fresh = pruneStaleRooms(rooms, nowMs);
  const idx = fresh.findIndex((r) => r.roomId === incoming.roomId);
  if (idx >= 0) {
    const copy = [...fresh];
    copy[idx] = incoming;
    return sortLobbyRooms(copy);
  }
  return sortLobbyRooms([...fresh, incoming]);
}

export function formatTerminationHeader(
  reason?: EndgameReason | null,
  result?: '1-0' | '0-1' | '1/2-1/2' | '*'
): string | undefined {
  if (!reason || reason === 'other') return undefined;
  const winnerPrefix = result === '1-0' ? 'White won' : result === '0-1' ? 'Black won' : '';
  switch (reason) {
    case 'timeout':
      return winnerPrefix ? `${winnerPrefix} on time (timeout)` : 'Time forfeit';
    case 'abandonment':
      return winnerPrefix
        ? `${winnerPrefix} - game abandoned (disconnected)`
        : 'Game abandoned (disconnected)';
    case 'checkmate':
      return winnerPrefix ? `${winnerPrefix} by checkmate` : 'Checkmate';
    case 'resignation':
      return winnerPrefix ? `${winnerPrefix} by resignation` : 'Resignation';
    case 'stalemate':
      return 'Game drawn by stalemate';
    case 'draw':
      return 'Game drawn';
    default:
      return undefined;
  }
}

/**
 * Generates a valid PGN string for one-click Review import from move SAN list.
 */
export function buildPgnFromMoves(opts: {
  event: string;
  white: string;
  black: string;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  terminationReason?: EndgameReason | null;
  timeControl?: TimeControlId;
  customMinutes?: number;
  customIncrementSec?: number;
  date?: string;
  movesSan: string[];
}): string {
  const chess = new Chess();
  for (const san of opts.movesSan) {
    try {
      chess.move(san);
    } catch {
      break;
    }
  }
  const dateStr = opts.date || new Date().toISOString().slice(0, 10).replace(/-/g, '.');
  const tcOpt = getTimeControlOption(opts.timeControl, {
    customMinutes: opts.customMinutes,
    customIncrementSec: opts.customIncrementSec,
  });
  const tcHeader = tcOpt.unlimited ? '-' : `${tcOpt.initialSec}+${tcOpt.incrementSec}`;

  chess.header('Event', opts.event);
  chess.header('Site', 'Flint Chess');
  chess.header('Date', dateStr);
  chess.header('White', opts.white);
  chess.header('Black', opts.black);
  chess.header('Result', opts.result);
  chess.header('TimeControl', tcHeader);

  const termination = formatTerminationHeader(opts.terminationReason, opts.result);
  if (termination) {
    chess.header('Termination', termination);
  }

  return chess.pgn({ maxWidth: 80, newline: '\n' });
}
