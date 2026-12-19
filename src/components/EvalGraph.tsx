import React, { useMemo, useState } from 'react';
import type { EngineEval, MoveReviewData, ParsedMove } from '../types/chess';
import { CLASSIFICATION_META, evalToWinPercent, formatEvalScore } from '../utils/chessLogic';

interface EvalGraphProps {
  moves: ParsedMove[];
  evalByPly: Record<number, EngineEval>;
  reviewByPly: Record<number, MoveReviewData>;
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

const EvalGraphInner: React.FC<EvalGraphProps> = ({
  moves,
  evalByPly,
  reviewByPly,
  currentPly,
  onSelectPly,
}) => {
  const [hoverPly, setHoverPly] = useState<number | null>(null);

  const width = 420;
  const height = 88;
  const totalPlies = moves.length;

  const points = useMemo(() => {
    if (totalPlies === 0) return [];
    const pts: Array<{
      ply: number;
      x: number;
      y: number;
      winPct: number;
      evalObj?: EngineEval;
      classification?: MoveReviewData['classification'];
      san?: string;
    }> = [];

    for (let ply = 0; ply <= totalPlies; ply++) {
      const ev = evalByPly[ply];
      const winPct = ev ? evalToWinPercent(ev) : 50;
      const x = totalPlies === 0 ? 0 : (ply / totalPlies) * width;
      const y = height - (winPct / 100) * height;
      const rev = reviewByPly[ply];
      pts.push({
        ply,
        x,
        y,
        winPct,
        evalObj: ev,
        classification: rev?.classification,
        san: ply > 0 ? moves[ply - 1]?.san : undefined,
      });
    }
    return pts;
  }, [moves, evalByPly, reviewByPly, totalPlies]);

  const { areaPath, linePath } = useMemo(() => {
    if (points.length === 0) return { areaPath: '', linePath: '' };
    const lineSegs = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const area = `${lineSegs} L ${width} ${height} L 0 ${height} Z`;
    return { areaPath: area, linePath: lineSegs };
  }, [points]);

  const criticalPoints = useMemo(
    () =>
      points.filter(
        (p) =>
          p.classification &&
          ['blunder', 'miss', 'mistake', 'brilliant', 'great', 'interesting'].includes(
            p.classification
          )
      ),
    [points]
  );

  const activePoint = points[Math.min(currentPly, points.length - 1)];
  const hoveredPoint = hoverPly !== null ? points[hoverPly] : null;

  const handlePointer = (e: React.MouseEvent<SVGSVGElement>) => {
    if (totalPlies === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    return Math.round(relX * totalPlies);
  };

  const hasAnyEval = Object.keys(evalByPly).length > 1;

  return (
    <div
      data-testid="eval-graph-container"
      className="relative w-full select-none bg-[var(--bg-elevated)] rounded border border-[var(--border-subtle)] overflow-hidden"
    >
      {/* Header overlay */}
      <div className="flex items-center justify-between px-2.5 py-1 border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
        <span>局势评估走势</span>
        <span className="font-mono-tabular text-[var(--text-secondary)]">
          {hoveredPoint
            ? `${hoveredPoint.ply === 0 ? '开局' : `${Math.ceil(hoveredPoint.ply / 2)}${hoveredPoint.ply % 2 === 1 ? '.' : '...'} ${hoveredPoint.san}`} · ${formatEvalScore(hoveredPoint.evalObj)}`
            : activePoint?.evalObj
              ? `当前 ${formatEvalScore(activePoint.evalObj)}`
              : hasAnyEval
                ? '点击图表跳转回合'
                : '正在构建局势曲线...'}
        </span>
      </div>

      {/* Relative chart stage: SVG fills area, HTML overlay keeps circular dots 1:1 */}
      <div className="relative w-full h-[72px]">
        <svg
          data-testid="eval-graph"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="w-full h-full block cursor-pointer"
          onMouseMove={(e) => {
            const ply = handlePointer(e);
            if (ply !== undefined) setHoverPly(ply);
          }}
          onMouseLeave={() => setHoverPly(null)}
          onClick={(e) => {
            const ply = handlePointer(e);
            if (ply !== undefined) onSelectPly(ply);
          }}
        >
          {/* Black side backdrop */}
          <rect x="0" y="0" width={width} height={height} fill="var(--graph-black-fill)" />

          {/* Equal 0.0 center line */}
          <line
            x1="0"
            y1={height / 2}
            x2={width}
            y2={height / 2}
            stroke="#8c8a88"
            strokeOpacity="0.45"
            strokeWidth="1"
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          />

          {/* White advantage area fill */}
          {areaPath && <path d={areaPath} fill="var(--graph-white-fill)" fillOpacity="0.92" />}

          {/* Eval curve line */}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="var(--graph-line)"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          )}

          {/* Hover line */}
          {hoveredPoint && (
            <line
              x1={hoveredPoint.x}
              y1="0"
              x2={hoveredPoint.x}
              y2={height}
              stroke="var(--text-muted)"
              strokeWidth="1"
              strokeOpacity="0.55"
              vectorEffect="non-scaling-stroke"
            />
          )}

          {/* Current ply vertical cursor line */}
          {activePoint && (
            <line
              x1={activePoint.x}
              y1="0"
              x2={activePoint.x}
              y2={height}
              stroke="var(--accent-primary)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        {/* HTML dot overlay: guaranteed exact 1:1 circles regardless of container aspect ratio */}
        <div className="absolute inset-0 pointer-events-none">
          {criticalPoints.map((p) => {
            const meta = CLASSIFICATION_META[p.classification!];
            return (
              <span
                key={`dot-${p.ply}`}
                data-testid="eval-graph-dot"
                aria-hidden="true"
                className="absolute block w-[7px] h-[7px] rounded-full"
                style={{
                  left: `${(p.x / width) * 100}%`,
                  top: `${(p.y / height) * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  backgroundColor: meta.color,
                  border: '1px solid var(--bg-panel)',
                }}
              />
            );
          })}

          {activePoint && (
            <span
              data-testid="eval-graph-active-dot"
              aria-hidden="true"
              className="absolute block w-[9px] h-[9px] rounded-full"
              style={{
                left: `${(activePoint.x / width) * 100}%`,
                top: `${(activePoint.y / height) * 100}%`,
                transform: 'translate(-50%, -50%)',
                backgroundColor: 'var(--accent-primary)',
                border: '1.5px solid #ffffff',
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export const EvalGraph = React.memo(EvalGraphInner);
