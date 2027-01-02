import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess } from 'chess.js';
import type {
  BoardThemeId,
  EndgameOutcome,
  EngineArrow,
  MoveClassification,
  MoveInputMode,
  PieceColor,
  PieceType,
  UserAnnotationColor,
  UserArrow,
} from '../types/chess';
import { BOARD_THEMES } from '../utils/settings';
import { CLASSIFICATION_META, getPremoveTargets, isValidPremoveMove } from '../utils/chessLogic';
import { ChessPieceSvg } from './ChessPieces';
import { ClassificationBadge } from './ClassificationBadge';
import { EndgameKingBadge } from './EndgameKingBadge';
import { useAnimatedValue } from '../hooks/useAnimatedPresence';

interface ChessBoardProps {
  fen: string;
  boardKey?: string;
  flipped: boolean;
  boardTheme?: BoardThemeId;
  interactive?: boolean;
  moveInputMode?: MoveInputMode;
  enablePremove?: boolean;
  premoveColor?: PieceColor | null;
  isGameActive?: boolean;
  premoveResetKey?: string | number;
  lastMove?: { from: string; to: string } | null;
  engineArrows?: EngineArrow[];
  showBestMoveArrow?: boolean;
  classification?: MoveClassification | null;
  classificationKey?: string | number;
  endgameOutcome?: EndgameOutcome | null;
  onMove: (from: string, to: string, promotion?: PieceType) => boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function squareToCoords(sq: string, flipped: boolean): { col: number; row: number } {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = RANKS.indexOf(sq[1]);
  if (flipped) {
    return { col: 7 - fileIdx, row: 7 - rankIdx };
  }
  return { col: fileIdx, row: rankIdx };
}

function coordsToSquare(col: number, row: number, flipped: boolean): string {
  const fileIdx = flipped ? 7 - col : col;
  const rankIdx = flipped ? 7 - row : row;
  return `${FILES[fileIdx]}${RANKS[rankIdx]}`;
}

function getEngineArrowStyle(pvIndex: number) {
  if (pvIndex === 1) {
    return {
      fill: '#4e9a24',
      fillOpacity: 0.88,
      stroke: 'rgba(255, 255, 255, 0.56)',
      strokeWidth: 2.2,
      shaftHalf: 7.2,
      headLength: 32,
      headWidth: 21,
      notchDepth: 5.5,
    };
  }
  if (pvIndex === 2) {
    return {
      fill: '#2d7cc4',
      fillOpacity: 0.68,
      stroke: 'rgba(255, 255, 255, 0.42)',
      strokeWidth: 1.8,
      shaftHalf: 5.4,
      headLength: 27,
      headWidth: 17.5,
      notchDepth: 4.5,
    };
  }
  return {
    fill: '#d98a1c',
    fillOpacity: 0.5,
    stroke: 'rgba(255, 255, 255, 0.34)',
    strokeWidth: 1.5,
    shaftHalf: 4.4,
    headLength: 24,
    headWidth: 15.5,
    notchDepth: 3.8,
  };
}

function buildArrowLineAndHead(
  fromSq: string,
  toSq: string,
  flipped: boolean,
  style: ReturnType<typeof getEngineArrowStyle>,
  pvIndex: number
): { x1: number; y1: number; x2: number; y2: number; points: string; strokeWidth: number } {
  const start = squareToCoords(fromSq, flipped);
  const end = squareToCoords(toSq, flipped);
  const cx1 = start.col * 100 + 50;
  const cy1 = start.row * 100 + 50;
  const cx2 = end.col * 100 + 50;
  const cy2 = end.row * 100 + 50;
  const dx = cx2 - cx1;
  const dy = cy2 - cy1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  const startOffset = Math.min(22 + (pvIndex - 1) * 1.5, len * 0.22);
  const endMargin = Math.min(12, len * 0.11);
  const x1 = cx1 + ux * startOffset;
  const y1 = cy1 + uy * startOffset;
  const tipX = cx2 - ux * endMargin;
  const tipY = cy2 - uy * endMargin;
  const usableLen = Math.max(24, Math.hypot(tipX - x1, tipY - y1));
  const headLen = Math.min(style.headLength, usableLen * 0.56);
  const headW = style.headWidth * (headLen / style.headLength);
  const baseX = tipX - ux * headLen;
  const baseY = tipY - uy * headLen;

  return {
    x1,
    y1,
    x2: baseX,
    y2: baseY,
    strokeWidth: style.shaftHalf * 2,
    points: `${tipX},${tipY} ${baseX + px * headW},${baseY + py * headW} ${baseX - px * headW},${baseY - py * headW}`,
  };
}

function buildArrowPath(
  fromSq: string,
  toSq: string,
  flipped: boolean,
  style: ReturnType<typeof getEngineArrowStyle>,
  pvIndex: number
): string {
  const start = squareToCoords(fromSq, flipped);
  const end = squareToCoords(toSq, flipped);
  const x1 = start.col * 100 + 50;
  const y1 = start.row * 100 + 50;
  const x2 = end.col * 100 + 50;
  const y2 = end.row * 100 + 50;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  // Offset start slightly past piece body center and stop cleanly with margin before target center
  const startOffset = Math.min(28 + (pvIndex - 1) * 1.5, len * 0.25);
  const endMargin = Math.min(12, len * 0.11);
  const sx = x1 + ux * startOffset;
  const sy = y1 + uy * startOffset;
  const tipX = x2 - ux * endMargin;
  const tipY = y2 - uy * endMargin;
  const usableLen = Math.max(24, Math.hypot(tipX - sx, tipY - sy));
  const headLen = Math.min(style.headLength, usableLen * 0.56);
  const headW = style.headWidth * (headLen / style.headLength);
  const notch = Math.min(style.notchDepth, headLen * 0.22);
  const baseX = tipX - ux * headLen;
  const baseY = tipY - uy * headLen;
  const neckX = baseX + ux * notch;
  const neckY = baseY + uy * notch;
  const tailCapX = sx - ux * style.shaftHalf * 0.75;
  const tailCapY = sy - uy * style.shaftHalf * 0.75;

  return [
    `M ${sx + px * style.shaftHalf} ${sy + py * style.shaftHalf}`,
    `L ${neckX + px * style.shaftHalf} ${neckY + py * style.shaftHalf}`,
    `L ${baseX + px * headW} ${baseY + py * headW}`,
    `L ${tipX} ${tipY}`,
    `L ${baseX - px * headW} ${baseY - py * headW}`,
    `L ${neckX - px * style.shaftHalf} ${neckY - py * style.shaftHalf}`,
    `L ${sx - px * style.shaftHalf} ${sy - py * style.shaftHalf}`,
    `Q ${tailCapX} ${tailCapY} ${sx + px * style.shaftHalf} ${sy + py * style.shaftHalf}`,
    'Z',
  ].join(' ');
}

function readLiveTranslatePx(el: HTMLElement): { x: number; y: number } | null {
  const tr = getComputedStyle(el).transform;
  if (!tr || tr === 'none') return null;
  try {
    const matrix = new DOMMatrixReadOnly(tr);
    if (Number.isFinite(matrix.m41) && Number.isFinite(matrix.m42)) {
      return { x: matrix.m41, y: matrix.m42 };
    }
  } catch {
    // ignore malformed transform string
  }
  return null;
}

interface TrackedPiece {
  id: string;
  square: string;
  color: PieceColor;
  type: PieceType;
  isNew?: boolean;
}

interface FadingCapturedPiece extends TrackedPiece {
  fadeKey: string;
}

const SLIDE_DURATION_MS = 200;
const SLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const CAPTURE_FADE_MS = 190;

const USER_ARROW_STYLES: Record<
  UserAnnotationColor,
  {
    fill: string;
    fillOpacity: number;
    stroke: string;
    strokeWidth: number;
    shaftHalf: number;
    headLength: number;
    headWidth: number;
    notchDepth: number;
  }
> = {
  green: {
    fill: '#15781b',
    fillOpacity: 0.85,
    stroke: 'rgba(255, 255, 255, 0.45)',
    strokeWidth: 1.8,
    shaftHalf: 7.4,
    headLength: 32,
    headWidth: 21,
    notchDepth: 5,
  },
  red: {
    fill: '#d63333',
    fillOpacity: 0.86,
    stroke: 'rgba(255, 255, 255, 0.48)',
    strokeWidth: 1.8,
    shaftHalf: 7.4,
    headLength: 32,
    headWidth: 21,
    notchDepth: 5,
  },
  blue: {
    fill: '#2b76d1',
    fillOpacity: 0.86,
    stroke: 'rgba(255, 255, 255, 0.48)',
    strokeWidth: 1.8,
    shaftHalf: 7.4,
    headLength: 32,
    headWidth: 21,
    notchDepth: 5,
  },
  yellow: {
    fill: '#e3a814',
    fillOpacity: 0.9,
    stroke: 'rgba(255, 255, 255, 0.5)',
    strokeWidth: 1.8,
    shaftHalf: 7.4,
    headLength: 32,
    headWidth: 21,
    notchDepth: 5,
  },
};

const USER_HIGHLIGHT_COLORS: Record<UserAnnotationColor, string> = {
  green: 'rgba(21, 120, 27, 0.48)',
  red: 'rgba(232, 62, 50, 0.52)',
  blue: 'rgba(54, 134, 224, 0.50)',
  yellow: 'rgba(235, 152, 30, 0.54)',
};

function getModifierAnnotationColor(
  e: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean },
  isHighlight: boolean
): UserAnnotationColor {
  if (e.shiftKey) return 'red';
  if (e.altKey) return 'blue';
  if (e.ctrlKey || e.metaKey) return 'yellow';
  return isHighlight ? 'yellow' : 'green';
}

