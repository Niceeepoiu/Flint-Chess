export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'book'
  | 'best'
  | 'excellent'
  | 'good'
  | 'interesting'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'
  | 'forced';

export type BoardThemeId = 'lichess-brown' | 'forest-green' | 'slate-blue' | 'soft-walnut';
export type PieceStyleId = 'cburnett' | 'merida' | 'alpha';
export type AccentColorId = 'red' | 'yellow' | 'green' | 'blue' | 'pink';
export type MoveInputMode = 'click' | 'drag' | 'both';

export type BrilliantSensitivity = 'strict' | 'balanced' | 'generous';
export type ReviewDepthOption = 10 | 15 | 20;

export interface AiReviewSettings {
  enabled: boolean;
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface UserSettings {
  theme: 'light' | 'dark';
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  accentColor: AccentColorId;
  showEngineArrows: boolean;
  showOpponentTheme: boolean;
  moveInputMode: MoveInputMode;
  enablePremove: boolean;
  reviewDepth: ReviewDepthOption;
  brilliantSensitivity: BrilliantSensitivity;
  aiReview: AiReviewSettings;
}

export interface GameMetadata {
  white: string;
  black: string;
  whiteElo: string;
  blackElo: string;
  whiteAvatar?: string;
  blackAvatar?: string;
  source?: 'chesscom' | 'lichess' | 'preset' | 'pgn';
  date: string;
  result: string;
  eco: string;
  opening?: string;
  event: string;
  site: string;
  timeControl?: string;
  termination?: string;
}

export interface ParsedMove {
  ply: number; // 1-based index into moves
  moveNumber: number;
  color: PieceColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PieceType;
  flags: string;
  fen: string; // FEN *after* this move
  fenBefore: string; // FEN *before* this move
  isCheck: boolean;
  isCheckmate: boolean;
}

export interface ParsedGame {
  id: string;
  metadata: GameMetadata;
  initialFen: string;
  moves: ParsedMove[];
  pgn: string;
}

export interface EngineEval {
  cp: number | null; // centipawns from White's perspective
  mate: number | null; // positive = White mates in N, negative = Black mates in N
  depth: number;
  pvUci: string[];
  pvSan: string[];
  multipv: number;
  nps?: number;
}

export interface PositionAnalysis {
  fen: string;
  depth: number;
  lines: EngineEval[];
  bestMoveUci: string | null;
}

export interface MoveReviewData {
  ply: number;
  classification: MoveClassification;
  evalBefore: EngineEval;
  evalAfter: EngineEval;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  winPctBefore: number; // from mover's perspective (0-100)
  winPctAfter: number; // from mover's perspective (0-100)
  winLoss: number;
  cpLoss: number;
  accuracy: number;
  isSacrifice?: boolean;
  explanation?: string;
}

export interface ReviewSummaryStats {
  whiteAccuracy: number;
  blackAccuracy: number;
  counts: {
    w: Record<MoveClassification, number>;
    b: Record<MoveClassification, number>;
  };
  keyMoments: number[]; // plies of major swings/blunders/brilliants
}

export interface EngineArrow {
  uci: string;
  from: string;
  to: string;
  pvIndex: number; // 1 = best, 2 = 2nd best, 3 = 3rd best
}

export type UserAnnotationColor = 'green' | 'red' | 'blue' | 'yellow';

export interface UserArrow {
  from: string;
  to: string;
  color: UserAnnotationColor;
}

export interface UserHighlight {
  square: string;
  color: UserAnnotationColor;
}

export type EndgameReason =
  | 'checkmate'
  | 'stalemate'
  | 'draw'
  | 'timeout'
  | 'resignation'
  | 'abandonment'
  | 'other';

export interface EndgameOutcome {
  result: '1-0' | '0-1' | '1/2-1/2';
  winner: PieceColor | null;
  loser: PieceColor | null;
  reason: EndgameReason;
}

export interface ImportedGamePreview {
  id: string;
  source: 'chesscom' | 'lichess' | 'preset';
  white: string;
  black: string;
  whiteElo: string;
  blackElo: string;
  result: string;
  timeControl: string;
  date: string;
  timestampMs?: number;
  eco?: string;
  opening?: string;
  pgn: string;
}

export type EngineBackendStatus =
  | 'initializing'
  | 'ready-wasm'
  | 'ready-asm'
  | 'ready-fallback'
  | 'analyzing'
  | 'error';
