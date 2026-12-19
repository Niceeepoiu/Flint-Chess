import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { GameMetadata } from '../types/chess';

interface GameInfoPanelProps {
  metadata: GameMetadata;
  currentFen: string;
  pgn: string;
}

export const GameInfoPanel: React.FC<GameInfoPanelProps> = ({ metadata, currentFen, pgn }) => {
  const [copiedKey, setCopiedKey] = useState<'fen' | 'pgn' | null>(null);

  const handleCopy = async (text: string, key: 'fen' | 'pgn') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard error in restricted env
    }
  };

  const rows: Array<{ label: string; value: string }> = [
    { label: '赛事 Event', value: metadata.event },
    { label: '地点 Site', value: metadata.site },
    { label: '日期 Date', value: metadata.date },
    { label: '白方 White', value: `${metadata.white} (${metadata.whiteElo})` },
    { label: '黑方 Black', value: `${metadata.black} (${metadata.blackElo})` },
    { label: '结果 Result', value: metadata.result },
    { label: '开局 ECO', value: metadata.opening ? `${metadata.eco} · ${metadata.opening}` : metadata.eco },
  ];

  if (metadata.timeControl) {
    rows.push({ label: '用时 Time', value: metadata.timeControl });
  }

  return (
    <div className="flex flex-col gap-2.5 text-xs animate-tab-in">
      <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] divide-y divide-[var(--border-subtle)]/70">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-3 px-3 py-1.5">
            <span className="text-[var(--text-muted)] shrink-0">{r.label}</span>
            <span className="text-[var(--text-primary)] font-medium text-right truncate font-mono-tabular">
              {r.value}
            </span>
          </div>
        ))}
      </div>

      {/* FEN & Copy Actions */}
      <div className="space-y-1.5">
        <div className="px-2.5 py-1.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tabular text-[11px] text-[var(--text-secondary)] truncate">
          {currentFen}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleCopy(currentFen, 'fen')}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-medium transition-colors duration-150 ease-out cursor-pointer"
          >
            {copiedKey === 'fen' ? <Check className="w-3.5 h-3.5 text-[var(--accent-green)]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKey === 'fen' ? '已复制 FEN' : '复制 FEN'}
          </button>
          <button
            type="button"
            onClick={() => handleCopy(pgn, 'pgn')}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-medium transition-colors duration-150 ease-out cursor-pointer"
          >
            {copiedKey === 'pgn' ? <Check className="w-3.5 h-3.5 text-[var(--accent-green)]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKey === 'pgn' ? '已复制 PGN' : '复制 PGN'}
          </button>
        </div>
      </div>
    </div>
  );
};