interface BoardSquareProps {
  square: string;
  pieceColor: PieceColor | null;
  pieceType: PieceType | null;
  baseBg: string;
  isLastMove: boolean;
  lastMoveBg: string;
  userHlColor: UserAnnotationColor | undefined;
  isSelected: boolean;
  isPremoveSquare: boolean;
  isCheckedKing: boolean;
  rankLabel: string | null;
  fileLabel: string | null;
  coordColor: string;
  legalHintType: 'dot' | 'capture' | 'premove-dot' | 'premove-ring' | null;
  isHoverLegalTarget: boolean;
  isHoverPremoveTarget: boolean;
  cursorClass: string;
  onSquareMouseDown: (
    e: React.MouseEvent,
    square: string,
    pieceColor: PieceColor | null,
    pieceType: PieceType | null
  ) => void;
}

const BoardSquare = React.memo<BoardSquareProps>(
  ({
    square,
    pieceColor,
    pieceType,
    baseBg,
    isLastMove,
    lastMoveBg,
    userHlColor,
    isSelected,
    isPremoveSquare,
    isCheckedKing,
    rankLabel,
    fileLabel,
    coordColor,
    legalHintType,
    isHoverLegalTarget,
    isHoverPremoveTarget,
    cursorClass,
    onSquareMouseDown,
  }) => {
    return (
      <div
        data-square={square}
        data-selected={isSelected ? 'true' : undefined}
        data-legal-target={isHoverLegalTarget ? 'true' : undefined}
        data-premove-target={isHoverPremoveTarget ? 'true' : undefined}
        data-premove={isPremoveSquare ? 'true' : undefined}
        onMouseDown={(e) => onSquareMouseDown(e, square, pieceColor, pieceType)}
        className={`chess-board-square relative flex items-center justify-center ${cursorClass}`}
        style={{ backgroundColor: baseBg }}
      >
        {/* Last move highlight */}
        {isLastMove && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ backgroundColor: lastMoveBg }}
          />
        )}

        {/* Premove highlight (distinct soft blue-teal tint) */}
        {isPremoveSquare && (
          <div
            data-testid="premove-highlight"
            className="chess-premove-square absolute inset-0 pointer-events-none z-[4]"
          />
        )}

        {/* User right-click square highlight (strictly isolated from engine state) */}
        {userHlColor && (
          <div
            data-testid="user-highlight"
            data-highlight-square={square}
            data-highlight-color={userHlColor}
            className="absolute inset-0 pointer-events-none z-[5]"
            style={{ backgroundColor: USER_HIGHLIGHT_COLORS[userHlColor] }}
          />
        )}

        {/* Selected square highlight */}
        {isSelected && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ backgroundColor: 'rgba(20, 85, 30, 0.32)' }}
          />
        )}

        {/* Check radial glow */}
        {isCheckedKing && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(255,0,0,0.85) 0%, rgba(231,0,0,0.48) 45%, rgba(169,0,0,0) 75%)',
            }}
          />
        )}

        {/* Rank coordinate (left edge) */}
        {rankLabel && (
          <span
            className="absolute top-0.5 left-1 text-[10px] font-bold leading-none pointer-events-none font-mono-tabular"
            style={{ color: coordColor }}
          >
            {rankLabel}
          </span>
        )}

        {/* File coordinate (bottom edge) */}
        {fileLabel && (
          <span
            className="absolute bottom-0.5 right-1 text-[10px] font-bold leading-none pointer-events-none font-mono-tabular"
            style={{ color: coordColor }}
          >
            {fileLabel}
          </span>
        )}

        {/* Legal move / premove target indicators */}
        {legalHintType === 'dot' && (
          <div
            data-legal-hint="true"
            className="w-[28%] h-[28%] rounded-full z-20 pointer-events-none"
            style={{ backgroundColor: 'rgba(20, 85, 30, 0.42)' }}
          />
        )}
        {legalHintType === 'capture' && (
          <div
            data-legal-hint="true"
            className="absolute inset-1 rounded-full border-[5px] z-20 pointer-events-none"
            style={{ borderColor: 'rgba(20, 85, 30, 0.45)' }}
          />
        )}
        {legalHintType === 'premove-dot' && (
          <div data-premove-hint="true" className="chess-premove-dot" />
        )}
        {legalHintType === 'premove-ring' && (
          <div data-premove-hint="true" className="chess-premove-ring" />
        )}
      </div>
    );
  }
);

