import React, { useEffect, useState } from 'react';
import type { PieceColor, PieceType } from '../types/chess';
import { ChessPieceSvg } from './ChessPieces';

interface PlayerBarProps {
  name: string;
  elo: string;
  color: PieceColor;
  unknownColor?: boolean;
  avatarUrl?: string;
  showAvatar?: boolean;
  capturedPieces: PieceType[];
  materialAdvantage: number; // positive if THIS player is ahead
  isTurn: boolean;
  accuracy?: number | null;
  clockText?: string;
  clockLow?: boolean;
}

const AVATAR_PALETTE = [
  '#4f6d7a',
  '#5c7a49',
  '#8c5e3c',
  '#5b5f97',
  '#7c5268',
  '#2f7378',
  '#916a2d',
];

function getAvatarPlaceholder(name: string): { initial: string; bg: string } {
  const cleaned = name.trim();
  const initial = cleaned ? cleaned[0].toUpperCase() : '?';
  let hash = 0;
  for (let i = 0; i < cleaned.length; i++) {
    hash = (hash * 31 + cleaned.charCodeAt(i)) | 0;
  }
  const bg = AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
  return { initial, bg };
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  name,
  elo,
  color,
  unknownColor = false,
  avatarUrl,
  showAvatar = false,
  capturedPieces,
  materialAdvantage,
  isTurn,
  accuracy,
  clockText,
  clockLow = false,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const capturedColor: PieceColor = color === 'w' ? 'b' : 'w';
  const shouldRenderAvatar = showAvatar || Boolean(avatarUrl);
  const { initial, bg } = getAvatarPlaceholder(name);

  return (
    <div className="flex items-center justify-between gap-2 px-1 sm:px-2 py-1 min-h-[34px] text-xs sm:text-sm min-w-0">
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
        {shouldRenderAvatar ? (
          <div className="relative shrink-0">
            {avatarUrl && !imgError ? (
              <img
                src={avatarUrl}
                alt={`${name} 头像`}
                data-testid={`player-avatar-img-${color}`}
                onError={() => setImgError(true)}
                className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full object-cover border border-[var(--border-subtle)] bg-[var(--bg-elevated)] ${
                  isTurn ? 'ring-2 ring-[var(--accent-green)] ring-offset-1 ring-offset-[var(--bg-app)]' : ''
                }`}
              />
            ) : (
              <span
                data-testid={`player-avatar-fallback-${color}`}
                aria-hidden="true"
                className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full border border-black/15 dark:border-white/20 flex items-center justify-center text-[11px] sm:text-xs font-bold text-white select-none ${
                  isTurn ? 'ring-2 ring-[var(--accent-green)] ring-offset-1 ring-offset-[var(--bg-app)]' : ''
                }`}
                style={{ backgroundColor: bg }}
              >
                {initial}
              </span>
            )}
            <span
              aria-hidden="true"
              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[var(--bg-app)] ${
                color === 'w' ? 'bg-[#f7f5f2]' : 'bg-[#2b2926]'
              }`}
            />
          </div>
        ) : (
          <span
            data-testid={`player-color-swatch-${unknownColor ? 'random' : color}`}
            className={`inline-block w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-xs shrink-0 border ${
              unknownColor
                ? 'player-color-swatch-random'
                : color === 'w'
                  ? 'bg-[#f7f5f2] border-[#8c8a88]'
                  : 'bg-[#2b2926] border-[#66635e]'
            } ${isTurn ? 'ring-2 ring-[var(--accent-green)] ring-offset-1 ring-offset-[var(--bg-app)]' : ''}`}
            aria-hidden="true"
          />
        )}

        <span className="font-semibold text-[var(--text-primary)] truncate">
          {name}
        </span>
        {elo && elo !== '—' && (
          <span className="font-mono-tabular text-[11px] sm:text-xs text-[var(--text-muted)] shrink-0">
            ({elo})
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0 max-w-[54%]">
        {capturedPieces.length > 0 && (
          <div
            className="flex items-center -space-x-1.5 px-1 py-0.5 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)]/70 overflow-hidden"
            aria-label="已吃子"
          >
            {capturedPieces.map((pt, idx) => (
              <div
                key={`${pt}-${idx}`}
                className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0"
                style={{
                  filter:
                    capturedColor === 'b'
                      ? 'drop-shadow(0 0 1px rgba(255,255,255,0.65))'
                      : 'drop-shadow(0 0 1px rgba(0,0,0,0.4))',
                }}
              >
                <ChessPieceSvg color={capturedColor} type={pt} />
              </div>
            ))}
          </div>
        )}
        {materialAdvantage > 0 && (
          <span className="font-mono-tabular text-[11px] sm:text-xs font-semibold text-[var(--text-secondary)] shrink-0">
            +{materialAdvantage}
          </span>
        )}
        {accuracy !== null && accuracy !== undefined && (
          <span className="font-mono-tabular text-[11px] sm:text-xs font-semibold px-1.5 py-0.5 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-primary)] shrink-0">
            {accuracy.toFixed(1)}%
          </span>
        )}
        {clockText !== undefined && (
          <span
            data-testid={`player-clock-${color}`}
            className={`player-clock-pill ${isTurn ? 'is-turn' : ''} ${clockLow ? 'is-low' : ''}`}
          >
            {clockText}
          </span>
        )}
      </div>
    </div>
  );
};
