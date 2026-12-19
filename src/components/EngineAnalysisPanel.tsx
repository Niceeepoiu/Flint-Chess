import React from 'react';
import { Cpu } from 'lucide-react';
import type { EngineBackendStatus, PositionAnalysis } from '../types/chess';
import { formatEvalScore } from '../utils/chessLogic';

interface EngineAnalysisPanelProps {
  enabled: boolean;
  onToggleEnabled: (val: boolean) => void;
  depth: number;
  onChangeDepth: (d: number) => void;
  multiPv: number;
  onChangeMultiPv: (n: number) => void;
  status: EngineBackendStatus;
  analysis: PositionAnalysis | null;
  onPlayPvMove: (uci: string) => void;
}

const STATUS_LABELS: Record<EngineBackendStatus, string> = {
  initializing: '正在加载 Stockfish...',
  'ready-wasm': 'Stockfish 19 WASM',
  'ready-asm': 'Stockfish 19 ASM.js',
  'ready-fallback': '内置启发式引擎',
  analyzing: '正在分析',
  error: '引擎异常',
};

export const EngineAnalysisPanel: React.FC<EngineAnalysisPanelProps> = ({
  enabled,
  onToggleEnabled,
  depth,
  onChangeDepth,
  multiPv,
  onChangeMultiPv,
  status,
  analysis,
  onPlayPvMove,
}) => {
  return (
    <div className="flex flex-col gap-2.5 text-xs animate-tab-in">
      {/* Engine Header & Switch */}
      <div className="flex items-center justify-between gap-2 p-2.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
        <div className="flex items-center gap-2 min-w-0">
          <Cpu className="w-4 h-4 text-[var(--accent-green)] shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold text-[var(--text-primary)] truncate">
              {STATUS_LABELS[status]}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
              {enabled
                ? analysis && analysis.depth > 0
                  ? `Depth ${analysis.depth}/${depth}${analysis.lines[0]?.nps ? ` · ${Math.round(analysis.lines[0].nps / 1000)}k n/s` : ''}`
                  : '等待局面计算...'
                : '引擎已暂停'}
            </div>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="开关 Stockfish 引擎"
          onClick={() => onToggleEnabled(!enabled)}
          className={`px-3 py-1.5 rounded font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            enabled
              ? 'bg-[var(--accent-green)] text-white'
              : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
          }`}
        >
          {enabled ? '运行中' : '已关闭'}
        </button>
      </div>

      {/* Depth & Multi-PV Controls */}
      <div className="grid grid-cols-2 gap-2 p-2.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
        <label className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span>搜索深度</span>
            <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
              Depth {depth}
            </span>
          </span>
          <input
            type="range"
            min={10}
            max={20}
            step={1}
            value={depth}
            onChange={(e) => onChangeDepth(Number(e.target.value))}
            className="accent-[var(--accent-green)] cursor-pointer"
          />
        </label>

        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-[var(--text-muted)]">候选变例数 (Multi-PV)</span>
          <div className="grid grid-cols-3 gap-1">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onChangeMultiPv(n)}
                className={`py-1 rounded font-mono-tabular font-semibold transition-colors cursor-pointer ${
                  multiPv === n
                    ? 'bg-[var(--accent-green)] text-white'
                    : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-PV Candidate Lines */}
      <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] divide-y divide-[var(--border-subtle)]">
        {!enabled ? (
          <div className="p-4 text-center text-[var(--text-muted)]">打开引擎开关即可查看实时 Multi-PV 变例</div>
        ) : !analysis || analysis.lines.length === 0 ? (
          <div className="p-4 text-center text-[var(--text-muted)]">正在评估当前局面...</div>
        ) : (
          analysis.lines.slice(0, multiPv).map((line) => {
            const scoreStr = formatEvalScore(line);
            const isWhiteAdv = line.mate !== null ? line.mate > 0 : (line.cp ?? 0) >= 0;
            const firstUci = line.pvUci[0];

            return (
              <div
                key={line.multipv}
                data-testid="engine-pv-row"
                className="flex items-start gap-2 px-2.5 py-2 hover:bg-[var(--bg-hover)]/60 transition-colors"
              >
                <button
                  type="button"
                  disabled={!firstUci}
                  onClick={() => firstUci && onPlayPvMove(firstUci)}
                  title="点击在棋盘上试走该推荐着法"
                  className={`px-1.5 py-0.5 rounded font-mono-tabular text-[11px] font-bold shrink-0 cursor-pointer disabled:cursor-default ${
                    isWhiteAdv
                      ? 'bg-[#eceae6] text-[#1f1d1a]'
                      : 'bg-[#1a1917] text-[#eceae6] border border-[#3c3934]'
                  }`}
                >
                  {scoreStr}
                </button>
                <button
                  type="button"
                  disabled={!firstUci}
                  onClick={() => firstUci && onPlayPvMove(firstUci)}
                  className="text-left font-mono-tabular text-[12px] text-[var(--text-primary)] leading-relaxed hover:underline cursor-pointer disabled:cursor-default break-words"
                >
                  {line.pvSan.length > 0 ? line.pvSan.slice(0, 8).join(' ') : line.pvUci.slice(0, 8).join(' ')}
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
