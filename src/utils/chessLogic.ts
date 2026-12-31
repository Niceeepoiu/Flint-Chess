import { Chess, Move } from 'chess.js';
import type {
  EndgameOutcome,
  EndgameReason,
  EngineEval,
  GameMetadata,
  ImportedGamePreview,
  MoveClassification,
  MoveReviewData,
  ParsedGame,
  ParsedMove,
  PieceColor,
  PieceType,
  ReviewSummaryStats,
} from '../types/chess';

export const KASPAROV_TOPALOV_PGN = `[Event "Hoogovens Group A"]
[Site "Wijk aan Zee NED"]
[Date "1999.01.20"]
[Round "4"]
[White "Garry Kasparov"]
[Black "Veselin Topalov"]
[Result "1-0"]
[ECO "B07"]
[WhiteElo "2812"]
[BlackElo "2700"]
[Opening "Pirc Defense"]

1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Be3 Bg7 5. Qd2 c6 6. f3 b5 7. Nge2 Nbd7 8. Bh6 Bxh6 9. Qxh6 Bb7 10. a3 e5 11. O-O-O Qe7 12. Kb1 a6 13. Nc1 O-O-O 14. Nb3 exd4 15. Rxd4 c5 16. Rd1 Nb6 17. g3 Kb8 18. Na5 Ba8 19. Bh3 d5 20. Qf4+ Ka7 21. Rhe1 d4 22. Nd5 Nbxd5 23. exd5 Qd6 24. Rxd4 cxd4 25. Re7+ Kb6 26. Qxd4+ Kxa5 27. b4+ Ka4 28. Qc3 Qxd5 29. Ra7 Bb7 30. Rxb7 Qc4 31. Qxf6 Kxa3 32. Qxa6+ Kxb4 33. c3+ Kxc3 34. Qa1+ Kd2 35. Qb2+ Kd1 36. Bf1 Rd2 37. Rd7 Rxd7 38. Bxc4 bxc4 39. Qxh8 Rd3 40. Qa8 c3 41. Qa4+ Ke1 42. f4 f5 43. Kc1 Rd2 44. Qa7 1-0`;

export const FISCHER_BYRNE_PGN = `[Event "Third Rosenwald Trophy"]
[Site "New York, NY USA"]
[Date "1956.10.17"]
[Round "8"]
[White "Donald Byrne"]
[Black "Robert James Fischer"]
[Result "0-1"]
[ECO "D97"]
[WhiteElo "2450"]
[BlackElo "2230"]
[Opening "Grünfeld Defense: Russian Variation"]

1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5 6. Qb3 dxc4 7. Qxc4 c6 8. e4 Nbd7 9. Rd1 Nb6 10. Qc5 Bg4 11. Bg5 Na4 12. Qa3 Nxc3 13. bxc3 Nxe4 14. Bxe7 Qb6 15. Bc4 Nxc3 16. Bc5 Rfe8+ 17. Kf1 Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6 24. Qb4 Ra4 25. Qxb6 Nxd1 26. h3 Rxa2 27. Kh2 Nxf2 28. Re1 Rxe1 29. Qd8+ Bf8 30. Nxe1 Bd5 31. Nf3 Ne4 32. Qb8 b5 33. h4 h5 34. Ne5 Kg7 35. Kg1 Bc5+ 36. Kf1 Ng3+ 37. Ke1 Bb4+ 38. Kd1 Bb3+ 39. Kc1 Ne2+ 40. Kb1 Nc3+ 41. Kc1 Rc2# 0-1`;

