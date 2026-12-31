import React from 'react';
import { ChevronRight, Compass, Loader2, RefreshCw, Sparkles, Square } from 'lucide-react';
import type {
  MoveClassification,
  MoveReviewData,
  ParsedMove,
  PieceColor,
  ReviewSummaryStats,
} from '../types/chess';
import {
  CLASSIFICATION_META,
  ORDERED_CLASSIFICATIONS,
  generateMoveExplanation,
} from '../utils/chessLogic';
import { ClassificationBadge } from './ClassificationBadge';

interface ReviewSummaryProps {
  moves: ParsedMove[];
  currentPly: number;
  reviewByPly: Record<number, MoveReviewData>;
  summary: ReviewSummaryStats | null;
  isReviewing: boolean;
  isLoadingGame?: boolean;
  reviewStatusText?: string;
  reviewProgress: { done: number; total: number };
  onStartReview: () => void;
  onCancelReview: () => void;
  onJumpToPly: (ply: number) => void;
  onJumpNextClassification: (types: MoveClassification[], color?: PieceColor) => void;
  onPreviewBestMove: (uci: string) => void;
  previewBestMoveUci: string | null;
  whiteName: string;
  blackName: string;
  openingName?: string;
  aiReviewEnabled?: boolean;
  aiCommentary?: string | null;
  aiLoading?: boolean;
  aiError?: string | null;
  onRequestAiCommentary?: () => void;
}

