import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Compass,
  CornerDownLeft,
  FolderOpen,
  Loader2,
  MoveUpRight,
  Pause,
  Play,
  RefreshCw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  EngineArrow,
  EngineBackendStatus,
  EngineEval,
  MoveClassification,
  MoveReviewData,
  ParsedGame,
  ParsedMove,
  PieceColor,
  PieceType,
  PositionAnalysis,
  UserSettings,
} from './types/chess';
import {
  KASPAROV_TOPALOV_PGN,
  classifyMove,
  computeMaterialFromFen,
  computeReviewSummary,
  countLegalMoves,
  generateMoveExplanation,
  isMaterialSacrifice,
  parsePgnGame,
  resolveEndgameOutcome,
  uciListToSan,
} from './utils/chessLogic';
import { ACCENT_COLORS, loadUserSettings, saveUserSettings } from './utils/settings';
import { fetchChessComPlayerAvatar } from './utils/publicChessApi';
import { fetchAiMoveCommentary } from './utils/aiCommentary';
import { sharedStockfish } from './utils/stockfishEngine';
import { playMoveFeedback, soundPlayer } from './utils/sound';
import { ChessBoard } from './components/ChessBoard';
import { PieceStyleProvider, preloadPieceStyle } from './components/ChessPieces';
import { EvalBar } from './components/EvalBar';
import { PlayerBar } from './components/PlayerBar';
import { EvalGraph } from './components/EvalGraph';
import { MoveList } from './components/MoveList';
import { ReviewSummary } from './components/ReviewSummary';
import { EngineAnalysisPanel } from './components/EngineAnalysisPanel';
import { GameInfoPanel } from './components/GameInfoPanel';
import { ImportModal } from './components/ImportModal';
import { SettingsModal } from './components/SettingsModal';
import { ToastBanner, type ToastMessage } from './components/ToastBanner';
import { ControlTip } from './components/ControlTip';
import { SidebarNav, type AppPage } from './components/SidebarNav';
import { PlaceholderPage, type PlayMode } from './components/PlaceholderPage';
import {
  PlayView,
  type ReviewReturnTarget,
  type SavedAiGameSnapshot,
} from './components/PlayView';
import { LanSessionProvider } from './contexts/LanSessionContext';

type RightTab = 'review' | 'analysis' | 'info';

