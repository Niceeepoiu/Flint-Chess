import React, { useEffect, useMemo, useRef } from 'react';
import { CornerDownLeft } from 'lucide-react';
import type { MoveReviewData, ParsedMove } from '../types/chess';
import { CLASSIFICATION_META } from '../utils/chessLogic';
import { ClassificationBadge } from './ClassificationBadge';

interface MoveListProps {
  moves: ParsedMove[];
  currentPly: number;
  reviewByPly: Record<number, MoveReviewData>;
  variationMoves: ParsedMove[];
  onSelectPly: (ply: number) => void;
  onExitVariation: () => void;
}

const BADGE_CLASSIFICATIONS = new Set([
  'brilliant',
  'great',
  'book',
  'interesting',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
  'forced',
]);

interface MoveCellProps {
  move: ParsedMove | undefined;
  isActive: boolean;
  review: MoveReviewData | undefined;
  activeMoveRef: React.RefObject<HTMLButtonElement | null>;
  onSelectPly: (ply: number) => void;
}

const MoveCell = React.memo<MoveCellProps>(({ move, isActive, review, activeMoveRef, onSelectPly }) => {
  if (!move) return <div className="px-2 py-1" />;
  const meta = review ? CLASSIFICATION_META[review.classification] : null;
  const showBadge = Boolean(review && meta && BADGE_CLASSIFICATIONS.has(review.classification));

  return (
    <button
      ref={isActive ? activeMoveRef : undefined}
      type="button"
      onClick={() => onSelectPly(move.ply)}
      className={`flex items-center justify-between gap-1 px-2 py-1 text-left rounded-xs text-[13px] font-mono-tabular transition-colors cursor-pointer ${
        isActive
          ? 'bg-[var(--accent-green)] text-white font-semibold'
          : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
      }`}
    >
      <span className="truncate">{move.san}</span>
      {review && showBadge && (
        <ClassificationBadge classification={review.classification} size="xs" />
      )}
    </button>
  );
});

interface MoveRowProps {
  moveNumber: number;
  white: ParsedMove | undefined;
  black: ParsedMove | undefined;
  whiteActive: boolean;
  blackActive: boolean;
  whiteReview: MoveReviewData | undefined;
  blackReview: MoveReviewData | undefined;
  activeMoveRef: React.RefObject<HTMLButtonElement | null>;
  onSelectPly: (ply: number) => void;
}

const MoveRow = React.memo<MoveRowProps>(
  ({
    moveNumber,
    white,
    black,
    whiteActive,
    blackActive,
    whiteReview,
    blackReview,
    activeMoveRef,
    onSelectPly,
  }) => (
    <div className="grid grid-cols-[34px_1fr_1fr] items-center gap-1">
      <span className="font-mono-tabular text-xs text-[var(--text-muted)] text-right pr-1.5 select-none">
        {moveNumber}.
      </span>
      <MoveCell
        move={white}
        isActive={whiteActive}
        review={whiteReview}
        activeMoveRef={activeMoveRef}
        onSelectPly={onSelectPly}
      />
      <MoveCell
        move={black}
        isActive={blackActive}
        review={blackReview}
        activeMoveRef={activeMoveRef}
        onSelectPly={onSelectPly}
      />
    </div>
  )
);

const MoveListInner: React.FC<MoveListProps> = ({
  moves,
  currentPly,
  reviewByPly,
  variationMoves,
  onSelectPly,
  onExitVariation,
}) => {
  const activeMoveRef = useRef<HTMLButtonElement | null>(null);
  const inMainLine = variationMoves.length === 0;

  useEffect(() => {
    const timer = setTimeout(() => {
      if (activeMoveRef.current) {
        activeMoveRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }, 90);
    return () => clearTimeout(timer);
  }, [currentPly]);

  const rows = useMemo(() => {
    const out: Array<{ moveNumber: number; white?: ParsedMove; black?: ParsedMove }> = [];
    for (let i = 0; i < moves.length; i += 2) {
      out.push({
        moveNumber: moves[i].moveNumber,
        white: moves[i],
        black: moves[i + 1],
      });
    }
    return out;
  }, [moves]);

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--bg-elevated)] rounded border border-[var(--border-subtle)] overflow-hidden">
      {variationMoves.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[var(--bg-panel)] border-b border-[var(--border-subtle)] text-xs">
          <span className="text-[var(--text-secondary)] truncate">
            正在自由推演：{variationMoves.map((m) => m.san).join(' ')}
          </span>
          <button
            type="button"
            onClick={onExitVariation}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--accent-green)] text-white font-medium whitespace-nowrap shrink-0 hover:bg-[var(--accent-green-hover)] transition-colors duration-200 ease-in-out cursor-pointer"
          >
            <CornerDownLeft className="w-3 h-3" />
            返回原路线
          </button>
        </div>
      )}

      <div data-testid="move-list" className="custom-scrollbar flex-1 overflow-y-auto px-1.5 py-1 space-y-0.5">
        {rows.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)]">暂无走法记录</div>
        ) : (
          rows.map((row) => (
            <MoveRow
              key={row.moveNumber}
              moveNumber={row.moveNumber}
              white={row.white}
              black={row.black}
              whiteActive={Boolean(inMainLine && row.white && currentPly === row.white.ply)}
              blackActive={Boolean(inMainLine && row.black && currentPly === row.black.ply)}
              whiteReview={row.white ? reviewByPly[row.white.ply] : undefined}
              blackReview={row.black ? reviewByPly[row.black.ply] : undefined}
              activeMoveRef={activeMoveRef}
              onSelectPly={onSelectPly}
            />
          ))
        )}
      </div>
    </div>
  );
};

export const MoveList = React.memo(MoveListInner);