interface TrackedPiecesLayerProps {
  trackedPieces: TrackedPiece[];
  flipped: boolean;
  dragFrom: string | null;
  pieceNodesRef: React.MutableRefObject<Map<string, HTMLDivElement>>;
}

const TrackedPiecesLayer = React.memo<TrackedPiecesLayerProps>(
  ({ trackedPieces, flipped, dragFrom, pieceNodesRef }) => (
    <div className="absolute inset-0 pointer-events-none z-10">
      {trackedPieces.map((p) => {
        const { col, row } = squareToCoords(p.square, flipped);
        const isBeingDraggedFrom = dragFrom === p.square;
        return (
          <div
            key={p.id}
            data-piece-id={p.id}
            ref={(node) => {
              if (node) {
                pieceNodesRef.current.set(p.id, node);
              } else {
                pieceNodesRef.current.delete(p.id);
              }
            }}
            className="absolute top-0 left-0 w-[12.5%] h-[12.5%] flex items-center justify-center"
            style={{
              transform: `translate3d(${col * 100}%, ${row * 100}%, 0)`,
              opacity: isBeingDraggedFrom ? 0 : 1,
              willChange: 'transform',
            }}
          >
            <div className={`w-[96%] h-[96%] ${p.isNew ? 'animate-piece-in' : ''}`}>
              <ChessPieceSvg color={p.color} type={p.type} />
            </div>
          </div>
        );
      })}
    </div>
  )
);

interface EngineArrowsLayerProps {
  arrows: EngineArrow[];
  flipped: boolean;
}

function areEngineArrowsEqual(
  prev: EngineArrowsLayerProps,
  next: EngineArrowsLayerProps
): boolean {
  if (prev.flipped !== next.flipped) return false;
  if (prev.arrows === next.arrows) return true;
  if (prev.arrows.length !== next.arrows.length) return false;
  for (let i = 0; i < prev.arrows.length; i++) {
    const a = prev.arrows[i];
    const b = next.arrows[i];
    if (a.uci !== b.uci || a.from !== b.from || a.to !== b.to || a.pvIndex !== b.pvIndex) {
      return false;
    }
  }
  return true;
}

const EngineArrowsLayer = React.memo<EngineArrowsLayerProps>(({ arrows, flipped }) => {
  if (arrows.length === 0) return null;
  return (
    <svg
      viewBox="0 0 800 800"
      className="absolute inset-0 w-full h-full pointer-events-none z-25"
      style={{ willChange: 'transform, opacity', transition: 'none' }}
      aria-hidden="true"
    >
      <g
        data-testid="engine-arrows-group"
        style={{ willChange: 'transform, opacity', transition: 'none' }}
      >
        {arrows.map((arrow) => {
          const style = getEngineArrowStyle(arrow.pvIndex);
          const geo = buildArrowLineAndHead(arrow.from, arrow.to, flipped, style, arrow.pvIndex);
          return (
            <g
              key={`pv-${arrow.pvIndex}-${arrow.from}-${arrow.to}`}
              data-testid="engine-arrow"
              data-pv={arrow.pvIndex}
              opacity={style.fillOpacity}
            >
              <line
                x1={geo.x1}
                y1={geo.y1}
                x2={geo.x2}
                y2={geo.y2}
                stroke={style.fill}
                strokeWidth={geo.strokeWidth}
                strokeLinecap="butt"
              />
              <polygon points={geo.points} fill={style.fill} />
            </g>
          );
        })}
      </g>
    </svg>
  );
}, areEngineArrowsEqual);

interface UserArrowsLayerProps {
  userArrows: UserArrow[];
  rightDrag: {
    from: string;
    to: string | null;
    color: UserAnnotationColor;
    highlightColor: UserAnnotationColor;
  } | null;
  flipped: boolean;
}

const UserArrowsLayer = React.memo<UserArrowsLayerProps>(({ userArrows, rightDrag, flipped }) => {
  const showPreview = Boolean(rightDrag && rightDrag.to && rightDrag.to !== rightDrag.from);
  if (userArrows.length === 0 && !showPreview) return null;

  return (
    <svg
      viewBox="0 0 800 800"
      className="absolute inset-0 w-full h-full pointer-events-none z-28"
      aria-hidden="true"
    >
      <g data-testid="user-arrows-group">
        {userArrows.map((arrow) => {
          const style = USER_ARROW_STYLES[arrow.color];
          const d = buildArrowPath(arrow.from, arrow.to, flipped, style, 1);
          return (
            <path
              key={`user-${arrow.from}-${arrow.to}-${arrow.color}`}
              data-testid="user-arrow"
              data-from={arrow.from}
              data-to={arrow.to}
              data-color={arrow.color}
              d={d}
              fill={style.fill}
              fillOpacity={style.fillOpacity}
              stroke={style.stroke}
              strokeWidth={style.strokeWidth}
              strokeLinejoin="round"
              style={{ paintOrder: 'stroke fill' }}
            />
          );
        })}

        {showPreview && rightDrag && rightDrag.to && (() => {
          const style = USER_ARROW_STYLES[rightDrag.color];
          const d = buildArrowPath(rightDrag.from, rightDrag.to, flipped, style, 1);
          return (
            <path
              data-testid="user-arrow-preview"
              d={d}
              fill={style.fill}
              fillOpacity={style.fillOpacity * 0.72}
              stroke={style.stroke}
              strokeWidth={style.strokeWidth}
              strokeLinejoin="round"
              style={{ paintOrder: 'stroke fill' }}
            />
          );
        })()}
      </g>
    </svg>
  );
});

