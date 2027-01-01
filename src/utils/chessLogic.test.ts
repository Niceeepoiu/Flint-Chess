import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_ELO_MAX,
  AI_ELO_MIN,
  CLASSIFICATION_META,
  FISCHER_BYRNE_PGN,
  KASPAROV_TOPALOV_PGN,
  MORPHY_OPERA_PGN,
  ORDERED_CLASSIFICATIONS,
  STANDARD_START_FEN,
  appendUniqueGames,
  buildCustomGamePgn,
  clampAiElo,
  classifyMove,
  computeMaterialFromFen,
  computeReviewSummary,
  countLegalMoves,
  evalToBarPercent,
  evalToWinPercent,
  extractChessComArchiveYm,
  formatEvalScore,
  generateMoveExplanation,
  getBotThinkDelayMs,
  getPremoveTargets,
  isMaterialSacrifice,
  isValidPremoveMove,
  mapEloToStockfishOptions,
  parseChessComGames,
  parseCustomPositionInput,
  parseLichessNdjson,
  parsePgnGame,
  resolveEndgameOutcome,
  resolveQueriedGameOutcome,
  uciListToSan,
} from './chessLogic';
import {
  AI_PROVIDER_PRESETS,
  AiModelFetchError,
  classifyHttpModelFetchError,
  clearAiModelsCache,
  fetchAvailableAiModels,
  formatHttpErrorMessage,
  getCachedAiModels,
  isGeminiEndpoint,
  isHtmlPayload,
  isLocalEndpoint,
  normalizeChatCompletionsUrl,
  normalizeGeminiGenerateContentUrl,
  normalizeModelCacheKey,
  normalizeModelsUrl,
  parseGeminiModelsResponse,
  parseJsonResponse,
  parseOpenAiModelsResponse,
  summarizeHtmlError,
  testAiConnection,
  validateAiBaseUrl,
} from './aiCommentary';
import { LICHESS_SOUND_URLS, SOUND_COOLDOWN_MS, SOUND_LEVELS, resolveMoveSoundType } from './sound';
import {
  DEFAULT_LAN_ROOM_CONFIG,
  LAN_LOBBY_PEER_ID,
  ROOM_ICON_PIECES,
  ROOM_ICON_STYLES,
  TIME_CONTROL_CATEGORIES,
  applyAbandonmentToSnapshot,
  buildPgnFromMoves,
  clampCustomTime,
  createInitialClock,
  filterVisibleChatMessages,
  formatClockMs,
  formatColorModeLabel,
  formatTerminationHeader,
  formatTimeControlLabel,
  generateRoomCode,
  getDeterministicRoomIcon,
  hasDuplicateNickname,
  isValidRoomCode,
  normalizeNickname,
  pruneStaleRooms,
  resolveAbandonmentResult,
  resolveInitialHostColor,
  sortLobbyRooms,
  upsertLobbyRoom,
} from './lanProtocol';
import { evaluatePositionFallback, parseUciInfoLine } from './uciParser';
import {
  fetchChessComLatestGames,
  fetchValidatedJson,
  parseLichessGamesPayload,
  throwForBadResponse,
} from './publicChessApi';

test('parses Kasparov vs Topalov 1999 PGN cleanly', () => {
  const game = parsePgnGame(KASPAROV_TOPALOV_PGN);
  assert.equal(game.metadata.white, 'Garry Kasparov');
  assert.equal(game.metadata.black, 'Veselin Topalov');
  assert.equal(game.metadata.whiteElo, '2812');
  assert.equal(game.metadata.result, '1-0');
  assert.equal(game.metadata.eco, 'B07');
  assert.equal(game.moves.length, 87); // 44. Qa7 is ply 87
  assert.equal(game.moves[0].san, 'e4');
  assert.equal(game.moves[0].uci, 'e2e4');
  assert.equal(game.moves[46].san, 'Rxd4'); // 24. Rxd4!!
});

test('parses Fischer vs Byrne and Morphy Opera Game PGNs', () => {
  const fischer = parsePgnGame(FISCHER_BYRNE_PGN);
  assert.equal(fischer.metadata.result, '0-1');
  assert.equal(fischer.moves.at(-1)?.isCheckmate, true);

  const morphy = parsePgnGame(MORPHY_OPERA_PGN);
  assert.equal(morphy.metadata.result, '1-0');
  assert.equal(morphy.moves.length, 33);
  assert.equal(morphy.moves.at(-1)?.san, 'Rd8#');
});

test('rejects empty or malformed PGNs with descriptive errors', () => {
  assert.throws(() => parsePgnGame('   '), /不能为空/);
  assert.throws(() => parsePgnGame('1. e4 e5 2. Qh9??'), /无法解析|有效走法/);
});

test('computes material balance and captured pieces accurately', () => {
  const start = computeMaterialFromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(start.whiteAdvantage, 0);
  assert.equal(start.whiteCaptured.length, 0);
  assert.equal(start.blackCaptured.length, 0);

  // White missing queen, Black missing rook -> White is -4
  const mid = computeMaterialFromFen('rnbqkbn1/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQq - 0 1');
  assert.equal(mid.whiteAdvantage, -4);
  assert.deepEqual(mid.whiteCaptured, ['r']);
  assert.deepEqual(mid.blackCaptured, ['q']);
});

test('converts evaluations to win%, bar%, and formatted labels', () => {
  assert.equal(formatEvalScore({ cp: 142, mate: null }), '+1.4');
  assert.equal(formatEvalScore({ cp: -86, mate: null }), '-0.9');
  assert.equal(formatEvalScore({ cp: 2, mate: null }), '0.0');
  assert.equal(formatEvalScore({ cp: null, mate: 3 }), 'M3');
  assert.equal(formatEvalScore({ cp: null, mate: -2 }), '-M2');

  const eqWin = evalToWinPercent({ cp: 0, mate: null });
  assert.ok(Math.abs(eqWin - 50) < 0.01);
  assert.equal(evalToBarPercent({ cp: null, mate: 1 }), 100);
  assert.equal(evalToBarPercent({ cp: null, mate: -1 }), 0);
});

test('converts UCI lines to SAN cleanly', () => {
  const san = uciListToSan('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [
    'e2e4',
    'e7e5',
    'g1f3',
    'b8c6',
  ]);
  assert.deepEqual(san, ['e4', 'e5', 'Nf3', 'Nc6']);
});

test('classifies best, brilliant, interesting, miss, and blunder moves properly', () => {
  assert.deepEqual(ORDERED_CLASSIFICATIONS, [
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
  ]);

  const best = classifyMove({
    evalBefore: { cp: 50, mate: null, depth: 12, pvUci: ['e2e4'], pvSan: ['e4'], multipv: 1 },
    evalAfter: { cp: 55, mate: null, depth: 12, pvUci: [], pvSan: [], multipv: 1 },
    color: 'w',
    playedUci: 'e2e4',
    bestMoveUci: 'e2e4',
    moveNumber: 10,
  });
  assert.equal(best.classification, 'best');

  const brilliant = classifyMove({
    evalBefore: { cp: 100, mate: null, depth: 12, pvUci: ['d1d4'], pvSan: ['Rxd4'], multipv: 1 },
    evalAfter: { cp: 120, mate: null, depth: 12, pvUci: [], pvSan: [], multipv: 1 },
    color: 'w',
    playedUci: 'd1d4',
    bestMoveUci: 'd1d4',
    moveNumber: 24,
    isSacrifice: true,
  });
  assert.equal(brilliant.classification, 'brilliant');

  const interesting = classifyMove({
    evalBefore: { cp: 60, mate: null, depth: 12, pvUci: ['g1f3'], pvSan: ['Nf3'], multipv: 1 },
    evalAfter: { cp: 10, mate: null, depth: 12, pvUci: [], pvSan: [], multipv: 1 },
    color: 'w',
    playedUci: 'd1h5',
    bestMoveUci: 'g1f3',
    moveNumber: 8,
    isSacrifice: true,
  });
  assert.equal(interesting.classification, 'interesting');

  const blunder = classifyMove({
    evalBefore: { cp: 120, mate: null, depth: 12, pvUci: ['g1f3'], pvSan: ['Nf3'], multipv: 1 },
    evalAfter: { cp: -450, mate: null, depth: 12, pvUci: [], pvSan: [], multipv: 1 },
    color: 'w',
    playedUci: 'f2f3',
    bestMoveUci: 'g1f3',
    moveNumber: 12,
  });
  assert.equal(blunder.classification, 'blunder');
  assert.ok(blunder.accuracy < 30);

  const miss = classifyMove({
    evalBefore: { cp: 380, mate: null, depth: 12, pvUci: ['d1h5'], pvSan: ['Qh5'], multipv: 1 },
    evalAfter: { cp: 60, mate: null, depth: 12, pvUci: [], pvSan: [], multipv: 1 },
    color: 'w',
    playedUci: 'a2a3',
    bestMoveUci: 'd1h5',
    moveNumber: 10,
    prevOpponentClassification: 'blunder',
    prevOpponentWinLoss: 28,
  });
  assert.equal(miss.classification, 'miss');

  // Forced move (purely chess.moves().length === 1) — never penalized in accuracy
  const forcedCheckFen = '6k1/5Q2/6K1/8/8/8/8/8 b - - 0 1';
  assert.equal(countLegalMoves(forcedCheckFen), 1);
  const forced = classifyMove({
    evalBefore: { cp: 800, mate: null, depth: 10, pvUci: ['g8h8'], pvSan: ['Kh8'], multipv: 1 },
    evalAfter: { cp: null, mate: 1, depth: 10, pvUci: [], pvSan: [], multipv: 1 },
    color: 'b',
    playedUci: 'g8h8',
    bestMoveUci: 'g8h8',
    moveNumber: 40,
    legalMoveCount: 1,
  });
  assert.equal(forced.classification, 'forced');
  assert.equal(forced.accuracy, 100);
  assert.equal(forced.winLoss, 0);

  // Huge eval gap with >1 legal move -> 'great' (NOT 'forced')
  const greatNotForced = classifyMove({
    evalBefore: { cp: 150, mate: null, depth: 10, pvUci: ['d1h5'], pvSan: ['Qh5'], multipv: 1 },
    evalAfter: { cp: 200, mate: null, depth: 10, pvUci: [], pvSan: [], multipv: 1 },
    color: 'w',
    playedUci: 'd1h5',
    bestMoveUci: 'd1h5',
    secondBestEval: { cp: -180, mate: null, depth: 10, pvUci: ['a2a3'], pvSan: ['a3'], multipv: 2 },
    moveNumber: 15,
    legalMoveCount: 25,
  });
  assert.equal(greatNotForced.classification, 'great');
});

