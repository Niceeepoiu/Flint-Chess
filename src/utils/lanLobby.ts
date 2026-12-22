import Peer, { type DataConnection } from 'peerjs';
import { Chess } from 'chess.js';
import type { BoardThemeId, EndgameReason, PieceColor, PieceStyleId, PieceType } from '../types/chess';
import {
  DEFAULT_LAN_ROOM_CONFIG,
  LAN_HEARTBEAT_MS,
  LAN_LOBBY_PEER_ID,
  LAN_ROOM_TTL_MS,
  clampCustomTime,
  createInitialClock,
  generateRoomCode,
  getDeterministicRoomIcon,
  getRoomPeerId,
  getTimeControlOption,
  hasDuplicateNickname,
  normalizeNickname,
  normalizeRoomName,
  pruneStaleRooms,
  resolveAbandonmentResult,
  resolveInitialHostColor,
  sortLobbyRooms,
  upsertLobbyRoom,
  type LanChatMessage,
  type LanClockState,
  type LanDrawOffer,
  type LanGamePhase,
  type LanMember,
  type LanMoveRecord,
  type LanParticipantRole,
  type LanReadyState,
  type LanResetOffer,
  type LanRoomConfig,
  type LanRoomErrorCode,
  type LanRoomInfo,
  type LanRoomSnapshot,
  type LanSwapOffer,
  type LanTakebackOffer,
  type LobbyWireMessage,
  type RoomWireMessage,
} from './lanProtocol';

export type LobbyConnectionState = 'connecting' | 'coordinator' | 'connected' | 'offline';

export interface LobbyCallbacks {
  onRoomsChange: (rooms: LanRoomInfo[]) => void;
  onStateChange: (state: LobbyConnectionState) => void;
  onRoomsLoaded?: () => void;
}

/**
 * Pure frontend PeerJS lobby discovery manager using fixed peer ID `flint-chess-classroom-lobby`.
 * First active peer coordinates the lobby in-memory; subsequent peers connect as clients.
 */
export class FlintLanLobby {
  private coordinatorPeer: Peer | null = null;
  private clientPeer: Peer | null = null;
  private lobbyConn: DataConnection | null = null;
  private clients = new Set<DataConnection>();
  private rooms: LanRoomInfo[] = [];
  private state: LobbyConnectionState = 'connecting';
  private pruneTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  private callbacks: LobbyCallbacks;

  constructor(callbacks: LobbyCallbacks) {
    this.callbacks = callbacks;
  }

  public start(): void {
    this.destroyed = false;
    this.setState('connecting');
    this.tryBecomeCoordinator();
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    for (const c of this.clients) {
      try {
        c.close();
      } catch {
        // ignore close error
      }
    }
    this.clients.clear();
    this.cleanupPeers();
  }

  public getRooms(): LanRoomInfo[] {
    return this.rooms;
  }

  public refresh(): void {
    if (this.destroyed) return;
    if (this.state === 'coordinator') {
      this.rooms = sortLobbyRooms(pruneStaleRooms(this.rooms, Date.now(), LAN_ROOM_TTL_MS));
      this.callbacks.onRoomsChange(this.rooms);
      this.callbacks.onRoomsLoaded?.();
      this.broadcastList();
      return;
    }
    if (this.lobbyConn && this.lobbyConn.open) {
      this.sendLobby(this.lobbyConn, { type: 'lobby:request' });
      return;
    }
    if (this.state === 'offline') {
      this.tryBecomeCoordinator();
    }
  }

  public publishRoom(room: LanRoomInfo): void {
    if (this.destroyed) return;
    if (this.state === 'coordinator') {
      this.rooms = upsertLobbyRoom(this.rooms, room, Date.now());
      this.callbacks.onRoomsChange(this.rooms);
      this.broadcastList();
      return;
    }
    if (this.lobbyConn && this.lobbyConn.open) {
      this.sendLobby(this.lobbyConn, { type: 'lobby:upsert', room });
    }
  }

  public removeRoom(roomId: string): void {
    if (this.destroyed) return;
    if (this.state === 'coordinator') {
      this.rooms = this.rooms.filter((r) => r.roomId !== roomId);
      this.callbacks.onRoomsChange(this.rooms);
      this.broadcastList();
      return;
    }
    if (this.lobbyConn && this.lobbyConn.open) {
      this.sendLobby(this.lobbyConn, { type: 'lobby:remove', roomId });
    }
  }

  private setState(next: LobbyConnectionState): void {
    this.state = next;
    if (!this.destroyed) {
      this.callbacks.onStateChange(next);
    }
  }

  private sendLobby(conn: DataConnection, msg: LobbyWireMessage): void {
    try {
      if (conn.open) conn.send(msg);
    } catch {
      // ignore send errors
    }
  }

  private broadcastList(): void {
    const payload: LobbyWireMessage = { type: 'lobby:list', rooms: this.rooms };
    for (const c of Array.from(this.clients)) {
      if (!c.open) {
        this.clients.delete(c);
        continue;
      }
      this.sendLobby(c, payload);
    }
  }

  private tryBecomeCoordinator(): void {
    if (this.destroyed) return;
    this.cleanupPeers();

    let peer: Peer;
    try {
      peer = new Peer(LAN_LOBBY_PEER_ID, { debug: 0 });
    } catch {
      this.scheduleRetry();
      this.setState('offline');
      return;
    }
    this.coordinatorPeer = peer;

    peer.on('open', () => {
      if (this.destroyed) return;
      this.setState('coordinator');
      this.callbacks.onRoomsChange(this.rooms);
      this.callbacks.onRoomsLoaded?.();
      if (this.pruneTimer) clearInterval(this.pruneTimer);
      this.pruneTimer = setInterval(() => {
        const next = sortLobbyRooms(pruneStaleRooms(this.rooms, Date.now(), LAN_ROOM_TTL_MS));
        if (next.length !== this.rooms.length) {
          this.rooms = next;
          this.callbacks.onRoomsChange(this.rooms);
          this.broadcastList();
        }
      }, LAN_HEARTBEAT_MS);
    });

    peer.on('connection', (conn) => {
      this.clients.add(conn);
      conn.on('open', () => {
        this.sendLobby(conn, { type: 'lobby:list', rooms: this.rooms });
      });
      conn.on('data', (raw) => {
        this.handleCoordinatorMessage(conn, raw as LobbyWireMessage);
      });
      conn.on('close', () => {
        this.clients.delete(conn);
      });
      conn.on('error', () => {
        this.clients.delete(conn);
      });
    });

    peer.on('error', (err) => {
      if (this.destroyed) return;
      if (err.type === 'unavailable-id') {
        try {
          peer.destroy();
        } catch {
          // ignore
        }
        this.coordinatorPeer = null;
        this.connectAsClient();
        return;
      }
      this.setState('offline');
      this.callbacks.onRoomsLoaded?.();
      this.scheduleRetry();
    });
  }

