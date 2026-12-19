import { Chess } from 'chess.js';
import type { EngineEval, PieceColor } from '../types/chess';
import { uciListToSan } from './chessLogic';

export function parseUciInfoLine(line: string, fen: string): EngineEval | null {
  if (!line.startsWith('info ') || !line.includes(' score ')) return null;
  if (line.includes('upperbound') || line.includes('lowerbound')) {
    // Still accept if no exact score yet? Better to skip bound-only lines for stability unless needed
  }

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
  const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
  const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
  const npsMatch = line.match(/\bnps\s+(\d+)/);
  const pvMatch = line.match(/\bpv\s+(.+)$/);

  if (!depthMatch || (!cpMatch && !mateMatch)) return null;

  const depth = parseInt(depthMatch[1], 10);
  const multipv = multipvMatch ? parseInt(multipvMatch[1], 10) : 1;
  const nps = npsMatch ? parseInt(npsMatch[1], 10) : undefined;

  const sideToMove = (fen.split(' ')[1] as PieceColor) || 'w';
  const sign = sideToMove === 'b' ? -1 : 1;

  let cp: number | null = null;
  let mate: number | null = null;

  if (cpMatch) {
    cp = parseInt(cpMatch[1], 10) * sign;
  }
  if (mateMatch) {
    const rawMate = parseInt(mateMatch[1], 10);
    mate = rawMate * sign;
  }

  const pvUci = pvMatch ? pvMatch[1].trim().split(/\s+/).filter(Boolean) : [];
  const pvSan = pvUci.length > 0 ? uciListToSan(fen, pvUci.slice(0, 10)) : [];

  return {
    cp,
    mate,
    depth,
    pvUci,
    pvSan,
    multipv,
    nps,
  };
}

/**
 * Deterministic lightweight heuristic evaluator used ONLY if both WASM and ASM.js Stockfish workers fail.
 */
export function evaluatePositionFallback(fen: string, multiPv = 1): EngineEval[] {
  const chess = new Chess(fen);
  const pieceValues: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

  const scoreBoard = (c: Chess): number => {
    if (c.isCheckmate()) {
      return c.turn() === 'w' ? -9999 : 9999;
    }
    if (c.isDraw() || c.isStalemate() || c.isThreefoldRepetition()) return 0;

    let score = 0;
    const board = c.board();
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 8; col++) {
        const sq = board[r][col];
        if (!sq) continue;
        const val = pieceValues[sq.type] || 0;
        const centerDist = Math.abs(3.5 - r) + Math.abs(3.5 - col);
        const positional = sq.type === 'k' ? 0 : Math.round((4 - centerDist) * 6);
        const total = val + positional;
        score += sq.color === 'w' ? total : -total;
      }
    }
    return score;
  };

  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) {
    return [
      {
        cp: chess.isCheckmate() ? (chess.turn() === 'w' ? -9999 : 9999) : 0,
        mate: chess.isCheckmate() ? (chess.turn() === 'w' ? -1 : 1) : null,
        depth: 2,
        pvUci: [],
        pvSan: [],
        multipv: 1,
      },
    ];
  }

  const candidates = moves.map((m) => {
    chess.move(m);
    let evalCp: number;
    if (chess.isCheckmate()) {
      evalCp = chess.turn() === 'b' ? 9999 : -9999;
    } else {
      // 1-ply opponent reply check
      const replies = chess.moves({ verbose: true });
      if (replies.length === 0) {
        evalCp = 0;
      } else {
        let bestReply = chess.turn() === 'w' ? -Infinity : Infinity;
        for (const rep of replies.slice(0, 18)) {
          chess.move(rep);
          const s = scoreBoard(chess);
          if (chess.turn() === 'b') {
            if (s > bestReply) bestReply = s;
          } else {
            if (s < bestReply) bestReply = s;
          }
          chess.undo();
        }
        evalCp = bestReply;
      }
    }
    chess.undo();

    return {
      move: m,
      evalCp,
      uci: `${m.from}${m.to}${m.promotion ?? ''}`,
    };
  });

  const turn = chess.turn();
  candidates.sort((a, b) => (turn === 'w' ? b.evalCp - a.evalCp : a.evalCp - b.evalCp));

  return candidates.slice(0, multiPv).map((c, idx) => ({
    cp: Math.abs(c.evalCp) >= 9000 ? null : c.evalCp,
    mate: Math.abs(c.evalCp) >= 9000 ? (c.evalCp > 0 ? 1 : -1) : null,
    depth: 2,
    pvUci: [c.uci],
    pvSan: [c.move.san],
    multipv: idx + 1,
  }));
}