const ChessBoardInner: React.FC<ChessBoardProps> = ({
  fen,
  boardKey = 'default',
  flipped,
  boardTheme = 'lichess-brown',
  interactive = true,
  moveInputMode = 'both',
  enablePremove = false,
  premoveColor = null,
  isGameActive = false,
  premoveResetKey,
  lastMove,
  engineArrows = [],
  showBestMoveArrow = true,
  classification,
  classificationKey,
  endgameOutcome = null,
  onMove,
}) => {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [premove, setPremove] = useState<{ from: string; to: string } | null>(null);
  const [premoveSelected, setPremoveSelected] = useState<string | null>(null);
  const [fadingCaptured, setFadingCaptured] = useState<FadingCapturedPiece[]>([]);

  // Strictly isolated user right-click annotations (never mixed with engineArrows)
  const [userHighlights, setUserHighlights] = useState<Record<string, UserAnnotationColor>>({});
  const [userArrows, setUserArrows] = useState<UserArrow[]>([]);
  const [rightDrag, setRightDrag] = useState<{
    from: string;
    to: string | null;
    color: UserAnnotationColor;
    highlightColor: UserAnnotationColor;
  } | null>(null);

  const justDraggedMoveRef = useRef<string | null>(null);
  const captureUidRef = useRef(0);
  const captureTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Persistent DOM node & FLIP animation registries (never reset across turns)
  const pieceNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const activeAnimsRef = useRef<Map<string, { anim: Animation; targetX: number; targetY: number }>>(
    new Map()
  );
  const lastRestingPosRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const prevBoardSizeRef = useRef<number>(0);

  const themePalette = BOARD_THEMES[boardTheme] || BOARD_THEMES['lichess-brown'];

  // Drag-and-drop piece state (squareSize captured from getBoundingClientRect for zero-offset tracking)
  const [dragState, setDragState] = useState<{
    from: string;
    color: PieceColor;
    type: PieceType;
    clientX: number;
    clientY: number;
    squareSize: number;
    isPremove?: boolean;
  } | null>(null);

  // Pending pawn promotion modal
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string;
    to: string;
    color: PieceColor;
  } | null>(null);
  const promotionPresence = useAnimatedValue(interactive ? pendingPromotion : null, 140);

  const clearUserAnnotations = useCallback(() => {
    setUserHighlights((prev) => (Object.keys(prev).length === 0 ? prev : {}));
    setUserArrows((prev) => (prev.length === 0 ? prev : []));
    setRightDrag(null);
  }, []);

  // Clear transient interaction state (including unconfirmed premove draft/selection) AND user annotations on any FEN/turn/game change
  useEffect(() => {
    setSelectedSquare(null);
    setPremoveSelected(null);
    setPendingPromotion(null);
    setDragState(null);
    clearUserAnnotations();
  }, [fen, boardKey, interactive, clearUserAnnotations]);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const boardMatrix = useMemo(() => chess.board(), [chess]);
  const turn = chess.turn();
  const inCheck = chess.inCheck();

  const canSetPremove = Boolean(
    enablePremove && premoveColor && isGameActive && !interactive && turn !== premoveColor
  );

  // Clear queued premove when game resets, premove disabled, game ends, or undo resets
  useEffect(() => {
    setPremove(null);
    setPremoveSelected(null);
  }, [boardKey, enablePremove, isGameActive, premoveResetKey]);

  // Execute queued premove with zero delay as soon as it becomes the player's turn
  useEffect(() => {
    if (!enablePremove || !isGameActive || !premoveColor || !premove) return;
    if (!interactive || turn !== premoveColor) return;

    const pending = premove;
    setPremove(null);
    setPremoveSelected(null);

    try {
      const legalMoves = chess
        .moves({ square: pending.from as never, verbose: true })
        .filter((m) => m.to === pending.to);
      if (legalMoves.length === 0) return;
      const promotion: PieceType | undefined = legalMoves.some((m) => m.promotion)
        ? 'q'
        : undefined;
      onMove(pending.from, pending.to, promotion);
    } catch {
      // Silently cancel invalid premove
    }
  }, [
    fen,
    interactive,
    turn,
    enablePremove,
    isGameActive,
    premoveColor,
    premove,
    chess,
    onMove,
  ]);

  // Allow pressing Escape to cancel an active or in-progress premove
  useEffect(() => {
    if (!premove && !premoveSelected) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPremove(null);
        setPremoveSelected(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [premove, premoveSelected]);

  // Stable piece ID tracker (refs are updated ONLY in useEffect after commit, never during render)
  const prevPiecesRef = useRef<TrackedPiece[]>([]);
  const prevBoardKeyRef = useRef<string>(boardKey);
  const prevFlippedRef = useRef<boolean>(flipped);
  const pieceUidRef = useRef(0);

  const { trackedPieces, capturedOutPieces, enableSlide } = useMemo(() => {
    const currentCells: Array<{ square: string; color: PieceColor; type: PieceType }> = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = boardMatrix[r][c];
        if (p) {
          currentCells.push({ square: `${FILES[c]}${RANKS[r]}`, color: p.color, type: p.type });
        }
      }
    }

    const isGameSwitch = prevBoardKeyRef.current !== boardKey;
    const isFlipChange = prevFlippedRef.current !== flipped;
    const prevPieces = isGameSwitch ? [] : prevPiecesRef.current;

    if (prevPieces.length === 0) {
      const initial: TrackedPiece[] = currentCells.map((cell) => ({
        ...cell,
        id: `p-${++pieceUidRef.current}`,
      }));
      return {
        trackedPieces: initial,
        capturedOutPieces: [] as TrackedPiece[],
        enableSlide: false,
      };
    }

    const prevBySquare = new Map<string, TrackedPiece>();
    for (const p of prevPieces) prevBySquare.set(p.square, p);

    const matchedIds = new Set<string>();
    const assignedSquares = new Set<string>();
    const result: TrackedPiece[] = [];
    let movedCount = 0;

    // 1. Keep stationary pieces with matching color & type
    for (const cell of currentCells) {
      const prev = prevBySquare.get(cell.square);
      if (prev && prev.color === cell.color && prev.type === cell.type) {
        result.push({ square: cell.square, color: cell.color, type: cell.type, id: prev.id });
        matchedIds.add(prev.id);
        assignedSquares.add(cell.square);
      }
    }

    // 2. Match moved pieces by same color & type (closest square; handles normal moves, castling, jumps)
    const leftoverPrev = prevPieces.filter((p) => !matchedIds.has(p.id));
    const remainingCells = currentCells.filter((c) => !assignedSquares.has(c.square));
    const stillUnmatchedCells: Array<{ square: string; color: PieceColor; type: PieceType }> = [];

    for (const cell of remainingCells) {
      const targetFile = FILES.indexOf(cell.square[0]);
      const targetRank = RANKS.indexOf(cell.square[1]);

      let bestIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < leftoverPrev.length; i++) {
        const cand = leftoverPrev[i];
        if (cand.color !== cell.color || cand.type !== cell.type) continue;
        const cf = FILES.indexOf(cand.square[0]);
        const cr = RANKS.indexOf(cand.square[1]);
        const dist = Math.hypot(targetFile - cf, targetRank - cr);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }

      if (bestIdx >= 0) {
        const [matched] = leftoverPrev.splice(bestIdx, 1);
        result.push({ square: cell.square, color: cell.color, type: cell.type, id: matched.id });
        movedCount++;
      } else {
        stillUnmatchedCells.push(cell);
      }
    }

    // 3. Match pawn promotions (unmatched pawn -> newly promoted piece of same color on rank 1/8)
    for (const cell of stillUnmatchedCells) {
      const targetFile = FILES.indexOf(cell.square[0]);
      const targetRank = RANKS.indexOf(cell.square[1]);
      let promoIdx = -1;
      let promoDist = Infinity;

      if (cell.square[1] === '8' || cell.square[1] === '1') {
        for (let i = 0; i < leftoverPrev.length; i++) {
          const cand = leftoverPrev[i];
          if (cand.color !== cell.color || cand.type !== 'p') continue;
          const cf = FILES.indexOf(cand.square[0]);
          const cr = RANKS.indexOf(cand.square[1]);
          const dist = Math.hypot(targetFile - cf, targetRank - cr);
          if (dist <= 1.5 && dist < promoDist) {
            promoDist = dist;
            promoIdx = i;
          }
        }
      }

      if (promoIdx >= 0) {
        const [matched] = leftoverPrev.splice(promoIdx, 1);
        result.push({ square: cell.square, color: cell.color, type: cell.type, id: matched.id });
        movedCount++;
      } else {
        result.push({
          square: cell.square,
          color: cell.color,
          type: cell.type,
          id: `p-${++pieceUidRef.current}`,
          isNew: !isFlipChange && !isGameSwitch,
        });
        movedCount++;
      }
    }

    const wasJustDragged =
      Boolean(lastMove && justDraggedMoveRef.current === `${lastMove.from}${lastMove.to}`);

    const shouldSlide =
      !isFlipChange && !isGameSwitch && !wasJustDragged && movedCount > 0 && movedCount <= 32;

    const capturedOut = !isFlipChange && !isGameSwitch && movedCount > 0 ? leftoverPrev : [];

    return {
      trackedPieces: result,
      capturedOutPieces: capturedOut,
      enableSlide: shouldSlide,
    };
  }, [boardMatrix, boardKey, flipped, lastMove]);

  // Clear all active capture timers on unmount
  useEffect(() => {
    const timers = captureTimersRef.current;
    const anims = activeAnimsRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      for (const entry of anims.values()) entry.anim.cancel();
      anims.clear();
    };
  }, []);

  // Reset captured fade queue on game switch or board flip
  useEffect(() => {
    for (const timer of captureTimersRef.current.values()) clearTimeout(timer);
    captureTimersRef.current.clear();
    setFadingCaptured([]);
  }, [boardKey, flipped]);

  // Standard FLIP + Web Animations API sliding inside useLayoutEffect (runs before paint, GPU-composited)
  useLayoutEffect(() => {
    const boardEl = boardRef.current;
    const boardSize = boardEl?.clientWidth || 0;
    const sqSize = boardSize / 8;
    const sizeChanged =
      prevBoardSizeRef.current > 0 && Math.abs(prevBoardSizeRef.current - boardSize) > 1;
    const isGameSwitch = prevBoardKeyRef.current !== boardKey;
    const isFlipChange = prevFlippedRef.current !== flipped;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const shouldAnimate =
      enableSlide && sqSize > 0 && !sizeChanged && !isGameSwitch && !isFlipChange && !reducedMotion;

    const presentIds = new Set<string>();
    const anims = activeAnimsRef.current;
    const prevPosMap = lastRestingPosRef.current;

    if (sqSize > 0) {
      for (const p of trackedPieces) {
        presentIds.add(p.id);
        const { col, row } = squareToCoords(p.square, flipped);
        const targetX = col * sqSize;
        const targetY = row * sqSize;
        const el = pieceNodesRef.current.get(p.id);
        const activeEntry = anims.get(p.id);

        if (!el) {
          prevPosMap.set(p.id, { x: targetX, y: targetY });
          continue;
        }

        if (!shouldAnimate) {
          if (activeEntry) {
            activeEntry.anim.cancel();
            anims.delete(p.id);
          }
          prevPosMap.set(p.id, { x: targetX, y: targetY });
          continue;
        }

        // If an animation for this piece is already heading to the exact same square, let it finish smoothly
        if (
          activeEntry &&
          Math.abs(activeEntry.targetX - targetX) < 0.5 &&
          Math.abs(activeEntry.targetY - targetY) < 0.5
        ) {
          prevPosMap.set(p.id, { x: targetX, y: targetY });
          continue;
        }

        // Measure current live visual position (mid-flight if interrupting an active WAAPI animation)
        let startPos: { x: number; y: number } | null = null;
        if (activeEntry) {
          startPos = readLiveTranslatePx(el);
          activeEntry.anim.cancel();
          anims.delete(p.id);
        } else {
          startPos = prevPosMap.get(p.id) ?? null;
        }

        prevPosMap.set(p.id, { x: targetX, y: targetY });

        if (!startPos || p.isNew) continue;

        const dx = startPos.x - targetX;
        const dy = startPos.y - targetY;
        if (Math.hypot(dx, dy) < 0.75) continue;

        if (typeof el.animate === 'function') {
          const anim = el.animate(
            [
              { transform: `translate3d(${startPos.x}px, ${startPos.y}px, 0)` },
              { transform: `translate3d(${targetX}px, ${targetY}px, 0)` },
            ],
            {
              duration: SLIDE_DURATION_MS,
              easing: SLIDE_EASING,
              fill: 'none',
            }
          );
          anims.set(p.id, { anim, targetX, targetY });
          const cleanup = () => {
            if (anims.get(p.id)?.anim === anim) {
              anims.delete(p.id);
            }
          };
          anim.onfinish = cleanup;
          anim.oncancel = cleanup;
        }
      }

      // Clean up refs for captured / removed pieces
      for (const id of Array.from(prevPosMap.keys())) {
        if (!presentIds.has(id)) {
          prevPosMap.delete(id);
          const entry = anims.get(id);
          if (entry) {
            entry.anim.cancel();
            anims.delete(id);
          }
        }
      }
      prevBoardSizeRef.current = boardSize;
    }

    prevPiecesRef.current = trackedPieces;
    prevBoardKeyRef.current = boardKey;
    prevFlippedRef.current = flipped;
    justDraggedMoveRef.current = null;
  }, [trackedPieces, enableSlide, boardKey, flipped]);

  // Append captured pieces to an independent fade-out queue so rapid subsequent moves never abort fade-out
  useEffect(() => {
    if (capturedOutPieces.length === 0) return;

    const entries: FadingCapturedPiece[] = capturedOutPieces.map((p) => ({
      ...p,
      fadeKey: `cap-${++captureUidRef.current}-${p.id}`,
    }));

    setFadingCaptured((prev) => [...prev, ...entries]);

    for (const item of entries) {
      const timer = setTimeout(() => {
        captureTimersRef.current.delete(item.fadeKey);
        setFadingCaptured((prev) => prev.filter((c) => c.fadeKey !== item.fadeKey));
      }, CAPTURE_FADE_MS);
      captureTimersRef.current.set(item.fadeKey, timer);
    }
  }, [capturedOutPieces]);

  // Keep resting pixel positions synced on container resize so resizing never causes stale slides
  useEffect(() => {
    const boardEl = boardRef.current;
    if (!boardEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const size = boardEl.clientWidth;
      if (size <= 0 || Math.abs(size - prevBoardSizeRef.current) < 1) return;
      const sq = size / 8;
      prevBoardSizeRef.current = size;
      for (const entry of activeAnimsRef.current.values()) {
        entry.anim.cancel();
      }
      activeAnimsRef.current.clear();
      for (const p of prevPiecesRef.current) {
        const { col, row } = squareToCoords(p.square, prevFlippedRef.current);
        lastRestingPosRef.current.set(p.id, { x: col * sq, y: row * sq });
      }
    });
    observer.observe(boardEl);
    return () => observer.disconnect();
  }, []);

  const checkedKingSquare = useMemo(() => {
    if (!inCheck) return null;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = boardMatrix[r][c];
        if (piece && piece.type === 'k' && piece.color === turn) {
          return `${FILES[c]}${RANKS[r]}`;
        }
      }
    }
    return null;
  }, [boardMatrix, inCheck, turn]);

  const kingSquares = useMemo(() => {
    const out: { w: string | null; b: string | null } = { w: null, b: null };
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = boardMatrix[r][c];
        if (piece && piece.type === 'k') {
          out[piece.color] = `${FILES[c]}${RANKS[r]}`;
        }
      }
    }
    return out;
  }, [boardMatrix]);

  const activeSourceSquare = interactive ? dragState?.from || selectedSquare : null;

  const legalTargets = useMemo(() => {
    if (!interactive || !activeSourceSquare) {
      return new Map<string, { isCapture: boolean; isPromotion: boolean }>();
    }
    const moves = chess.moves({ square: activeSourceSquare as never, verbose: true });
    const map = new Map<string, { isCapture: boolean; isPromotion: boolean }>();
    for (const m of moves) {
      map.set(m.to, {
        isCapture: Boolean(m.captured || m.flags.includes('e')),
        isPromotion: Boolean(m.promotion),
      });
    }
    return map;
  }, [chess, activeSourceSquare, interactive]);

  const activePremoveSource = canSetPremove
    ? (dragState?.isPremove ? dragState.from : premoveSelected)
    : null;

  const premoveTargetSet = useMemo(() => {
    if (!canSetPremove || !premoveColor || !activePremoveSource) {
      return new Set<string>();
    }
    return new Set(getPremoveTargets(fen, activePremoveSource, premoveColor));
  }, [canSetPremove, premoveColor, activePremoveSource, fen]);

  const getSquareFromPointer = useCallback(
    (clientX: number, clientY: number): string | null => {
      const el = boardRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
        return null;
      }
      const col = Math.min(7, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8)));
      const row = Math.min(7, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8)));
      return coordsToSquare(col, row, flipped);
    },
    [flipped]
  );

  const attemptMove = useCallback(
    (from: string, to: string, isDragDrop = false) => {
      if (!interactive) return false;
      const moves = chess.moves({ square: from as never, verbose: true }).filter((m) => m.to === to);
      if (moves.length === 0) return false;
      if (moves.some((m) => m.promotion)) {
        setPendingPromotion({ from, to, color: turn });
        return true;
      }
      if (isDragDrop) {
        justDraggedMoveRef.current = `${from}${to}`;
      }
      const ok = onMove(from, to);
      if (ok) {
        setSelectedSquare(null);
      } else {
        justDraggedMoveRef.current = null;
      }
      return ok;
    },
    [chess, interactive, onMove, turn]
  );

  useEffect(() => {
    if (!dragState) return;

    const handleMove = (e: MouseEvent) => {
      setDragState((prev) => (prev ? { ...prev, clientX: e.clientX, clientY: e.clientY } : null));
    };

    const handleUp = (e: MouseEvent) => {
      if (e.button === 0) {
        const targetSq = getSquareFromPointer(e.clientX, e.clientY);
        if (dragState.isPremove && premoveColor) {
          if (
            canSetPremove &&
            targetSq &&
            targetSq !== dragState.from &&
            isValidPremoveMove(fen, dragState.from, targetSq, premoveColor)
          ) {
            setPremove({ from: dragState.from, to: targetSq });
            setPremoveSelected(null);
          } else if (targetSq && targetSq !== dragState.from) {
            setPremove(null);
            setPremoveSelected(null);
          }
        } else if (targetSq && targetSq !== dragState.from) {
          attemptMove(dragState.from, targetSq, true);
        }
        setDragState(null);
      }
    };

    const handleCancel = () => setDragState(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDragState(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('blur', handleCancel);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('blur', handleCancel);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [dragState, getSquareFromPointer, attemptMove, fen, premoveColor, canSetPremove]);

  // Right-click drag to create/toggle user custom arrows or click to toggle square highlights
  useEffect(() => {
    if (!rightDrag) return;

    const handleMove = (e: MouseEvent) => {
      const sq = getSquareFromPointer(e.clientX, e.clientY);
      setRightDrag((prev) => (prev && prev.to !== sq ? { ...prev, to: sq } : prev));
    };

    const handleUp = (e: MouseEvent) => {
      if (e.button !== 2) return;
      const targetSq = getSquareFromPointer(e.clientX, e.clientY);
      if (targetSq) {
        if (targetSq === rightDrag.from) {
          const hlColor = rightDrag.highlightColor;
          setUserHighlights((prev) => {
            const next = { ...prev };
            if (next[targetSq] === hlColor) {
              delete next[targetSq];
            } else {
              next[targetSq] = hlColor;
            }
            return next;
          });
        } else {
          const arrowColor = rightDrag.color;
          setUserArrows((prev) => {
            const existingIdx = prev.findIndex(
              (a) => a.from === rightDrag.from && a.to === targetSq
            );
            if (existingIdx >= 0) {
              const next = [...prev];
              if (next[existingIdx].color === arrowColor) {
                next.splice(existingIdx, 1);
              } else {
                next[existingIdx] = { from: rightDrag.from, to: targetSq, color: arrowColor };
              }
              return next;
            }
            return [...prev, { from: rightDrag.from, to: targetSq, color: arrowColor }];
          });
        }
      }
      setRightDrag(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [rightDrag, getSquareFromPointer]);

  const handleSquareMouseDown = useCallback(
    (
      e: React.MouseEvent,
      square: string,
      pieceColor: PieceColor | null,
      pieceType: PieceType | null
    ) => {
      // Right button: cancel premove if active & start highlight / arrow annotation
      if (e.button === 2) {
        e.preventDefault();
        if (premove || premoveSelected) {
          setPremove(null);
          setPremoveSelected(null);
        }
        setRightDrag({
          from: square,
          to: square,
          color: getModifierAnnotationColor(e, false),
          highlightColor: getModifierAnnotationColor(e, true),
        });
        return;
      }

      if (e.button !== 0) return;

      // Left-click anywhere on the board immediately clears all user right-click marks & arrows
      clearUserAnnotations();

      const allowClick = moveInputMode === 'click' || moveInputMode === 'both';
      const allowDrag = moveInputMode === 'drag' || moveInputMode === 'both';

      // Premove mode (active game, opponent's turn, player enabled premove)
      if (!interactive) {
        if (!canSetPremove || !premoveColor) return;

        if (allowClick && premoveSelected && premoveSelected !== square && premoveTargetSet.has(square)) {
          setPremove({ from: premoveSelected, to: square });
          setPremoveSelected(null);
          return;
        }

        if (pieceColor === premoveColor && pieceType) {
          const isReclickPremoveFrom = premove?.from === square && !premoveSelected;
          if (isReclickPremoveFrom) {
            setPremove(null);
            setPremoveSelected(null);
          } else {
            setPremove(null);
            if (allowClick) {
              setPremoveSelected((prev) => (prev === square ? null : square));
            } else {
              setPremoveSelected(null);
            }
          }

          if (allowDrag) {
            const rect = boardRef.current?.getBoundingClientRect();
            const squareSize = rect && rect.width > 0 ? rect.width / 8 : 56;
            setDragState({
              from: square,
              color: pieceColor,
              type: pieceType,
              clientX: e.clientX,
              clientY: e.clientY,
              squareSize,
              isPremove: true,
            });
          }
        } else {
          setPremove(null);
          setPremoveSelected(null);
        }
        return;
      }

      if (allowClick && selectedSquare && selectedSquare !== square && legalTargets.has(square)) {
        attemptMove(selectedSquare, square, false);
        return;
      }

      if (pieceColor === turn && pieceType) {
        if (allowClick) {
          setSelectedSquare((prev) => (prev === square ? null : square));
        } else {
          setSelectedSquare(null);
        }

        if (allowDrag) {
          const rect = boardRef.current?.getBoundingClientRect();
          const squareSize = rect && rect.width > 0 ? rect.width / 8 : 56;
          setDragState({
            from: square,
            color: pieceColor,
            type: pieceType,
            clientX: e.clientX,
            clientY: e.clientY,
            squareSize,
          });
        }
      } else {
        setSelectedSquare(null);
      }
    },
    [
      premove,
      premoveSelected,
      clearUserAnnotations,
      moveInputMode,
      interactive,
      canSetPremove,
      premoveColor,
      premoveTargetSet,
      selectedSquare,
      legalTargets,
      attemptMove,
      turn,
    ]
  );

  // Render secondary lines underneath primary best move arrow
  const visibleEngineArrows = useMemo(() => {
    if (!showBestMoveArrow || engineArrows.length === 0) return [];
    return [...engineArrows].sort((a, b) => b.pvIndex - a.pvIndex);
  }, [showBestMoveArrow, engineArrows]);

  const classMeta = classification ? CLASSIFICATION_META[classification] : null;

  const squares = useMemo(() => {
    const out: Array<{
      square: string;
      isLight: boolean;
      piece: { color: PieceColor; type: PieceType } | null;
      row: number;
      col: number;
    }> = [];

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const boardRow = flipped ? 7 - row : row;
        const boardCol = flipped ? 7 - col : col;
        const square = `${FILES[boardCol]}${RANKS[boardRow]}`;
        const isLight = (boardRow + boardCol) % 2 === 0;
        const piece = boardMatrix[boardRow][boardCol];
        out.push({
          square,
          isLight,
          piece: piece ? { color: piece.color, type: piece.type } : null,
          row,
          col,
        });
      }
    }
    return out;
  }, [boardMatrix, flipped]);

  return (
    <div
      ref={boardRef}
      data-testid="chess-board"
      data-interactive={interactive ? 'true' : 'false'}
      data-has-selection={interactive && selectedSquare ? 'true' : 'false'}
      data-can-premove={canSetPremove ? 'true' : 'false'}
      data-has-premove-selection={canSetPremove && premoveSelected ? 'true' : 'false'}
      data-dragging={(dragState && (dragState.isPremove ? canSetPremove : interactive)) || rightDrag ? 'true' : 'false'}
      data-promotion-open={pendingPromotion ? 'true' : 'false'}
      onContextMenu={(e) => e.preventDefault()}
      className="relative w-full h-full aspect-square select-none rounded-sm overflow-visible shadow-sm border border-[var(--border-subtle)]"
    >
      {/* 8x8 Square Grid (rounded corners clipped here so badges can safely overhang board edges) */}
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full rounded-sm overflow-hidden">
        {squares.map(({ square, isLight, piece, row, col }) => {
          const isLastMove = Boolean(lastMove && (lastMove.from === square || lastMove.to === square));
          const isSelected = interactive && selectedSquare === square;
          const isPremoveSquare = Boolean(
            premove && (premove.from === square || premove.to === square)
          );
          const isPremoveSelectedSq = canSetPremove && premoveSelected === square;
          const userHlColor = userHighlights[square];
          const legalInfo = legalTargets.get(square);
          const isPremoveTarget = canSetPremove && premoveTargetSet.has(square);
          const isCheckedKing = checkedKingSquare === square;

          const baseBg = isLight ? themePalette.light : themePalette.dark;
          const rankLabel = col === 0 ? square[1] : null;
          const fileLabel = row === 7 ? square[0] : null;
          const coordColor = isLight ? themePalette.coordOnLight : themePalette.coordOnDark;

          const cursorClass = interactive
            ? piece?.color === turn
              ? 'cursor-grab active:cursor-grabbing'
              : legalInfo
                ? 'cursor-pointer'
                : 'cursor-default'
            : canSetPremove
              ? piece?.color === premoveColor
                ? 'cursor-grab active:cursor-grabbing'
                : isPremoveTarget
                  ? 'cursor-pointer'
                  : 'cursor-default'
              : 'cursor-default';

          let legalHintType: 'dot' | 'capture' | 'premove-dot' | 'premove-ring' | null = null;
          if (legalInfo) {
            legalHintType = legalInfo.isCapture ? 'capture' : 'dot';
          } else if (isPremoveTarget) {
            legalHintType = piece ? 'premove-ring' : 'premove-dot';
          }

          const isHoverLegalTarget = Boolean(interactive && selectedSquare && legalInfo);
          const isHoverPremoveTarget = Boolean(canSetPremove && premoveSelected && isPremoveTarget);

          return (
            <BoardSquare
              key={square}
              square={square}
              pieceColor={piece ? piece.color : null}
              pieceType={piece ? piece.type : null}
              baseBg={baseBg}
              isLastMove={isLastMove}
              lastMoveBg={themePalette.lastMove}
              userHlColor={userHlColor}
              isSelected={isSelected}
              isPremoveSquare={isPremoveSquare || isPremoveSelectedSq}
              isCheckedKing={isCheckedKing}
              rankLabel={rankLabel}
              fileLabel={fileLabel}
              coordColor={coordColor}
              legalHintType={legalHintType}
              isHoverLegalTarget={isHoverLegalTarget}
              isHoverPremoveTarget={isHoverPremoveTarget}
              cursorClass={cursorClass}
              onSquareMouseDown={handleSquareMouseDown}
            />
          );
        })}
      </div>

      {/* Captured Pieces Independent Fade-Out Layer */}
      {fadingCaptured.length > 0 && (
        <div className="absolute inset-0 pointer-events-none z-10">
          {fadingCaptured.map((p) => {
            const { col, row } = squareToCoords(p.square, flipped);
            return (
              <div
                key={p.fadeKey}
                data-captured-fade="true"
                className="absolute top-0 left-0 w-[12.5%] h-[12.5%] flex items-center justify-center"
                style={{ transform: `translate3d(${col * 100}%, ${row * 100}%, 0)` }}
              >
                <div className="w-[96%] h-[96%] animate-piece-capture-out">
                  <ChessPieceSvg color={p.color} type={p.type} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Smooth FLIP Sliding Piece Layer (memoized independently so engine arrow updates never re-render pieces) */}
      <TrackedPiecesLayer
        trackedPieces={trackedPieces}
        flipped={flipped}
        dragFrom={dragState && (dragState.isPremove ? canSetPremove : interactive) ? dragState.from : null}
        pieceNodesRef={pieceNodesRef}
      />

      {/* Stockfish Multi-PV Engine Arrows Layer (memoized independently, instant render, zero filter/fade) */}
      <EngineArrowsLayer arrows={visibleEngineArrows} flipped={flipped} />

      {/* User Custom Right-Click Arrows Layer (memoized independently from engineArrows) */}
      <UserArrowsLayer userArrows={userArrows} rightDrag={rightDrag} flipped={flipped} />

      {/* Overflow-visible Badge Overlay Layer (prevents clipping on rank 8 / file h edges, unifies exact overhang & native scale(1) crispness) */}
      <div
        data-testid="board-badge-overlay"
        className="absolute inset-0 pointer-events-none z-35 overflow-visible"
      >
        {squares.map(({ square, col, row }) => {
          let endgameRole: 'winner' | 'loser' | 'draw' | null = null;
          if (endgameOutcome) {
            if (endgameOutcome.winner === null) {
              if (square === kingSquares.w || square === kingSquares.b) endgameRole = 'draw';
            } else {
              if (square === kingSquares[endgameOutcome.winner]) endgameRole = 'winner';
              else if (endgameOutcome.loser && square === kingSquares[endgameOutcome.loser]) {
                endgameRole = 'loser';
              }
            }
          }

          const showClassBadge = Boolean(
            classification && classMeta && lastMove && lastMove.to === square && !endgameRole
          );

          if (!showClassBadge && !endgameRole) return null;

          return (
            <div
              key={`overlay-${square}`}
              className="absolute w-[12.5%] h-[12.5%] overflow-visible"
              style={{ left: `${col * 12.5}%`, top: `${row * 12.5}%` }}
            >
              {showClassBadge && classification && (
                <div
                  key={`${classificationKey ?? lastMove?.to}-${classification}`}
                  data-testid="move-classification-badge"
                  title={`${classMeta?.zhLabel} (${classMeta?.label})`}
                  className="board-badge-slot"
                >
                  <ClassificationBadge classification={classification} size="board" animated />
                </div>
              )}

              {endgameRole && endgameOutcome && (
                <div
                  key={`${boardKey}-${square}-${endgameRole}-${endgameOutcome.reason}`}
                  data-testid="endgame-badge-wrapper"
                  className="board-badge-slot animate-endgame-unified"
                >
                  <EndgameKingBadge role={endgameRole} reason={endgameOutcome.reason} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Dragging piece floating ghost portaled to document.body to avoid transformed ancestors offsetting fixed coordinates */}
      {dragState && (dragState.isPremove ? canSetPremove : interactive) && typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="drag-piece-ghost"
            className="chess-drag-ghost"
            style={{
              left: `${dragState.clientX}px`,
              top: `${dragState.clientY}px`,
              width: `${dragState.squareSize}px`,
              height: `${dragState.squareSize}px`,
            }}
          >
            <ChessPieceSvg color={dragState.color} type={dragState.type} />
          </div>,
          document.body
        )}

      {/* Pawn Promotion Picker Modal */}
      {promotionPresence.value && (
        <div
          className={`absolute inset-0 z-40 bg-black/50 flex items-center justify-center ${
            promotionPresence.isExiting ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'
          }`}
        >
          <div
            className={`bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-md p-2 flex items-center gap-1.5 shadow-xl ${
              promotionPresence.isExiting ? 'animate-modal-out' : 'animate-modal-in'
            }`}
          >
            {(['q', 'r', 'b', 'n'] as PieceType[]).map((pt) => {
              const promo = promotionPresence.value;
              if (!promo) return null;
              return (
                <button
                  key={pt}
                  type="button"
                  aria-label={`升变为 ${pt.toUpperCase()}`}
                  onClick={() => {
                    if (promotionPresence.isExiting) return;
                    const ok = onMove(promo.from, promo.to, pt);
                    setPendingPromotion(null);
                    if (ok) setSelectedSquare(null);
                  }}
                  className="w-12 h-12 rounded hover:bg-[var(--bg-hover)] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChessPieceSvg color={promo.color} type={pt} className="w-11 h-11" />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const ChessBoard = React.memo(ChessBoardInner);