test('generates informative move explanations for blunders and brilliants', () => {
  const game = parsePgnGame(MORPHY_OPERA_PGN);
  const move = game.moves[9]; // 5... Nxd5 / etc
  const blunderExplanation = generateMoveExplanation(
    move,
    {
      ply: move.ply,
      classification: 'blunder',
      evalBefore: { cp: 20, mate: null, depth: 7, pvUci: [], pvSan: [], multipv: 1 },
      evalAfter: { cp: null, mate: 2, depth: 7, pvUci: [], pvSan: [], multipv: 1 },
      bestMoveUci: 'c7c6',
      bestMoveSan: 'c6',
      winPctBefore: 50,
      winPctAfter: 0,
      winLoss: 50,
      cpLoss: 900,
      accuracy: 0,
    },
    'Philidor Defense'
  );
  assert.ok(blunderExplanation.includes('M2'));
  assert.ok(blunderExplanation.includes('c6'));

  assert.equal(CLASSIFICATION_META.brilliant.zhLabel, '妙着');
  assert.equal(CLASSIFICATION_META.great.zhLabel, '佳着');
  assert.equal(CLASSIFICATION_META.book.zhLabel, '谱着');
  assert.equal(CLASSIFICATION_META.interesting.zhLabel, '趣着');
  assert.equal(CLASSIFICATION_META.inaccuracy.zhLabel, '疑着');
  assert.equal(CLASSIFICATION_META.mistake.zhLabel, '错着');
  assert.equal(CLASSIFICATION_META.miss.zhLabel, '错失良机');
  assert.equal(CLASSIFICATION_META.miss.color, '#ff7769');

  const bookExplanation = generateMoveExplanation(
    game.moves[0],
    {
      ply: 1,
      classification: 'book',
      evalBefore: { cp: 20, mate: null, depth: 7, pvUci: [], pvSan: [], multipv: 1 },
      evalAfter: { cp: 25, mate: null, depth: 7, pvUci: [], pvSan: [], multipv: 1 },
      bestMoveUci: 'e2e4',
      bestMoveSan: 'e4',
      winPctBefore: 52,
      winPctAfter: 52,
      winLoss: 0,
      cpLoss: 0,
      accuracy: 100,
    },
    'Philidor Defense'
  );
  assert.ok(bookExplanation.includes('谱着'));

  const forcedExplanation = generateMoveExplanation(
    game.moves[10],
    {
      ply: 11,
      classification: 'forced',
      evalBefore: { cp: 200, mate: null, depth: 6, pvUci: [], pvSan: [], multipv: 1 },
      evalAfter: { cp: 200, mate: null, depth: 6, pvUci: [], pvSan: [], multipv: 1 },
      bestMoveUci: 'b8d7',
      bestMoveSan: 'Nbd7',
      winPctBefore: 25,
      winPctAfter: 25,
      winLoss: 0,
      cpLoss: 0,
      accuracy: 100,
    }
  );
  assert.equal(forcedExplanation, '迫着（没有其他合法选择）。');
  assert.equal(CLASSIFICATION_META.forced.zhLabel, '迫着');
  assert.ok(!ORDERED_CLASSIFICATIONS.includes('forced'));
});

test('parses Stockfish UCI info lines and normalizes to White perspective', () => {
  const blackTurnFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
  const parsed = parseUciInfoLine(
    'info depth 14 seldepth 18 multipv 1 score cp 42 nodes 12000 nps 240000 pv c7c5 g1f3',
    blackTurnFen
  );
  assert.ok(parsed);
  assert.equal(parsed.depth, 14);
  assert.equal(parsed.cp, -42); // negated because Black is to move
  assert.deepEqual(parsed.pvSan, ['c5', 'Nf3']);
});