  private handleCoordinatorMessage(conn: DataConnection, msg: LobbyWireMessage): void {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'lobby:request') {
      this.rooms = sortLobbyRooms(pruneStaleRooms(this.rooms, Date.now(), LAN_ROOM_TTL_MS));
      this.sendLobby(conn, { type: 'lobby:list', rooms: this.rooms });
    } else if (msg.type === 'lobby:upsert' && msg.room) {
      this.rooms = upsertLobbyRoom(this.rooms, { ...msg.room, updatedAt: Date.now() }, Date.now());
      this.callbacks.onRoomsChange(this.rooms);
      this.broadcastList();
    } else if (msg.type === 'lobby:remove' && msg.roomId) {
      this.rooms = this.rooms.filter((r) => r.roomId !== msg.roomId);
      this.callbacks.onRoomsChange(this.rooms);
      this.broadcastList();
    }
  }

  private connectAsClient(): void {
    if (this.destroyed) return;
    let peer: Peer;
    try {
      peer = new Peer({ debug: 0 });
    } catch {
      this.setState('offline');
      this.scheduleRetry();
      return;
    }
    this.clientPeer = peer;

    peer.on('open', () => {
      if (this.destroyed) return;
      const conn = peer.connect(LAN_LOBBY_PEER_ID, { reliable: true });
      this.lobbyConn = conn;

      conn.on('open', () => {
        if (this.destroyed) return;
        this.setState('connected');
        this.sendLobby(conn, { type: 'lobby:request' });
      });

      conn.on('data', (raw) => {
        const msg = raw as LobbyWireMessage;
        if (msg && msg.type === 'lobby:list' && Array.isArray(msg.rooms)) {
          this.rooms = sortLobbyRooms(pruneStaleRooms(msg.rooms, Date.now(), LAN_ROOM_TTL_MS));
          this.callbacks.onRoomsChange(this.rooms);
          this.callbacks.onRoomsLoaded?.();
        }
      });

      conn.on('close', () => {
        if (this.destroyed) return;
        this.lobbyConn = null;
        this.setState('connecting');
        this.scheduleRetry(1500);
      });

      conn.on('error', () => {
        if (this.destroyed) return;
        this.setState('offline');
        this.callbacks.onRoomsLoaded?.();
        this.scheduleRetry(3500);
      });
    });

    peer.on('error', () => {
      if (this.destroyed) return;
      this.setState('offline');
      this.callbacks.onRoomsLoaded?.();
      this.scheduleRetry(4000);
    });
  }

  private cleanupPeers(): void {
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    if (this.lobbyConn) {
      try {
        this.lobbyConn.close();
      } catch {
        // ignore
      }
      this.lobbyConn = null;
    }
    if (this.coordinatorPeer) {
      try {
        this.coordinatorPeer.destroy();
      } catch {
        // ignore
      }
      this.coordinatorPeer = null;
    }
    if (this.clientPeer) {
      try {
        this.clientPeer.destroy();
      } catch {
        // ignore
      }
      this.clientPeer = null;
    }
  }

  private scheduleRetry(delayMs = 3000): void {
    if (this.destroyed || this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.destroyed) {
        this.tryBecomeCoordinator();
      }
    }, delayMs);
  }
}

export interface RoomSessionCallbacks {
  onSnapshot: (snapshot: LanRoomSnapshot, isNewMove: boolean, lastMove?: LanMoveRecord) => void;
  onChatMessage: (message: LanChatMessage) => void;
  onSelfInfo: (info: { peerId: string; name: string; role: LanParticipantRole; color?: PieceColor }) => void;
  onError: (message: string, code?: LanRoomErrorCode) => void;
  onNotice?: (text: string, level?: 'info' | 'error' | 'success') => void;
  onHostDisconnected?: () => void;
  onRoomClosed: () => void;
}

const ICE_DISCONNECT_GRACE_MS = 1200;

/**
 * Watches the underlying WebRTC RTCPeerConnection state so tab closes, browser exits,
 * or dropped networks trigger disconnection immediately without waiting for PeerJS close timeouts.
 */
function attachPeerDisconnectWatch(
  conn: DataConnection,
  onDisconnect: () => void,
  graceMs: number = ICE_DISCONNECT_GRACE_MS
): () => void {
  const pc = (conn as DataConnection & { peerConnection?: RTCPeerConnection }).peerConnection;
  if (!pc || typeof pc.addEventListener !== 'function') {
    return () => {};
  }

  let fired = false;
  let graceTimer: ReturnType<typeof setTimeout> | null = null;

  const clearGrace = () => {
    if (graceTimer) {
      clearTimeout(graceTimer);
      graceTimer = null;
    }
  };

  const trigger = () => {
    if (fired) return;
    fired = true;
    clearGrace();
    onDisconnect();
  };

  const evaluateState = (state: string | undefined) => {
    if (!state || fired) return;
    if (state === 'failed' || state === 'closed') {
      trigger();
    } else if (state === 'disconnected') {
      if (!graceTimer) {
        graceTimer = setTimeout(() => {
          graceTimer = null;
          trigger();
        }, graceMs);
      }
    } else if (state === 'connected' || state === 'completed') {
      clearGrace();
    }
  };

  const onIceChange = () => evaluateState(pc.iceConnectionState);
  const onConnChange = () => evaluateState(pc.connectionState);

  pc.addEventListener('iceconnectionstatechange', onIceChange);
  pc.addEventListener('connectionstatechange', onConnChange);

  return () => {
    fired = true;
    clearGrace();
    pc.removeEventListener('iceconnectionstatechange', onIceChange);
    pc.removeEventListener('connectionstatechange', onConnChange);
  };
}

/**
 * Authoritative Host room peer managing chess rules, time control clocks,
 * strict duplicate nickname checks, chat privacy, draw offers, and lobby heartbeats.
 */
export class FlintLanRoomHost {
  public readonly roomId: string;
  public readonly config: LanRoomConfig;
  private peer: Peer | null = null;
  private selfPeerId = '';
  private hostName: string;
  private hostBoardTheme: BoardThemeId;
  private hostPieceStyle: PieceStyleId;
  private lobby: FlintLanLobby;
  private callbacks: RoomSessionCallbacks;
  private chess = new Chess();
  private gameSeq = 1;
  private startedAt = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
  private moves: LanMoveRecord[] = [];
  private chat: LanChatMessage[] = [];
  private chatUid = 0;
  private drawOffer: LanDrawOffer | null = null;
  private takebackOffer: LanTakebackOffer | null = null;
  private resetOffer: LanResetOffer | null = null;
  private swapOffer: LanSwapOffer | null = null;
  private colorsRevealed = false;
  private lastMoveUndoUsed = false;
  private prevClockSnapshot: LanClockState | null = null;
  private ready: LanReadyState = { white: false, black: false };
  private gamePhase: LanGamePhase = 'waiting';
  private clock: LanClockState;
  private resultText: string | null = null;
  private resultCode: '1-0' | '0-1' | '1/2-1/2' | '*' = '*';
  private resultReason: EndgameReason | null = null;
  private connections = new Map<string, DataConnection>();
  private connWatchers = new Map<string, () => void>();
  private members = new Map<string, LanMember>();
  private lastPlayerNames: { w?: string; b?: string } = {};
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private destroyed = false;