const ReviewSummaryInner: React.FC<ReviewSummaryProps> = ({
  moves,
  currentPly,
  reviewByPly,
  summary,
  isReviewing,
  isLoadingGame = false,
  reviewStatusText = '',
  reviewProgress,
  onStartReview,
  onCancelReview,
  onJumpToPly,
  onJumpNextClassification,
  onPreviewBestMove,
  previewBestMoveUci,
  whiteName,
  blackName,
  openingName,
  aiReviewEnabled = false,
  aiCommentary = null,
  aiLoading = false,
  aiError = null,
  onRequestAiCommentary,
}) => {
  const currentMove = currentPly > 0 ? moves[currentPly - 1] : null;
  const currentReview = currentPly > 0 ? reviewByPly[currentPly] : null;
  const currentMeta = currentReview ? CLASSIFICATION_META[currentReview.classification] : null;

  const pct =
    reviewProgress.total > 0
      ? Math.round((reviewProgress.done / reviewProgress.total) * 100)
      : 0;

  const commentary =
    currentMove && currentReview
      ? currentReview.explanation || generateMoveExplanation(currentMove, currentReview, openingName)
      : null;

  const canShowBetterMoveBtn = Boolean(
    currentMove &&
      currentReview?.bestMoveUci &&
      currentReview.bestMoveUci !== currentMove.uci &&
      ['inaccuracy', 'mistake', 'miss', 'blunder', 'good', 'interesting'].includes(
        currentReview.classification
      )
  );

  const isPreviewingThisMove =
    canShowBetterMoveBtn && previewBestMoveUci === currentReview?.bestMoveUci;

  const renderPlayerColumn = (color: PieceColor) => {
    if (!summary) return null;
    const playerCounts = summary.counts[color];

    return (
      <div
        data-testid={`review-col-${color}`}
        className="flex flex-col divide-y divide-[var(--border-subtle)]/40"
      >
        {ORDERED_CLASSIFICATIONS.map((cls) => {
          const meta = CLASSIFICATION_META[cls];
          const count = playerCounts[cls];
          const isZero = count === 0;

          return (
            <button
              key={`${color}-${cls}`}
              type="button"
              disabled={isZero}
              onClick={() => onJumpNextClassification([cls], color)}
              className={`group flex items-center gap-1.5 px-2.5 py-[2px] text-[11px] transition-colors cursor-pointer disabled:cursor-default ${
                isZero
                  ? 'opacity-45 hover:bg-transparent'
                  : 'hover:bg-[var(--bg-hover)]'
              }`}
            >
              <ClassificationBadge
                classification={cls}
                size="sm"
                className={isZero ? '' : 'group-hover:scale-110'}
              />
              <span
                className={`truncate ${
                  isZero
                    ? 'font-normal text-[var(--text-secondary)]'
                    : 'font-semibold text-[var(--text-primary)]'
                }`}
              >
                {meta.zhLabel}
              </span>
              <span
                aria-hidden="true"
                className="flex-1 mx-1 border-b border-dotted border-[var(--border-subtle)]/70"
              />
              <span
                className={`tabular-nums font-mono-tabular text-right min-w-[18px] ${
                  isZero
                    ? 'font-normal text-[var(--text-muted)]'
                    : 'font-bold text-[var(--text-primary)]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-1.5 text-xs animate-tab-in">
      {/* Explicit Loading / Progress Bar (during game parse or Stockfish review) OR Action Row */}
      {isLoadingGame || isReviewing ? (
        <div
          data-testid="review-loading-card"
          role="status"
          aria-live="polite"
          className="p-2 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)] font-mono-tabular min-w-0 truncate">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-green)] shrink-0" aria-hidden="true" />
              <span className="truncate">
                {isLoadingGame
                  ? reviewStatusText || '正在解析棋谱…'
                  : reviewProgress.done > 0
                    ? `${reviewStatusText || 'Stockfish 深度分析中'} (${reviewProgress.done}/${reviewProgress.total} 步)…`
                    : `${reviewStatusText || '正在准备 Stockfish 引擎…'}`}
              </span>
            </span>
            {isReviewing && (
              <button
                type="button"
                onClick={onCancelReview}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--accent-red)] text-white text-[11px] font-medium hover:opacity-90 transition-opacity duration-200 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                停止
              </button>
            )}
          </div>
          <div className="w-full h-1.5 rounded-full bg-[var(--bg-panel)] overflow-hidden">
            <div
              className={`h-full bg-[var(--accent-green)] transition-[width] duration-200 ${
                isLoadingGame || reviewProgress.done === 0 ? 'animate-pulse' : ''
              }`}
              style={{ width: `${isLoadingGame ? 100 : Math.max(4, pct)}%` }}
            />
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="generate-review-btn"
            onClick={onStartReview}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent-green)] hover:bg-[var(--accent-green-hover)] text-white font-semibold transition-colors duration-200 ease-in-out cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {summary ? '重新复盘分析' : '开始复盘分析'}
          </button>
          {summary && (
            <button
              type="button"
              data-testid="next-mistake-btn"
              onClick={() => onJumpNextClassification(['blunder', 'miss', 'mistake', 'inaccuracy'])}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)] font-medium transition-colors duration-200 ease-in-out cursor-pointer whitespace-nowrap shrink-0"
            >
              下一处错着
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Rich Current Move Commentary Card */}
      {currentMove && currentReview && currentMeta && commentary && (
        <div
          data-testid="move-commentary-card"
          className="p-2 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1"
        >
          <div className="flex items-start gap-2.5">
            <ClassificationBadge
              classification={currentReview.classification}
              size="lg"
              className="mt-0.5"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--text-primary)] font-mono-tabular">
                  {currentMove.moveNumber}
                  {currentMove.color === 'w' ? '. ' : '... '}
                  {currentMove.san}
                  <span className="ml-1.5 font-sans font-semibold" style={{ color: currentMeta.color }}>
                    {currentMeta.zhLabel}
                  </span>
                </span>
                <span className="text-[11px] font-mono-tabular text-[var(--text-muted)] shrink-0">
                  精准度 {currentReview.accuracy.toFixed(0)}%
                </span>
              </div>
              <p className="text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                {commentary}
              </p>
            </div>
          </div>

          {(canShowBetterMoveBtn && currentReview.bestMoveUci) ||
          (aiReviewEnabled && onRequestAiCommentary) ? (
            <div className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5">
              {aiReviewEnabled && onRequestAiCommentary && (
                <button
                  type="button"
                  data-testid="request-ai-commentary-btn"
                  disabled={aiLoading}
                  onClick={onRequestAiCommentary}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)] transition-colors duration-200 ease-in-out cursor-pointer disabled:opacity-60 disabled:cursor-wait whitespace-nowrap"
                >
                  {aiLoading ? (
                    <Loader2 className="w-3 h-3 animate-spin text-[var(--accent-green)]" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3 h-3 text-[var(--accent-green)]" aria-hidden="true" />
                  )}
                  <span>
                    {aiLoading ? 'AI 思考中…' : aiCommentary ? '重新生成 AI 点评' : 'AI 深度点评'}
                  </span>
                </button>
              )}

              {canShowBetterMoveBtn && currentReview.bestMoveUci && (
                <button
                  type="button"
                  data-testid="preview-best-move-btn"
                  onClick={() => onPreviewBestMove(currentReview.bestMoveUci!)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors duration-200 ease-in-out cursor-pointer whitespace-nowrap ${
                    isPreviewingThisMove
                      ? 'bg-[var(--accent-green)] text-white'
                      : 'bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                  }`}
                >
                  <Compass className="w-3 h-3" />
                  {isPreviewingThisMove
                    ? `已高亮推荐: ${currentReview.bestMoveSan}`
                    : `查看推荐走法 (${currentReview.bestMoveSan})`}
                </button>
              )}
            </div>
          ) : null}

          {aiError && (
            <div
              data-testid="ai-commentary-error"
              role="alert"
              className="mt-1 px-2 py-1.5 rounded border border-[var(--accent-red)]/40 bg-[var(--accent-red)]/10 text-[11px] leading-relaxed text-[var(--accent-red)]"
            >
              {aiError}
            </div>
          )}

          {aiCommentary && (
            <div
              data-testid="ai-commentary-result"
              className="mt-1 p-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] space-y-1"
            >
              <div className="flex items-center gap-1 text-[10.5px] font-semibold text-[var(--accent-green)]">
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                <span>AI 深度点评</span>
              </div>
              <p className="text-[11.5px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
                {aiCommentary}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Dual-Column Independent Player Comparison Card */}
      {!isReviewing && summary && (
        <div
          data-testid="review-summary-card"
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden"
        >
          {/* Top Accuracy Header (Left = White, Right = Black) */}
          <div className="grid grid-cols-2 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]">
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-xs bg-[#f7f5f2] border border-[#8c8a88] shrink-0"
                />
                <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                  {whiteName}
                </span>
              </div>
              <span className="text-xs font-bold font-mono-tabular text-[var(--text-primary)] shrink-0">
                {summary.whiteAccuracy.toFixed(1)}%
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-xs bg-[#2b2926] border border-[#66635e] shrink-0"
                />
                <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                  {blackName}
                </span>
              </div>
              <span className="text-xs font-bold font-mono-tabular text-[var(--text-primary)] shrink-0">
                {summary.blackAccuracy.toFixed(1)}%
              </span>
            </div>
          </div>

          {/* Side-by-side 11-row classification breakdown (forced moves intentionally excluded) */}
          <div className="grid grid-cols-2 divide-x divide-[var(--border-subtle)]">
            {renderPlayerColumn('w')}
            {renderPlayerColumn('b')}
          </div>

          {/* Quick Critical Moments */}
          {summary.keyMoments.length > 0 && (
            <div className="px-2.5 py-1.5 border-t border-[var(--border-subtle)]/70 flex items-center gap-1.5 overflow-x-auto bg-[var(--bg-panel)]/50">
              <span className="text-[11px] text-[var(--text-muted)] shrink-0">关键点:</span>
              {summary.keyMoments.slice(0, 8).map((ply) => {
                const m = moves[ply - 1];
                const rev = reviewByPly[ply];
                if (!m || !rev) return null;
                const meta = CLASSIFICATION_META[rev.classification];
                return (
                  <button
                    key={ply}
                    type="button"
                    onClick={() => onJumpToPly(ply)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono-tabular text-[11px] font-semibold border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0 cursor-pointer"
                    style={{ color: meta.color }}
                  >
                    {m.moveNumber}
                    {m.color === 'w' ? '.' : '...'}
                    {m.san}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const ReviewSummary = React.memo(ReviewSummaryInner);