export const MORPHY_OPERA_PGN = `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[Round "?"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]
[ECO "C41"]
[WhiteElo "2600"]
[BlackElo "2000"]
[Opening "Philidor Defense"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

export const PRESET_CLASSIC_GAMES: ImportedGamePreview[] = [
  {
    id: 'preset-kasparov-1999',
    source: 'preset',
    white: 'Garry Kasparov',
    black: 'Veselin Topalov',
    whiteElo: '2812',
    blackElo: '2700',
    result: '1-0',
    timeControl: 'Classical',
    date: '1999-01-20',
    eco: 'B07',
    opening: 'Pirc Defense · Kasparov Immortal',
    pgn: KASPAROV_TOPALOV_PGN,
  },
  {
    id: 'preset-fischer-1956',
    source: 'preset',
    white: 'Donald Byrne',
    black: 'Robert James Fischer',
    whiteElo: '2450',
    blackElo: '2230',
    result: '0-1',
    timeControl: 'Classical',
    date: '1956-10-17',
    eco: 'D97',
    opening: 'Grünfeld Defense · Game of the Century',
    pgn: FISCHER_BYRNE_PGN,
  },
  {
    id: 'preset-morphy-1858',
    source: 'preset',
    white: 'Paul Morphy',
    black: 'Duke Karl / Count Isouard',
    whiteElo: '2600',
    blackElo: '2000',
    result: '1-0',
    timeControl: 'Casual',
    date: '1858-11-02',
    eco: 'C41',
    opening: 'Philidor Defense · Opera Game',
    pgn: MORPHY_OPERA_PGN,
  },
];

export function parsePgnGame(rawPgn: string, id = `game-${Date.now()}`): ParsedGame {
  const trimmed = rawPgn.trim();
  if (!trimmed) {
    throw new Error('PGN 内容不能为空');
  }

  const chess = new Chess();
  try {
    chess.loadPgn(trimmed, { strict: false });
  } catch {
    throw new Error('无法解析该 PGN 格式，请检查走法或标签是否合法');
  }

  const history = chess.history({ verbose: true }) as Move[];
  if (history.length === 0) {
    throw new Error('PGN 中未检测到有效走法');
  }

  const headers = chess.header();
  const initialFen =
    headers['FEN'] && headers['SetUp'] === '1'
      ? headers['FEN']
      : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const replay = new Chess(initialFen);
  const moves: ParsedMove[] = [];

  for (let i = 0; i < history.length; i++) {
    const h = history[i];
    const fenBefore = replay.fen();
    const moveObj = replay.move(h.san);
    const fenAfter = replay.fen();
    moves.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: moveObj.color,
      san: moveObj.san,
      uci: `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`,
      from: moveObj.from,
      to: moveObj.to,
      piece: moveObj.piece,
      captured: moveObj.captured,
      promotion: moveObj.promotion,
      flags: moveObj.flags,
      fen: fenAfter,
      fenBefore,
      isCheck: replay.inCheck(),
      isCheckmate: replay.isCheckmate(),
    });
  }

  const metadata: GameMetadata = {
    white: headers['White'] || 'White',
    black: headers['Black'] || 'Black',
    whiteElo: headers['WhiteElo'] || '—',
    blackElo: headers['BlackElo'] || '—',
    date: headers['Date'] || headers['UTCDate'] || '—',
    result: headers['Result'] || '*',
    eco: headers['ECO'] || '—',
    opening: headers['Opening'] || headers['ECOUrl'] || undefined,
    event: headers['Event'] || 'Chess Game',
    site: headers['Site'] || '—',
    timeControl: headers['TimeControl'] || undefined,
    termination: headers['Termination'] || undefined,
  };

  return {
    id,
    metadata,
    initialFen,
    moves,
    pgn: trimmed,
  };
}

export function resolveEndgameOutcome(
  metadata: Pick<GameMetadata, 'result' | 'termination'>,
  finalFen: string
): EndgameOutcome | null {
  try {
    const chess = new Chess(finalFen);
    if (chess.isCheckmate()) {
      const loser = chess.turn() as PieceColor;
      const winner: PieceColor = loser === 'w' ? 'b' : 'w';
      return {
        result: winner === 'w' ? '1-0' : '0-1',
        winner,
        loser,
        reason: 'checkmate',
      };
    }
    if (chess.isStalemate()) {
      return {
        result: '1/2-1/2',
        winner: null,
        loser: null,
        reason: 'stalemate',
      };
    }
    if (chess.isDraw()) {
      return {
        result: '1/2-1/2',
        winner: null,
        loser: null,
        reason: 'draw',
      };
    }
  } catch {
    // fall through to PGN metadata inspection
  }

  const rawResult = (metadata.result || '').trim();
  const term = (metadata.termination || '').toLowerCase();

  if (rawResult === '1/2-1/2' || rawResult === '½-½') {
    return {
      result: '1/2-1/2',
      winner: null,
      loser: null,
      reason: term.includes('stalemate') || term.includes('逼和') ? 'stalemate' : 'draw',
    };
  }

  if (rawResult === '1-0' || rawResult === '0-1') {
    const winner: PieceColor = rawResult === '1-0' ? 'w' : 'b';
    const loser: PieceColor = winner === 'w' ? 'b' : 'w';

    let reason: EndgameReason = 'resignation';
    if (/time\s*forfeit|on time|timeout|time\s*out|flag|超时/.test(term)) {
      reason = 'timeout';
    } else if (/abandon|disconnect|left\s+the\s+game|forfeit|断线|离开|掉线/.test(term)) {
      reason = 'abandonment';
    } else if (/checkmate|mate|将死|将杀/.test(term)) {
      reason = 'checkmate';
    } else if (/resign|投降|认输/.test(term)) {
      reason = 'resignation';
    }

    return {
      result: rawResult,
      winner,
      loser,
      reason,
    };
  }

  return null;
}

export interface MaterialSummary {
  whiteCaptured: PieceType[]; // pieces white has captured (i.e. black pieces missing)
  blackCaptured: PieceType[]; // pieces black has captured (i.e. white pieces missing)
  whiteAdvantage: number; // positive = white up material, negative = black up material
}

const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const STARTING_COUNTS: Record<PieceType, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
  k: 1,
};

export function computeMaterialFromFen(fen: string): MaterialSummary {
  const boardPart = fen.split(' ')[0] || '';
  const counts: Record<'w' | 'b', Record<PieceType, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };

  for (const ch of boardPart) {
    if (ch === '/' || (ch >= '1' && ch <= '8')) continue;
    const lower = ch.toLowerCase() as PieceType;
    if (!(lower in PIECE_VALUES)) continue;
    const color: PieceColor = ch === ch.toUpperCase() ? 'w' : 'b';
    counts[color][lower]++;
  }

  const order: PieceType[] = ['q', 'r', 'b', 'n', 'p'];
  const whiteCaptured: PieceType[] = [];
  const blackCaptured: PieceType[] = [];

  for (const pt of order) {
    const missingBlack = Math.max(0, STARTING_COUNTS[pt] - counts.b[pt]);
    for (let i = 0; i < missingBlack; i++) whiteCaptured.push(pt);
    const missingWhite = Math.max(0, STARTING_COUNTS[pt] - counts.w[pt]);
    for (let i = 0; i < missingWhite; i++) blackCaptured.push(pt);
  }

  let whiteMat = 0;
  let blackMat = 0;
  for (const pt of order) {
    whiteMat += counts.w[pt] * PIECE_VALUES[pt];
    blackMat += counts.b[pt] * PIECE_VALUES[pt];
  }

  return {
    whiteCaptured,
    blackCaptured,
    whiteAdvantage: whiteMat - blackMat,
  };
}

/**
 * Lichess standard centipawn-to-win-percentage conversion (from White's perspective, 0..100).
 */
export function evalToWinPercent(evalObj: Pick<EngineEval, 'cp' | 'mate'>): number {
  if (evalObj.mate !== null) {
    return evalObj.mate > 0 ? 100 : 0;
  }
  const cp = evalObj.cp ?? 0;
  const clamped = Math.max(-2000, Math.min(2000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Accuracy from win% loss (0..100). Uses Lichess accuracy formula.
 */
export function winLossToAccuracy(winPctLoss: number): number {
  const loss = Math.max(0, winPctLoss);
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

export function evalToEffectiveCp(evalObj: Pick<EngineEval, 'cp' | 'mate'>): number {
  if (evalObj.mate !== null) {
    if (evalObj.mate > 0) return 10000 - evalObj.mate * 50;
    return -10000 - evalObj.mate * 50;
  }
  return evalObj.cp ?? 0;
}

export function formatEvalScore(evalObj: Pick<EngineEval, 'cp' | 'mate'> | null | undefined): string {
  if (!evalObj) return '0.0';
  if (evalObj.mate !== null) {
    return evalObj.mate > 0 ? `M${evalObj.mate}` : `-M${Math.abs(evalObj.mate)}`;
  }
  const cp = evalObj.cp ?? 0;
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Returns White's visual percentage [4, 96] on the vertical evaluation bar.
 */
export function evalToBarPercent(evalObj: Pick<EngineEval, 'cp' | 'mate'> | null | undefined): number {
  if (!evalObj) return 50;
  if (evalObj.mate !== null) {
    return evalObj.mate > 0 ? 100 : 0;
  }
  const win = evalToWinPercent(evalObj);
  return Math.max(4, Math.min(96, win));
}

/**
 * Converts a UCI move sequence (e.g. ['e2e4', 'e7e5']) from a given FEN into SAN moves.
 */
export function uciListToSan(fen: string, uciMoves: string[]): string[] {
  const chess = new Chess(fen);
  const result: string[] = [];
  for (const uci of uciMoves) {
    if (!uci || uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? (uci[4] as PieceType) : undefined;
    try {
      const m = chess.move({ from, to, promotion });
      if (!m) break;
      result.push(m.san);
    } catch {
      break;
    }
  }
  return result;
}

export function countLegalMoves(fen: string): number {
  try {
    return new Chess(fen).moves().length;
  } catch {
    return 0;
  }
}

export function classifyMove(params: {
  evalBefore: EngineEval;
  evalAfter: EngineEval;
  color: PieceColor;
  playedUci: string;
  bestMoveUci: string | null;
  secondBestEval?: EngineEval | null;
  moveNumber: number;
  legalMoveCount?: number;
  isSacrifice?: boolean;
  isCheck?: boolean;
  prevOpponentClassification?: MoveClassification | null;
  prevOpponentWinLoss?: number;
}): {
  classification: MoveClassification;
  winPctBefore: number;
  winPctAfter: number;
  winLoss: number;
  cpLoss: number;
  accuracy: number;
} {
  const {
    evalBefore,
    evalAfter,
    color,
    playedUci,
    bestMoveUci,
    secondBestEval,
    moveNumber,
    legalMoveCount,
    isSacrifice,
    isCheck,
    prevOpponentClassification,
    prevOpponentWinLoss,
  } = params;

  const whiteWinBefore = evalToWinPercent(evalBefore);
  const whiteWinAfter = evalToWinPercent(evalAfter);

  const winPctBefore = color === 'w' ? whiteWinBefore : 100 - whiteWinBefore;
  const winPctAfter = color === 'w' ? whiteWinAfter : 100 - whiteWinAfter;

  // Forced move (only 1 legal move by chess rules): never penalized in accuracy
  if (legalMoveCount === 1) {
    return {
      classification: 'forced',
      winPctBefore,
      winPctAfter,
      winLoss: 0,
      cpLoss: 0,
      accuracy: 100,
    };
  }

  const winLoss = Math.max(0, winPctBefore - winPctAfter);

  const cpBefore = evalToEffectiveCp(evalBefore);
  const cpAfter = evalToEffectiveCp(evalAfter);
  const cpLoss = Math.max(0, color === 'w' ? cpBefore - cpAfter : cpAfter - cpBefore);

  const accuracy = winLossToAccuracy(winLoss);
  const isEngineBest = bestMoveUci !== null && playedUci === bestMoveUci;

  const moverEvalBeforeCp = color === 'w' ? cpBefore : -cpBefore;
  const moverEvalAfterCp = color === 'w' ? cpAfter : -cpAfter;
  const moverHadForcedMate =
    evalBefore.mate !== null &&
    ((color === 'w' && evalBefore.mate > 0) || (color === 'b' && evalBefore.mate < 0));

  // Check if there was a meaningful gap to 2nd best move (Great & Brilliant move detection)
  let onlyGoodMove = false;
  let clearlyBetterThanSecond = isEngineBest || cpLoss <= 15;
  if (secondBestEval) {
    const secondWinWhite = evalToWinPercent(secondBestEval);
    const secondWinMover = color === 'w' ? secondWinWhite : 100 - secondWinWhite;
    const secondCpWhite = evalToEffectiveCp(secondBestEval);
    const secondCpMover = color === 'w' ? secondCpWhite : -secondCpWhite;
    if (isEngineBest && winPctAfter - secondWinMover >= 12 && winPctAfter >= 40) {
      onlyGoodMove = true;
    }
    clearlyBetterThanSecond =
      winPctAfter - secondWinMover >= 5 || moverEvalAfterCp - secondCpMover >= 60;
  }

  const notCrushingBefore = !moverHadForcedMate && moverEvalBeforeCp <= 500;
  const isNearBestForBrilliant = isEngineBest || cpLoss <= 25;

  const opponentGaveChance =
    prevOpponentClassification === 'blunder' ||
    prevOpponentClassification === 'mistake' ||
    prevOpponentClassification === 'miss' ||
    (prevOpponentWinLoss ?? 0) >= 11;

  let classification: MoveClassification;

  if (moveNumber <= 4 && winLoss <= 2.5) {
    classification = 'book';
  } else if (
    moveNumber >= 5 &&
    isSacrifice &&
    isNearBestForBrilliant &&
    winPctAfter >= 48 &&
    notCrushingBefore &&
    clearlyBetterThanSecond
  ) {
    classification = 'brilliant';
  } else if (onlyGoodMove) {
    classification = 'great';
  } else if (isEngineBest || winLoss <= 0.8) {
    classification = 'best';
  } else if (
    !isEngineBest &&
    (opponentGaveChance || winPctBefore >= 76) &&
    ((winLoss >= 7 && winLoss <= 42 && winPctAfter >= 42) ||
      (moverHadForcedMate && evalAfter.mate === null && winPctAfter >= 42))
  ) {
    classification = 'miss';
  } else if (
    !isEngineBest &&
    moverHadForcedMate &&
    evalAfter.mate === null &&
    winLoss >= 6 &&
    winPctAfter >= 42
  ) {
    classification = 'miss';
  } else if (isSacrifice && winLoss <= 5.5 && winPctAfter >= 42 && moveNumber >= 6) {
    classification = 'interesting';
  } else if (winLoss <= 2.2) {
    classification = 'excellent';
  } else if (isCheck && winLoss > 2.2 && winLoss <= 5.5 && winPctAfter >= 45) {
    classification = 'interesting';
  } else if (winLoss <= 5.5) {
    classification = 'good';
  } else if (winLoss <= 10.5) {
    classification = 'inaccuracy';
  } else if (winLoss <= 20) {
    classification = 'mistake';
  } else {
    classification = 'blunder';
  }

  // Never classify missed mate as "best" unless it also mates quickly
  if (classification === 'best' && !isEngineBest && moverHadForcedMate && evalAfter.mate === null) {
    classification = winPctAfter >= 45 ? 'miss' : winLoss > 12 ? 'mistake' : 'inaccuracy';
  }

  return {
    classification,
    winPctBefore,
    winPctAfter,
    winLoss,
    cpLoss,
    accuracy,
  };
}

export interface SacrificeCheckOptions {
  capturedByMover?: PieceType;
  nextOpponentCaptured?: PieceType;
  movedToSquare?: string;
}

export function isMaterialSacrifice(
  fenBefore: string,
  fenAfter: string,
  moverColor: PieceColor,
  options?: SacrificeCheckOptions
): boolean {
  const before = computeMaterialFromFen(fenBefore);
  const after = computeMaterialFromFen(fenAfter);
  const diffBefore = moverColor === 'w' ? before.whiteAdvantage : -before.whiteAdvantage;
  const diffAfter = moverColor === 'w' ? after.whiteAdvantage : -after.whiteAdvantage;

  // 1. Direct immediate material drop (e.g. sacrificing piece for pawn or empty square)
  if (diffBefore - diffAfter >= 2) {
    return true;
  }

  const capturedByMoverVal = options?.capturedByMover
    ? PIECE_VALUES[options.capturedByMover]
    : 0;

  // 2. Indirect sacrifice actually captured by the opponent on the very next half-move
  if (options?.nextOpponentCaptured) {
    const nextVal = PIECE_VALUES[options.nextOpponentCaptured];
    if (nextVal >= 3 && nextVal - capturedByMoverVal >= 2) {
      return true;
    }
  }

  // 3. Static hanging / under-defended high-value piece left en prise (e.g. 17...Be6!! leaving Qb6 to Bc5).
  //    Skip unrelated already-hanging pieces when the mover is merely escaping check (e.g. 17. Kf1).
  try {
    const chessBefore = new Chess(fenBefore);
    const wasInCheck = chessBefore.inCheck();
    const chessAfter = new Chess(fenAfter);
    const oppMoves = chessAfter.moves({ verbose: true });
    for (const m of oppMoves) {
      if (!m.captured) continue;
      const victimVal = PIECE_VALUES[m.captured];
      if (victimVal < 3) continue; // Ignore pawns

      // When escaping check, only treat it as a sacrifice if the moved piece itself lands en prise
      if (wasInCheck && (!options?.movedToSquare || m.to !== options.movedToSquare)) {
        continue;
      }

      // Skip ordinary equal/favorable exchanges where mover already took a piece of >= value
      if (capturedByMoverVal >= victimVal) continue;

      const attackerVal = PIECE_VALUES[m.piece];
      if (attackerVal < victimVal) {
        return true;
      }

      if (!chessAfter.isAttacked(m.to, moverColor)) {
        return true;
      }
    }
  } catch {
    // Ignore malformed FEN edge cases
  }

  return false;
}

export function computeReviewSummary(reviews: Record<number, MoveReviewData>, moves: ParsedMove[]): ReviewSummaryStats {
  const emptyCounts = (): Record<MoveClassification, number> => ({
    brilliant: 0,
    great: 0,
    book: 0,
    best: 0,
    excellent: 0,
    good: 0,
    interesting: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
    forced: 0,
  });

  const counts = { w: emptyCounts(), b: emptyCounts() };
  const accs: Record<PieceColor, number[]> = { w: [], b: [] };
  const keyMoments: number[] = [];

  for (const m of moves) {
    const rev = reviews[m.ply];
    if (!rev) continue;
    counts[m.color][rev.classification]++;
    // Exclude forced moves from accuracy average (no penalty / no distortion)
    if (rev.classification !== 'forced') {
      accs[m.color].push(rev.accuracy);
    }
    if (
      rev.classification === 'blunder' ||
      rev.classification === 'miss' ||
      rev.classification === 'mistake' ||
      rev.classification === 'brilliant' ||
      rev.classification === 'great' ||
      rev.classification === 'interesting'
    ) {
      keyMoments.push(m.ply);
    }
  }

  const avg = (arr: number[]) =>
    arr.length === 0 ? 0 : Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10;

  return {
    whiteAccuracy: avg(accs.w),
    blackAccuracy: avg(accs.b),
    counts,
    keyMoments,
  };
}

export interface ClassificationMeta {
  key: MoveClassification;
  label: string;
  zhLabel: string;
  symbol: string;
  color: string;
  bgColor: string;
}

export const ORDERED_CLASSIFICATIONS: MoveClassification[] = [
  'brilliant',
  'great',
  'book',
  'best',
  'excellent',
  'good',
  'interesting',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    key: 'brilliant',
    label: 'Brilliant',
    zhLabel: '妙着',
    symbol: '!!',
    color: '#1baca6',
    bgColor: 'rgba(27, 172, 166, 0.16)',
  },
  great: {
    key: 'great',
    label: 'Great',
    zhLabel: '佳着',
    symbol: '!',
    color: '#5c8bb0',
    bgColor: 'rgba(92, 139, 176, 0.16)',
  },
  book: {
    key: 'book',
    label: 'Book',
    zhLabel: '谱着',
    symbol: 'Book',
    color: '#a88865',
    bgColor: 'rgba(168, 136, 101, 0.16)',
  },
  best: {
    key: 'best',
    label: 'Best',
    zhLabel: '最佳',
    symbol: '★',
    color: '#96bc4b',
    bgColor: 'rgba(150, 188, 75, 0.16)',
  },
  excellent: {
    key: 'excellent',
    label: 'Excellent',
    zhLabel: '优秀',
    symbol: '✓✓',
    color: '#96bc4b',
    bgColor: 'rgba(150, 188, 75, 0.14)',
  },
  good: {
    key: 'good',
    label: 'Good',
    zhLabel: '良好',
    symbol: '✓',
    color: '#81b64c',
    bgColor: 'rgba(129, 182, 76, 0.14)',
  },
  interesting: {
    key: 'interesting',
    label: 'Interesting',
    zhLabel: '趣着',
    symbol: '!?',
    color: '#7b61ff',
    bgColor: 'rgba(123, 97, 255, 0.16)',
  },
  inaccuracy: {
    key: 'inaccuracy',
    label: 'Inaccuracy',
    zhLabel: '疑着',
    symbol: '?!',
    color: '#f7c631',
    bgColor: 'rgba(247, 198, 49, 0.18)',
  },
  mistake: {
    key: 'mistake',
    label: 'Mistake',
    zhLabel: '错着',
    symbol: '?',
    color: '#e58f2a',
    bgColor: 'rgba(229, 143, 42, 0.18)',
  },
  miss: {
    key: 'miss',
    label: 'Miss',
    zhLabel: '错失良机',
    symbol: '✕',
    color: '#ff7769',
    bgColor: 'rgba(255, 119, 105, 0.18)',
  },
  blunder: {
    key: 'blunder',
    label: 'Blunder',
    zhLabel: '漏着',
    symbol: '??',
    color: '#ca3431',
    bgColor: 'rgba(202, 52, 49, 0.18)',
  },
  forced: {
    key: 'forced',
    label: 'Forced',
    zhLabel: '迫着',
    symbol: '→',
    color: '#78909c',
    bgColor: 'rgba(120, 144, 156, 0.16)',
  },
};

export function generateMoveExplanation(
  move: ParsedMove,
  review: MoveReviewData,
  openingName?: string
): string {
  const moveLabel = `${move.moveNumber}${move.color === 'w' ? '. ' : '... '}${move.san}`;
  const bestLabel = review.bestMoveSan
    ? `${move.moveNumber}${move.color === 'w' ? '. ' : '... '}${review.bestMoveSan}`
    : null;
  const evalAfterStr = formatEvalScore(review.evalAfter);

  const oppHasMate =
    review.evalAfter.mate !== null &&
    ((move.color === 'w' && review.evalAfter.mate < 0) ||
      (move.color === 'b' && review.evalAfter.mate > 0));

  const moverHasMate =
    review.evalAfter.mate !== null &&
    ((move.color === 'w' && review.evalAfter.mate > 0) ||
      (move.color === 'b' && review.evalAfter.mate < 0));

  const moverHadMate =
    review.evalBefore.mate !== null &&
    ((move.color === 'w' && review.evalBefore.mate > 0) ||
      (move.color === 'b' && review.evalBefore.mate < 0));

  switch (review.classification) {
    case 'brilliant':
      if (moverHasMate) {
        return `绝妙弃子！${moveLabel} 牺牲子力撕开防线，强制将杀（${evalAfterStr}）。`;
      }
      return `弃子战术！${moveLabel} 精准舍弃材料换取决定性攻势，对手难以招架。`;

    case 'great':
      return `唯一维持优势/防守的佳着，${moveLabel} 精准抓住了局面转折点。`;

    case 'book':
      return openingName
        ? `属于「${openingName}」经典开局谱着，稳步展开子力。`
        : `开局理论谱着，符合经典出子与中心争夺原则。`;

    case 'best':
      if (move.isCheckmate) {
        return `绝杀一击！${moveLabel} 直接将死对手，终结整盘对局。`;
      }
      if (moverHasMate) {
        return `引擎首选！${moveLabel} 引导进入强制杀棋路线（${evalAfterStr}）。`;
      }
      return `引擎首选最佳着法，精准保持并扩大当前局面优势（评估 ${evalAfterStr}）。`;

    case 'excellent':
      return `非常稳健的高质量着法，与引擎首选几乎无差距（评估 ${evalAfterStr}）。`;

    case 'good':
      return bestLabel && review.bestMoveUci !== move.uci
        ? `合理的实战着法，局面保持平稳；若想更精确可考虑 ${bestLabel}。`
        : `稳健合理的过渡着法，未给对手留下可乘之机。`;

    case 'interesting':
      return `富有攻击性的趣着！虽非引擎绝对首选，但大幅提升了局面复杂度与实战压力。`;

    case 'inaccuracy':
      if (bestLabel) {
        return `稍显疑着（评估变至 ${evalAfterStr}），更好的选择是 ${bestLabel}，可争取更主动的局面。`;
      }
      return `略失紧凑的疑着（评估 ${evalAfterStr}），让对手获得了喘息与反击空间。`;

    case 'mistake':
      if (oppHasMate) {
        return `严重错着！此手令防线出现破绽（评估 ${evalAfterStr}），${bestLabel ? `更好的防守是 ${bestLabel}` : '存在更稳妥的防守方案'}。`;
      }
      return bestLabel
        ? `明显错着（胜率损失 ${review.winLoss.toFixed(0)}%，评估 ${evalAfterStr}），更好的下法是 ${bestLabel}，可稳住局面。`
        : `明显错着（评估 ${evalAfterStr}），丢失了重要的局面主动权。`;

    case 'miss':
      if (moverHadMate && review.evalAfter.mate === null) {
        return bestLabel
          ? `错失良机！本手错过了直接将杀对手的机会（评估 ${evalAfterStr}），最佳反击是 ${bestLabel}。`
          : `错失良机！本手错过了直接将杀对手的战术机会（评估 ${evalAfterStr}）。`;
      }
      return bestLabel
        ? `错失良机！对手刚露出破绽，但 ${moveLabel} 未能抓住最佳反击（评估 ${evalAfterStr}），更好的下法是 ${bestLabel}。`
        : `错失良机！未能抓住对手留下的关键战术反击机会（评估 ${evalAfterStr}）。`;

    case 'blunder':
      if (oppHasMate) {
        return `致命漏着！评估暴跌至 ${evalAfterStr}，${bestLabel ? `更好的防守是 ${bestLabel}，可避免被直接将杀。` : '直接放任对手形成杀棋。'}`;
      }
      return bestLabel
        ? `严重漏着（评估骤降至 ${evalAfterStr}），更好的下法是 ${bestLabel}，可避免丢子或崩盘。`
        : `严重漏着（评估骤降至 ${evalAfterStr}），导致局势瞬间逆转。`;

    case 'forced':
      return '迫着（没有其他合法选择）。';
  }
}

export function formatTimeControl(tc?: string): string {
  if (!tc) return 'Standard';
  if (tc.includes('+')) {
    const [baseStr, incStr] = tc.split('+');
    const baseSec = parseInt(baseStr, 10);
    if (!Number.isNaN(baseSec)) {
      const mins = Math.round(baseSec / 60);
      return `${mins}+${incStr}`;
    }
  }
  const sec = parseInt(tc, 10);
  if (!Number.isNaN(sec)) {
    return `${Math.round(sec / 60)}m`;
  }
  return tc;
}

export function parseChessComGames(games: unknown[], limit?: number): ImportedGamePreview[] {
  if (!Array.isArray(games)) return [];
  const results: ImportedGamePreview[] = [];

  for (let i = games.length - 1; i >= 0; i--) {
    if (typeof limit === 'number' && results.length >= limit) break;
    const g = games[i] as Record<string, unknown>;
    if (!g || typeof g.pgn !== 'string' || !g.pgn.trim()) continue;
    const white = (g.white as Record<string, unknown>) || {};
    const black = (g.black as Record<string, unknown>) || {};

    const wResult = String(white.result || '');
    const bResult = String(black.result || '');
    let result = '*';
    if (wResult === 'win') result = '1-0';
    else if (bResult === 'win') result = '0-1';
    else if (wResult && bResult) result = '1/2-1/2';

    const timestampMs = typeof g.end_time === 'number' ? g.end_time * 1000 : undefined;
    const endTime = timestampMs !== undefined ? new Date(timestampMs) : null;
    const date = endTime ? endTime.toISOString().slice(0, 10) : '—';

    results.push({
      id: String(g.url || `chesscom-${timestampMs ?? i}-${white.username ?? ''}-${black.username ?? ''}`),
      source: 'chesscom',
      white: String(white.username || 'White'),
      black: String(black.username || 'Black'),
      whiteElo: white.rating ? String(white.rating) : '—',
      blackElo: black.rating ? String(black.rating) : '—',
      result,
      timeControl: formatTimeControl(typeof g.time_control === 'string' ? g.time_control : undefined),
      date,
      timestampMs,
      eco: typeof g.eco === 'string' ? g.eco.split('/').pop()?.replace(/-/g, ' ') : undefined,
      pgn: g.pgn,
    });
  }

  return results;
}

export function parseLichessNdjson(ndjsonText: string): ImportedGamePreview[] {
  const lines = ndjsonText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ImportedGamePreview[] = [];
  for (const line of lines) {
    try {
      const g = JSON.parse(line) as Record<string, unknown>;
      if (!g || typeof g.pgn !== 'string' || !g.pgn.trim()) continue;
      const players = (g.players as Record<string, Record<string, unknown>>) || {};
      const white = players.white || {};
      const black = players.black || {};
      const whiteUser = (white.user as Record<string, unknown>) || {};
      const blackUser = (black.user as Record<string, unknown>) || {};

      let result = '1/2-1/2';
      if (g.winner === 'white') result = '1-0';
      else if (g.winner === 'black') result = '0-1';
      else if (g.status === 'started' || g.status === 'created') result = '*';

      const timestampMs = typeof g.createdAt === 'number' ? g.createdAt : undefined;
      const createdAt = timestampMs !== undefined ? new Date(timestampMs) : null;
      const date = createdAt ? createdAt.toISOString().slice(0, 10) : '—';
      const clock = (g.clock as Record<string, number>) || {};
      const tc =
        typeof clock.initial === 'number'
          ? `${Math.round(clock.initial / 60)}+${clock.increment ?? 0}`
          : String(g.speed || 'Standard');
      const opening = (g.opening as Record<string, string>) || {};

      results.push({
        id: String(g.id || `lichess-${results.length}`),
        source: 'lichess',
        white: String(whiteUser.name || whiteUser.id || 'White'),
        black: String(blackUser.name || blackUser.id || 'Black'),
        whiteElo: white.rating ? String(white.rating) : '—',
        blackElo: black.rating ? String(black.rating) : '—',
        result,
        timeControl: tc,
        date,
        timestampMs,
        eco: opening.eco,
        opening: opening.name,
        pgn: g.pgn,
      });
    } catch {
      // Skip malformed line
    }
  }
  return results;
}

export function appendUniqueGames(
  existing: ImportedGamePreview[],
  incoming: ImportedGamePreview[]
): { merged: ImportedGamePreview[]; addedCount: number } {
  const seen = new Set(existing.map((g) => g.id));
  const merged = [...existing];
  let addedCount = 0;

  for (const g of incoming) {
    if (seen.has(g.id)) continue;
    seen.add(g.id);
    merged.push(g);
    addedCount++;
  }

  return { merged, addedCount };
}

export function extractChessComArchiveYm(archiveUrl: string): string | null {
  const match = archiveUrl.match(/\/games\/(\d{4}\/(?:0[1-9]|1[0-2]))\/?$/);
  return match ? match[1] : null;
}

export interface QueriedGameOutcome {
  playerColor: PieceColor;
  colorLabel: '白棋' | '黑棋';
  outcome: 'win' | 'loss' | 'draw' | 'ongoing';
  outcomeLabel: '胜' | '负' | '和棋' | '进行中';
}

export function resolveQueriedGameOutcome(
  game: Pick<ImportedGamePreview, 'white' | 'black' | 'result'>,
  queriedUsername: string
): QueriedGameOutcome | null {
  const target = queriedUsername.trim().toLowerCase();
  if (!target) return null;

  const isWhite = game.white.trim().toLowerCase() === target;
  const isBlack = game.black.trim().toLowerCase() === target;
  if (!isWhite && !isBlack) return null;

  const playerColor: PieceColor = isWhite ? 'w' : 'b';
  const colorLabel: '白棋' | '黑棋' = isWhite ? '白棋' : '黑棋';

  if (game.result === '1-0') {
    const win = playerColor === 'w';
    return {
      playerColor,
      colorLabel,
      outcome: win ? 'win' : 'loss',
      outcomeLabel: win ? '胜' : '负',
    };
  }
  if (game.result === '0-1') {
    const win = playerColor === 'b';
    return {
      playerColor,
      colorLabel,
      outcome: win ? 'win' : 'loss',
      outcomeLabel: win ? '胜' : '负',
    };
  }
  if (game.result === '1/2-1/2') {
    return { playerColor, colorLabel, outcome: 'draw', outcomeLabel: '和棋' };
  }
  return { playerColor, colorLabel, outcome: 'ongoing', outcomeLabel: '进行中' };
}

export type BotDifficultyLevel = 'easy' | 'medium' | 'hard';

export interface BotDelayOptions {
  isCapture?: boolean;
  isCheck?: boolean;
  moveCount?: number;
  rng?: () => number;
}

/**
 * Computes a natural human-like delay (ms) for AI moves based on bot difficulty or Elo.
 * Supports optional capture/check weighting while strictly staying inside the tier range.
 */
export function getBotThinkDelayMs(
  skillLevelOrElo: BotDifficultyLevel | number,
  options: BotDelayOptions = {}
): number {
  let minMs: number;
  let maxMs: number;

  if (typeof skillLevelOrElo === 'number') {
    if (skillLevelOrElo < 1200) {
      minMs = 350;
      maxMs = 900;
    } else if (skillLevelOrElo < 1800) {
      minMs = 800;
      maxMs = 1800;
    } else {
      minMs = 1500;
      maxMs = 3200;
    }
  } else if (skillLevelOrElo === 'easy') {
    minMs = 350;
    maxMs = 900;
  } else if (skillLevelOrElo === 'hard') {
    minMs = 1500;
    maxMs = 3200;
  } else {
    minMs = 800;
    maxMs = 1800;
  }

  const rng = options.rng ?? Math.random;
  const rawRand = Number(rng());
  const clampedRand = Number.isFinite(rawRand) ? Math.min(1, Math.max(0, rawRand)) : 0.5;

  let delay = minMs + clampedRand * (maxMs - minMs);
  const span = maxMs - minMs;
  if (options.isCapture) delay += span * 0.08;
  if (options.isCheck) delay += span * 0.08;
  if (typeof options.moveCount === 'number' && options.moveCount >= 20) {
    delay += span * 0.05;
  }

  return Math.round(Math.min(maxMs, Math.max(minMs, delay)));
}

export const AI_ELO_MIN = 200;
export const AI_ELO_MAX = 3200;
export const DEFAULT_AI_ELO = 1500;
export const AI_ELO_PRESETS = [900, 1200, 1500, 1800, 2200, 2800] as const;

export interface AiDifficultyTier {
  id: BotDifficultyLevel;
  label: string;
  elo: number;
  minElo: number;
  maxElo: number;
}

export const AI_DIFFICULTY_TIERS: AiDifficultyTier[] = [
  { id: 'easy', label: '入门', elo: 800, minElo: AI_ELO_MIN, maxElo: 1199 },
  { id: 'medium', label: '进阶', elo: 1500, minElo: 1200, maxElo: 1999 },
  { id: 'hard', label: '大师', elo: 2400, minElo: 2000, maxElo: AI_ELO_MAX },
];

export function clampAiElo(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_AI_ELO;
  return Math.min(AI_ELO_MAX, Math.max(AI_ELO_MIN, Math.round(raw)));
}

export interface StockfishStrengthOptions {
  elo: number;
  limitStrength: boolean;
  uciElo: number;
  skillLevel: number;
  depth: number;
}

export function mapEloToStockfishOptions(rawElo: number): StockfishStrengthOptions {
  const elo = clampAiElo(rawElo);
  const ratio = (elo - AI_ELO_MIN) / (AI_ELO_MAX - AI_ELO_MIN);
  const skillLevel = Math.min(20, Math.max(0, Math.round(ratio * 20)));
  const uciElo = Math.min(3190, Math.max(1320, elo));
  // Stockfish UCI_Elo clamps at 1320, so below 1320 rely on Skill Level + shallow depth instead
  const limitStrength = elo >= 1320 && elo < AI_ELO_MAX;
  const depth = Math.min(15, Math.max(1, Math.round(1 + ratio * 14)));
  return {
    elo,
    limitStrength,
    uciElo,
    skillLevel,
    depth,
  };
}

const PREMOVE_FILES = 'abcdefgh';

function coordsToSq(fileIdx: number, rankIdx: number): string | null {
  if (fileIdx < 0 || fileIdx > 7 || rankIdx < 0 || rankIdx > 7) return null;
  return `${PREMOVE_FILES[fileIdx]}${rankIdx + 1}`;
}

function getPieceFromFenBoard(
  fen: string,
  square: string
): { color: PieceColor; type: PieceType } | null {
  if (!square || square.length !== 2) return null;
  const targetFile = PREMOVE_FILES.indexOf(square[0]);
  const targetRank = Number(square[1]);
  if (targetFile < 0 || targetRank < 1 || targetRank > 8) return null;

  const boardPart = fen.split(' ')[0];
  if (!boardPart) return null;
  const ranks = boardPart.split('/');
  if (ranks.length !== 8) return null;

  const rowStr = ranks[8 - targetRank];
  if (!rowStr) return null;
  let file = 0;
  for (const ch of rowStr) {
    if (ch >= '1' && ch <= '8') {
      file += Number(ch);
    } else {
      if (file === targetFile) {
        const lower = ch.toLowerCase() as PieceType;
        if (lower === 'p' || lower === 'n' || lower === 'b' || lower === 'r' || lower === 'q' || lower === 'k') {
          return {
            color: ch === ch.toUpperCase() ? 'w' : 'b',
            type: lower,
          };
        }
        return null;
      }
      file++;
    }
    if (file > targetFile) break;
  }
  return null;
}

/**
 * Computes Lichess-style pseudo-legal premove destination squares for a player's own piece.
 * Ignores blockers, pins, checks, and whether diagonal pawn destinations currently hold an enemy piece.
 */
export function getPremoveTargets(
  fen: string,
  fromSquare: string,
  playerColor: PieceColor
): string[] {
  const piece = getPieceFromFenBoard(fen, fromSquare);
  if (!piece || piece.color !== playerColor) return [];

  const fileIdx = PREMOVE_FILES.indexOf(fromSquare[0]);
  const rankIdx = Number(fromSquare[1]) - 1;
  const targets = new Set<string>();

  const add = (f: number, r: number) => {
    const sq = coordsToSq(f, r);
    if (sq && sq !== fromSquare) targets.add(sq);
  };

  const addRay = (df: number, dr: number) => {
    let f = fileIdx + df;
    let r = rankIdx + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      add(f, r);
      f += df;
      r += dr;
    }
  };

  switch (piece.type) {
    case 'p': {
      const dir = playerColor === 'w' ? 1 : -1;
      const startRank = playerColor === 'w' ? 1 : 6;
      add(fileIdx, rankIdx + dir);
      if (rankIdx === startRank) {
        add(fileIdx, rankIdx + dir * 2);
      }
      add(fileIdx - 1, rankIdx + dir);
      add(fileIdx + 1, rankIdx + dir);
      break;
    }
    case 'n': {
      const jumps = [
        [1, 2], [2, 1], [2, -1], [1, -2],
        [-1, -2], [-2, -1], [-2, 1], [-1, 2],
      ];
      for (const [df, dr] of jumps) add(fileIdx + df, rankIdx + dr);
      break;
    }
    case 'b': {
      addRay(1, 1);
      addRay(1, -1);
      addRay(-1, 1);
      addRay(-1, -1);
      break;
    }
    case 'r': {
      addRay(1, 0);
      addRay(-1, 0);
      addRay(0, 1);
      addRay(0, -1);
      break;
    }
    case 'q': {
      addRay(1, 0);
      addRay(-1, 0);
      addRay(0, 1);
      addRay(0, -1);
      addRay(1, 1);
      addRay(1, -1);
      addRay(-1, 1);
      addRay(-1, -1);
      break;
    }
    case 'k': {
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (df !== 0 || dr !== 0) add(fileIdx + df, rankIdx + dr);
        }
      }
      // Allow castling premove targets from the king's home square
      const homeRank = playerColor === 'w' ? 0 : 7;
      if (fileIdx === 4 && rankIdx === homeRank) {
        add(6, homeRank);
        add(2, homeRank);
      }
      break;
    }
  }

  return Array.from(targets);
}

export function isValidPremoveMove(
  fen: string,
  fromSquare: string,
  toSquare: string,
  playerColor: PieceColor
): boolean {
  if (!fromSquare || !toSquare || fromSquare === toSquare) return false;
  return getPremoveTargets(fen, fromSquare, playerColor).includes(toSquare);
}

export const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface ParsedCustomPosition {
  kind: 'fen' | 'pgn';
  initialFen: string;
  currentFen: string;
  moves: ParsedMove[];
  pgn: string;
}

/**
 * Builds a valid PGN string supporting arbitrary starting FEN positions via SetUp/FEN headers.
 */
export function buildCustomGamePgn(opts: {
  initialFen?: string;
  movesSan: string[];
  event?: string;
  white?: string;
  black?: string;
  result?: '1-0' | '0-1' | '1/2-1/2' | '*';
  date?: string;
}): string {
  const startFen = (opts.initialFen || STANDARD_START_FEN).trim() || STANDARD_START_FEN;
  const chess = startFen === STANDARD_START_FEN ? new Chess() : new Chess(startFen);

  for (const san of opts.movesSan) {
    try {
      chess.move(san);
    } catch {
      break;
    }
  }

  const dateStr = opts.date || new Date().toISOString().slice(0, 10).replace(/-/g, '.');
  const result: '1-0' | '0-1' | '1/2-1/2' | '*' = opts.result ?? '*';
  chess.header('Event', opts.event || '自定义推演');
  chess.header('Site', 'Flint Chess');
  chess.header('Date', dateStr);
  chess.header('White', opts.white || '白方');
  chess.header('Black', opts.black || '黑方');
  chess.header('Result', result);
  if (startFen !== STANDARD_START_FEN) {
    chess.header('SetUp', '1');
    chess.header('FEN', startFen);
  }

  return chess.pgn();
}

/**
 * Parses pasted custom FEN or PGN text into a playable initial position and move history.
 * Throws clear Chinese error messages on invalid syntax.
 */
export function parseCustomPositionInput(rawInput: string): ParsedCustomPosition {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('请输入有效的 FEN 或 PGN 内容');
  }

  const isSingleLine = !trimmed.includes('\n');
  const looksLikeFen =
    isSingleLine &&
    trimmed.includes('/') &&
    !trimmed.startsWith('[') &&
    !/\d+\./.test(trimmed);

  if (looksLikeFen) {
    const parts = trimmed.split(/\s+/);
    let normalizedFen = trimmed;
    if (parts.length === 4) {
      normalizedFen = `${trimmed} 0 1`;
    }
    try {
      const fenChess = new Chess(normalizedFen);
      const validFen = fenChess.fen();
      return {
        kind: 'fen',
        initialFen: validFen,
        currentFen: validFen,
        moves: [],
        pgn: buildCustomGamePgn({ initialFen: validFen, movesSan: [] }),
      };
    } catch {
      throw new Error('FEN 格式无效，请检查棋盘布局、行棋方、易位权或王的数量');
    }
  }

  const pgnChess = new Chess();
  try {
    pgnChess.loadPgn(trimmed, { strict: false });
  } catch {
    throw new Error('无法识别该 FEN 或 PGN 格式，请检查内容后重试');
  }

  const headers = pgnChess.header();
  const initialFen =
    headers['FEN'] && (headers['SetUp'] === '1' || headers['FEN'].trim())
      ? headers['FEN'].trim()
      : STANDARD_START_FEN;

  const history = pgnChess.history({ verbose: true }) as Move[];

  // Allow header-only PGN containing a valid FEN
  if (history.length === 0) {
    if (headers['FEN']) {
      try {
        const fenChess = new Chess(initialFen);
        const validFen = fenChess.fen();
        return {
          kind: 'fen',
          initialFen: validFen,
          currentFen: validFen,
          moves: [],
          pgn: buildCustomGamePgn({ initialFen: validFen, movesSan: [] }),
        };
      } catch {
        throw new Error('PGN 头中的 FEN 格式无效，请检查后重试');
      }
    }
    throw new Error('未检测到有效 FEN 局面或 PGN 走法');
  }

  let replay: Chess;
  try {
    replay = initialFen === STANDARD_START_FEN ? new Chess() : new Chess(initialFen);
  } catch {
    throw new Error('PGN 中的初始 FEN 无效，请检查后重试');
  }

  const moves: ParsedMove[] = [];
  for (let i = 0; i < history.length; i++) {
    const h = history[i];
    const fenBefore = replay.fen();
    const moveObj = replay.move(h.san);
    const fenAfter = replay.fen();
    moves.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: moveObj.color,
      san: moveObj.san,
      uci: `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`,
      from: moveObj.from,
      to: moveObj.to,
      piece: moveObj.piece,
      captured: moveObj.captured,
      promotion: moveObj.promotion,
      flags: moveObj.flags,
      fen: fenAfter,
      fenBefore,
      isCheck: replay.inCheck(),
      isCheckmate: replay.isCheckmate(),
    });
  }

  return {
    kind: 'pgn',
    initialFen: initialFen === STANDARD_START_FEN ? STANDARD_START_FEN : new Chess(initialFen).fen(),
    currentFen: replay.fen(),
    moves,
    pgn: buildCustomGamePgn({
      initialFen,
      movesSan: moves.map((m) => m.san),
      white: headers['White'] || '白方',
      black: headers['Black'] || '黑方',
      event: headers['Event'] || '自定义推演',
    }),
  };
}