  constructor(
    hostName: string,
    lobby: FlintLanLobby,
    callbacks: RoomSessionCallbacks,
    existingRoomIds: string[] = [],
    config: LanRoomConfig = DEFAULT_LAN_ROOM_CONFIG,
    hostBoardTheme: BoardThemeId = 'lichess-brown',
    hostPieceStyle: PieceStyleId = 'cburnett'
  ) {
    this.roomId = generateRoomCode(existingRoomIds);
    this.hostName = normalizeNickname(hostName, '房主');
    this.hostBoardTheme = hostBoardTheme;
    this.hostPieceStyle = hostPieceStyle;
    this.lobby = lobby;
    this.callbacks = callbacks;
    const colorMode = config.colorMode ?? 'random';
    this.config = {
      ...config,
      roomName: normalizeRoomName(config.roomName, this.hostName),
      colorMode,
      icon: config.icon ? { ...config.icon } : getDeterministicRoomIcon(this.roomId),
    };
    this.colorsRevealed = colorMode !== 'random';
    this.clock = createInitialClock(this.config);
  }

  public start(): void {
    this.destroyed = false;
    const roomPeerId = getRoomPeerId(this.roomId);
    try {
      this.peer = new Peer(roomPeerId, { debug: 0 });
    } catch {
      this.callbacks.onError('创建房间失败，请检查网络连接后重试', 'other');
      return;
    }

    this.peer.on('open', (id) => {
      if (this.destroyed) return;
      this.selfPeerId = id;
      const initialHostColor: PieceColor = this.config.colorMode === 'black' ? 'b' : 'w';
      this.lastPlayerNames[initialHostColor] = this.hostName;
      this.members.set(id, {
        peerId: id,
        name: this.hostName,
        role: 'player',
        color: initialHostColor,
        boardTheme: this.hostBoardTheme,
        pieceStyle: this.hostPieceStyle,
      });
      this.callbacks.onSelfInfo({
        peerId: id,
        name: this.hostName,
        role: 'player',
        color: initialHostColor,
      });
      const snap = this.buildSnapshotForRole('player');
      this.callbacks.onSnapshot(snap, false);
      this.publishHeartbeat();
      this.heartbeatTimer = setInterval(() => this.publishHeartbeat(), LAN_HEARTBEAT_MS);
      this.clockTimer = setInterval(() => this.tickClock(), 250);
    });

    this.peer.on('connection', (conn) => {
      let boundPeerId: string | null = null;
      const detachIce = attachPeerDisconnectWatch(conn, () => {
        if (this.destroyed || !boundPeerId) return;
        this.removeParticipant(boundPeerId);
      });

      conn.on('data', (raw) => {
        const msg = raw as RoomWireMessage;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'room:join') {
          const result = this.handleJoin(
            conn,
            msg.peerId,
            msg.name,
            msg.role,
            msg.boardTheme,
            msg.pieceStyle
          );
          if (result) {
            boundPeerId = result;
            const prevWatcher = this.connWatchers.get(result);
            if (prevWatcher) prevWatcher();
            this.connWatchers.set(result, detachIce);
          }
        } else if (msg.type === 'room:try-move') {
          this.handleMoveAttempt(msg.peerId, msg.from, msg.to, msg.promotion);
        } else if (msg.type === 'room:resign') {
          this.handleResign(msg.peerId);
        } else if (msg.type === 'room:reset') {
          this.handleReset(msg.peerId);
        } else if (msg.type === 'room:chat') {
          this.handleChat(msg.peerId, msg.text);
        } else if (msg.type === 'room:draw-offer') {
          this.handleDrawOffer(msg.peerId);
        } else if (msg.type === 'room:draw-response') {
          this.handleDrawResponse(msg.peerId, msg.accepted);
        } else if (msg.type === 'room:takeback-offer') {
          this.handleTakebackOffer(msg.peerId);
        } else if (msg.type === 'room:takeback-response') {
          this.handleTakebackResponse(msg.peerId, msg.accepted);
        } else if (msg.type === 'room:reset-response') {
          this.handleResetResponse(msg.peerId, msg.accepted);
        } else if (msg.type === 'room:swap-offer') {
          this.handleSwapOffer(msg.peerId);
        } else if (msg.type === 'room:swap-response') {
          this.handleSwapResponse(msg.peerId, msg.accepted);
        } else if (msg.type === 'room:ready') {
          this.handleReady(msg.peerId, msg.ready);
        } else if (msg.type === 'room:theme') {
          this.handleThemeUpdate(msg.peerId, msg.boardTheme, msg.pieceStyle);
        } else if (msg.type === 'room:update-config') {
          if (msg.peerId === this.selfPeerId) {
            this.updateConfigLocal(msg.config);
          }
        } else if (msg.type === 'room:leave') {
          this.removeParticipant(msg.peerId);
        }
      });

      conn.on('close', () => {
        detachIce();
        if (boundPeerId) {
          this.removeParticipant(boundPeerId);
        }
      });

      conn.on('error', () => {
        detachIce();
        if (boundPeerId) {
          this.removeParticipant(boundPeerId);
        }
      });
    });

