import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Compass,
  FolderOpen,
  Loader2,
  Moon,
  MoveUpRight,
  Pause,
  Play,
  RefreshCw,
  Settings,
  Sun,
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
import { sharedStockfish } from './utils/stockfishEngine';
import { soundPlayer } from './utils/sound';
import { ChessBoard } from './components/ChessBoard';
import { preloadCburnettPieces } from './components/ChessPieces';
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
  const [activeTab, setActiveTab] = useState<RightTab>('review');
  const [importOpen, setImportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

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
  const [reviewProgress, setReviewProgress] = useState({ done: 0, total: 0 });
  const reviewSessionRef = useRef(0);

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
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  // Sync theme class & dynamic accent color tokens on <html> (no wildcard transitions)
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');

    const accent = ACCENT_COLORS[settings.accentColor] || ACCENT_COLORS.olive;
    root.style.setProperty('--accent-primary', accent.primary);
    root.style.setProperty('--accent-primary-hover', accent.hover);
  }, [settings.theme, settings.accentColor]);

  // Bidirectional 480ms circular reveal theme switch:
  // to-dark expands ::view-transition-new(root) from button center -> full screen
  // to-light shrinks ::view-transition-old(root) from full screen -> button center
  const handleToggleTheme = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      const root = document.documentElement;
      const isCurrentlyDark = root.classList.contains('dark');
      const nextTheme: UserSettings['theme'] = isCurrentlyDark ? 'light' : 'dark';
      const dir = nextTheme === 'dark' ? 'to-dark' : 'to-light';
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const docWithVt = document as Document & {
        startViewTransition?: (cb: () => void) => {
          ready: Promise<void>;
          finished: Promise<void>;
        };
      };

      if (reducedMotion || typeof docWithVt.startViewTransition !== 'function') {
        root.classList.toggle('dark', nextTheme === 'dark');
        updateSettings({ theme: nextTheme });
        return;
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      root.dataset.themeDir = dir;
      root.dataset.themeSwitching = 'true';

      const transition = docWithVt.startViewTransition(() => {
        root.classList.toggle('dark', nextTheme === 'dark');
      });

      const cleanup = () => {
        delete root.dataset.themeDir;
        delete root.dataset.themeSwitching;
        updateSettings({ theme: nextTheme });
      };

      transition.ready
        .then(() => {
          const isToDark = dir === 'to-dark';
          root.animate(
            {
              clipPath: isToDark
                ? [
                    `circle(0px at ${x}px ${y}px)`,
                    `circle(${endRadius}px at ${x}px ${y}px)`,
                  ]
                : [
                    `circle(${endRadius}px at ${x}px ${y}px)`,
                    `circle(0px at ${x}px ${y}px)`,
                  ],
            },
            {
              duration: 480,
              easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
              fill: 'forwards',
              pseudoElement: isToDark
                ? '::view-transition-new(root)'
                : '::view-transition-old(root)',
            }
          );
        })
        .catch(() => {});

      transition.finished.then(cleanup, cleanup);
    },
    [updateSettings]
  );

  // Sync sound setting
  useEffect(() => {
    soundPlayer.setEnabled(soundEnabled);
  }, [soundEnabled]);

  // Subscribe to Stockfish engine status, preload cburnett piece SVGs & Lichess sounds
  useEffect(() => {
    preloadCburnettPieces();
    soundPlayer.preloadAll();
    const unsub = sharedStockfish.subscribeStatus(setEngineStatus);
    sharedStockfish.ensureReady().catch(() => {});
    return () => {
      unsub();
    };
  }, []);

  // Derived active FEN & last move
  const currentFen = useMemo(() => {
    if (variationMoves.length > 0) {
      return variationMoves[variationMoves.length - 1].fen;
    }
    if (currentPly <= 0) return game.initialFen;
    return game.moves[currentPly - 1]?.fen || game.initialFen;
  }, [game, currentPly, variationMoves]);

  const currentLastMove = useMemo(() => {
    if (variationMoves.length > 0) {
      const m = variationMoves[variationMoves.length - 1];
      return { from: m.from, to: m.to };
    }
    if (currentPly <= 0) return null;
    const m = game.moves[currentPly - 1];
    return m ? { from: m.from, to: m.to } : null;
  }, [game, currentPly, variationMoves]);

  const currentTurn = useMemo(() => {
    return (currentFen.split(' ')[1] as 'w' | 'b') || 'w';
  }, [currentFen]);

  const material = useMemo(() => computeMaterialFromFen(currentFen), [currentFen]);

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

    // Full candidate arrows in Engine Analysis tab or when user explicitly toggles persistent arrows ON
    if (activeTab === 'analysis' || alwaysShowEngineArrows) {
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
  ]);

  // Endgame outcome badge shown strictly on the game's final position
  const endgameOutcome = useMemo(() => {
    if (variationMoves.length > 0 || game.moves.length === 0 || currentPly !== game.moves.length) {
      return null;
    }
    return resolveEndgameOutcome(game.metadata, currentFen);
  }, [variationMoves.length, game.moves.length, game.metadata, currentPly, currentFen]);

  // Run Live Engine Analysis when not actively running background review
  useEffect(() => {
    if (!engineEnabled || isReviewing) return;

    let cancelled = false;
    let committedAtDepth8 = false;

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

    // Delay live engine search past the 200ms FLIP piece slide so animation frames stay completely unblocked
    const timer = setTimeout(() => {
      sharedStockfish
        .analyzePosition(currentFen, {
          depth: engineDepth,
          multiPv,
          onUpdate: (analysis) => {
            if (cancelled) return;
            startTransition(() => {
              setLiveAnalysis(analysis);
              // Stabilize multi-PV arrows: only reveal once depth >= 8 is reached so they never flicker
              if (analysis.depth >= 8 && analysis.lines.length > 0 && !committedAtDepth8) {
                committedAtDepth8 = true;
                setStabilizedArrowsState({ fen: currentFen, arrows: toArrows(analysis) });
              }
              if (variationMoves.length === 0 && analysis.lines[0]) {
                setEvalByPly((prev) => ({
                  ...prev,
                  [currentPly]: analysis.lines[0],
                }));
              }
            });
          },
        })
        .then((finalAnalysis) => {
          if (cancelled || finalAnalysis.lines.length === 0) return;
          startTransition(() => {
            setLiveAnalysis(finalAnalysis);
            setStabilizedArrowsState({ fen: currentFen, arrows: toArrows(finalAnalysis) });
            if (variationMoves.length === 0 && finalAnalysis.lines[0]) {
              setEvalByPly((prev) => ({
                ...prev,
                [currentPly]: finalAnalysis.lines[0],
              }));
            }
          });
        })
        .catch(() => {});
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [currentFen, engineEnabled, engineDepth, multiPv, isReviewing, currentPly, variationMoves.length]);

  const playMoveSoundForPly = useCallback(
    (ply: number) => {
      if (ply <= 0) return;
      const m = game.moves[ply - 1];
      if (!m) return;
      if (m.isCheckmate) soundPlayer.playMove('end');
      else if (m.isCheck) soundPlayer.playMove('check');
      else if (m.promotion) soundPlayer.playMove('promote');
      else if (m.captured) soundPlayer.playMove('capture');
      else if (m.flags.includes('k') || m.flags.includes('q')) soundPlayer.playMove('castle');
      else soundPlayer.playMove('move');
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

  // Keyboard navigation
  useEffect(() => {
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
  }, [currentPly, game.moves.length, goToPly, importOpen, settingsOpen, variationMoves.length]);

  // Interactive board moves (locked in Review mode)
  const handleBoardMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (activeTab === 'review') return false;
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

        if (chess.isCheckmate()) soundPlayer.playMove('end');
        else if (chess.inCheck()) soundPlayer.playMove('check');
        else if (moveObj.promotion) soundPlayer.playMove('promote');
        else if (moveObj.captured) soundPlayer.playMove('capture');
        else if (moveObj.flags.includes('k') || moveObj.flags.includes('q'))
          soundPlayer.playMove('castle');
        else soundPlayer.playMove('move');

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
    [activeTab, currentFen, currentPly, game.moves, goToPly, variationMoves.length]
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
        if (chess.isCheckmate()) soundPlayer.playMove('end');
        else if (chess.inCheck()) soundPlayer.playMove('check');
        else if (moveObj.promotion) soundPlayer.playMove('promote');
        else if (moveObj.captured) soundPlayer.playMove('capture');
        else if (moveObj.flags.includes('k') || moveObj.flags.includes('q'))
          soundPlayer.playMove('castle');
        else soundPlayer.playMove('move');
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
    setReviewProgress({ done: 0, total: targetGame.moves.length });

    try {
      await sharedStockfish.stopCurrentSearch();
      if (reviewSessionRef.current !== sessionId) return;

      const reviewDepth = 6;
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

        const sacrifice = isMaterialSacrifice(move.fenBefore, move.fen, move.color);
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
      }
    } catch {
      if (reviewSessionRef.current === sessionId) {
        showToast('自动复盘计算中断，可点击重新分析', 'error');
      }
    } finally {
      if (reviewSessionRef.current === sessionId) {
        setIsReviewing(false);
      }
    }
  }, [showToast]);

  // Auto-trigger background review whenever game.id changes (including first mount!)
  useEffect(() => {
    const timer = setTimeout(() => {
      runGameReview(game);
    }, 150);
    return () => {
      clearTimeout(timer);
      reviewSessionRef.current++;
    };
  }, [game, runGameReview]);

  const handleCancelReview = useCallback(() => {
    reviewSessionRef.current++;
    sharedStockfish.stopCurrentSearch().catch(() => {});
    setIsReviewing(false);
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

  // Load new PGN game (triggers auto-review via game state change, and fetches Chess.com avatars when applicable)
  const handleLoadPgn = useCallback(
    (
      rawPgn: string,
      title?: string,
      importInfo?: {
        source: 'chesscom' | 'lichess' | 'preset' | 'pgn';
        whiteUser?: string;
        blackUser?: string;
        perspectiveColor?: 'w' | 'b';
      }
    ) => {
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
        setActiveTab('review');
        showToast(
          `已载入: ${title || `${parsed.metadata.white} vs ${parsed.metadata.black}`}，正在后台复盘`,
          'success'
        );

        if (importInfo?.source === 'chesscom') {
          const wUser = (importInfo.whiteUser || parsed.metadata.white).trim().toLowerCase();
          const bUser = (importInfo.blackUser || parsed.metadata.black).trim().toLowerCase();

          const fetchAvatar = async (username: string): Promise<string | undefined> => {
            if (!username || username === '?' || username === 'white' || username === 'black') return undefined;
            try {
              const resp = await fetch(`/api/chesscom/player/${encodeURIComponent(username)}`);
              if (!resp.ok) return undefined;
              const json = (await resp.json()) as { avatar?: unknown };
              return typeof json.avatar === 'string' && json.avatar.startsWith('http')
                ? json.avatar
                : undefined;
            } catch {
              return undefined;
            }
          };

          Promise.all([fetchAvatar(wUser), fetchAvatar(bUser)]).then(([whiteAvatar, blackAvatar]) => {
            setPlayerAvatars((prev) =>
              prev.gameId === newId ? { gameId: newId, whiteAvatar, blackAvatar } : prev
            );
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'PGN 解析失败';
        showToast(msg, 'error');
      }
    },
    [showToast]
  );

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
    <div className="min-h-screen lg:h-screen flex flex-col bg-[var(--bg-app)] text-[var(--text-primary)] lg:overflow-hidden">
      {/* Slim Top Header */}
      <header className="h-11 px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-sm font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0">
            Flint Chess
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
          {isReviewing && (
            <span
              data-testid="header-review-progress"
              className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-mono-tabular text-[var(--text-muted)] shrink-0"
            >
              <Loader2 className="w-3 h-3 animate-spin text-[var(--accent-green)]" />
              正在复盘 {reviewProgress.done}/{reviewProgress.total} ({reviewPct}%)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="open-import-btn"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent-green)] hover:bg-[var(--accent-green-hover)] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            导入对局
          </button>

          <ControlTip label="外观与棋盘设置" side="bottom" align="right">
            <button
              type="button"
              data-testid="open-settings-btn"
              aria-label="打开设置"
              onClick={() => setSettingsOpen(true)}
              className="p-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </ControlTip>

          <ControlTip label={settings.theme === 'dark' ? '切换浅色模式' : '切换深色模式'} side="bottom" align="right">
            <button
              type="button"
              data-testid="toggle-theme-btn"
              aria-label={settings.theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
              onClick={handleToggleTheme}
              className="relative inline-flex items-center justify-center w-[30px] h-[30px] rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-150 ease-out cursor-pointer overflow-hidden"
            >
              <Sun
                aria-hidden="true"
                data-testid="theme-icon-sun"
                className="w-4 h-4 absolute transition-[opacity,transform] duration-300 ease-out [transform:scale(1)_rotate(0deg)] opacity-100 dark:[transform:scale(0.75)_rotate(90deg)] dark:opacity-0"
              />
              <Moon
                aria-hidden="true"
                data-testid="theme-icon-moon"
                className="w-4 h-4 absolute transition-[opacity,transform] duration-300 ease-out [transform:scale(0.75)_rotate(-90deg)] opacity-0 dark:[transform:scale(1)_rotate(0deg)] dark:opacity-100"
              />
            </button>
          </ControlTip>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row items-stretch justify-center gap-4 p-3 lg:px-5 lg:py-3 max-w-[1440px] w-full mx-auto">
        {/* Left Main Area: Eval Bar + Player Bars + Chessboard */}
        <section aria-label="棋盘区域" className="flex-1 min-h-0 min-w-0 flex items-center justify-center">
          <div
            className="flex flex-col w-full"
            style={{
              maxWidth: 'min(calc(100vw - 24px), calc(100vh - 135px), 690px)',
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
                  interactive={activeTab !== 'review'}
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
          <div className="flex items-center justify-between gap-1 pt-1 border-t border-[var(--border-subtle)] shrink-0">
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
        onClose={() => setImportOpen(false)}
        onLoadPgn={handleLoadPgn}
        onError={(msg) => showToast(msg, 'error')}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onUpdateSettings={updateSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