export default function App() {
  const [settings, setSettings] = useState<UserSettings>(() => loadUserSettings());
  const [game, setGame] = useState<ParsedGame>(() =>
    parsePgnGame(KASPAROV_TOPALOV_PGN, 'kasparov-topalov-1999')
  );
  const [currentPly, setCurrentPly] = useState<number>(0);
  const [variationMoves, setVariationMoves] = useState<ParsedMove[]>([]);
  const [flipped, setFlipped] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [alwaysShowEngineArrows, setAlwaysShowEngineArrows] = useState(false);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [activePage, setActivePage] = useState<AppPage>('home');
  const [playMode, setPlayMode] = useState<PlayMode>('ai');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('flint_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<RightTab>('review');
  const [importOpen, setImportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [reviewReturnTarget, setReviewReturnTarget] = useState<ReviewReturnTarget | null>(null);
  const [pendingAiRestore, setPendingAiRestore] = useState<SavedAiGameSnapshot | null>(null);
  const reviewedGameIdsRef = useRef<Set<string>>(new Set());

  // Stockfish Live Analysis state
  const [engineEnabled, setEngineEnabled] = useState(true);
  const [engineDepth, setEngineDepth] = useState(15);
  const [multiPv, setMultiPv] = useState(3);
  const [engineStatus, setEngineStatus] = useState<EngineBackendStatus>('initializing');
  const [liveAnalysis, setLiveAnalysis] = useState<PositionAnalysis | null>(null);
  const [stabilizedArrowsState, setStabilizedArrowsState] = useState<{
    fen: string;
    arrows: EngineArrow[];
  }>({ fen: '', arrows: [] });
  const [previewBestMoveState, setPreviewBestMoveState] = useState<{
    fen: string;
    uci: string;
  } | null>(null);
  const [playerAvatars, setPlayerAvatars] = useState<{
    gameId: string;
    whiteAvatar?: string;
    blackAvatar?: string;
  }>({ gameId: 'kasparov-topalov-1999' });

  // Game Review state
  const [evalByPly, setEvalByPly] = useState<Record<number, EngineEval>>({
    0: { cp: 25, mate: null, depth: 0, pvUci: [], pvSan: [], multipv: 1 },
  });
  const [reviewByPly, setReviewByPly] = useState<Record<number, MoveReviewData>>({});
  const [isReviewing, setIsReviewing] = useState(false);
  const [isLoadingGame, setIsLoadingGame] = useState(false);
  const [reviewStatusText, setReviewStatusText] = useState('');
  const [reviewProgress, setReviewProgress] = useState({ done: 0, total: 0 });
  const reviewSessionRef = useRef(0);
  const evalRequestIdRef = useRef(0);

  // Optional on-demand BYO-Key AI move commentary cache keyed by `${gameId}:${ply}`
  const [aiCommentaryByKey, setAiCommentaryByKey] = useState<Record<string, string>>({});
  const [aiLoadingKey, setAiLoadingKey] = useState<string | null>(null);
  const [aiErrorByKey, setAiErrorByKey] = useState<Record<string, string>>({});

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveUserSettings(next);
      return next;
    });
  }, []);

  const showToast = useCallback((text: string, type: ToastMessage['type'] = 'error') => {
    const id = Date.now();
    setToast({ id, type, text });
  }, []);

  // Sync theme attribute (`data-theme`), `.dark` class, and dynamic accent tokens on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.classList.toggle('dark', settings.theme === 'dark');

    const accent = ACCENT_COLORS[settings.accentColor] || ACCENT_COLORS.green;
    root.style.setProperty('--accent-primary', accent.primary);
    root.style.setProperty('--accent-primary-hover', accent.hover);
  }, [settings.theme, settings.accentColor]);

  const themeSwitchRafRef = useRef<{ outer: number | null; inner: number | null }>({
    outer: null,
    inner: null,
  });

  useEffect(() => {
    const rafs = themeSwitchRafRef.current;
    return () => {
      if (rafs.outer !== null) cancelAnimationFrame(rafs.outer);
      if (rafs.inner !== null) cancelAnimationFrame(rafs.inner);
    };
  }, []);

  // Instant theme color switch (zero color transition; .theme-icon keeps its independent morph animation)
  const handleToggleTheme = useCallback(() => {
    const root = document.documentElement;
    const rafs = themeSwitchRafRef.current;
    if (rafs.outer !== null) cancelAnimationFrame(rafs.outer);
    if (rafs.inner !== null) cancelAnimationFrame(rafs.inner);

    root.setAttribute('data-theme-switching', 'true');
    setSettings((prev) => {
      const nextTheme: UserSettings['theme'] = prev.theme === 'dark' ? 'light' : 'dark';
      const next = { ...prev, theme: nextTheme };
      root.dataset.theme = nextTheme;
      root.classList.toggle('dark', nextTheme === 'dark');
      void root.offsetHeight;
      saveUserSettings(next);
      return next;
    });

    rafs.outer = requestAnimationFrame(() => {
      rafs.outer = null;
      rafs.inner = requestAnimationFrame(() => {
        rafs.inner = null;
        root.removeAttribute('data-theme-switching');
      });
    });
  }, []);

  const handleSelectPage = useCallback((page: AppPage) => {
    setActivePage(page);
    if (page !== 'review') {
      setIsAutoPlaying(false);
      setImportOpen(false);
      reviewSessionRef.current++;
      setIsReviewing(false);
      sharedStockfish.stopCurrentSearch().catch(() => {});
      if (page !== 'play') {
        setReviewReturnTarget(null);
      }
    }
  }, []);

  const handleToggleSidebarCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('flint_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const handleOpenPlayMode = useCallback(
    (mode: PlayMode) => {
      setPlayMode(mode);
      handleSelectPage('play');
    },
    [handleSelectPage]
  );

  // Sync sound setting
  useEffect(() => {
    soundPlayer.setEnabled(soundEnabled);
  }, [soundEnabled]);

  // Preload active piece style whenever it changes so switching sets feels crisp and flicker-free
  useEffect(() => {
    preloadPieceStyle(settings.pieceStyle);
  }, [settings.pieceStyle]);

  // Subscribe to Stockfish engine status, preload default piece SVGs & Lichess sounds
  useEffect(() => {
    preloadPieceStyle('cburnett');
    soundPlayer.preloadAll();
    const unsub = sharedStockfish.subscribeStatus(setEngineStatus);
    sharedStockfish.ensureReady().catch(() => {});
    return () => {
      unsub();
    };
  }, []);

  // Pre-cache per-ply board frame data once per game so rapid Next/Prev stepping is O(1)
  const gameFrameCache = useMemo(() => {
    const frames = new Array<{
      fen: string;
      lastMove: { from: string; to: string } | null;
      turn: 'w' | 'b';
      material: ReturnType<typeof computeMaterialFromFen>;
    }>(game.moves.length + 1);

    frames[0] = {
      fen: game.initialFen,
      lastMove: null,
      turn: (game.initialFen.split(' ')[1] as 'w' | 'b') || 'w',
      material: computeMaterialFromFen(game.initialFen),
    };

    for (let i = 0; i < game.moves.length; i++) {
      const m = game.moves[i];
      frames[i + 1] = {
        fen: m.fen,
        lastMove: { from: m.from, to: m.to },
        turn: (m.fen.split(' ')[1] as 'w' | 'b') || 'w',
        material: computeMaterialFromFen(m.fen),
      };
    }

    return frames;
  }, [game]);

  const activeVariationMove =
    variationMoves.length > 0 ? variationMoves[variationMoves.length - 1] : null;
  const cachedMainFrame =
    gameFrameCache[Math.max(0, Math.min(gameFrameCache.length - 1, currentPly))] ??
    gameFrameCache[0];

  const currentFen = activeVariationMove ? activeVariationMove.fen : cachedMainFrame.fen;
  const currentLastMove = activeVariationMove
    ? { from: activeVariationMove.from, to: activeVariationMove.to }
    : cachedMainFrame.lastMove;
  const currentTurn: 'w' | 'b' = activeVariationMove
    ? ((activeVariationMove.fen.split(' ')[1] as 'w' | 'b') || 'w')
    : cachedMainFrame.turn;
  const material = useMemo(
    () =>
      activeVariationMove
        ? computeMaterialFromFen(activeVariationMove.fen)
        : cachedMainFrame.material,
    [activeVariationMove, cachedMainFrame.material]
  );

  const currentClassification: MoveClassification | null = useMemo(() => {
    if (variationMoves.length > 0 || currentPly <= 0) return null;
    return reviewByPly[currentPly]?.classification ?? null;
  }, [variationMoves.length, currentPly, reviewByPly]);

  // Active evaluation for EvalBar
  const activeEval: EngineEval | undefined = useMemo(() => {
    if (liveAnalysis && liveAnalysis.fen === currentFen && liveAnalysis.lines.length > 0) {
      return liveAnalysis.lines[0];
    }
    if (variationMoves.length === 0) {
      return evalByPly[currentPly];
    }
    return undefined;
  }, [liveAnalysis, currentFen, variationMoves.length, evalByPly, currentPly]);

  const previewBestMoveUci =
    previewBestMoveState && previewBestMoveState.fen === currentFen
      ? previewBestMoveState.uci
      : null;

  // Displayed Engine Arrows (independent master switch never affects user right-click arrows/highlights)
  const displayedEngineArrows: EngineArrow[] = useMemo(() => {
    if (!settings.showEngineArrows) return [];

    if (activeTab === 'review' && previewBestMoveUci && previewBestMoveUci.length >= 4) {
      return [
        {
          uci: previewBestMoveUci,
          from: previewBestMoveUci.slice(0, 2),
          to: previewBestMoveUci.slice(2, 4),
          pvIndex: 1,
        },
      ];
    }

    if (!engineEnabled || stabilizedArrowsState.fen !== currentFen) return [];

    // Full candidate arrows in Engine Analysis tab, free exploration branch, or persistent arrows ON
    if (activeTab === 'analysis' || alwaysShowEngineArrows || variationMoves.length > 0) {
      return stabilizedArrowsState.arrows;
    }

    // Default Review mode: keep board clean on ordinary moves; show 1-2 refutation arrows on critical errors
    const isCriticalMistake =
      currentClassification === 'miss' ||
      currentClassification === 'blunder' ||
      currentClassification === 'mistake' ||
      currentClassification === 'inaccuracy';

    if (isCriticalMistake) {
      return stabilizedArrowsState.arrows.slice(0, 2);
    }

    return [];
  }, [
    settings.showEngineArrows,
    activeTab,
    previewBestMoveUci,
    engineEnabled,
    stabilizedArrowsState,
    currentFen,
    alwaysShowEngineArrows,
    currentClassification,
    variationMoves.length,
  ]);

  // Endgame outcome badge shown strictly on the game's final position
  const endgameOutcome = useMemo(() => {
    if (variationMoves.length > 0 || game.moves.length === 0 || currentPly !== game.moves.length) {
      return null;
    }
    return resolveEndgameOutcome(game.metadata, currentFen);
  }, [variationMoves.length, game.moves.length, game.metadata, currentPly, currentFen]);

  // Run debounced, cancellable Live Engine Analysis when on Review page so rapid stepping never lags or queues stale arrows
  useEffect(() => {
    const requestId = ++evalRequestIdRef.current;
    if (activePage !== 'review' || !engineEnabled || isReviewing) return;

    let cancelled = false;
    let searchStarted = false;
    let committedArrows = false;
    let rafId: number | null = null;
    let pendingAnalysis: PositionAnalysis | null = null;

    const toArrows = (analysis: PositionAnalysis): EngineArrow[] => {
      const seen = new Set<string>();
      const out: EngineArrow[] = [];
      for (const line of analysis.lines.slice(0, multiPv)) {
        const uci = line.pvUci[0];
        if (!uci || uci.length < 4) continue;
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const key = `${from}${to}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ uci, from, to, pvIndex: line.multipv || out.length + 1 });
      }
      return out;
    };

    const flushPending = () => {
      rafId = null;
      if (cancelled || requestId !== evalRequestIdRef.current || !pendingAnalysis) return;
      const analysis = pendingAnalysis;
      pendingAnalysis = null;
      if (analysis.fen !== currentFen) return;
      if (!committedArrows && analysis.depth >= 6 && analysis.lines.length >= multiPv) {
        committedArrows = true;
        setStabilizedArrowsState({ fen: currentFen, arrows: toArrows(analysis) });
      }
      startTransition(() => {
        if (requestId !== evalRequestIdRef.current) return;
        setLiveAnalysis(analysis);
        if (variationMoves.length === 0 && analysis.lines[0]) {
          setEvalByPly((prev) => ({
            ...prev,
            [currentPly]: analysis.lines[0],
          }));
        }
      });
    };

    // Debounce 280ms so rapid Next/Prev clicks, arrow keys, or scrubbing never pile up Stockfish searches
    const debounceTimer = setTimeout(() => {
      if (cancelled || requestId !== evalRequestIdRef.current) return;
      searchStarted = true;
      sharedStockfish
        .analyzePosition(currentFen, {
          depth: engineDepth,
          multiPv,
          onUpdate: (analysis) => {
            if (cancelled || requestId !== evalRequestIdRef.current || analysis.fen !== currentFen) {
              return;
            }
            pendingAnalysis = analysis;
            if (rafId === null) {
              rafId = requestAnimationFrame(flushPending);
            }
          },
        })
        .then((finalAnalysis) => {
          if (
            cancelled ||
            requestId !== evalRequestIdRef.current ||
            finalAnalysis.fen !== currentFen ||
            finalAnalysis.lines.length === 0
          ) {
            return;
          }
          if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
          }
          pendingAnalysis = null;
          setStabilizedArrowsState({ fen: currentFen, arrows: toArrows(finalAnalysis) });
          startTransition(() => {
            if (requestId !== evalRequestIdRef.current) return;
            setLiveAnalysis(finalAnalysis);
            if (variationMoves.length === 0 && finalAnalysis.lines[0]) {
              setEvalByPly((prev) => ({
                ...prev,
                [currentPly]: finalAnalysis.lines[0],
              }));
            }
          });
        })
        .catch(() => {});
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(debounceTimer);
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (searchStarted) {
        sharedStockfish.stopCurrentSearch().catch(() => {});
      }
    };
  }, [activePage, currentFen, engineEnabled, engineDepth, multiPv, isReviewing, currentPly, variationMoves.length]);

  const playMoveSoundForPly = useCallback(
    (ply: number) => {
      if (ply <= 0) return;
      const m = game.moves[ply - 1];
      if (!m) return;
      playMoveFeedback({
        isCheckmate: m.isCheckmate,
        isCapture: Boolean(m.captured),
        isCheck: m.isCheck,
        isCastle: m.flags.includes('k') || m.flags.includes('q'),
        isPromotion: Boolean(m.promotion),
      });
    },
    [game.moves]
  );

  const goToPly = useCallback(
    (targetPly: number, withSound = true) => {
      const clamped = Math.max(0, Math.min(game.moves.length, targetPly));
      setVariationMoves([]);
      setCurrentPly(clamped);
      if (withSound && clamped > 0) {
        playMoveSoundForPly(clamped);
      }
    },
    [game.moves.length, playMoveSoundForPly]
  );

  // Auto-play timer
  useEffect(() => {
    if (!isAutoPlaying) return;
    if (currentPly >= game.moves.length) {
      setIsAutoPlaying(false);
      return;
    }
    const id = setInterval(() => {
      setCurrentPly((prev) => {
        const next = prev + 1;
        if (next > game.moves.length) {
          setIsAutoPlaying(false);
          return prev;
        }
        playMoveSoundForPly(next);
        if (next === game.moves.length) {
          setIsAutoPlaying(false);
        }
        return next;
      });
    }, 900);
    return () => clearInterval(id);
  }, [isAutoPlaying, currentPly, game.moves.length, playMoveSoundForPly]);

  // Keyboard navigation (active only on Review page)
  useEffect(() => {
    if (activePage !== 'review') return;
    const handleKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || importOpen || settingsOpen) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsAutoPlaying(false);
        if (variationMoves.length > 0) {
          setVariationMoves((prev) => prev.slice(0, -1));
        } else {
          goToPly(currentPly - 1);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsAutoPlaying(false);
        goToPly(currentPly + 1);
      } else if (e.key === 'Home' || e.key === 'ArrowUp') {
        e.preventDefault();
        setIsAutoPlaying(false);
        goToPly(0, false);
      } else if (e.key === 'End' || e.key === 'ArrowDown') {
        e.preventDefault();
        setIsAutoPlaying(false);
        goToPly(game.moves.length);
      } else if (e.key === 'f' || e.key === 'F') {
        setFlipped((f) => !f);
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsAutoPlaying((p) => !p);
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activePage, currentPly, game.moves.length, goToPly, importOpen, settingsOpen, variationMoves.length]);

  // Interactive board moves (also enabled in Review mode for seamless free exploration branching)
  const handleBoardMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (isLoadingGame) return false;
      setIsAutoPlaying(false);
      const chess = new Chess(currentFen);
      try {
        const moveObj = chess.move({ from, to, promotion: promotion || 'q' });
        if (!moveObj) return false;

        const uci = `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`;

        if (variationMoves.length === 0 && currentPly < game.moves.length) {
          const nextMain = game.moves[currentPly];
          if (nextMain && nextMain.uci === uci) {
            goToPly(currentPly + 1);
            return true;
          }
        }

        playMoveFeedback({
          isCheckmate: chess.isCheckmate(),
          isGameOver: chess.isGameOver(),
          isCapture: Boolean(moveObj.captured),
          isCheck: chess.inCheck(),
          isCastle: moveObj.flags.includes('k') || moveObj.flags.includes('q'),
          isPromotion: Boolean(moveObj.promotion),
        });

        const newVarMove: ParsedMove = {
          ply: currentPly + variationMoves.length + 1,
          moveNumber: Math.floor((currentPly + variationMoves.length) / 2) + 1,
          color: moveObj.color,
          san: moveObj.san,
          uci,
          from: moveObj.from,
          to: moveObj.to,
          piece: moveObj.piece,
          captured: moveObj.captured,
          promotion: moveObj.promotion,
          flags: moveObj.flags,
          fen: chess.fen(),
          fenBefore: currentFen,
          isCheck: chess.inCheck(),
          isCheckmate: chess.isCheckmate(),
        };

        setVariationMoves((prev) => [...prev, newVarMove]);
        return true;
      } catch {
        return false;
      }
    },
    [isLoadingGame, currentFen, currentPly, game.moves, goToPly, variationMoves.length]
  );

  const handlePlayPvUci = useCallback(
    (uci: string) => {
      if (!uci || uci.length < 4) return;
      if (activeTab === 'review') {
        setActiveTab('analysis');
      }
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promo = uci.length > 4 ? (uci[4] as PieceType) : undefined;
      // Execute directly even when switching from review
      setIsAutoPlaying(false);
      const chess = new Chess(currentFen);
      try {
        const moveObj = chess.move({ from, to, promotion: promo || 'q' });
        if (!moveObj) return;
        const moveUci = `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`;
        if (variationMoves.length === 0 && currentPly < game.moves.length) {
          const nextMain = game.moves[currentPly];
          if (nextMain && nextMain.uci === moveUci) {
            goToPly(currentPly + 1);
            return;
          }
        }
        playMoveFeedback({
          isCheckmate: chess.isCheckmate(),
          isGameOver: chess.isGameOver(),
          isCapture: Boolean(moveObj.captured),
          isCheck: chess.inCheck(),
          isCastle: moveObj.flags.includes('k') || moveObj.flags.includes('q'),
          isPromotion: Boolean(moveObj.promotion),
        });
        setVariationMoves((prev) => [
          ...prev,
          {
            ply: currentPly + variationMoves.length + 1,
            moveNumber: Math.floor((currentPly + variationMoves.length) / 2) + 1,
            color: moveObj.color,
            san: moveObj.san,
            uci: moveUci,
            from: moveObj.from,
            to: moveObj.to,
            piece: moveObj.piece,
            captured: moveObj.captured,
            promotion: moveObj.promotion,
            flags: moveObj.flags,
            fen: chess.fen(),
            fenBefore: currentFen,
            isCheck: chess.inCheck(),
            isCheckmate: chess.isCheckmate(),
          },
        ]);
      } catch {
        // ignore invalid PV
      }
    },
    [activeTab, currentFen, currentPly, game.moves, goToPly, variationMoves.length]
  );

  // Batch Game Review runner (auto-invoked on initial load & every game import)
  const runGameReview = useCallback(async (targetGame: ParsedGame) => {
    if (targetGame.moves.length === 0) return;

    const sessionId = ++reviewSessionRef.current;
    setIsReviewing(true);
    setReviewStatusText('正在准备 Stockfish 引擎…');
    setReviewProgress({ done: 0, total: targetGame.moves.length });

    // Yield one frame so the spinner & progress card paint immediately before analysis begins
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    if (reviewSessionRef.current !== sessionId) return;

    try {
      await sharedStockfish.stopCurrentSearch();
      if (reviewSessionRef.current !== sessionId) return;

      const reviewDepth = 10;
      const evalMap: Record<number, PositionAnalysis> = {};

      const initAnalysis = await sharedStockfish.analyzePosition(targetGame.initialFen, {
        depth: reviewDepth,
        multiPv: 2,
      });
      if (reviewSessionRef.current !== sessionId) return;

      evalMap[0] = initAnalysis;
      if (initAnalysis.lines[0]) {
        setEvalByPly((prev) => ({ ...prev, 0: initAnalysis.lines[0] }));
      }

      setReviewStatusText('Stockfish 深度分析中');
      let prevReview: MoveReviewData | null = null;

      for (let i = 0; i < targetGame.moves.length; i++) {
        if (reviewSessionRef.current !== sessionId) return;

        const move = targetGame.moves[i];
        const posAnalysis = await sharedStockfish.analyzePosition(move.fen, {
          depth: reviewDepth,
          multiPv: 2,
        });

        if (reviewSessionRef.current !== sessionId) return;

        evalMap[move.ply] = posAnalysis;
        const evalBefore = evalMap[move.ply - 1]?.lines[0] || {
          cp: 25,
          mate: null,
          depth: reviewDepth,
          pvUci: [],
          pvSan: [],
          multipv: 1,
        };
        const secondBestEval = evalMap[move.ply - 1]?.lines[1] ?? null;
        const evalAfter = posAnalysis.lines[0] || evalBefore;
        const bestMoveUci = evalMap[move.ply - 1]?.bestMoveUci || null;
        const bestMoveSan =
          bestMoveUci ? uciListToSan(move.fenBefore, [bestMoveUci])[0] || bestMoveUci : null;

        const sacrifice = isMaterialSacrifice(move.fenBefore, move.fen, move.color, {
          capturedByMover: move.captured,
          nextOpponentCaptured: targetGame.moves[i + 1]?.captured,
          movedToSquare: move.to,
          afterRecaptureFen: targetGame.moves[i + 2]?.fen,
        });
        const legalMoveCount = countLegalMoves(move.fenBefore);

        const classified = classifyMove({
          evalBefore,
          evalAfter,
          color: move.color,
          playedUci: move.uci,
          bestMoveUci,
          secondBestEval,
          moveNumber: move.moveNumber,
          legalMoveCount,
          isSacrifice: sacrifice,
          isCheck: move.isCheck,
          prevOpponentClassification: prevReview?.classification ?? null,
          prevOpponentWinLoss: prevReview?.winLoss ?? 0,
        });

        const reviewEntry: MoveReviewData = {
          ply: move.ply,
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
          isSacrifice: sacrifice,
        };
        reviewEntry.explanation = generateMoveExplanation(
          move,
          reviewEntry,
          targetGame.metadata.opening
        );

        prevReview = reviewEntry;
        setEvalByPly((prev) => ({ ...prev, [move.ply]: evalAfter }));
        setReviewByPly((prev) => ({ ...prev, [move.ply]: reviewEntry }));
        setReviewProgress({ done: i + 1, total: targetGame.moves.length });

        // Yield back to the event loop between moves so UI stays crisp and responsive
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    } catch {
      if (reviewSessionRef.current === sessionId) {
        showToast('自动复盘计算中断，可点击重新分析', 'error');
      }
    } finally {
      if (reviewSessionRef.current === sessionId) {
        setIsReviewing(false);
        setReviewStatusText('');
      }
    }
  }, [showToast]);

  // Auto-trigger background review when entering Review page or loading a new game inside Review
  useEffect(() => {
    if (activePage !== 'review') return;
    if (reviewedGameIdsRef.current.has(game.id)) return;
    const timer = setTimeout(() => {
      reviewedGameIdsRef.current.add(game.id);
      runGameReview(game);
    }, 150);
    return () => {
      clearTimeout(timer);
      reviewSessionRef.current++;
    };
  }, [activePage, game, runGameReview]);

  const handleCancelReview = useCallback(() => {
    reviewSessionRef.current++;
    sharedStockfish.stopCurrentSearch().catch(() => {});
    setIsReviewing(false);
    setReviewStatusText('');
  }, []);

  const reviewSummary = useMemo(() => {
    if (Object.keys(reviewByPly).length === 0) return null;
    return computeReviewSummary(reviewByPly, game.moves);
  }, [reviewByPly, game.moves]);

  const handleJumpNextClassification = useCallback(
    (types: MoveClassification[], color?: PieceColor) => {
      const matchingPlies = game.moves
        .filter((m) => {
          if (color && m.color !== color) return false;
          const rev = reviewByPly[m.ply];
          return rev && types.includes(rev.classification);
        })
        .map((m) => m.ply);

      if (matchingPlies.length === 0) {
        showToast('当前对局中没有该类型的着法', 'info');
        return;
      }

      const nextAfterCurrent = matchingPlies.find((p) => p > currentPly);
      goToPly(nextAfterCurrent ?? matchingPlies[0]);
    },
    [currentPly, game.moves, goToPly, reviewByPly, showToast]
  );

  // Load new PGN game (flips immediately into loading state, yields a frame, then parses & starts review)
  const handleLoadPgn = useCallback(
    async (
      rawPgn: string,
      title?: string,
      importInfo?: {
        source: 'chesscom' | 'lichess' | 'preset' | 'pgn';
        whiteUser?: string;
        blackUser?: string;
        perspectiveColor?: 'w' | 'b';
      }
    ) => {
      setIsLoadingGame(true);
      setReviewStatusText('正在解析棋谱…');
      // Yield one frame so spinners & disabled states paint immediately before PGN parsing
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

      try {
        reviewSessionRef.current++;
        setIsReviewing(false);
        setIsAutoPlaying(false);
        const newId = `game-${Date.now()}`;
        const parsed = parsePgnGame(rawPgn, newId);
        parsed.metadata.source = importInfo?.source ?? 'pgn';
        if (importInfo?.perspectiveColor) {
          setFlipped(importInfo.perspectiveColor === 'b');
        }
        setGame(parsed);
        setPlayerAvatars({ gameId: newId });
        setCurrentPly(0);
        setVariationMoves([]);
        setReviewByPly({});
        setPreviewBestMoveState(null);
        setStabilizedArrowsState({ fen: '', arrows: [] });
        setEvalByPly({
          0: { cp: 25, mate: null, depth: 0, pvUci: [], pvSan: [], multipv: 1 },
        });
        setImportOpen(false);
        setReviewReturnTarget(null);
        setActiveTab('review');
        showToast(
          `已载入: ${title || `${parsed.metadata.white} vs ${parsed.metadata.black}`}，正在后台复盘`,
          'success'
        );

        if (importInfo?.source === 'chesscom') {
          const wUser = (importInfo.whiteUser || parsed.metadata.white).trim().toLowerCase();
          const bUser = (importInfo.blackUser || parsed.metadata.black).trim().toLowerCase();

          Promise.all([
            fetchChessComPlayerAvatar(wUser),
            fetchChessComPlayerAvatar(bUser),
          ]).then(([whiteAvatar, blackAvatar]) => {
            setPlayerAvatars((prev) =>
              prev.gameId === newId ? { gameId: newId, whiteAvatar, blackAvatar } : prev
            );
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'PGN 解析失败';
        showToast(msg, 'error');
      } finally {
        setIsLoadingGame(false);
        setReviewStatusText((prev) => (prev === '正在解析棋谱…' ? '' : prev));
      }
    },
    [showToast]
  );

  // One-click Review / Analysis jump from AI, LAN PK, or Custom Self-Play (keeps return target)
  const handleOpenReviewWithPgn = useCallback(
    (
      pgn: string,
      title: string,
      returnTarget?: ReviewReturnTarget,
      initialTab?: 'review' | 'analysis'
    ) => {
      handleLoadPgn(pgn, title, { source: 'pgn' });
      setReviewReturnTarget(returnTarget ?? null);
      if (initialTab) setActiveTab(initialTab);
      setActivePage('review');
      setIsAutoPlaying(false);
    },
    [handleLoadPgn]
  );

  const handleReturnFromReview = useCallback(() => {
    if (!reviewReturnTarget) return;
    const target = reviewReturnTarget;
    setIsAutoPlaying(false);
    setImportOpen(false);
    reviewSessionRef.current++;
    setIsReviewing(false);
    sharedStockfish.stopCurrentSearch().catch(() => {});
    if (target.mode === 'ai' && target.aiSnapshot) {
      setPendingAiRestore(target.aiSnapshot);
    }
    setPlayMode(target.mode);
    setReviewReturnTarget(null);
    setActivePage('play');
  }, [reviewReturnTarget]);

  const handleConsumeAiSnapshot = useCallback(() => {
    setPendingAiRestore(null);
  }, []);

  // Preview recommended move arrow in Review mode
  const handlePreviewBestMove = useCallback(
    (uci: string) => {
      setPreviewBestMoveState((prev) =>
        prev && prev.fen === currentFen && prev.uci === uci ? null : { fen: currentFen, uci }
      );
    },
    [currentFen]
  );

  const handleSelectPly = useCallback(
    (ply: number) => {
      setIsAutoPlaying(false);
      goToPly(ply);
    },
    [goToPly]
  );

  const handleExitVariation = useCallback(() => {
    setVariationMoves([]);
  }, []);

  const handleUndoVariationMove = useCallback(() => {
    setVariationMoves((prev) => prev.slice(0, -1));
  }, []);

  const currentAiKey = currentPly > 0 ? `${game.id}:${currentPly}` : '';
  const currentAiCommentary =
    variationMoves.length === 0 && currentAiKey ? aiCommentaryByKey[currentAiKey] ?? null : null;
  const currentAiLoading = Boolean(currentAiKey && aiLoadingKey === currentAiKey);
  const currentAiError =
    variationMoves.length === 0 && currentAiKey ? aiErrorByKey[currentAiKey] ?? null : null;

  const handleRequestAiCommentary = useCallback(async () => {
    if (variationMoves.length > 0 || currentPly <= 0) return;
    const move = game.moves[currentPly - 1];
    const review = reviewByPly[currentPly];
    if (!move || !review) return;

    const key = `${game.id}:${currentPly}`;
    if (aiLoadingKey === key) return;

    setAiLoadingKey(key);
    setAiErrorByKey((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

    try {
      const text = await fetchAiMoveCommentary(settings.aiReview, {
        move,
        review,
        openingName: game.metadata.opening,
      });
      setAiCommentaryByKey((prev) => ({ ...prev, [key]: text }));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'AI 点评请求失败，请检查配置后重试';
      setAiErrorByKey((prev) => ({ ...prev, [key]: message }));
    } finally {
      setAiLoadingKey((prev) => (prev === key ? null : prev));
    }
  }, [
    aiLoadingKey,
    currentPly,
    game.id,
    game.metadata.opening,
    game.moves,
    reviewByPly,
    settings.aiReview,
    variationMoves.length,
  ]);

  const handleStartCurrentReview = useCallback(() => {
    runGameReview(game);
  }, [runGameReview, game]);

  const topColor = flipped ? 'w' : 'b';
  const bottomColor = flipped ? 'b' : 'w';
  const activeAvatars = playerAvatars.gameId === game.id ? playerAvatars : undefined;
  const showImportedAvatars =
    game.metadata.source === 'chesscom' || game.metadata.source === 'lichess';

  const topPlayer = {
    name: topColor === 'w' ? game.metadata.white : game.metadata.black,
    elo: topColor === 'w' ? game.metadata.whiteElo : game.metadata.blackElo,
    avatarUrl: topColor === 'w' ? activeAvatars?.whiteAvatar : activeAvatars?.blackAvatar,
    captured: topColor === 'w' ? material.whiteCaptured : material.blackCaptured,
    advantage: topColor === 'w' ? material.whiteAdvantage : -material.whiteAdvantage,
    accuracy: reviewSummary
      ? topColor === 'w'
        ? reviewSummary.whiteAccuracy
        : reviewSummary.blackAccuracy
      : null,
  };

  const bottomPlayer = {
    name: bottomColor === 'w' ? game.metadata.white : game.metadata.black,
    elo: bottomColor === 'w' ? game.metadata.whiteElo : game.metadata.blackElo,
    avatarUrl: bottomColor === 'w' ? activeAvatars?.whiteAvatar : activeAvatars?.blackAvatar,
    captured: bottomColor === 'w' ? material.whiteCaptured : material.blackCaptured,
    advantage: bottomColor === 'w' ? material.whiteAdvantage : -material.whiteAdvantage,
    accuracy: reviewSummary
      ? bottomColor === 'w'
        ? reviewSummary.whiteAccuracy
        : reviewSummary.blackAccuracy
      : null,
  };

  const reviewPct =
    reviewProgress.total > 0
      ? Math.round((reviewProgress.done / reviewProgress.total) * 100)
      : 0;

  return (
    <LanSessionProvider onNotify={showToast}>
      <PieceStyleProvider style={settings.pieceStyle}>
        <div className="app-shell">
          <SidebarNav
            activePage={activePage}
            collapsed={sidebarCollapsed}
            mobileOpen={mobileNavOpen}
            onSelectPage={handleSelectPage}
            onToggleCollapse={handleToggleSidebarCollapse}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenMobile={() => setMobileNavOpen(true)}
            onCloseMobile={() => setMobileNavOpen(false)}
          />

          <div className="app-content-col">
            {activePage === 'play' ? (
              <PlayView
                playMode={playMode}
                boardTheme={settings.boardTheme}
                pieceStyle={settings.pieceStyle}
                moveInputMode={settings.moveInputMode}
                showEngineArrows={settings.showEngineArrows}
                showOpponentTheme={settings.showOpponentTheme}
                enablePremove={settings.enablePremove}
                restoreAiSnapshot={pendingAiRestore}
                onConsumeAiSnapshot={handleConsumeAiSnapshot}
                onChangePlayMode={setPlayMode}
                onOpenReviewWithPgn={handleOpenReviewWithPgn}
                onNotify={showToast}
              />
            ) : activePage !== 'review' ? (
              <PlaceholderPage
                page={activePage}
                onOpenPlayMode={handleOpenPlayMode}
                onGoToReview={() => handleSelectPage('review')}
              />
            ) : (
          <div className="app-review-shell" data-testid="page-review">
            {/* Slim Review Workspace Header (Import entry belongs strictly to Review page) */}
            <header className="review-topbar">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-sm font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0">
                  复盘
                </span>
                <span className="text-[var(--border-subtle)] hidden sm:inline" aria-hidden="true">
                  |
                </span>
                <span className="text-xs text-[var(--text-secondary)] truncate hidden sm:inline">
                  {game.metadata.white} vs {game.metadata.black}
                  {game.metadata.event && game.metadata.event !== 'Chess Game'
                    ? ` · ${game.metadata.event}`
                    : ''}
                </span>
                {(isLoadingGame || isReviewing) && (
                  <span
                    data-testid="header-review-progress"
                    className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-mono-tabular text-[var(--text-muted)] shrink-0"
                  >
                    <Loader2 className="w-3 h-3 animate-spin text-[var(--accent-green)]" />
                    {isLoadingGame
                      ? '正在解析棋谱…'
                      : reviewProgress.total > 0
                        ? `正在复盘 ${reviewProgress.done}/${reviewProgress.total} (${reviewPct}%)`
                        : reviewStatusText || '正在准备分析…'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {reviewReturnTarget && (
                  <button
                    type="button"
                    data-testid="review-return-btn"
                    onClick={handleReturnFromReview}
                    className="review-return-btn"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{reviewReturnTarget.label}</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="open-import-btn"
                  disabled={isLoadingGame}
                  onClick={() => setImportOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent-green)] hover:bg-[var(--accent-green-hover)] text-white text-xs font-semibold transition-colors duration-200 ease-in-out cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  导入对局
                </button>
              </div>
            </header>

            {/* Main Responsive Workspace */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row items-stretch justify-center gap-4 p-3 lg:px-5 lg:py-3 max-w-[1640px] w-full mx-auto">
        {/* Left Main Area: Eval Bar + Player Bars + Chessboard */}
        <section aria-label="棋盘区域" className="flex-1 min-h-0 min-w-0 flex items-center justify-center">
          <div
            className="flex flex-col w-full"
            style={{
              maxWidth: 'min(calc(100vw - 24px), calc(100vh - 135px), 840px)',
            }}
          >
            {/* Top Player Bar */}
            <div className="pl-9 sm:pl-[42px] min-w-0">
              <PlayerBar
                name={topPlayer.name}
                elo={topPlayer.elo}
                color={topColor}
                avatarUrl={topPlayer.avatarUrl}
                showAvatar={showImportedAvatars}
                capturedPieces={topPlayer.captured}
                materialAdvantage={topPlayer.advantage}
                isTurn={currentTurn === topColor}
                accuracy={topPlayer.accuracy}
              />
            </div>

            {/* Eval Bar + 8x8 ChessBoard exact height match */}
            <div className="flex items-stretch gap-2 sm:gap-2.5 w-full">
              <EvalBar evalObj={activeEval} flipped={flipped} />

              <div className="flex-1 min-w-0 aspect-square">
                <ChessBoard
                  fen={currentFen}
                  boardKey={game.id}
                  flipped={flipped}
                  boardTheme={settings.boardTheme}
                  moveInputMode={settings.moveInputMode}
                  interactive={!isLoadingGame}
                  lastMove={currentLastMove}
                  engineArrows={displayedEngineArrows}
                  showBestMoveArrow={displayedEngineArrows.length > 0}
                  classification={currentClassification}
                  classificationKey={currentPly}
                  endgameOutcome={endgameOutcome}
                  onMove={handleBoardMove}
                />
              </div>
            </div>

            {/* Free Exploration (Variation Branch) Banner */}
            {variationMoves.length > 0 && (
              <div
                data-testid="variation-exploration-banner"
                role="status"
                aria-live="polite"
                className="ml-9 sm:ml-[42px] mt-1.5 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-[var(--accent-green)]/45 bg-[var(--bg-elevated)] text-xs"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full bg-[var(--accent-green)] shrink-0" aria-hidden="true" />
                  <span className="font-semibold text-[var(--text-primary)] whitespace-nowrap">
                    正在自由推演
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] truncate">
                    {variationMoves.map((m) => m.san).join(' ')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="variation-undo-btn"
                    onClick={handleUndoVariationMove}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-medium transition-colors duration-200 ease-in-out cursor-pointer whitespace-nowrap"
                  >
                    <Undo2 className="w-3 h-3" aria-hidden="true" />
                    悔一步
                  </button>
                  <button
                    type="button"
                    data-testid="variation-return-main-btn"
                    onClick={handleExitVariation}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--accent-green)] hover:bg-[var(--accent-green-hover)] text-white font-semibold transition-colors duration-200 ease-in-out cursor-pointer whitespace-nowrap"
                  >
                    <CornerDownLeft className="w-3 h-3" aria-hidden="true" />
                    返回原路线
                  </button>
                </div>
              </div>
            )}

            {/* Bottom Player Bar */}
            <div className="pl-9 sm:pl-[42px] min-w-0">
              <PlayerBar
                name={bottomPlayer.name}
                elo={bottomPlayer.elo}
                color={bottomColor}
                avatarUrl={bottomPlayer.avatarUrl}
                showAvatar={showImportedAvatars}
                capturedPieces={bottomPlayer.captured}
                materialAdvantage={bottomPlayer.advantage}
                isTurn={currentTurn === bottomColor}
                accuracy={bottomPlayer.accuracy}
              />
            </div>
          </div>
        </section>

        {/* Right Analysis Panel */}
        <aside
          aria-label="分析与复盘面板"
          className="w-full lg:w-[440px] xl:w-[475px] shrink-0 flex flex-col gap-2.5 min-h-[540px] lg:min-h-0 lg:h-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-md p-2.5"
        >
          {/* Top Tabs */}
          <div
            role="tablist"
            className="grid grid-cols-3 gap-1 p-1 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)] shrink-0"
          >
            {(
              [
                { id: 'review', label: '复盘 (Review)' },
                { id: 'analysis', label: '引擎分析' },
                { id: 'info', label: '对局信息' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-1.5 px-2 rounded-xs text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
                  activeTab === tab.id
                    ? 'bg-[var(--bg-panel)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Active Tab Content */}
          <div className="shrink-0 max-h-[495px] overflow-y-auto pr-0.5">
            {activeTab === 'review' && (
              <ReviewSummary
                moves={game.moves}
                currentPly={currentPly}
                reviewByPly={reviewByPly}
                summary={reviewSummary}
                isReviewing={isReviewing}
                isLoadingGame={isLoadingGame}
                reviewStatusText={reviewStatusText}
                reviewProgress={reviewProgress}
                onStartReview={handleStartCurrentReview}
                onCancelReview={handleCancelReview}
                onJumpToPly={handleSelectPly}
                onJumpNextClassification={handleJumpNextClassification}
                onPreviewBestMove={handlePreviewBestMove}
                previewBestMoveUci={previewBestMoveUci}
                whiteName={game.metadata.white}
                blackName={game.metadata.black}
                openingName={game.metadata.opening}
                aiReviewEnabled={settings.aiReview.enabled}
                aiCommentary={currentAiCommentary}
                aiLoading={currentAiLoading}
                aiError={currentAiError}
                onRequestAiCommentary={handleRequestAiCommentary}
              />
            )}

            {activeTab === 'analysis' && (
              <EngineAnalysisPanel
                enabled={engineEnabled}
                onToggleEnabled={setEngineEnabled}
                depth={engineDepth}
                onChangeDepth={setEngineDepth}
                multiPv={multiPv}
                onChangeMultiPv={setMultiPv}
                status={engineStatus}
                analysis={liveAnalysis}
                onPlayPvMove={handlePlayPvUci}
              />
            )}

            {activeTab === 'info' && (
              <GameInfoPanel metadata={game.metadata} currentFen={currentFen} pgn={game.pgn} />
            )}
          </div>

          {/* Evaluation Graph */}
          <div className="shrink-0">
            <EvalGraph
              moves={game.moves}
              evalByPly={evalByPly}
              reviewByPly={reviewByPly}
              currentPly={currentPly}
              onSelectPly={handleSelectPly}
            />
          </div>

          {/* Move List */}
          <MoveList
            moves={game.moves}
            currentPly={currentPly}
            reviewByPly={reviewByPly}
            variationMoves={variationMoves}
            onSelectPly={handleSelectPly}
            onExitVariation={handleExitVariation}
          />

          {/* Bottom Transport Controls */}
          <div className="flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-[var(--border-subtle)] shrink-0">
            <div className="flex items-center gap-1">
              <ControlTip label="回到开局" shortcut="Home">
                <button
                  type="button"
                  aria-label="回到开局"
                  disabled={currentPly === 0 && variationMoves.length === 0}
                  onClick={() => {
                    setIsAutoPlaying(false);
                    goToPly(0, false);
                  }}
                  className="p-2 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] disabled:opacity-40 text-[var(--text-primary)] transition-colors cursor-pointer disabled:cursor-default"
                >
                  <ChevronFirst className="w-4 h-4" />
                </button>
              </ControlTip>

              <ControlTip label="上一步" shortcut="←">
                <button
                  type="button"
                  aria-label="上一步"
                  disabled={currentPly === 0 && variationMoves.length === 0}
                  onClick={() => {
                    setIsAutoPlaying(false);
                    if (variationMoves.length > 0) {
                      setVariationMoves((prev) => prev.slice(0, -1));
                    } else {
                      goToPly(currentPly - 1);
                    }
                  }}
                  className="p-2 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] disabled:opacity-40 text-[var(--text-primary)] transition-colors cursor-pointer disabled:cursor-default"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </ControlTip>

              <ControlTip label={isAutoPlaying ? '暂停播放' : '自动播放'} shortcut="Space">
                <button
                  type="button"
                  aria-label={isAutoPlaying ? '暂停自动播放' : '自动播放'}
                  onClick={() => setIsAutoPlaying((p) => !p)}
                  className={`p-2 rounded transition-colors cursor-pointer ${
                    isAutoPlaying
                      ? 'bg-[var(--accent-green)] text-white'
                      : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  }`}
                >
                  {isAutoPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
              </ControlTip>

              <ControlTip label="下一步" shortcut="→">
                <button
                  type="button"
                  aria-label="下一步"
                  disabled={currentPly >= game.moves.length && variationMoves.length === 0}
                  onClick={() => {
                    setIsAutoPlaying(false);
                    goToPly(currentPly + 1);
                  }}
                  className="p-2 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] disabled:opacity-40 text-[var(--text-primary)] transition-colors cursor-pointer disabled:cursor-default"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </ControlTip>

              <ControlTip label="跳到终局" shortcut="End">
                <button
                  type="button"
                  aria-label="跳到终局"
                  disabled={currentPly >= game.moves.length && variationMoves.length === 0}
                  onClick={() => {
                    setIsAutoPlaying(false);
                    goToPly(game.moves.length);
                  }}
                  className="p-2 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] disabled:opacity-40 text-[var(--text-primary)] transition-colors cursor-pointer disabled:cursor-default"
                >
                  <ChevronLast className="w-4 h-4" />
                </button>
              </ControlTip>
            </div>

            <div className="flex items-center gap-1">
              <ControlTip label={settings.showEngineArrows ? '隐藏引擎推荐箭头' : '显示引擎推荐箭头'}>
                <button
                  type="button"
                  data-testid="toggle-engine-arrows-btn"
                  aria-label={settings.showEngineArrows ? '关闭引擎箭头' : '开启引擎箭头'}
                  aria-pressed={settings.showEngineArrows}
                  onClick={() => updateSettings({ showEngineArrows: !settings.showEngineArrows })}
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    settings.showEngineArrows
                      ? 'bg-[var(--bg-elevated)] text-[var(--accent-green)] border border-[var(--accent-green)]/40'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent opacity-70'
                  }`}
                >
                  <MoveUpRight className="w-3.5 h-3.5" />
                  <span>引擎箭头</span>
                </button>
              </ControlTip>

              <ControlTip
                label={
                  !settings.showEngineArrows
                    ? '请先开启引擎箭头'
                    : alwaysShowEngineArrows
                      ? '箭头模式：常驻显示'
                      : '箭头模式：仅关键回合'
                }
                align="right"
              >
                <button
                  type="button"
                  data-testid="toggle-always-arrows-btn"
                  disabled={!settings.showEngineArrows}
                  aria-label={alwaysShowEngineArrows ? '恢复仅关键回合显示引擎箭头' : '常驻显示引擎推荐箭头'}
                  aria-pressed={alwaysShowEngineArrows}
                  onClick={() => setAlwaysShowEngineArrows((s) => !s)}
                  className={`p-2 rounded border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-default ${
                    settings.showEngineArrows && alwaysShowEngineArrows
                      ? 'bg-[var(--bg-elevated)] text-[var(--accent-green)] border-[var(--accent-green)]/40'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border-transparent'
                  }`}
                >
                  <Compass className="w-4 h-4" />
                </button>
              </ControlTip>

              <ControlTip label="翻转棋盘" shortcut="F" align="right">
                <button
                  type="button"
                  aria-label="翻转棋盘"
                  onClick={() => setFlipped((f) => !f)}
                  className="p-2 rounded border border-transparent bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </ControlTip>

              <ControlTip label={soundEnabled ? '关闭音效' : '开启音效'} align="right">
                <button
                  type="button"
                  aria-label={soundEnabled ? '关闭音效' : '开启音效'}
                  onClick={() => setSoundEnabled((s) => !s)}
                  className="p-2 rounded border border-transparent bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
              </ControlTip>
            </div>
          </div>
        </aside>
      </main>

      <ImportModal
        open={importOpen}
        isLoadingGame={isLoadingGame}
        onClose={() => setImportOpen(false)}
        onLoadPgn={handleLoadPgn}
        onError={(msg) => showToast(msg, 'error')}
      />
          </div>
        )}
      </div>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        soundEnabled={soundEnabled}
        onUpdateSettings={updateSettings}
        onToggleTheme={handleToggleTheme}
        onToggleSound={() => setSoundEnabled((s) => !s)}
        onClose={() => setSettingsOpen(false)}
      />

        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
        </div>
      </PieceStyleProvider>
    </LanSessionProvider>
  );
}