    this.peer.on('error', (err) => {
      if (this.destroyed) return;
      if (err.type === 'unavailable-id') {
        this.callbacks.onError('房间号冲突，请重新创建房间', 'other');
      } else {
        this.callbacks.onError('联机信令连接异常，请稍后重试', 'other');
      }
    });
  }

  public tryLocalMove(from: string, to: string, promotion?: PieceType): boolean {
    return this.handleMoveAttempt(this.selfPeerId, from, to, promotion);
  }

  public resignLocal(): void {
    this.handleResign(this.selfPeerId);
  }

  public resetLocal(): void {
    this.handleReset(this.selfPeerId);
  }

  public sendChatLocal(text: string): void {
    this.handleChat(this.selfPeerId, text);
  }

  public offerDrawLocal(): void {
    this.handleDrawOffer(this.selfPeerId);
  }

  public respondDrawLocal(accepted: boolean): void {
    this.handleDrawResponse(this.selfPeerId, accepted);
  }

  public offerTakebackLocal(): void {
    this.handleTakebackOffer(this.selfPeerId);
  }

  public respondTakebackLocal(accepted: boolean): void {
    this.handleTakebackResponse(this.selfPeerId, accepted);
  }

  public respondResetLocal(accepted: boolean): void {
    this.handleResetResponse(this.selfPeerId, accepted);
  }

  public offerSwapLocal(): void {
    this.handleSwapOffer(this.selfPeerId);
  }

  public respondSwapLocal(accepted: boolean): void {
    this.handleSwapResponse(this.selfPeerId, accepted);
  }

  public setReadyLocal(ready: boolean): void {
    this.handleReady(this.selfPeerId, ready);
  }

  public setAppearanceLocal(boardTheme: BoardThemeId, pieceStyle: PieceStyleId): void {
    this.hostBoardTheme = boardTheme;
    this.hostPieceStyle = pieceStyle;
    if (this.selfPeerId) {
      this.handleThemeUpdate(this.selfPeerId, boardTheme, pieceStyle);
    }
  }

  public updateConfigLocal(nextConfig: LanRoomConfig): boolean {
    if (this.gamePhase !== 'waiting' || this.moves.length > 0 || this.resultText) return false;
    const baseIcon = nextConfig.icon
      ? { ...nextConfig.icon }
      : this.config.icon
        ? { ...this.config.icon }
        : getDeterministicRoomIcon(this.roomId);
    const colorMode = nextConfig.colorMode ?? 'random';
    const roomName = normalizeRoomName(nextConfig.roomName, this.hostName);
    const sanitized: LanRoomConfig =
      nextConfig.timeControl === 'custom'
        ? (() => {
            const clamped = clampCustomTime(nextConfig);
            return {
              ...nextConfig,
              roomName,
              colorMode,
              icon: baseIcon,
              customMinutes: clamped.minutes,
              customIncrementSec: clamped.incrementSec,
            };
          })()
        : { ...nextConfig, roomName, colorMode, icon: baseIcon };
    (this as { config: LanRoomConfig }).config = sanitized;

    this.applyColorModeToSeatedPlayers(colorMode);
    this.ready = { white: false, black: false };
    this.resetOffer = null;
    this.swapOffer = null;
    this.clock = createInitialClock(sanitized);
    this.broadcastState(false);
    this.publishHeartbeat();
    return true;
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    for (const detach of this.connWatchers.values()) {
      detach();
    }
    this.connWatchers.clear();
    this.lobby.removeRoom(this.roomId);
    for (const conn of this.connections.values()) {
      this.send(conn, { type: 'room:host-leaving' });
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.connections.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }

  private getExistingPlayers(): LanMember[] {
    return Array.from(this.members.values()).filter((m) => m.role === 'player');
  }

  private getSpectatorsCount(): number {
    let n = 0;
    for (const m of this.members.values()) {
      if (m.role === 'spectator') n++;
    }
    return n;
  }

  private buildSnapshotForRole(role: LanParticipantRole): LanRoomSnapshot {
    const players = this.getExistingPlayers();
    const white = players.find((p) => p.color === 'w');
    const black = players.find((p) => p.color === 'b');
    const visibleChat = !this.config.allowChat
      ? []
      : role === 'player' && !this.config.playersSeeSpectatorChat
        ? this.chat.filter((m) => m.senderRole !== 'spectator')
        : this.chat;

    return {
      roomId: this.roomId,
      gameId: `${this.roomId}-${this.gameSeq}`,
      hostPeerId: this.selfPeerId,
      fen: this.chess.fen(),
      status: this.gamePhase === 'playing' ? 'playing' : 'waiting',
      gamePhase: this.gamePhase,
      ready: { ...this.ready },
      colorsRevealed: this.colorsRevealed,
      config: this.config,
      whiteName: white?.name ?? (this.gamePhase === 'ended' && this.lastPlayerNames.w ? this.lastPlayerNames.w : '等待加入'),
      blackName: black?.name ?? (this.gamePhase === 'ended' && this.lastPlayerNames.b ? this.lastPlayerNames.b : '等待加入'),
      whitePeerId: white?.peerId ?? null,
      blackPeerId: black?.peerId ?? null,
      whiteBoardTheme: white?.boardTheme,
      blackBoardTheme: black?.boardTheme,
      whitePieceStyle: white?.pieceStyle,
      blackPieceStyle: black?.pieceStyle,
      spectatorsCount: this.getSpectatorsCount(),
      members: Array.from(this.members.values()),
      moves: this.moves,
      chat: visibleChat,
      drawOffer: this.drawOffer,
      takebackOffer: this.takebackOffer,
      resetOffer: this.resetOffer,
      swapOffer: this.swapOffer,
      lastMoveUndoUsed: this.lastMoveUndoUsed,
      clock: { ...this.clock },
      resultText: this.resultText,
      resultCode: this.resultCode,
      resultReason: this.resultReason,
      startedAt: this.startedAt,
    };
  }

  private publishHeartbeat(): void {
    if (this.destroyed) return;
    const players = this.getExistingPlayers();
    this.lobby.publishRoom({
      roomId: this.roomId,
      roomName: normalizeRoomName(this.config.roomName, this.hostName),
      hostName: this.hostName,
      playersCount: players.length,
      spectatorsCount: this.getSpectatorsCount(),
      status: this.gamePhase === 'playing' ? 'playing' : 'waiting',
      config: this.config,
      updatedAt: Date.now(),
    });
  }

  private send(conn: DataConnection, msg: RoomWireMessage): void {
    try {
      if (conn.open) conn.send(msg);
    } catch {
      // ignore
    }
  }

  private sendNotice(
    peerId: string,
    text: string,
    level: 'info' | 'error' | 'success' = 'info'
  ): void {
    if (peerId === this.selfPeerId) {
      this.callbacks.onNotice?.(text, level);
      return;
    }
    const conn = this.connections.get(peerId);
    if (conn) {
      this.send(conn, { type: 'room:notice', text, level });
    }
  }

  private broadcastState(isNewMove = false, lastMove?: LanMoveRecord): void {
    const playerSnap = this.buildSnapshotForRole('player');
    const spectatorSnap = this.buildSnapshotForRole('spectator');
    this.callbacks.onSnapshot(playerSnap, isNewMove, lastMove);

    for (const [pid, conn] of this.connections.entries()) {
      const m = this.members.get(pid);
      const snap = m?.role === 'spectator' ? spectatorSnap : playerSnap;
      if (isNewMove && lastMove) {
        this.send(conn, { type: 'room:move', move: lastMove, snapshot: snap });
      } else {
        this.send(conn, { type: 'room:state', snapshot: snap });
      }
    }
  }

  private tickClock(): void {
    if (this.destroyed || this.gamePhase !== 'playing' || this.resultText || this.clock.unlimited) return;
    if (!this.clock.activeColor || this.clock.lastTickAt === null) return;
    const now = Date.now();
    const elapsed = now - this.clock.lastTickAt;
    if (elapsed <= 0) return;

    this.clock.lastTickAt = now;
    if (this.clock.activeColor === 'w') {
      this.clock.whiteMs = Math.max(0, this.clock.whiteMs - elapsed);
      if (this.clock.whiteMs <= 0) {
        this.clock.activeColor = null;
        this.clock.lastTickAt = null;
        this.gamePhase = 'ended';
        this.resultText = '白方超时，黑方获胜';
        this.resultCode = '0-1';
        this.resultReason = 'timeout';
        this.drawOffer = null;
        this.takebackOffer = null;
        this.resetOffer = null;
        this.swapOffer = null;
        this.broadcastState(false);
        this.publishHeartbeat();
      }
    } else {
      this.clock.blackMs = Math.max(0, this.clock.blackMs - elapsed);
      if (this.clock.blackMs <= 0) {
        this.clock.activeColor = null;
        this.clock.lastTickAt = null;
        this.gamePhase = 'ended';
        this.resultText = '黑方超时，白方获胜';
        this.resultCode = '1-0';
        this.resultReason = 'timeout';
        this.drawOffer = null;
        this.takebackOffer = null;
        this.resetOffer = null;
        this.swapOffer = null;
        this.broadcastState(false);
        this.publishHeartbeat();
      }
    }
  }

  private applyColorModeToSeatedPlayers(mode: 'random' | 'white' | 'black'): void {
    const players = this.getExistingPlayers();
    const host = this.members.get(this.selfPeerId);
    const guest = players.find((p) => p.peerId !== this.selfPeerId);

    if (mode === 'white') {
      if (host) host.color = 'w';
      if (guest) guest.color = 'b';
      this.colorsRevealed = true;
    } else if (mode === 'black') {
      if (host) host.color = 'b';
      if (guest) guest.color = 'w';
      this.colorsRevealed = true;
    } else {
      this.colorsRevealed = false;
    }
    this.syncLastPlayerNames();
  }

  private syncLastPlayerNames(): void {
    const players = this.getExistingPlayers();
    this.lastPlayerNames = {
      w: players.find((p) => p.color === 'w')?.name,
      b: players.find((p) => p.color === 'b')?.name,
    };
  }

  private handleReady(peerId: string, ready: boolean): void {
    if (this.gamePhase !== 'waiting' || this.resultText) return;
    const member = this.members.get(peerId);
    if (!member || member.role !== 'player' || !member.color) return;

    if (member.color === 'w') {
      this.ready = { ...this.ready, white: Boolean(ready) };
    } else {
      this.ready = { ...this.ready, black: Boolean(ready) };
    }

    const players = this.getExistingPlayers();
    const bothSeated = players.some((p) => p.color === 'w') && players.some((p) => p.color === 'b');
    if (bothSeated && this.ready.white && this.ready.black) {
      if (!this.colorsRevealed) {
        const hostColor = resolveInitialHostColor('random');
        const host = this.members.get(this.selfPeerId);
        const guest = players.find((p) => p.peerId !== this.selfPeerId);
        if (host) host.color = hostColor;
        if (guest) guest.color = hostColor === 'w' ? 'b' : 'w';
        this.colorsRevealed = true;
        this.syncLastPlayerNames();
      }
      this.swapOffer = null;
      this.gamePhase = 'playing';
      if (!this.clock.unlimited) {
        this.clock.activeColor = 'w';
        this.clock.lastTickAt = Date.now();
      }
    }
    this.broadcastState(false);
    this.publishHeartbeat();
  }

  private handleThemeUpdate(
    peerId: string,
    boardTheme?: BoardThemeId,
    pieceStyle?: PieceStyleId
  ): void {
    const member = this.members.get(peerId);
    if (!member) return;
    let changed = false;
    if (boardTheme && member.boardTheme !== boardTheme) {
      member.boardTheme = boardTheme;
      if (peerId === this.selfPeerId) {
        this.hostBoardTheme = boardTheme;
      }
      changed = true;
    }
    if (pieceStyle && member.pieceStyle !== pieceStyle) {
      member.pieceStyle = pieceStyle;
      if (peerId === this.selfPeerId) {
        this.hostPieceStyle = pieceStyle;
      }
      changed = true;
    }
    if (changed) {
      this.broadcastState(false);
    }
  }

  private handleJoin(
    conn: DataConnection,
    peerId: string,
    requestedName: string,
    requestedRole: LanParticipantRole,
    boardTheme?: BoardThemeId,
    pieceStyle?: PieceStyleId
  ): string | null {
    if (!peerId || typeof peerId !== 'string') {
      this.send(conn, { type: 'room:error', code: 'invalid', message: '无效的身份标识' });
      return null;
    }

    const existingMember = this.members.get(peerId);
    if (existingMember) {
      if (boardTheme) existingMember.boardTheme = boardTheme;
      if (pieceStyle) existingMember.pieceStyle = pieceStyle;
      const oldConn = this.connections.get(peerId);
      if (oldConn && oldConn !== conn) {
        try {
          oldConn.close();
        } catch {
          // ignore
        }
      }
      this.connections.set(peerId, conn);
      const snap = this.buildSnapshotForRole(existingMember.role);
      this.send(conn, {
        type: 'room:joined',
        selfPeerId: peerId,
        selfName: existingMember.name,
        selfRole: existingMember.role,
        selfColor: existingMember.color,
        snapshot: snap,
      });
      return peerId;
    }

    const role: LanParticipantRole = requestedRole;
    let color: PieceColor | undefined;

    if (role === 'player') {
      const players = this.getExistingPlayers();
      if (players.length >= 2) {
        this.send(conn, {
          type: 'room:error',
          code: 'room-full',
          message: '房间玩家席位已满，可点击「观战」进入房间',
        });
        return null;
      }
      color = players.some((p) => p.color === 'w') ? 'b' : 'w';
    }

    const finalName = normalizeNickname(requestedName, role === 'spectator' ? '观众' : '棋手');
    const existingNames = Array.from(this.members.values()).map((m) => m.name);

    // Strict duplicate nickname rejection (NO automatic numeric suffixing)
    if (hasDuplicateNickname(finalName, existingNames)) {
      this.send(conn, {
        type: 'room:error',
        code: 'duplicate-nickname',
        message: '该昵称已在房间中使用，请修改昵称后重试',
      });
      return null;
    }

    if (role === 'player' && color) {
      this.lastPlayerNames[color] = finalName;
    }
    this.members.set(peerId, { peerId, name: finalName, role, color, boardTheme, pieceStyle });
    this.connections.set(peerId, conn);

    const selfSnap = this.buildSnapshotForRole(role);
    this.send(conn, {
      type: 'room:joined',
      selfPeerId: peerId,
      selfName: finalName,
      selfRole: role,
      selfColor: color,
      snapshot: selfSnap,
    });
    this.broadcastState(false);
    this.publishHeartbeat();
    return peerId;
  }

  private removeParticipant(peerId: string): void {
    if (this.destroyed) return;
    const detach = this.connWatchers.get(peerId);
    if (detach) {
      this.connWatchers.delete(peerId);
      detach();
    }
    this.connections.delete(peerId);
    const removed = this.members.get(peerId);
    if (!this.members.delete(peerId)) return;

    let abandonedDuringGame = false;
    if (removed?.role === 'player' && removed.color) {
      this.lastPlayerNames[removed.color] = removed.name;
      if (removed.color === 'w') this.ready = { ...this.ready, white: false };
      else this.ready = { ...this.ready, black: false };

      if (this.gamePhase === 'playing' && !this.resultText) {
        const outcome = resolveAbandonmentResult(removed.color);
        this.gamePhase = 'ended';
        this.resultCode = outcome.resultCode;
        this.resultReason = outcome.resultReason;
        this.resultText = outcome.resultText;
        this.clock.activeColor = null;
        this.clock.lastTickAt = null;
        this.drawOffer = null;
        this.takebackOffer = null;
        this.resetOffer = null;
        this.swapOffer = null;
        abandonedDuringGame = true;
      }
    }
    if (this.drawOffer?.fromPeerId === peerId) {
      this.drawOffer = null;
    }
    if (this.takebackOffer?.fromPeerId === peerId) {
      this.takebackOffer = null;
    }
    if (this.resetOffer?.fromPeerId === peerId) {
      this.resetOffer = null;
    }
    if (this.swapOffer?.fromPeerId === peerId) {
      this.swapOffer = null;
    }
    this.broadcastState(false);
    this.publishHeartbeat();
    if (abandonedDuringGame) {
      const winnerPlayer = this.getExistingPlayers()[0];
      if (winnerPlayer) {
        this.sendNotice(winnerPlayer.peerId, '对方已离开或断开连接，你已获胜', 'info');
      }
      for (const [pid, m] of this.members.entries()) {
        if (m.role === 'spectator') {
          this.sendNotice(pid, '有棋手离开或断开连接，对局结束', 'info');
        }
      }
    }
  }

  private handleMoveAttempt(
    peerId: string,
    from: string,
    to: string,
    promotion?: PieceType
  ): boolean {
    if (this.gamePhase !== 'playing' || this.resultText) return false;
    const member = this.members.get(peerId);
    if (!member || member.role !== 'player' || !member.color) return false;
    if (this.chess.turn() !== member.color) return false;

    // Settle elapsed clock time before making move
    this.tickClock();
    if (this.gamePhase !== 'playing' || this.resultText) return false;

    try {
      const moveObj = this.chess.move({ from, to, promotion: promotion || 'q' });
      if (!moveObj) return false;

      // Save clock snapshot before mutating so an accepted last-move takeback restores it cleanly
      this.prevClockSnapshot = { ...this.clock };

      // Apply increment to mover & switch active clock to opponent
      if (!this.clock.unlimited) {
        const opt = getTimeControlOption(this.config.timeControl, this.config);
        const incMs = opt.incrementSec * 1000;
        if (this.moves.length > 0 && incMs > 0) {
          if (moveObj.color === 'w') this.clock.whiteMs += incMs;
          else this.clock.blackMs += incMs;
        }
        this.clock.activeColor = this.chess.turn();
        this.clock.lastTickAt = Date.now();
      }

      // Any move clears pending offers and re-enables last-move undo
      this.drawOffer = null;
      this.takebackOffer = null;
      this.resetOffer = null;
      this.swapOffer = null;
      this.lastMoveUndoUsed = false;

      const isCheckmate = this.chess.isCheckmate();
      const isGameOver = this.chess.isGameOver();
      if (isCheckmate) {
        this.gamePhase = 'ended';
        this.resultText = moveObj.color === 'w' ? '白方将杀获胜' : '黑方将杀获胜';
        this.resultCode = moveObj.color === 'w' ? '1-0' : '0-1';
        this.resultReason = 'checkmate';
        this.clock.activeColor = null;
        this.clock.lastTickAt = null;
      } else if (this.chess.isStalemate()) {
        this.gamePhase = 'ended';
        this.resultText = '逼和';
        this.resultCode = '1/2-1/2';
        this.resultReason = 'stalemate';
        this.clock.activeColor = null;
        this.clock.lastTickAt = null;
      } else if (this.chess.isDraw()) {
        this.gamePhase = 'ended';
        this.resultText = '和棋';
        this.resultCode = '1/2-1/2';
        this.resultReason = 'draw';
        this.clock.activeColor = null;
        this.clock.lastTickAt = null;
      }

      const record: LanMoveRecord = {
        from: moveObj.from,
        to: moveObj.to,
        promotion: moveObj.promotion as PieceType | undefined,
        san: moveObj.san,
        uci: `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`,
        fen: this.chess.fen(),
        color: moveObj.color,
        captured: moveObj.captured as PieceType | undefined,
        isCheck: this.chess.inCheck(),
        isCheckmate,
        isGameOver,
      };
      this.moves = [...this.moves, record];

      this.broadcastState(true, record);
      this.publishHeartbeat();
      return true;
    } catch {
      return false;
    }
  }

  private handleResign(peerId: string): void {
    const member = this.members.get(peerId);
    if (!member || member.role !== 'player' || !member.color || this.gamePhase !== 'playing' || this.resultText) return;
    this.gamePhase = 'ended';
    this.resultText = member.color === 'w' ? '白方认输，黑方获胜' : '黑方认输，白方获胜';
    this.resultCode = member.color === 'w' ? '0-1' : '1-0';
    this.resultReason = 'resignation';
    this.drawOffer = null;
    this.takebackOffer = null;
    this.resetOffer = null;
    this.swapOffer = null;
    this.clock.activeColor = null;
    this.clock.lastTickAt = null;
    this.broadcastState(false);
    this.publishHeartbeat();
  }

  private handleDrawOffer(peerId: string): void {
    if (this.gamePhase !== 'playing' || this.resultText) return;
    const member = this.members.get(peerId);
    if (!member || member.role !== 'player' || !member.color) return;
    if (this.getExistingPlayers().length < 2) return;
    if (this.drawOffer?.fromPeerId === peerId) return;

    this.drawOffer = {
      fromPeerId: peerId,
      fromColor: member.color,
      fromName: member.name,
    };
    this.broadcastState(false);
  }

  private handleDrawResponse(peerId: string, accepted: boolean): void {
    if (!this.drawOffer || this.gamePhase !== 'playing' || this.resultText) return;
    const member = this.members.get(peerId);
    if (!member || member.role !== 'player' || !member.color) return;
    if (this.drawOffer.fromPeerId === peerId) return;

    const initiatorPeerId = this.drawOffer.fromPeerId;
    if (accepted) {
      this.gamePhase = 'ended';
      this.resultText = '双方协议和棋';
      this.resultCode = '1/2-1/2';
      this.resultReason = 'draw';
      this.clock.activeColor = null;
      this.clock.lastTickAt = null;
      this.takebackOffer = null;
      this.resetOffer = null;
      this.swapOffer = null;
    } else {
      this.sendNotice(initiatorPeerId, '对方已拒绝你的和棋请求', 'info');
    }
    this.drawOffer = null;
    this.broadcastState(false);
    this.publishHeartbeat();
  }

  private handleTakebackOffer(peerId: string): void {
    if (this.gamePhase !== 'playing' || this.resultText) return;
    if (this.moves.length === 0 || this.lastMoveUndoUsed) return;
    const member = this.members.get(peerId);
    if (!member || member.role !== 'player' || !member.color) return;
    if (this.getExistingPlayers().length < 2) return;
    if (this.takebackOffer?.fromPeerId === peerId) return;

    this.takebackOffer = {
      fromPeerId: peerId,
      fromColor: member.color,
      fromName: member.name,
    };
    this.broadcastState(false);
  }

  private handleTakebackResponse(peerId: string, accepted: boolean): void {
    if (!this.takebackOffer || this.gamePhase !== 'playing' || this.resultText) return;
    const member = this.members.get(peerId);
    if (!member || member.role !== 'player' || !member.color) return;
    if (this.takebackOffer.fromPeerId === peerId) return;

    const initiatorPeerId = this.takebackOffer.fromPeerId;
    this.takebackOffer = null;

    if (!accepted) {
      this.sendNotice(initiatorPeerId, '对方已拒绝你的悔棋请求', 'info');
      this.broadcastState(false);
      return;
    }

    if (this.moves.length === 0 || this.lastMoveUndoUsed) {
      this.broadcastState(false);
      return;
    }

    const undone = this.chess.undo();
    if (undone) {
      this.moves = this.moves.slice(0, -1);
      if (this.prevClockSnapshot) {
        this.clock = {
          ...this.prevClockSnapshot,
          activeColor: this.clock.unlimited ? null : this.chess.turn(),
          lastTickAt: this.clock.unlimited ? null : Date.now(),
        };
      } else if (!this.clock.unlimited) {
        this.clock = {
          ...this.clock,
          activeColor: this.chess.turn(),
          lastTickAt: Date.now(),
        };
      }
      this.prevClockSnapshot = null;
      this.lastMoveUndoUsed = true;
      this.drawOffer = null;
    }

    this.broadcastState(false);
    this.publishHeartbeat();
  }

  private handleChat(peerId: string, rawText: string): void {
    if (!this.config.allowChat) return;
    const member = this.members.get(peerId);
    if (!member) return;
    const text = rawText.trim().slice(0, 200);
    if (!text) return;

    const message: LanChatMessage = {
      id: `${this.roomId}-m-${++this.chatUid}-${Date.now()}`,
      senderPeerId: peerId,
      senderName: member.name,
      senderRole: member.role,
      senderColor: member.color,
      text,
      createdAt: Date.now(),
    };
    this.chat = [...this.chat.slice(-149), message];

    const hideFromPlayers =
      message.senderRole === 'spectator' && !this.config.playersSeeSpectatorChat;

    // Host itself is always a player
    if (!hideFromPlayers) {
      this.callbacks.onChatMessage(message);
    }

    for (const [pid, conn] of this.connections.entries()) {
      const target = this.members.get(pid);
      if (!target) continue;
      if (hideFromPlayers && target.role === 'player') continue;
      this.send(conn, { type: 'room:chat-msg', message });
    }
  }

  private handleReset(peerId: string): void {
    const member = this.members.get(peerId);
    if (!member || member.role !== 'player') return;

    const needsConsent =
      this.gamePhase === 'playing' &&
      !this.resultText &&
      this.moves.length > 0 &&
      this.getExistingPlayers().length >= 2;

    if (needsConsent) {
      if (this.resetOffer?.fromPeerId === peerId) return;
      this.resetOffer = {
        fromPeerId: peerId,
        fromColor: member.color ?? 'w',
        fromName: member.name,
      };
      this.broadcastState(false);
      return;
    }

    this.performReset();
  }

  private handleResetResponse(peerId: string, accepted: boolean): void {
    if (!this.resetOffer || this.gamePhase !== 'playing' || this.resultText) return;
    const member = this.members.get(peerId);
    if (!member || member.role !== 'player') return;
    if (this.resetOffer.fromPeerId === peerId) return;

    const initiatorPeerId = this.resetOffer.fromPeerId;
    if (accepted) {
      this.performReset();
    } else {
      this.resetOffer = null;
      this.sendNotice(initiatorPeerId, '对方已拒绝重新开始请求', 'info');
      this.broadcastState(false);
    }
  }

  private performReset(): void {
    this.chess = new Chess();
    this.gameSeq++;
    this.startedAt = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
    this.moves = [];
    this.drawOffer = null;
    this.takebackOffer = null;
    this.resetOffer = null;
    this.swapOffer = null;
    this.lastMoveUndoUsed = false;
    this.prevClockSnapshot = null;
    this.ready = { white: false, black: false };
    this.gamePhase = 'waiting';
    this.resultText = null;
    this.resultCode = '*';
    this.resultReason = null;
    this.applyColorModeToSeatedPlayers(this.config.colorMode ?? 'random');
    this.clock = createInitialClock(this.config);
    this.broadcastState(false);
    this.publishHeartbeat();
  }

  private handleSwapOffer(peerId: string): void {
    if (this.gamePhase !== 'waiting' || this.resultText || !this.colorsRevealed) return;
    const member = this.members.get(peerId);
    if (!member || member.role !== 'player') return;
    if (this.getExistingPlayers().length < 2) return;
    if (this.swapOffer?.fromPeerId === peerId) return;

    this.swapOffer = {
      fromPeerId: peerId,
      fromColor: member.color,
      fromName: member.name,
    };
    this.broadcastState(false);
  }

  private handleSwapResponse(peerId: string, accepted: boolean): void {
    if (!this.swapOffer || this.gamePhase !== 'waiting' || this.resultText || !this.colorsRevealed) {
      return;
    }
    const member = this.members.get(peerId);
    if (!member || member.role !== 'player') return;
    if (this.swapOffer.fromPeerId === peerId) return;

    const initiatorPeerId = this.swapOffer.fromPeerId;
    this.swapOffer = null;

    if (!accepted) {
      this.sendNotice(initiatorPeerId, '对方已拒绝换边请求', 'info');
      this.broadcastState(false);
      return;
    }

    const players = this.getExistingPlayers();
    if (players.length < 2) {
      this.broadcastState(false);
      return;
    }
    for (const p of players) {
      p.color = p.color === 'w' ? 'b' : 'w';
    }
    const host = this.members.get(this.selfPeerId);
    if (host && (this.config.colorMode === 'white' || this.config.colorMode === 'black')) {
      (this as { config: LanRoomConfig }).config = {
        ...this.config,
        colorMode: host.color === 'w' ? 'white' : 'black',
      };
    }
    this.syncLastPlayerNames();
    this.ready = { white: false, black: false };
    this.broadcastState(false);
    this.publishHeartbeat();
    for (const p of players) {
      this.sendNotice(p.peerId, '双方已互换黑白方', 'success');
    }
  }
}

