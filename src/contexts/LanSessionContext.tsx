import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { BoardThemeId, PieceColor, PieceStyleId, PieceType } from '../types/chess';
import {
  applyAbandonmentToSnapshot,
  isValidRoomCode,
  type LanChatMessage,
  type LanMoveRecord,
  type LanParticipantRole,
  type LanRoomConfig,
  type LanRoomInfo,
  type LanRoomSnapshot,
} from '../utils/lanProtocol';
import {
  FlintLanLobby,
  FlintLanRoomClient,
  FlintLanRoomHost,
  type LobbyConnectionState,
} from '../utils/lanLobby';
import { playMoveFeedback } from '../utils/sound';

const NICKNAME_STORAGE_KEY = 'flint_lan_nickname_v1';

function loadSavedNickname(): string {
  try {
    return window.localStorage.getItem(NICKNAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveNickname(name: string): void {
  try {
    window.localStorage.setItem(NICKNAME_STORAGE_KEY, name.trim().slice(0, 18));
  } catch {
    // ignore
  }
}

export interface DuplicateNicknameConflict {
  roomId: string;
  role: LanParticipantRole;
  attemptedName: string;
  message: string;
}

export interface LanSelfInfo {
  peerId: string;
  name: string;
  role: LanParticipantRole;
  color?: PieceColor;
}

export interface JoiningRoomState {
  roomId: string;
  role: LanParticipantRole;
}

interface LanSessionContextValue {
  lobbyState: LobbyConnectionState;
  lobbyRooms: LanRoomInfo[];
  lobbyLoading: boolean;
  lobbyRefreshing: boolean;
  creatingRoom: boolean;
  cancelCreating: () => void;
  joiningRoom: JoiningRoomState | null;
  cancelJoining: () => void;
  nickname: string;
  setNickname: (name: string) => void;
  roomSnapshot: LanRoomSnapshot | null;
  selfInfo: LanSelfInfo | null;
  duplicateConflict: DuplicateNicknameConflict | null;
  clearDuplicateConflict: () => void;
  ensureLobbyStarted: () => void;
  refreshLobby: () => void;
  createRoom: (config: LanRoomConfig, nameOverride?: string) => void;
  joinRoom: (roomId: string, role: LanParticipantRole, nameOverride?: string) => void;
  updateRoomConfig: (config: LanRoomConfig) => boolean;
  syncAppearance: (theme: BoardThemeId, pieceStyle: PieceStyleId) => void;
  leaveRoom: () => void;
  tryMove: (from: string, to: string, promotion?: PieceType) => boolean;
  setReady: (ready: boolean) => void;
  resign: () => void;
  resetGame: () => void;
  respondReset: (accepted: boolean) => void;
  offerDraw: () => void;
  respondDraw: (accepted: boolean) => void;
  offerTakeback: () => void;
  respondTakeback: (accepted: boolean) => void;
  offerSwap: () => void;
  respondSwap: (accepted: boolean) => void;
  sendChat: (text: string) => void;
}

const LanSessionContext = createContext<LanSessionContextValue | null>(null);

export const LanSessionProvider: React.FC<{
  onNotify: (text: string, type?: 'error' | 'success' | 'info') => void;
  children: React.ReactNode;
}> = ({ onNotify, children }) => {
  const lobbyRef = useRef<FlintLanLobby | null>(null);
  const hostRef = useRef<FlintLanRoomHost | null>(null);
  const clientRef = useRef<FlintLanRoomClient | null>(null);
  const notifyRef = useRef(onNotify);
  notifyRef.current = onNotify;

  const [lobbyState, setLobbyState] = useState<LobbyConnectionState>('connecting');
  const [lobbyRooms, setLobbyRooms] = useState<LanRoomInfo[]>([]);
  const [lobbyLoading, setLobbyLoading] = useState<boolean>(true);
  const [lobbyRefreshing, setLobbyRefreshing] = useState<boolean>(false);
  const [creatingRoom, setCreatingRoom] = useState<boolean>(false);
  const creatingRoomRef = useRef<boolean>(false);
  const createTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshMinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [joiningRoom, setJoiningRoom] = useState<JoiningRoomState | null>(null);
  const joinTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localBoardThemeRef = useRef<BoardThemeId>('lichess-brown');
  const localPieceStyleRef = useRef<PieceStyleId>('cburnett');
  const loadingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [nickname, setNicknameState] = useState<string>(() => loadSavedNickname());
  const [roomSnapshot, setRoomSnapshot] = useState<LanRoomSnapshot | null>(null);
  const [selfInfo, setSelfInfo] = useState<LanSelfInfo | null>(null);
  const roomSnapshotRef = useRef<LanRoomSnapshot | null>(null);
  const selfInfoRef = useRef<LanSelfInfo | null>(null);
  roomSnapshotRef.current = roomSnapshot;
  selfInfoRef.current = selfInfo;
  const [duplicateConflict, setDuplicateConflict] = useState<DuplicateNicknameConflict | null>(null);

  const clearJoinTimeout = useCallback(() => {
    if (joinTimeoutRef.current) {
      clearTimeout(joinTimeoutRef.current);
      joinTimeoutRef.current = null;
    }
  }, []);

  const clearCreateTimeout = useCallback(() => {
    if (createTimeoutRef.current) {
      clearTimeout(createTimeoutRef.current);
      createTimeoutRef.current = null;
    }
  }, []);

  const clearRefreshMinTimer = useCallback(() => {
    if (refreshMinTimerRef.current) {
      clearTimeout(refreshMinTimerRef.current);
      refreshMinTimerRef.current = null;
    }
  }, []);

  const clearLoadingTimeout = useCallback(() => {
    if (loadingTimeoutRef.current) {
      clearTimeout(loadingTimeoutRef.current);
      loadingTimeoutRef.current = null;
    }
  }, []);

  const markLobbyLoading = useCallback(() => {
    setLobbyLoading(true);
    clearLoadingTimeout();
    loadingTimeoutRef.current = setTimeout(() => {
      loadingTimeoutRef.current = null;
      setLobbyLoading(false);
    }, 5000);
  }, [clearLoadingTimeout]);

  const markLobbyLoaded = useCallback(() => {
    clearLoadingTimeout();
    setLobbyLoading(false);
  }, [clearLoadingTimeout]);

  const setNickname = useCallback((name: string) => {
    const trimmed = name.slice(0, 18);
    setNicknameState(trimmed);
    saveNickname(trimmed);
  }, []);

  const clearDuplicateConflict = useCallback(() => {
    setDuplicateConflict(null);
  }, []);

  const leaveRoom = useCallback(() => {
    clearJoinTimeout();
    clearCreateTimeout();
    creatingRoomRef.current = false;
    setCreatingRoom(false);
    setJoiningRoom(null);
    if (hostRef.current) {
      hostRef.current.destroy();
      hostRef.current = null;
    }
    if (clientRef.current) {
      clientRef.current.destroy();
      clientRef.current = null;
    }
    setRoomSnapshot(null);
    setSelfInfo(null);
  }, [clearJoinTimeout, clearCreateTimeout]);

  const cancelCreating = useCallback(() => {
    if (!creatingRoomRef.current && !creatingRoom) return;
    leaveRoom();
    notifyRef.current('已取消创建房间', 'info');
  }, [creatingRoom, leaveRoom]);

  const cancelJoining = useCallback(() => {
    if (!joiningRoom) return;
    leaveRoom();
    notifyRef.current('已取消连接', 'info');
  }, [joiningRoom, leaveRoom]);

  const ensureLobbyStarted = useCallback(() => {
    if (lobbyRef.current) return;
    markLobbyLoading();
    const lobby = new FlintLanLobby({
      onRoomsChange: setLobbyRooms,
      onStateChange: setLobbyState,
      onRoomsLoaded: markLobbyLoaded,
    });
    lobbyRef.current = lobby;
    lobby.start();
  }, [markLobbyLoading, markLobbyLoaded]);

  // Only destroy PeerJS connections when the browser tab is truly unloaded/closed
  useEffect(() => {
    const handleUnload = () => {
      clearJoinTimeout();
      clearCreateTimeout();
      clearRefreshMinTimer();
      clearLoadingTimeout();
      hostRef.current?.destroy();
      hostRef.current = null;
      clientRef.current?.destroy();
      clientRef.current = null;
      lobbyRef.current?.destroy();
      lobbyRef.current = null;
    };
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      handleUnload();
    };
  }, [clearJoinTimeout, clearCreateTimeout, clearRefreshMinTimer, clearLoadingTimeout]);

  const refreshLobby = useCallback(() => {
    markLobbyLoading();
    setLobbyRefreshing(true);
    clearRefreshMinTimer();
    refreshMinTimerRef.current = setTimeout(() => {
      refreshMinTimerRef.current = null;
      setLobbyRefreshing(false);
    }, 420);
    if (!lobbyRef.current) {
      ensureLobbyStarted();
      return;
    }
    lobbyRef.current.refresh();
  }, [ensureLobbyStarted, markLobbyLoading, clearRefreshMinTimer]);

  const handleRoomSnapshot = useCallback(
    (snapshot: LanRoomSnapshot, isNewMove: boolean, lastMove?: LanMoveRecord) => {
      clearJoinTimeout();
      clearCreateTimeout();
      if (creatingRoomRef.current) {
        creatingRoomRef.current = false;
        setCreatingRoom(false);
        notifyRef.current(`已创建房间 ${snapshot.roomId}`, 'success');
      }
      setJoiningRoom(null);
      setRoomSnapshot(snapshot);
      // Keep local player color synced across random reveal, config edits, and side swaps
      setSelfInfo((prev) => {
        if (!prev) return prev;
        const matched = snapshot.members.find((m) => m.peerId === prev.peerId);
        if (!matched || matched.color === prev.color) return prev;
        return { ...prev, color: matched.color };
      });
      if (isNewMove && lastMove) {
        playMoveFeedback({
          isCheckmate: lastMove.isCheckmate,
          isGameOver: lastMove.isGameOver,
          isCapture: Boolean(lastMove.captured),
          isCheck: lastMove.isCheck,
        });
      }
    },
    [clearJoinTimeout, clearCreateTimeout]
  );

  const handleChatMessage = useCallback((message: LanChatMessage) => {
    setRoomSnapshot((prev) => {
      if (!prev) return prev;
      if (prev.chat.some((m) => m.id === message.id)) return prev;
      return {
        ...prev,
        chat: [...prev.chat.slice(-149), message],
      };
    });
  }, []);

  const createRoom = useCallback(
    (config: LanRoomConfig, nameOverride?: string) => {
      const cleanName = (nameOverride ?? nickname).trim().slice(0, 18);
      if (!cleanName) {
        notifyRef.current('请先设置昵称后再创建房间', 'info');
        return;
      }
      ensureLobbyStarted();
      const lobby = lobbyRef.current;
      if (!lobby) return;
      setNickname(cleanName);
      setDuplicateConflict(null);
      leaveRoom();
      creatingRoomRef.current = true;
      setCreatingRoom(true);
      clearCreateTimeout();
      createTimeoutRef.current = setTimeout(() => {
        createTimeoutRef.current = null;
        if (creatingRoomRef.current) {
          creatingRoomRef.current = false;
          setCreatingRoom(false);
          if (hostRef.current) {
            hostRef.current.destroy();
            hostRef.current = null;
          }
          notifyRef.current('创建房间超时，请检查网络连接后重试', 'error');
        }
      }, 12_000);

      const host = new FlintLanRoomHost(
        cleanName,
        lobby,
        {
          onSnapshot: handleRoomSnapshot,
          onChatMessage: handleChatMessage,
          onSelfInfo: setSelfInfo,
          onError: (msg) => {
            notifyRef.current(msg, 'error');
            leaveRoom();
          },
          onNotice: (text, level) => {
            notifyRef.current(text, level ?? 'info');
          },
          onRoomClosed: () => {
            notifyRef.current('房间已关闭', 'info');
            leaveRoom();
          },
        },
        lobby.getRooms().map((r) => r.roomId),
        config,
        localBoardThemeRef.current,
        localPieceStyleRef.current
      );
      hostRef.current = host;
      host.start();
    },
    [
      ensureLobbyStarted,
      nickname,
      setNickname,
      leaveRoom,
      clearCreateTimeout,
      handleRoomSnapshot,
      handleChatMessage,
    ]
  );

  const joinRoom = useCallback(
    (roomId: string, role: LanParticipantRole, nameOverride?: string) => {
      const code = roomId.trim();
      if (!isValidRoomCode(code)) {
        notifyRef.current('请输入 4 位数字房间号', 'error');
        return;
      }
      const cleanName = (nameOverride ?? nickname).trim().slice(0, 18);
      if (!cleanName) {
        notifyRef.current('请先设置昵称后再进入房间', 'info');
        return;
      }
      setNickname(cleanName);
      setDuplicateConflict(null);
      leaveRoom();
      setJoiningRoom({ roomId: code, role });

      clearJoinTimeout();
      joinTimeoutRef.current = setTimeout(() => {
        joinTimeoutRef.current = null;
        if (clientRef.current) {
          clientRef.current.destroy();
          clientRef.current = null;
        }
        setJoiningRoom(null);
        notifyRef.current('连接房间超时，请确认房主在线后重试', 'error');
      }, 12_000);

      const client = new FlintLanRoomClient(
        code,
        cleanName,
        role,
        {
          onSnapshot: handleRoomSnapshot,
          onChatMessage: handleChatMessage,
          onSelfInfo: setSelfInfo,
          onError: (msg, errCode) => {
            leaveRoom();
            if (errCode === 'duplicate-nickname') {
              setDuplicateConflict({
                roomId: code,
                role,
                attemptedName: cleanName,
                message: msg,
              });
            } else {
              notifyRef.current(msg, 'error');
            }
          },
          onNotice: (text, level) => {
            notifyRef.current(text, level ?? 'info');
          },
          onHostDisconnected: () => {
            const snap = roomSnapshotRef.current;
            const self = selfInfoRef.current;
            if (snap && snap.gamePhase === 'playing' && !snap.resultText) {
              clearJoinTimeout();
              if (clientRef.current) {
                clientRef.current.destroy();
                clientRef.current = null;
              }
              const hostColor: PieceColor =
                snap.hostPeerId === snap.whitePeerId
                  ? 'w'
                  : snap.hostPeerId === snap.blackPeerId
                    ? 'b'
                    : 'w';
              const endedSnap = applyAbandonmentToSnapshot(snap, hostColor);
              roomSnapshotRef.current = endedSnap;
              setRoomSnapshot(endedSnap);
              notifyRef.current(
                self?.role === 'player'
                  ? '对方已离开或断开连接，你已获胜'
                  : '房主已离开或断开连接，对局结束',
                'info'
              );
              return;
            }
            if (snap && snap.gamePhase === 'ended') {
              if (clientRef.current) {
                clientRef.current.destroy();
                clientRef.current = null;
              }
              notifyRef.current('房主已离开，当前对局已保留供复盘', 'info');
              return;
            }
            notifyRef.current('房主已离开，房间已关闭', 'info');
            leaveRoom();
          },
          onRoomClosed: () => {
            notifyRef.current('房主已离开，房间已关闭', 'info');
            leaveRoom();
          },
        },
        localBoardThemeRef.current,
        localPieceStyleRef.current
      );
      clientRef.current = client;
      client.start();
    },
    [nickname, setNickname, leaveRoom, clearJoinTimeout, handleRoomSnapshot, handleChatMessage]
  );

  const updateRoomConfig = useCallback((config: LanRoomConfig): boolean => {
    if (!hostRef.current) return false;
    const ok = hostRef.current.updateConfigLocal(config);
    if (ok) {
      notifyRef.current('房间设置已更新，双方需重新准备', 'success');
    } else {
      notifyRef.current('对局已开始，无法修改房间设置', 'info');
    }
    return ok;
  }, []);

  const syncAppearance = useCallback((theme: BoardThemeId, pieceStyle: PieceStyleId) => {
    localBoardThemeRef.current = theme;
    localPieceStyleRef.current = pieceStyle;
    if (hostRef.current) {
      hostRef.current.setAppearanceLocal(theme, pieceStyle);
    } else if (clientRef.current) {
      clientRef.current.setAppearance(theme, pieceStyle);
    }
  }, []);

  const tryMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (!roomSnapshot || !selfInfo || selfInfo.role !== 'player' || !selfInfo.color) {
        return false;
      }
      if (roomSnapshot.gamePhase !== 'playing' || roomSnapshot.resultText) return false;
      const turn = (roomSnapshot.fen.split(' ')[1] as PieceColor) || 'w';
      if (turn !== selfInfo.color) return false;

      if (hostRef.current) {
        return hostRef.current.tryLocalMove(from, to, promotion);
      }
      if (clientRef.current) {
        const test = new Chess(roomSnapshot.fen);
        try {
          const ok = test.move({ from, to, promotion: promotion || 'q' });
          if (!ok) return false;
          clientRef.current.tryMove(from, to, promotion);
          return true;
        } catch {
          return false;
        }
      }
      return false;
    },
    [roomSnapshot, selfInfo]
  );

  const setReady = useCallback((ready: boolean) => {
    if (hostRef.current) hostRef.current.setReadyLocal(ready);
    else clientRef.current?.setReady(ready);
  }, []);

  const resign = useCallback(() => {
    if (hostRef.current) hostRef.current.resignLocal();
    else clientRef.current?.resign();
  }, []);

  const resetGame = useCallback(() => {
    if (hostRef.current) hostRef.current.resetLocal();
    else clientRef.current?.reset();
  }, []);

  const respondReset = useCallback((accepted: boolean) => {
    if (hostRef.current) hostRef.current.respondResetLocal(accepted);
    else clientRef.current?.respondReset(accepted);
  }, []);

  const offerDraw = useCallback(() => {
    if (hostRef.current) hostRef.current.offerDrawLocal();
    else clientRef.current?.offerDraw();
  }, []);

  const respondDraw = useCallback((accepted: boolean) => {
    if (hostRef.current) hostRef.current.respondDrawLocal(accepted);
    else clientRef.current?.respondDraw(accepted);
  }, []);

  const offerTakeback = useCallback(() => {
    if (hostRef.current) hostRef.current.offerTakebackLocal();
    else clientRef.current?.offerTakeback();
  }, []);

  const respondTakeback = useCallback((accepted: boolean) => {
    if (hostRef.current) hostRef.current.respondTakebackLocal(accepted);
    else clientRef.current?.respondTakeback(accepted);
  }, []);

  const offerSwap = useCallback(() => {
    if (hostRef.current) hostRef.current.offerSwapLocal();
    else clientRef.current?.offerSwap();
  }, []);

  const respondSwap = useCallback((accepted: boolean) => {
    if (hostRef.current) hostRef.current.respondSwapLocal(accepted);
    else clientRef.current?.respondSwap(accepted);
  }, []);

  const sendChat = useCallback((text: string) => {
    if (hostRef.current) hostRef.current.sendChatLocal(text);
    else clientRef.current?.sendChat(text);
  }, []);

  return (
    <LanSessionContext.Provider
      value={{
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
      }}
    >
      {children}
    </LanSessionContext.Provider>
  );
};

export function useLanSession(): LanSessionContextValue {
  const ctx = useContext(LanSessionContext);
  if (!ctx) {
    throw new Error('useLanSession must be used within LanSessionProvider');
  }
  return ctx;
}