test('fallback evaluator returns valid candidate lines', () => {
  const lines = evaluatePositionFallback('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 2);
  assert.equal(lines.length, 2);
  assert.ok(lines[0].pvUci[0].length >= 4);
});

test('parses Chess.com and Lichess API game payloads', () => {
  const chessCom = parseChessComGames([
    {
      url: 'https://chess.com/game/1',
      pgn: KASPAROV_TOPALOV_PGN,
      time_control: '600+5',
      end_time: 1700000000,
      white: { username: 'Hikaru', rating: 3200, result: 'win' },
      black: { username: 'Opponent', rating: 2900, result: 'resigned' },
    },
  ]);
  assert.equal(chessCom.length, 1);
  assert.equal(chessCom[0].result, '1-0');
  assert.equal(chessCom[0].timeControl, '10+5');

  const lichess = parseLichessNdjson(
    JSON.stringify({
      id: 'abc123',
      pgn: MORPHY_OPERA_PGN,
      winner: 'white',
      createdAt: 1700000000000,
      clock: { initial: 180, increment: 2 },
      opening: { eco: 'C41', name: 'Philidor Defense' },
      players: {
        white: { user: { name: 'DrNykterstein' }, rating: 3100 },
        black: { user: { name: 'Challenger' }, rating: 2800 },
      },
    })
  );
  assert.equal(lichess.length, 1);
  assert.equal(lichess[0].white, 'DrNykterstein');
  assert.equal(lichess[0].timeControl, '3+2');
});

test('computes review summary accuracy and key moments', () => {
  const game = parsePgnGame(MORPHY_OPERA_PGN);
  const summary = computeReviewSummary(
    {
      1: {
        ply: 1,
        classification: 'best',
        evalBefore: { cp: 20, mate: null, depth: 10, pvUci: [], pvSan: [], multipv: 1 },
        evalAfter: { cp: 25, mate: null, depth: 10, pvUci: [], pvSan: [], multipv: 1 },
        bestMoveUci: 'e2e4',
        bestMoveSan: 'e4',
        winPctBefore: 52,
        winPctAfter: 52,
        winLoss: 0,
        cpLoss: 0,
        accuracy: 100,
      },
      2: {
        ply: 2,
        classification: 'blunder',
        evalBefore: { cp: 25, mate: null, depth: 10, pvUci: [], pvSan: [], multipv: 1 },
        evalAfter: { cp: 400, mate: null, depth: 10, pvUci: [], pvSan: [], multipv: 1 },
        bestMoveUci: 'e7e5',
        bestMoveSan: 'e5',
        winPctBefore: 48,
        winPctAfter: 18,
        winLoss: 30,
        cpLoss: 375,
        accuracy: 25,
      },
      4: {
        ply: 4,
        classification: 'forced',
        evalBefore: { cp: 400, mate: null, depth: 10, pvUci: [], pvSan: [], multipv: 1 },
        evalAfter: { cp: 400, mate: null, depth: 10, pvUci: [], pvSan: [], multipv: 1 },
        bestMoveUci: 'g4f3',
        bestMoveSan: 'Bxf3',
        winPctBefore: 18,
        winPctAfter: 18,
        winLoss: 0,
        cpLoss: 0,
        accuracy: 100,
      },
    },
    game.moves
  );
  assert.equal(summary.whiteAccuracy, 100);
  // Forced move (ply 4) must NOT affect Black's accuracy average (stays 25, not 62.5)
  assert.equal(summary.blackAccuracy, 25);
  assert.deepEqual(summary.keyMoments, [2]);
});

test('resolves endgame outcomes for checkmate, stalemate, draw, timeout, resignation, and abandonment', () => {
  const morphy = parsePgnGame(MORPHY_OPERA_PGN);
  const mateOutcome = resolveEndgameOutcome(morphy.metadata, morphy.moves.at(-1)!.fen);
  assert.deepEqual(mateOutcome, {
    result: '1-0',
    winner: 'w',
    loser: 'b',
    reason: 'checkmate',
  });

  const fischer = parsePgnGame(FISCHER_BYRNE_PGN);
  const blackMate = resolveEndgameOutcome(fischer.metadata, fischer.moves.at(-1)!.fen);
  assert.deepEqual(blackMate, {
    result: '0-1',
    winner: 'b',
    loser: 'w',
    reason: 'checkmate',
  });

  const stalemateFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
  const stalemate = resolveEndgameOutcome({ result: '1/2-1/2' }, stalemateFen);
  assert.deepEqual(stalemate, {
    result: '1/2-1/2',
    winner: null,
    loser: null,
    reason: 'stalemate',
  });

  const kasparov = parsePgnGame(KASPAROV_TOPALOV_PGN);
  const resign = resolveEndgameOutcome(kasparov.metadata, kasparov.moves.at(-1)!.fen);
  assert.deepEqual(resign, {
    result: '1-0',
    winner: 'w',
    loser: 'b',
    reason: 'resignation',
  });

  const timeoutPgn = parsePgnGame(`[Event "Blitz"]
[White "A"]
[Black "B"]
[Result "0-1"]
[Termination "B won on time"]

1. e4 e5 0-1`);
  assert.equal(timeoutPgn.metadata.termination, 'B won on time');
  assert.deepEqual(resolveEndgameOutcome(timeoutPgn.metadata, timeoutPgn.moves.at(-1)!.fen), {
    result: '0-1',
    winner: 'b',
    loser: 'w',
    reason: 'timeout',
  });

  const abandon = resolveEndgameOutcome(
    { result: '1-0', termination: 'White won - game abandoned' },
    kasparov.moves[5].fen
  );
  assert.equal(abandon?.reason, 'abandonment');
  assert.equal(abandon?.winner, 'w');
});

test('uses official Lichess standard sound URLs with balanced loudness', () => {
  for (const url of Object.values(LICHESS_SOUND_URLS)) {
    assert.ok(url.startsWith('https://lichess1.org/assets/sound/standard/'));
    assert.ok(url.endsWith('.mp3'));
  }
  const vols = Object.values(SOUND_LEVELS);
  for (const v of vols) {
    assert.ok(v >= 0.7 && v <= 1.0, `Expected balanced sound volume, got ${v}`);
  }
  assert.ok(
    Math.abs(SOUND_LEVELS.move - SOUND_LEVELS.capture) <= 0.1,
    'Move and capture Lichess sound volumes should be closely balanced'
  );
});

test('resolves queried user color and win/loss/draw outcome without termination method text', () => {
  assert.deepEqual(
    resolveQueriedGameOutcome({ white: 'Hikaru', black: 'Magnus', result: '1-0' }, 'hikaru'),
    { playerColor: 'w', colorLabel: '白棋', outcome: 'win', outcomeLabel: '胜' }
  );
  assert.deepEqual(
    resolveQueriedGameOutcome({ white: 'Hikaru', black: 'Magnus', result: '1-0' }, 'MAGNUS'),
    { playerColor: 'b', colorLabel: '黑棋', outcome: 'loss', outcomeLabel: '负' }
  );
  assert.deepEqual(
    resolveQueriedGameOutcome({ white: 'Hikaru', black: 'Magnus', result: '0-1' }, 'magnus'),
    { playerColor: 'b', colorLabel: '黑棋', outcome: 'win', outcomeLabel: '胜' }
  );
  assert.deepEqual(
    resolveQueriedGameOutcome({ white: 'Hikaru', black: 'Magnus', result: '1/2-1/2' }, 'hikaru'),
    { playerColor: 'w', colorLabel: '白棋', outcome: 'draw', outcomeLabel: '和棋' }
  );
  assert.equal(
    resolveQueriedGameOutcome({ white: 'Hikaru', black: 'Magnus', result: '1-0' }, 'other'),
    null
  );
});

test('supports full Chess.com parsing without 20-game cap, timestampMs, deduplication, and archive YM extraction', () => {
  const rawGames = Array.from({ length: 45 }, (_, i) => ({
    url: `https://chess.com/game/${i + 1}`,
    pgn: KASPAROV_TOPALOV_PGN,
    time_control: '180+2',
    end_time: 1700000000 + i * 600,
    white: { username: 'Hikaru', rating: 3200, result: 'win' },
    black: { username: 'Opponent', rating: 2900, result: 'resigned' },
  }));
  const parsed = parseChessComGames(rawGames);
  assert.equal(parsed.length, 45);
  assert.equal(parsed[0].id, 'https://chess.com/game/45');
  assert.equal(parsed[0].timestampMs, (1700000000 + 44 * 600) * 1000);
  assert.equal(parseChessComGames(rawGames, 10).length, 10);

  const ndjson = [
    JSON.stringify({
      id: 'l1',
      pgn: MORPHY_OPERA_PGN,
      winner: 'white',
      createdAt: 1700000500000,
      players: { white: { user: { name: 'A' }, rating: 2500 }, black: { user: { name: 'B' }, rating: 2400 } },
    }),
    JSON.stringify({
      id: 'l2',
      pgn: MORPHY_OPERA_PGN,
      winner: 'black',
      createdAt: 1700000100000,
      players: { white: { user: { name: 'A' }, rating: 2500 }, black: { user: { name: 'B' }, rating: 2400 } },
    }),
  ].join('\n');
  const lichess = parseLichessNdjson(ndjson);
  assert.equal(lichess[0].timestampMs, 1700000500000);
  assert.equal(lichess[1].timestampMs, 1700000100000);

  const { merged, addedCount } = appendUniqueGames(parsed.slice(0, 20), [
    parsed[19],
    parsed[20],
    parsed[21],
  ]);
  assert.equal(addedCount, 2);
  assert.equal(merged.length, 22);

  assert.equal(
    extractChessComArchiveYm('https://api.chess.com/pub/player/hikaru/games/2025/09'),
    '2025/09'
  );
  assert.equal(
    extractChessComArchiveYm('https://api.chess.com/pub/player/hikaru/games/2025/13'),
    null
  );
});

test('resolves mutually exclusive move sound priorities and reuses Move.mp3 for checks', () => {
  assert.equal(LICHESS_SOUND_URLS.check, LICHESS_SOUND_URLS.move);
  assert.ok(SOUND_COOLDOWN_MS >= 60 && SOUND_COOLDOWN_MS <= 80);

  // Checkmate / game over always wins over capture and check
  assert.equal(
    resolveMoveSoundType({ isCheckmate: true, isCapture: true, isCheck: true }),
    'end'
  );
  assert.equal(
    resolveMoveSoundType({ isGameOver: true, isCapture: true }),
    'end'
  );

  // Capture wins over check (prevents double audio stutter on capturing check)
  assert.equal(resolveMoveSoundType({ isCapture: true, isCheck: true }), 'capture');

  // Check uses dedicated check branch (which plays Move.mp3)
  assert.equal(resolveMoveSoundType({ isCheck: true }), 'check');

  // Normal move, castle, promotion all map cleanly to move
  assert.equal(resolveMoveSoundType({}), 'move');
  assert.equal(resolveMoveSoundType({ isCastle: true }), 'move');
  assert.equal(resolveMoveSoundType({ isPromotion: true }), 'move');
});

test('handles LAN lobby room codes, strict duplicate nickname detection, pruning, and sorting', () => {
  assert.equal(LAN_LOBBY_PEER_ID, 'flint-chess-classroom-lobby');
  assert.equal(isValidRoomCode('4829'), true);
  assert.equal(isValidRoomCode('482'), false);
  assert.equal(isValidRoomCode('abcd'), false);

  const generated = generateRoomCode(['1000']);
  assert.equal(isValidRoomCode(generated), true);
  assert.notEqual(generated, '1000');

  assert.equal(hasDuplicateNickname('小明', ['小红']), false);
  assert.equal(hasDuplicateNickname('小明', ['小明']), true);
  assert.equal(hasDuplicateNickname('Alice', ['alice']), true);
  assert.equal(normalizeNickname('   ', '观众'), '观众');

  const now = 100_000;
  const rooms = [
    { roomId: '1111', hostName: 'A', playersCount: 2, spectatorsCount: 1, status: 'playing' as const, config: DEFAULT_LAN_ROOM_CONFIG, updatedAt: now - 1000 },
    { roomId: '2222', hostName: 'B', playersCount: 1, spectatorsCount: 0, status: 'waiting' as const, config: DEFAULT_LAN_ROOM_CONFIG, updatedAt: now - 2000 },
    { roomId: '3333', hostName: 'Stale', playersCount: 1, spectatorsCount: 0, status: 'waiting' as const, config: DEFAULT_LAN_ROOM_CONFIG, updatedAt: now - 30_000 },
  ];
  const fresh = pruneStaleRooms(rooms, now, 20_000);
  assert.equal(fresh.length, 2);

  const sorted = sortLobbyRooms(fresh);
  assert.equal(sorted[0].roomId, '2222');
  assert.equal(sorted[1].roomId, '1111');

  const updated = upsertLobbyRoom(
    fresh,
    { roomId: '2222', hostName: 'B', playersCount: 2, spectatorsCount: 2, status: 'playing', config: DEFAULT_LAN_ROOM_CONFIG, updatedAt: now },
    now
  );
  assert.equal(updated.find((r) => r.roomId === '2222')?.playersCount, 2);
});

test('formats time controls, clocks, filters chat visibility, and builds valid PGN', () => {
  assert.equal(TIME_CONTROL_CATEGORIES.length, 4);
  assert.equal(formatTimeControlLabel('3+2'), '超快棋 3+2');
  assert.equal(formatTimeControlLabel('1+0'), '子弹棋 1+0');
  assert.equal(formatTimeControlLabel('15+10'), '快棋 15+10');
  assert.equal(formatTimeControlLabel('30+0'), '慢棋 30+0');
  assert.equal(formatTimeControlLabel('unlimited'), '不限时');

  assert.equal(formatClockMs(180_000, false), '3:00');
  assert.equal(formatClockMs(9_400, false), '0:09.4');
  assert.equal(formatClockMs(0, true), '∞');

  const msgs = [
    { id: '1', senderPeerId: 'p1', senderName: '白方', senderRole: 'player' as const, text: '你好', createdAt: 1 },
    { id: '2', senderPeerId: 's1', senderName: '观众甲', senderRole: 'spectator' as const, text: '好棋', createdAt: 2 },
  ];

  // Chat disabled -> empty for everyone
  assert.equal(
    filterVisibleChatMessages(msgs, 'spectator', { timeControl: '3+2', allowChat: false, playersSeeSpectatorChat: true }).length,
    0
  );
  // Hide spectator chat from players only
  const playerVisible = filterVisibleChatMessages(msgs, 'player', {
    timeControl: '3+2',
    allowChat: true,
    playersSeeSpectatorChat: false,
  });
  assert.equal(playerVisible.length, 1);
  assert.equal(playerVisible[0].senderRole, 'player');

  // Spectators always see all messages when chat is enabled
  const specVisible = filterVisibleChatMessages(msgs, 'spectator', {
    timeControl: '3+2',
    allowChat: true,
    playersSeeSpectatorChat: false,
  });
  assert.equal(specVisible.length, 2);

  // Build PGN ready for Review import
  const pgn = buildPgnFromMoves({
    event: '测试对局',
    white: '小明',
    black: '小红',
    result: '1-0',
    timeControl: '3+2',
    date: '2026.12.19',
    movesSan: ['e4', 'e5', 'Nf3', 'Nc6'],
  });
  assert.ok(pgn.includes('[White "小明"]'));
  assert.ok(pgn.includes('[Black "小红"]'));
  assert.ok(pgn.includes('[Result "1-0"]'));
  assert.ok(pgn.includes('[TimeControl "180+2"]'));
  const reparsed = parsePgnGame(pgn);
  assert.equal(reparsed.moves.length, 4);

  // Custom time control clamping, formatting, clock init, and PGN header
  assert.deepEqual(clampCustomTime({ customMinutes: 0, customIncrementSec: -5 }), {
    minutes: 1,
    incrementSec: 0,
  });
  assert.deepEqual(clampCustomTime({ customMinutes: 999, customIncrementSec: 300 }), {
    minutes: 180,
    incrementSec: 120,
  });
  assert.equal(
    formatTimeControlLabel('custom', { customMinutes: 7, customIncrementSec: 5 }),
    '自定义 7+5'
  );
  const customClock = createInitialClock({
    timeControl: 'custom',
    customMinutes: 7,
    customIncrementSec: 5,
  });
  assert.equal(customClock.whiteMs, 420_000);
  assert.equal(customClock.blackMs, 420_000);
  assert.equal(customClock.unlimited, false);

  const customPgn = buildPgnFromMoves({
    event: '自定义测试',
    white: '甲',
    black: '乙',
    result: '1/2-1/2',
    timeControl: 'custom',
    customMinutes: 7,
    customIncrementSec: 5,
    date: '2026.12.19',
    movesSan: ['d4', 'd5'],
  });
  assert.ok(customPgn.includes('[TimeControl "420+5"]'));
});

test('computes dynamic AI think delays strictly within difficulty and Elo tiers', () => {
  assert.equal(getBotThinkDelayMs('easy', { rng: () => 0 }), 350);
  assert.equal(getBotThinkDelayMs('easy', { rng: () => 1 }), 900);
  assert.equal(getBotThinkDelayMs('medium', { rng: () => 0 }), 800);
  assert.equal(getBotThinkDelayMs('medium', { rng: () => 1 }), 1800);
  assert.equal(getBotThinkDelayMs('hard', { rng: () => 0 }), 1500);
  assert.equal(getBotThinkDelayMs('hard', { rng: () => 1 }), 3200);

  // Numeric Elo buckets
  assert.equal(getBotThinkDelayMs(900, { rng: () => 0 }), 350);
  assert.equal(getBotThinkDelayMs(1199, { rng: () => 1 }), 900);
  assert.equal(getBotThinkDelayMs(1200, { rng: () => 0 }), 800);
  assert.equal(getBotThinkDelayMs(1799, { rng: () => 1 }), 1800);
  assert.equal(getBotThinkDelayMs(1800, { rng: () => 0 }), 1500);
  assert.equal(getBotThinkDelayMs(2400, { rng: () => 1 }), 3200);

  // Capture/check weight increases delay slightly while staying clamped within max
  const quiet = getBotThinkDelayMs('medium', { rng: () => 0.4 });
  const tactical = getBotThinkDelayMs('medium', { rng: () => 0.4, isCapture: true, isCheck: true });
  assert.ok(tactical > quiet);
  assert.ok(tactical <= 1800);
  assert.equal(getBotThinkDelayMs('hard', { rng: () => 0.99, isCapture: true, isCheck: true }), 3200);
});

test('generates deterministic, valid, varied room piece icons from roomId', () => {
  const first = getDeterministicRoomIcon('4821');
  const again = getDeterministicRoomIcon('4821');
  assert.deepEqual(first, again);
  assert.ok(ROOM_ICON_PIECES.includes(first.piece));
  assert.ok(first.color === 'w' || first.color === 'b');
  assert.ok(ROOM_ICON_STYLES.includes(first.style));

  // Across many room IDs, icons should exhibit variety across pieces, colors, and styles
  const pieces = new Set<string>();
  const colors = new Set<string>();
  const styles = new Set<string>();
  for (let i = 1000; i < 1120; i++) {
    const ic = getDeterministicRoomIcon(String(i));
    pieces.add(ic.piece);
    colors.add(ic.color);
    styles.add(ic.style);
  }
  assert.ok(pieces.size >= 4);
  assert.equal(colors.size, 2);
  assert.equal(styles.size, 3);
});

test('parses Lichess NDJSON and JSON array payloads safely', () => {
  const sampleGame = {
    id: 'l-test-1',
    pgn: MORPHY_OPERA_PGN,
    winner: 'white',
    createdAt: 1700000000000,
    players: {
      white: { user: { name: 'DrNykterstein' }, rating: 3100 },
      black: { user: { name: 'Challenger' }, rating: 2800 },
    },
  };
  const fromNdjson = parseLichessGamesPayload(`\n${JSON.stringify(sampleGame)}\n\n`);
  assert.equal(fromNdjson.length, 1);
  assert.equal(fromNdjson[0].white, 'DrNykterstein');

  const fromArray = parseLichessGamesPayload(JSON.stringify([sampleGame]));
  assert.equal(fromArray.length, 1);
  assert.equal(fromArray[0].id, 'l-test-1');

  assert.deepEqual(parseLichessGamesPayload('   '), []);
});

test('maps HTTP error responses to clear Chinese messages and rejects HTML SPA fallbacks', async () => {
  assert.throws(
    () => throwForBadResponse(new Response('', { status: 404 }), 'Chess.com'),
    /未找到该 Chess\.com 用户/
  );
  assert.throws(
    () => throwForBadResponse(new Response('', { status: 429 }), 'Lichess'),
    /请求过于频繁（429），请稍后再试/
  );
  assert.throws(
    () => throwForBadResponse(new Response('', { status: 502 }), 'Lichess'),
    /Lichess API 请求失败 \(502\)/
  );

  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response('<!DOCTYPE html><html><body>SPA</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })) as typeof fetch;

    await assert.rejects(
      () => fetchValidatedJson('https://api.chess.com/pub/player/hikaru/games/archives', 'Chess.com'),
      /返回了非 JSON 内容/
    );

    // Empty archives throws exact Chinese message and uses clean fetch(url) with no custom headers
    let seenInit: RequestInit | undefined = { headers: { bad: '1' } };
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      seenInit = init;
      return new Response(JSON.stringify({ archives: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    await assert.rejects(
      () => fetchChessComLatestGames('NobodyHere'),
      /该 Chess\.com 用户暂无公开对局/
    );
    assert.equal(seenInit, undefined);

    // Direct CORS/Cloudflare failure skips SPA HTML on /api/... and succeeds on /.netlify/functions/...
    const origError = console.error;
    console.error = () => {};
    try {
      const requestedUrls: string[] = [];
      globalThis.fetch = (async (input: string | URL | Request) => {
        const u = String(input);
        requestedUrls.push(u);
        if (u.startsWith('https://api.chess.com/')) {
          throw new TypeError('Failed to fetch');
        }
        if (u.startsWith('/api/chesscom/')) {
          return new Response('<!DOCTYPE html><html><body>SPA</body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8' },
          });
        }
        return new Response(
          JSON.stringify({
            archives: ['https://api.chess.com/pub/player/hikaru/games/2026/12'],
            archiveIndex: 0,
            games: [
              {
                url: 'https://www.chess.com/game/live/1',
                pgn: KASPAROV_TOPALOV_PGN,
                time_control: '600',
                end_time: 1700000000,
                white: { username: 'Hikaru', rating: 3200, result: 'win' },
                black: { username: 'Opponent', rating: 2900, result: 'resigned' },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }) as typeof fetch;

      const fallbackRes = await fetchChessComLatestGames('Hikaru');
      assert.equal(fallbackRes.games.length, 1);
      assert.equal(fallbackRes.archiveIndex, 0);
      assert.deepEqual(requestedUrls, [
        'https://api.chess.com/pub/player/hikaru/games/archives',
        '/api/chesscom/games/hikaru',
        '/.netlify/functions/chesscom-games?username=hikaru',
      ]);

      // All tiers fail -> surfaces real underlying cause and PGN paste hint
      globalThis.fetch = (async (input: string | URL | Request) => {
        const u = String(input);
        if (u.startsWith('https://api.chess.com/')) {
          throw new TypeError('Failed to fetch');
        }
        return new Response('<!DOCTYPE html><html><body>SPA</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }) as typeof fetch;

      await assert.rejects(
        () => fetchChessComLatestGames('Hikaru'),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          assert.match(err.message, /TypeError: Failed to fetch/);
          assert.match(err.message, /SPA 回退 HTML/);
          assert.match(err.message, /PGN/);
          return true;
        }
      );
    } finally {
      console.error = origError;
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('settles in-progress LAN games as abandonment immediately when a player disconnects', () => {
  assert.deepEqual(resolveAbandonmentResult('w'), {
    resultCode: '0-1',
    resultReason: 'abandonment',
    resultText: '白方离开/断网，黑方获胜',
  });
  assert.deepEqual(resolveAbandonmentResult('b'), {
    resultCode: '1-0',
    resultReason: 'abandonment',
    resultText: '黑方离开/断网，白方获胜',
  });

  const playingSnap = {
    roomId: '1234',
    gameId: '1234-1',
    hostPeerId: 'host',
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    status: 'playing' as const,
    gamePhase: 'playing' as const,
    ready: { white: true, black: true },
    colorsRevealed: true,
    config: DEFAULT_LAN_ROOM_CONFIG,
    whiteName: '甲',
    blackName: '乙',
    whitePeerId: 'host',
    blackPeerId: 'guest',
    spectatorsCount: 0,
    members: [],
    moves: [],
    chat: [],
    drawOffer: { fromPeerId: 'guest', fromColor: 'b' as const, fromName: '乙' },
    takebackOffer: { fromPeerId: 'host', fromColor: 'w' as const, fromName: '甲' },
    resetOffer: { fromPeerId: 'host', fromColor: 'w' as const, fromName: '甲' },
    swapOffer: null,
    lastMoveUndoUsed: false,
    clock: { whiteMs: 120000, blackMs: 120000, activeColor: 'b' as const, lastTickAt: 1000, unlimited: false },
    resultText: null,
    resultCode: '*' as const,
    resultReason: null,
    startedAt: '2026.12.20',
  };

  const endedWhiteLeft = applyAbandonmentToSnapshot(playingSnap, 'w');
  assert.equal(endedWhiteLeft.gamePhase, 'ended');
  assert.equal(endedWhiteLeft.status, 'waiting');
  assert.equal(endedWhiteLeft.resultCode, '0-1');
  assert.equal(endedWhiteLeft.resultReason, 'abandonment');
  assert.equal(endedWhiteLeft.resultText, '白方离开/断网，黑方获胜');
  assert.equal(endedWhiteLeft.clock.activeColor, null);
  assert.equal(endedWhiteLeft.clock.lastTickAt, null);
  assert.equal(endedWhiteLeft.drawOffer, null);
  assert.equal(endedWhiteLeft.takebackOffer, null);
  assert.equal(endedWhiteLeft.resetOffer, null);
  assert.equal(endedWhiteLeft.swapOffer, null);

  // Already-ended or waiting snapshots remain untouched
  assert.equal(applyAbandonmentToSnapshot(endedWhiteLeft, 'b'), endedWhiteLeft);
  const waitingSnap = { ...playingSnap, gamePhase: 'waiting' as const, status: 'waiting' as const };
  assert.equal(applyAbandonmentToSnapshot(waitingSnap, 'b'), waitingSnap);
});

test('round-trips exact termination reasons through PGN headers so timeout and abandonment never become resignation', () => {
  const cases: Array<{
    reason: 'timeout' | 'abandonment' | 'checkmate' | 'resignation' | 'stalemate' | 'draw';
    result: '1-0' | '0-1' | '1/2-1/2';
    movesSan: string[];
  }> = [
    { reason: 'timeout', result: '0-1', movesSan: ['e4', 'e5'] },
    { reason: 'abandonment', result: '1-0', movesSan: ['e4', 'e5', 'Nf3'] },
    { reason: 'resignation', result: '1-0', movesSan: ['d4', 'd5'] },
    { reason: 'checkmate', result: '0-1', movesSan: ['f3', 'e5', 'g4', 'Qh4#'] },
    { reason: 'draw', result: '1/2-1/2', movesSan: ['c4', 'c5'] },
  ];

  for (const c of cases) {
    assert.ok(formatTerminationHeader(c.reason, c.result));
    const pgn = buildPgnFromMoves({
      event: '终局原因测试',
      white: '甲',
      black: '乙',
      result: c.result,
      terminationReason: c.reason,
      movesSan: c.movesSan,
    });
    const parsed = parsePgnGame(pgn);
    const outcome = resolveEndgameOutcome(parsed.metadata, parsed.moves.at(-1)!.fen);
    assert.equal(outcome?.reason, c.reason, `Expected ${c.reason} after PGN round-trip, got ${outcome?.reason}`);
  }

  // Chinese termination keywords also map cleanly
  assert.equal(resolveEndgameOutcome({ result: '0-1', termination: '白方超时，黑方获胜' }, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')?.reason, 'timeout');
  assert.equal(resolveEndgameOutcome({ result: '1-0', termination: '黑方离开/断网，白方获胜' }, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')?.reason, 'abandonment');
});

test('clamps custom AI ELO and maps strength options cleanly across 200-3200', () => {
  assert.equal(AI_ELO_MIN, 200);
  assert.equal(clampAiElo(50), 200);
  assert.equal(clampAiElo(9999), AI_ELO_MAX);
  assert.equal(clampAiElo(1532), 1532);

  const beginner = mapEloToStockfishOptions(200);
  const low = mapEloToStockfishOptions(800);
  const mid = mapEloToStockfishOptions(1500);
  const high = mapEloToStockfishOptions(2200);
  const max = mapEloToStockfishOptions(3200);

  // Below 1320 relies on pure Skill Level + shallow depth instead of clamping up to UCI_Elo 1320
  assert.equal(beginner.limitStrength, false);
  assert.equal(beginner.skillLevel, 0);
  assert.equal(low.limitStrength, false);
  assert.equal(mid.limitStrength, true);
  assert.equal(high.limitStrength, true);
  assert.ok(beginner.depth <= low.depth && low.depth < mid.depth && mid.depth <= high.depth && high.depth <= max.depth);
  assert.ok(beginner.skillLevel < low.skillLevel && low.skillLevel < mid.skillLevel && mid.skillLevel < high.skillLevel);
  assert.equal(max.limitStrength, false);
  assert.equal(max.skillLevel, 20);
  assert.ok(mid.uciElo >= 1320 && mid.uciElo <= 3190);
});

test('resolves LAN room colorMode labels, initial host color assignments, and roomName defaults', () => {
  assert.equal(resolveInitialHostColor('white'), 'w');
  assert.equal(resolveInitialHostColor('black'), 'b');
  assert.equal(resolveInitialHostColor('random', () => 0.1), 'w');
  assert.equal(resolveInitialHostColor('random', () => 0.9), 'b');

  assert.equal(formatColorModeLabel('random'), '随机分配');
  assert.equal(formatColorModeLabel('white'), '房主执白');
  assert.equal(formatColorModeLabel('black'), '房主执黑');
});

test('computes Lichess-style pseudo-legal premove targets ignoring blockers and empty pawn captures', () => {
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  // Pawn on e2 can premove 1 step, 2 steps, and both empty diagonals (pre-capture)
  const pawnTargets = getPremoveTargets(startFen, 'e2', 'w').sort();
  assert.deepEqual(pawnTargets, ['d3', 'e3', 'e4', 'f3']);

  // Rook on a1 ignores own pawn on a2 and opponent pieces (full rank & file)
  const rookTargets = getPremoveTargets(startFen, 'a1', 'w');
  assert.equal(rookTargets.length, 14);
  assert.ok(rookTargets.includes('a8'));
  assert.ok(rookTargets.includes('h1'));
  assert.equal(isValidPremoveMove(startFen, 'a1', 'a8', 'w'), true);
  assert.equal(isValidPremoveMove(startFen, 'a1', 'a1', 'w'), false);

  // Knight on g1 reaches f3, h3, e2 (even though e2 has own pawn)
  const knightTargets = getPremoveTargets(startFen, 'g1', 'w').sort();
  assert.deepEqual(knightTargets, ['e2', 'f3', 'h3']);

  // King on e1 includes castling target squares g1 and c1
  const kingTargets = getPremoveTargets(startFen, 'e1', 'w');
  assert.ok(kingTargets.includes('g1'));
  assert.ok(kingTargets.includes('c1'));
  assert.ok(kingTargets.includes('e2'));

  // Wrong color piece yields empty premove targets
  assert.deepEqual(getPremoveTargets(startFen, 'e7', 'w'), []);
  assert.equal(isValidPremoveMove(startFen, 'e7', 'e5', 'w'), false);

  // Black pawn on e7 moves downward
  const blackPawn = getPremoveTargets(startFen, 'e7', 'b').sort();
  assert.deepEqual(blackPawn, ['d6', 'e5', 'e6', 'f6']);
});

test('parses custom FEN and PGN inputs cleanly and rejects invalid syntax with Chinese errors', () => {
  // Empty input
  assert.throws(() => parseCustomPositionInput('   '), /请输入有效的 FEN 或 PGN 内容/);

  // Full 6-field FEN
  const fen6 = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  const parsedFen = parseCustomPositionInput(fen6);
  assert.equal(parsedFen.kind, 'fen');
  assert.equal(parsedFen.initialFen, fen6);
  assert.equal(parsedFen.currentFen, fen6);
  assert.equal(parsedFen.moves.length, 0);

  // 4-field FEN normalized cleanly
  const fen4 = '8/8/8/4k3/8/8/4Q3/4K3 w - -';
  const parsedFen4 = parseCustomPositionInput(fen4);
  assert.equal(parsedFen4.kind, 'fen');
  assert.equal(parsedFen4.initialFen, '8/8/8/4k3/8/8/4Q3/4K3 w - - 0 1');

  // Invalid FEN throws Chinese message
  assert.throws(() => parseCustomPositionInput('8/8/8/8/8/8/8/8 w - - 0 1'), /FEN 格式无效/);

  // Standard PGN
  const parsedPgn = parseCustomPositionInput('1. e4 e5 2. Nf3 Nc6 3. Bb5');
  assert.equal(parsedPgn.kind, 'pgn');
  assert.equal(parsedPgn.initialFen, STANDARD_START_FEN);
  assert.equal(parsedPgn.moves.length, 5);
  assert.equal(parsedPgn.moves[4].san, 'Bb5');

  // Build & re-parse PGN starting from a custom FEN
  const customPgn = buildCustomGamePgn({
    initialFen: fen6,
    movesSan: ['Bb5', 'a6'],
    event: '自定义开局',
  });
  assert.ok(customPgn.includes('[SetUp "1"]'));
  assert.ok(customPgn.includes(`[FEN "${fen6}"]`));
  const reparsed = parseCustomPositionInput(customPgn);
  assert.equal(reparsed.kind, 'pgn');
  assert.equal(reparsed.initialFen, fen6);
  assert.equal(reparsed.moves.length, 2);
  assert.equal(reparsed.moves[0].san, 'Bb5');
  assert.equal(reparsed.moves[1].san, 'a6');

  // Invalid PGN throws Chinese message
  assert.throws(() => parseCustomPositionInput('not a valid chess input'), /无法识别|未检测到/);
});

test('detects indirect sacrifices like 17...Be6!! and relaxes brilliant thresholds appropriately', () => {
  const fischer = parsePgnGame(FISCHER_BYRNE_PGN);
  const be6Idx = fischer.moves.findIndex((m) => m.moveNumber === 17 && m.color === 'b' && m.san === 'Be6');
  assert.ok(be6Idx >= 0, 'expected to find 17...Be6 in Game of the Century');
  const be6Move = fischer.moves[be6Idx];
  const nextMove = fischer.moves[be6Idx + 1]; // 18. Bxb6

  // Even without looking ahead, static scan catches Queen on b6 attacked by Bishop on c5 (3 < 9)
  assert.equal(
    isMaterialSacrifice(be6Move.fenBefore, be6Move.fen, 'b'),
    true
  );

  // With lookahead capture info it also returns true
  assert.equal(
    isMaterialSacrifice(be6Move.fenBefore, be6Move.fen, 'b', {
      capturedByMover: be6Move.captured,
      nextOpponentCaptured: nextMove?.captured,
    }),
    true
  );

  // Check-escape move 17. Kf1 should NOT falsely flag already-hanging Rd1 as a sacrifice
  const kf1Move = fischer.moves[be6Idx - 1]; // 17. Kf1
  assert.equal(kf1Move.san, 'Kf1');
  assert.equal(
    isMaterialSacrifice(kf1Move.fenBefore, kf1Move.fen, 'w', {
      capturedByMover: kf1Move.captured,
      nextOpponentCaptured: be6Move.captured,
      movedToSquare: kf1Move.to,
    }),
    false
  );

  // Small cpLoss (<= 25) + clear edge over second-best triggers brilliant even if not literally #1 due to depth jitter
  const be6Class = classifyMove({
    evalBefore: { cp: -220, mate: null, depth: 12, pvUci: ['g7d4'], pvSan: ['Bd4'], multipv: 1 },
    evalAfter: { cp: -205, mate: null, depth: 12, pvUci: [], pvSan: [], multipv: 1 },
    color: 'b',
    playedUci: be6Move.uci,
    bestMoveUci: 'g7d4',
    secondBestEval: { cp: -80, mate: null, depth: 12, pvUci: ['a7a6'], pvSan: ['a6'], multipv: 2 },
    moveNumber: 17,
    isSacrifice: true,
  });
  assert.equal(be6Class.classification, 'brilliant');

  // Ordinary equal queen trade is NOT treated as a sacrifice
  const tradeFenBefore = '3rq1k1/5ppp/8/8/8/8/5PPP/3RQ1K1 w - - 0 20';
  const tradeFenAfter = '3rQ1k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 20';
  assert.equal(
    isMaterialSacrifice(tradeFenBefore, tradeFenAfter, 'w', {
      capturedByMover: 'q',
      nextOpponentCaptured: 'q',
    }),
    false
  );

  // Equal bishop trade offered by mover (8. Bh6 Bxh6 9. Qxh6) must NOT trigger sacrifice
  const kasparov = parsePgnGame(KASPAROV_TOPALOV_PGN);
  const bh6Idx = kasparov.moves.findIndex((m) => m.moveNumber === 8 && m.color === 'w' && m.san === 'Bh6');
  assert.ok(bh6Idx >= 0);
  const bh6 = kasparov.moves[bh6Idx];
  assert.equal(
    isMaterialSacrifice(bh6.fenBefore, bh6.fen, 'w', {
      capturedByMover: bh6.captured,
      nextOpponentCaptured: kasparov.moves[bh6Idx + 1]?.captured,
      movedToSquare: bh6.to,
      afterRecaptureFen: kasparov.moves[bh6Idx + 2]?.fen,
    }),
    false
  );

  // Stability guards under default balanced sensitivity: <= +5.0 allowed, > +5.0 or forced mate excluded
  const allowedLead = classifyMove({
    evalBefore: { cp: 450, mate: null, depth: 12, pvUci: ['d1d4'], pvSan: ['Rxd4'], multipv: 1 },
    evalAfter: { cp: 460, mate: null, depth: 12, pvUci: [], pvSan: [], multipv: 1 },
    color: 'w',
    playedUci: 'd1d4',
    bestMoveUci: 'd1d4',
    secondBestEval: { cp: 320, mate: null, depth: 12, pvUci: ['e2e4'], pvSan: ['e4'], multipv: 2 },
    moveNumber: 24,
    isSacrifice: true,
    brilliantSensitivity: 'balanced',
  });
  assert.equal(allowedLead.classification, 'brilliant');

  // Already crushing (> +5.0) is excluded in balanced mode, allowed in generous mode
  const crushingBalanced = classifyMove({
    evalBefore: { cp: 580, mate: null, depth: 12, pvUci: ['d1d4'], pvSan: ['Rxd4'], multipv: 1 },
    evalAfter: { cp: 590, mate: null, depth: 12, pvUci: [], pvSan: [], multipv: 1 },
    color: 'w',
    playedUci: 'd1d4',
    bestMoveUci: 'd1d4',
    secondBestEval: { cp: 400, mate: null, depth: 12, pvUci: ['e2e4'], pvSan: ['e4'], multipv: 2 },
    moveNumber: 24,
    isSacrifice: true,
    brilliantSensitivity: 'balanced',
  });
  assert.notEqual(crushingBalanced.classification, 'brilliant');

  // Worsening move (eval drop / blunder) must NEVER be labeled brilliant
  const worseningMove = classifyMove({
    evalBefore: { cp: 150, mate: null, depth: 12, pvUci: ['d1d4'], pvSan: ['Rxd4'], multipv: 1 },
    evalAfter: { cp: 90, mate: null, depth: 12, pvUci: [], pvSan: [], multipv: 1 },
    color: 'w',
    playedUci: 'd1d4',
    bestMoveUci: 'd1d4',
    secondBestEval: { cp: -50, mate: null, depth: 12, pvUci: ['e2e4'], pvSan: ['e4'], multipv: 2 },
    moveNumber: 24,
    isSacrifice: true,
    brilliantSensitivity: 'balanced',
  });
  assert.notEqual(worseningMove.classification, 'brilliant');

  // Small candidate gap (< 100cp) must NOT trigger brilliant in balanced mode
  const tinyGap = classifyMove({
    evalBefore: { cp: 120, mate: null, depth: 12, pvUci: ['d1d4'], pvSan: ['Rxd4'], multipv: 1 },
    evalAfter: { cp: 125, mate: null, depth: 12, pvUci: [], pvSan: [], multipv: 1 },
    color: 'w',
    playedUci: 'd1d4',
    bestMoveUci: 'd1d4',
    secondBestEval: { cp: 80, mate: null, depth: 12, pvUci: ['e2e4'], pvSan: ['e4'], multipv: 2 },
    moveNumber: 24,
    isSacrifice: true,
    brilliantSensitivity: 'balanced',
  });
  assert.notEqual(tinyGap.classification, 'brilliant');

  const forcedMate = classifyMove({
    evalBefore: { cp: null, mate: 3, depth: 12, pvUci: ['d1d4'], pvSan: ['Rxd4'], multipv: 1 },
    evalAfter: { cp: null, mate: 2, depth: 12, pvUci: [], pvSan: [], multipv: 1 },
    color: 'w',
    playedUci: 'd1d4',
    bestMoveUci: 'd1d4',
    moveNumber: 24,
    isSacrifice: true,
  });
  assert.notEqual(forcedMate.classification, 'brilliant');
});

test('exposes AI provider presets, routes Gemini natively, and detects local Ollama endpoints', () => {
  const ids = AI_PROVIDER_PRESETS.map((p) => p.id);
  assert.deepEqual(ids, ['gemini', 'openai', 'deepseek', 'siliconflow', 'ollama']);

  const geminiPreset = AI_PROVIDER_PRESETS.find((p) => p.id === 'gemini');
  assert.ok(geminiPreset);
  assert.equal(geminiPreset.endpoint, 'https://generativelanguage.googleapis.com/v1beta');
  assert.equal('model' in geminiPreset, false);
  for (const preset of AI_PROVIDER_PRESETS) {
    assert.equal('model' in preset, false, `Preset ${preset.id} must not hardcode a model`);
  }

  assert.equal(isGeminiEndpoint('https://generativelanguage.googleapis.com/v1beta'), true);
  assert.equal(isGeminiEndpoint('https://generativelanguage.googleapis.com/v1beta/openai'), true);
  assert.equal(isGeminiEndpoint('https://api.openai.com/v1'), false);

  assert.equal(
    normalizeGeminiGenerateContentUrl(
      'https://generativelanguage.googleapis.com/v1beta',
      'gemini-2.5-flash',
      'test-key'
    ),
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=test-key'
  );
  assert.equal(
    normalizeGeminiGenerateContentUrl(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      'models/gemini-2.5-flash',
      'abc 123'
    ),
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=abc+123'
  );

  assert.equal(isLocalEndpoint('http://localhost:11434/v1/chat/completions'), true);
  assert.equal(isLocalEndpoint('http://127.0.0.1:11434/v1/chat/completions'), true);
  assert.equal(isLocalEndpoint('https://api.deepseek.com/v1/chat/completions'), false);
});

test('generates varied non-repetitive Chinese explanations across consecutive best moves', () => {
  const game = parsePgnGame(FISCHER_BYRNE_PGN);
  const sampleMoves = game.moves.slice(10, 18); // consecutive middlegame moves
  const explanations = sampleMoves.map((move) =>
    generateMoveExplanation(
      move,
      {
        ply: move.ply,
        classification: 'best',
        evalBefore: { cp: 40, mate: null, depth: 10, pvUci: [], pvSan: [], multipv: 1 },
        evalAfter: { cp: 55, mate: null, depth: 10, pvUci: [], pvSan: [], multipv: 1 },
        bestMoveUci: move.uci,
        bestMoveSan: move.san,
        winPctBefore: 53,
        winPctAfter: 54,
        winLoss: 0,
        cpLoss: 0,
        accuracy: 100,
      },
      game.metadata.opening
    )
  );
  const unique = new Set(explanations);
  assert.ok(unique.size >= 4, `Expected diverse explanations, got only ${unique.size} unique out of ${explanations.length}`);
});

test('validates and normalizes OpenAI-compatible AI review endpoint URLs safely', () => {
  assert.equal(
    normalizeChatCompletionsUrl('https://api.openai.com/v1'),
    'https://api.openai.com/v1/chat/completions'
  );
  assert.equal(
    normalizeChatCompletionsUrl('https://example.com/v1/'),
    'https://example.com/v1/chat/completions'
  );
  assert.equal(
    normalizeChatCompletionsUrl('https://example.com/v1/chat/completions'),
    'https://example.com/v1/chat/completions'
  );
  assert.throws(() => normalizeChatCompletionsUrl(''), /填写 API/);
  assert.throws(() => normalizeChatCompletionsUrl('javascript:alert(1)'), /http/);
  assert.throws(() => normalizeChatCompletionsUrl('not-a-url'), /格式无效/);
  assert.throws(() => normalizeChatCompletionsUrl('/api/chat'), /http:\/\/ 或 https:\/\//);
  assert.throws(() => normalizeChatCompletionsUrl('api.openai.com/v1'), /http:\/\/ 或 https:\/\//);
  assert.throws(() => normalizeChatCompletionsUrl('//api.openai.com/v1'), /http:\/\/ 或 https:\/\//);
});

test('strictly validates AI baseUrl and safely summarizes HTML/non-JSON responses without dumping HTML', async () => {
  // Scheme-less Gemini URL must NOT silently bypass validation
  assert.equal(isGeminiEndpoint('generativelanguage.googleapis.com/v1beta'), false);
  assert.equal(isGeminiEndpoint('  https://generativelanguage.googleapis.com/v1beta/  '), true);
  assert.equal(validateAiBaseUrl('  https://api.deepseek.com/v1/  ').hostname, 'api.deepseek.com');
  assert.throws(() => validateAiBaseUrl('   '), /填写 API/);
  assert.throws(() => validateAiBaseUrl('/v1/chat/completions'), /http:\/\/ 或 https:\/\//);

  // testAiConnection rejects relative path before any fetch()
  await assert.rejects(
    () =>
      testAiConnection({
        enabled: true,
        endpoint: '/v1',
        apiKey: 'sk-test',
        model: 'gpt-4o-mini',
      }),
    /http:\/\/ 或 https:\/\//
  );

  // HTML detection & tag-stripped summary capped at 120 chars
  const netlify404Html = `<!DOCTYPE html><html><head><title>Page Not Found - Netlify</title><style>body{color:#000}</style><script>alert(1)</script></head><body><h1>404</h1><p>Looks like you followed a broken link &amp; entered a URL that does not exist.</p></body></html>`;
  assert.equal(isHtmlPayload('text/html; charset=utf-8', netlify404Html), true);
  assert.equal(isHtmlPayload('text/plain', '  <!doctype html><html><body>404</body></html>'), true);
  assert.equal(isHtmlPayload('application/json', '{"ok":true}'), false);

  const summary = summarizeHtmlError(netlify404Html, 120);
  assert.equal(summary, 'Page Not Found - Netlify');
  assert.ok(!summary.includes('<') && !summary.includes('>'));

  const longHtml = `<!DOCTYPE html><html><body>${'Very long error detail '.repeat(20)}</body></html>`;
  const longSummary = summarizeHtmlError(longHtml, 120);
  assert.ok(longSummary.length <= 120);
  assert.ok(!longSummary.includes('<') && !longSummary.includes('<!DOCTYPE'));

  const proxy404Msg = formatHttpErrorMessage(
    404,
    'text/html; charset=utf-8',
    netlify404Html,
    '失败',
    { isServerProxy: true }
  );
  assert.ok(proxy404Msg.includes('HTTP 404'));
  assert.ok(proxy404Msg.includes('/api/gemini'));
  assert.ok(!proxy404Msg.includes('<!DOCTYPE') && !proxy404Msg.includes('<html'));

  const api404Msg = formatHttpErrorMessage(404, 'text/html', netlify404Html, '失败');
  assert.ok(api404Msg.includes('HTTP 404'));
  assert.ok(api404Msg.includes('Page Not Found - Netlify'));
  assert.ok(!api404Msg.includes('<!DOCTYPE') && !api404Msg.includes('<title>'));

  const jsonErrMsg = formatHttpErrorMessage(
    401,
    'application/json',
    JSON.stringify({ error: { status: 'UNAUTHENTICATED', message: 'Invalid API key' } }),
    '失败'
  );
  assert.equal(jsonErrMsg, 'HTTP 401：UNAUTHENTICATED: Invalid API key');

  // parseJsonResponse rejects 200 OK HTML SPA fallback and non-JSON payloads
  await assert.rejects(
    () =>
      parseJsonResponse(
        new Response(netlify404Html, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        })
      ),
    (err: unknown) =>
      err instanceof Error &&
      err.message.includes('HTTP 200') &&
      err.message.includes('HTML') &&
      !err.message.includes('<!DOCTYPE')
  );

  await assert.rejects(
    () =>
      parseJsonResponse(
        new Response('plain text', {
          status: 200,
          headers: { 'content-type': 'text/plain' },
        })
      ),
    /不是 JSON/
  );

  const valid = await parseJsonResponse<{ text: string }>(
    new Response(JSON.stringify({ text: '连接正常' }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
  );
  assert.equal(valid.text, '连接正常');
});

test('fetches, filters, caches, and classifies errors for dynamic AI model lists', async () => {
  clearAiModelsCache();

  assert.equal(
    normalizeModelsUrl('https://api.openai.com/v1/'),
    'https://api.openai.com/v1/models'
  );
  assert.equal(
    normalizeModelsUrl('https://api.openai.com/v1/chat/completions'),
    'https://api.openai.com/v1/models'
  );
  assert.equal(
    normalizeModelCacheKey('https://API.OpenAI.com/v1/'),
    normalizeModelCacheKey('https://api.openai.com/v1/chat/completions')
  );
  assert.throws(() => normalizeModelsUrl('/v1'), /http:\/\/ 或 https:\/\//);

  // Gemini parser: only generateContent text models, stripped, deduplicated, sorted
  const geminiModels = parseGeminiModelsResponse({
    models: [
      { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent', 'countTokens'] },
      { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
      { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['generateContent', 'embedContent'] },
      { name: 'models/imagen-3.0-generate-002', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] },
    ],
  });
  assert.deepEqual(geminiModels, ['gemini-2.5-flash', 'gemini-2.5-pro']);

  // OpenAI-compatible parser: data[].id deduplicated and sorted
  const openAiModels = parseOpenAiModelsResponse({
    data: [{ id: 'gpt-z' }, { id: ' gpt-a ' }, { id: 'gpt-a' }, { id: '' }, {}],
  });
  assert.deepEqual(openAiModels, ['gpt-a', 'gpt-z']);

  // Error classifier rules
  const e401 = classifyHttpModelFetchError(401, 'application/json', '{"error":{"message":"Bad key"}}');
  assert.ok(e401.detail.includes('401') && e401.detail.includes('Bad key'));
  assert.ok(e401.hint.includes('API Key'));

  const e404Html = classifyHttpModelFetchError(
    404,
    'text/html',
    '<!DOCTYPE html><html><head><title>404 Not Found</title></head><body>missing</body></html>'
  );
  assert.ok(e404Html.detail.includes('HTTP 404') && !e404Html.detail.includes('<!DOCTYPE'));
  assert.ok(e404Html.hint.includes('/v1'));

  const e429 = classifyHttpModelFetchError(
    429,
    'application/json',
    JSON.stringify({ error: { message: 'Quota exceeded' } })
  );
  assert.ok(e429.detail.includes('Quota exceeded'));
  assert.ok(e429.hint.includes('额度'));

  // Missing URL / relative URL / missing key rejected before fetch
  await assert.rejects(
    () => fetchAvailableAiModels({ endpoint: '/api/v1', apiKey: 'sk-1' }),
    (err: unknown) => err instanceof AiModelFetchError && err.info.detail.includes('http:// 或 https://')
  );
  await assert.rejects(
    () => fetchAvailableAiModels({ endpoint: 'https://api.openai.com/v1', apiKey: '   ' }),
    (err: unknown) => err instanceof AiModelFetchError && err.info.detail.includes('API Key')
  );

  // Mock fetch to verify caching, empty-list error, and CORS error classification
  const originalFetch = globalThis.fetch;
  let callCount = 0;
  try {
    globalThis.fetch = async () => {
      callCount += 1;
      return new Response(JSON.stringify({ data: [{ id: 'model-b' }, { id: 'model-a' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const first = await fetchAvailableAiModels({
      endpoint: 'https://mock.example.com/v1',
      apiKey: 'sk-test',
    });
    assert.deepEqual(first, ['model-a', 'model-b']);
    assert.equal(callCount, 1);
    assert.deepEqual(getCachedAiModels('https://mock.example.com/v1/'), ['model-a', 'model-b']);

    // Second call uses baseUrl cache without re-fetching
    const cached = await fetchAvailableAiModels({
      endpoint: 'https://mock.example.com/v1/',
      apiKey: 'sk-test',
    });
    assert.deepEqual(cached, ['model-a', 'model-b']);
    assert.equal(callCount, 1);

    // Empty usable list throws descriptive error
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    await assert.rejects(
      () =>
        fetchAvailableAiModels(
          { endpoint: 'https://mock.example.com/v1', apiKey: 'sk-test' },
          { forceRefresh: true }
        ),
      (err: unknown) => err instanceof AiModelFetchError && err.info.detail.includes('未找到')
    );

    // Network/CORS TypeError throws readable CORS guidance
    globalThis.fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(
      () =>
        fetchAvailableAiModels(
          { endpoint: 'https://mock.example.com/v1', apiKey: 'sk-test' },
          { forceRefresh: true }
        ),
      (err: unknown) =>
        err instanceof AiModelFetchError &&
        err.info.detail.includes('CORS') &&
        err.info.hint.includes('CORS')
    );
  } finally {
    globalThis.fetch = originalFetch;
    clearAiModelsCache();
  }
});

test('retries via same-origin AI proxy on CORS failures and routes Gemini with user key through /api/ai/*', async () => {
  clearAiModelsCache();
  const originalFetch = globalThis.fetch;

  try {
    // 1. Direct CORS failure -> automatic POST /api/ai/models proxy success & cache
    const calls1: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls1.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.startsWith('https://cors-blocked.example.com/')) {
        throw new TypeError('Failed to fetch');
      }
      assert.equal(url, '/api/ai/models');
      const body = JSON.parse(String(init?.body ?? '{}')) as { baseUrl?: string; apiKey?: string };
      assert.equal(body.baseUrl, 'https://cors-blocked.example.com/v1');
      assert.equal(body.apiKey, 'sk-proxy');
      return new Response(JSON.stringify({ data: [{ id: 'proxy-b' }, { id: 'proxy-a' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const proxied = await fetchAvailableAiModels({
      endpoint: 'https://cors-blocked.example.com/v1',
      apiKey: 'sk-proxy',
    });
    assert.deepEqual(proxied, ['proxy-a', 'proxy-b']);
    assert.deepEqual(calls1, [
      'GET https://cors-blocked.example.com/v1/models',
      'POST /api/ai/models',
    ]);
    assert.deepEqual(getCachedAiModels('https://cors-blocked.example.com/v1'), ['proxy-a', 'proxy-b']);

    // 2. Direct CORS failure -> proxy 404 HTML preserves original CORS error without HTML dump
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.startsWith('https://no-proxy.example.com/')) {
        throw new TypeError('Failed to fetch');
      }
      return new Response('<!DOCTYPE html><html><body>404 Not Found</body></html>', {
        status: 404,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        fetchAvailableAiModels(
          { endpoint: 'https://no-proxy.example.com/v1', apiKey: 'sk-test' },
          { forceRefresh: true }
        ),
      (err: unknown) =>
        err instanceof AiModelFetchError &&
        err.info.detail.includes('CORS') &&
        !err.info.detail.includes('<!DOCTYPE')
    );

    // 3. Direct CORS failure -> proxy 401 JSON surfaces real 401 error + hint
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.startsWith('https://bad-key.example.com/')) {
        throw new TypeError('Failed to fetch');
      }
      return new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        fetchAvailableAiModels(
          { endpoint: 'https://bad-key.example.com/v1', apiKey: 'sk-bad' },
          { forceRefresh: true }
        ),
      (err: unknown) =>
        err instanceof AiModelFetchError &&
        err.info.detail.includes('401') &&
        err.info.detail.includes('Invalid API key') &&
        err.info.hint.includes('API Key')
    );

    // 4. Gemini with user key routes models -> POST /api/ai/models and test -> POST /api/ai/chat
    const geminiCalls: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      geminiCalls.push({ url, method: init?.method ?? 'GET', body });
      if (url === '/api/ai/models') {
        return new Response(
          JSON.stringify({
            models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ text: '连接正常' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const gModels = await fetchAvailableAiModels(
      {
        endpoint: 'https://generativelanguage.googleapis.com/v1beta',
        apiKey: 'AIza-user-key',
      },
      { forceRefresh: true }
    );
    assert.deepEqual(gModels, ['gemini-2.5-flash']);

    const reply = await testAiConnection({
      enabled: true,
      endpoint: 'https://generativelanguage.googleapis.com/v1beta',
      apiKey: 'AIza-user-key',
      model: 'gemini-2.5-flash',
    });
    assert.equal(reply, '连接正常');
    assert.equal(geminiCalls.length, 2);
    assert.equal(geminiCalls[0].url, '/api/ai/models');
    assert.equal(geminiCalls[0].method, 'POST');
    assert.equal(geminiCalls[0].body.apiKey, 'AIza-user-key');
    assert.equal(geminiCalls[1].url, '/api/ai/chat');
    assert.equal(geminiCalls[1].method, 'POST');
    assert.equal(geminiCalls[1].body.model, 'gemini-2.5-flash');
  } finally {
    globalThis.fetch = originalFetch;
    clearAiModelsCache();
  }
});