/**
 * Guest client peer connecting to a room host either as a player or spectator.
 */
export class FlintLanRoomClient {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private selfPeerId = '';
  private roomId: string;
  private name: string;
  private role: LanParticipantRole;
  private boardTheme?: BoardThemeId;
  private pieceStyle?: PieceStyleId;
  private callbacks: RoomSessionCallbacks;
  private detachIce: (() => void) | null = null;
  private joined = false;
  private disconnectNotified = false;
  private destroyed = false;

  constructor(
    roomId: string,
    name: string,
    role: LanParticipantRole,
    callbacks: RoomSessionCallbacks,
    boardTheme?: BoardThemeId,
    pieceStyle?: PieceStyleId
  ) {
    this.roomId = roomId.trim();
    this.name = normalizeNickname(name, role === 'spectator' ? '观众' : '棋手');
    this.role = role;
    this.callbacks = callbacks;
    this.boardTheme = boardTheme;
    this.pieceStyle = pieceStyle;
  }

  public start(): void {
    this.destroyed = false;
    try {
      this.peer = new Peer({ debug: 0 });
    } catch {
      this.callbacks.onError('连接房间失败，请检查网络环境', 'other');
      return;
    }

    this.peer.on('open', (id) => {
      if (this.destroyed || !this.peer) return;
      this.selfPeerId = id;
      const conn = this.peer.connect(getRoomPeerId(this.roomId), { reliable: true });
      this.conn = conn;

      const notifyHostDisconnected = () => {
        if (this.destroyed || this.disconnectNotified) return;
        this.disconnectNotified = true;
        if (this.detachIce) {
          this.detachIce();
          this.detachIce = null;
        }
        if (this.callbacks.onHostDisconnected) {
          this.callbacks.onHostDisconnected();
        } else {
          this.callbacks.onRoomClosed();
        }
      };

      this.detachIce = attachPeerDisconnectWatch(conn, () => {
        if (this.joined) {
          notifyHostDisconnected();
        }
      });

      conn.on('open', () => {
        if (this.destroyed) return;
        this.send({
          type: 'room:join',
          peerId: id,
          name: this.name,
          role: this.role,
          boardTheme: this.boardTheme,
          pieceStyle: this.pieceStyle,
        });
      });

      conn.on('data', (raw) => {
        const msg = raw as RoomWireMessage;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'room:joined') {
          this.joined = true;
          this.callbacks.onSelfInfo({
            peerId: msg.selfPeerId,
            name: msg.selfName,
            role: msg.selfRole,
            color: msg.selfColor,
          });
          this.callbacks.onSnapshot(msg.snapshot, false);
        } else if (msg.type === 'room:state') {
          this.callbacks.onSnapshot(msg.snapshot, false);
        } else if (msg.type === 'room:move') {
          this.callbacks.onSnapshot(msg.snapshot, true, msg.move);
        } else if (msg.type === 'room:chat-msg') {
          this.callbacks.onChatMessage(msg.message);
        } else if (msg.type === 'room:notice') {
          this.callbacks.onNotice?.(msg.text, msg.level);
        } else if (msg.type === 'room:error') {
          this.callbacks.onError(msg.message, msg.code);
        } else if (msg.type === 'room:host-leaving') {
          notifyHostDisconnected();
        }
      });

      conn.on('close', () => {
        if (!this.destroyed) {
          notifyHostDisconnected();
        }
      });

      conn.on('error', () => {
        if (!this.destroyed) {
          if (this.joined) {
            notifyHostDisconnected();
          } else {
            this.callbacks.onError('无法连接到该房间，请确认房间号是否正确', 'other');
          }
        }
      });
    });

