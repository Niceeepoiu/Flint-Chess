import React from 'react';
import type { EngineEval } from '../types/chess';
import { evalToBarPercent, formatEvalScore } from '../utils/chessLogic';

interface EvalBarProps {
  evalObj: EngineEval | null | undefined;
  flipped: boolean;
}

const EvalBarInner: React.FC<EvalBarProps> = ({ evalObj, flipped }) => {
  const whitePercent = evalToBarPercent(evalObj);
  const blackPercent = 100 - whitePercent;
  const label = formatEvalScore(evalObj);
  const whiteAdvantage =
    evalObj?.mate !== null && evalObj?.mate !== undefined
      ? evalObj.mate > 0
      : (evalObj?.cp ?? 0) >= 0;

  // When not flipped: Black is on top, White is on bottom.
  // When flipped: White is on top, Black is on bottom.
  const topHeight = flipped ? whitePercent : blackPercent;
  const topIsWhite = flipped;

  return (
    <div
      data-testid="eval-bar"
      aria-label={`局面评估 ${label}`}
      className="relative w-7 sm:w-8 self-stretch rounded-sm overflow-hidden border border-[var(--border-subtle)] select-none shrink-0 bg-[#3a3733]"
    >
      {/* Absolute fill wrapper resolves percentage heights against stretched parent */}
      <div className="absolute inset-0 flex flex-col">
        <div
          className="w-full"
          style={{
            height: `${topHeight}%`,
            backgroundColor: topIsWhite ? '#f7f5f2' : '#3a3733',
            transition: 'height 0.45s cubic-bezier(0.4, 0, 0.2, 1), background-color 0.2s ease',
          }}
        />
        <div
          className="w-full flex-1"
          style={{
            backgroundColor: topIsWhite ? '#3a3733' : '#f7f5f2',
            transition: 'background-color 0.2s ease',
          }}
        />
      </div>

      {/* Center 0.0 tick */}
      <div
        className="absolute left-0 right-0 top-1/2 h-px bg-[#8c8a88]/45 pointer-events-none"
        aria-hidden="true"
      />

      {/* Numeric Score Label placed inside the winning side */}
      <span
        data-testid="eval-bar-score"
        className={`absolute left-0 right-0 text-center font-mono-tabular text-[8.5px] sm:text-[10px] font-bold leading-none px-0.5 pointer-events-none ${
          whiteAdvantage
            ? flipped
              ? 'top-1.5 text-[#2b2926]'
              : 'bottom-1.5 text-[#2b2926]'
            : flipped
              ? 'bottom-1.5 text-[#f7f5f2]'
              : 'top-1.5 text-[#f7f5f2]'
        }`}
      >
        {label}
      </span>
    </div>
  );
};

export const EvalBar = React.memo(EvalBarInner);