    this.peer.on('error', (err) => {
      if (this.destroyed) return;
      if (err.type === 'peer-unavailable') {
        this.callbacks.onError('未找到该房间或房主已离开', 'other');
      } else {
        this.callbacks.onError('网络连接异常，请稍后重试', 'other');
      }
    });
  }

  public tryMove(from: string, to: string, promotion?: PieceType): void {
    this.send({ type: 'room:try-move', peerId: this.selfPeerId, from, to, promotion });
  }

  public resign(): void {
    this.send({ type: 'room:resign', peerId: this.selfPeerId });
  }

  public reset(): void {
    this.send({ type: 'room:reset', peerId: this.selfPeerId });
  }

  public offerDraw(): void {
    this.send({ type: 'room:draw-offer', peerId: this.selfPeerId });
  }

  public respondDraw(accepted: boolean): void {
    this.send({ type: 'room:draw-response', peerId: this.selfPeerId, accepted });
  }

  public offerTakeback(): void {
    this.send({ type: 'room:takeback-offer', peerId: this.selfPeerId });
  }

  public respondTakeback(accepted: boolean): void {
    this.send({ type: 'room:takeback-response', peerId: this.selfPeerId, accepted });
  }

  public respondReset(accepted: boolean): void {
    this.send({ type: 'room:reset-response', peerId: this.selfPeerId, accepted });
  }

  public offerSwap(): void {
    this.send({ type: 'room:swap-offer', peerId: this.selfPeerId });
  }

  public respondSwap(accepted: boolean): void {
    this.send({ type: 'room:swap-response', peerId: this.selfPeerId, accepted });
  }

  public setReady(ready: boolean): void {
    this.send({ type: 'room:ready', peerId: this.selfPeerId, ready });
  }

  public sendChat(text: string): void {
    this.send({ type: 'room:chat', peerId: this.selfPeerId, text });
  }

  public setAppearance(boardTheme: BoardThemeId, pieceStyle: PieceStyleId): void {
    this.boardTheme = boardTheme;
    this.pieceStyle = pieceStyle;
    this.send({ type: 'room:theme', peerId: this.selfPeerId, boardTheme, pieceStyle });
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.detachIce) {
      this.detachIce();
      this.detachIce = null;
    }
    if (this.conn) {
      if (this.selfPeerId) {
        this.send({ type: 'room:leave', peerId: this.selfPeerId });
      }
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }

  private send(msg: RoomWireMessage): void {
    try {
      if (this.conn && this.conn.open) {
        this.conn.send(msg);
      }
    } catch {
      // ignore
    }
  }
}
