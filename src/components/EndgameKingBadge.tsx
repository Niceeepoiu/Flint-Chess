import React from 'react';
import type { EndgameReason } from '../types/chess';

interface EndgameKingBadgeProps {
  role: 'winner' | 'loser' | 'draw';
  reason: EndgameReason;
  className?: string;
}

const BADGE_LABELS: Record<EndgameKingBadgeProps['role'], Record<EndgameReason, string>> = {
  winner: {
    checkmate: '胜方（将死）',
    stalemate: '逼和',
    draw: '和棋',
    timeout: '胜方（对手超时）',
    resignation: '胜方（对手认输）',
    abandonment: '胜方（对手离开）',
    other: '胜方',
  },
  loser: {
    checkmate: '败方（被将死）',
    stalemate: '逼和',
    draw: '和棋',
    timeout: '超时判负',
    resignation: '认输判负',
    abandonment: '离开/掉线判负',
    other: '败方',
  },
  draw: {
    checkmate: '和棋',
    stalemate: '逼和',
    draw: '和棋',
    timeout: '和棋',
    resignation: '和棋',
    abandonment: '和棋',
    other: '和棋',
  },
};

/**
 * Pure solid flat circular endgame result badges (zero gradients) for king squares.
 */
export const EndgameKingBadge: React.FC<EndgameKingBadgeProps> = ({
  role,
  reason,
  className = '',
}) => {
  const title = BADGE_LABELS[role][reason] || '终局';

  if (role === 'winner') {
    return (
      <div
        role="img"
        aria-label={title}
        title={title}
        data-testid="endgame-badge-winner"
        className={`w-full h-full rounded-full flex items-center justify-center shadow-md ring-[2px] ring-white antialiased ${className}`}
        style={{ backgroundColor: '#d9920b' }}
      >
        <svg
          viewBox="0 0 24 24"
          shapeRendering="geometricPrecision"
          className="w-[70%] h-[70%] fill-white"
          aria-hidden="true"
        >
          <path d="M2.6 17.8 1.5 7.8l5.5 4L12 4.6l5 7.2 5.5-4-1.1 10H2.6Zm1.4 2h16a1.1 1.1 0 0 1 0 2.2H4a1.1 1.1 0 0 1 0-2.2Z" />
        </svg>
      </div>
    );
  }

  if (role === 'draw') {
    return (
      <div
        role="img"
        aria-label={title}
        title={title}
        data-testid="endgame-badge-draw"
        className={`w-full h-full rounded-full flex items-center justify-center shadow-md ring-[2px] ring-white antialiased ${className}`}
        style={{ backgroundColor: '#64748b' }}
      >
        <svg
          viewBox="0 0 24 24"
          shapeRendering="geometricPrecision"
          className="w-[84%] h-[84%]"
          aria-hidden="true"
        >
          <text
            x="12"
            y="17.1"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="14.5"
            fontWeight="800"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
            letterSpacing="-0.6"
          >
            ½
          </text>
        </svg>
      </div>
    );
  }

  if (reason === 'checkmate') {
    return (
      <div
        role="img"
        aria-label={title}
        title={title}
        data-testid="endgame-badge-checkmate-loser"
        className={`w-full h-full rounded-full flex items-center justify-center shadow-md ring-[2px] ring-white antialiased ${className}`}
        style={{ backgroundColor: '#c93330' }}
      >
        <svg
          viewBox="0 0 24 24"
          shapeRendering="geometricPrecision"
          className="w-[68%] h-[68%] stroke-white"
          fill="none"
          strokeWidth="3.0"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4.5 9.2h15M3.5 14.8h15M10.4 3.8l-2.6 16.4M16.4 3.8l-2.6 16.4" />
        </svg>
      </div>
    );
  }

  if (reason === 'timeout') {
    return (
      <div
        role="img"
        aria-label={title}
        title={title}
        data-testid="endgame-badge-loser"
        className={`w-full h-full rounded-full flex items-center justify-center shadow-md ring-[2px] ring-white antialiased ${className}`}
        style={{ backgroundColor: '#d97706' }}
      >
        <svg
          viewBox="0 0 24 24"
          shapeRendering="geometricPrecision"
          className="w-[70%] h-[70%] stroke-white"
          fill="none"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8.6" />
          <path d="M12 7v5.2l3.6 2.1" />
        </svg>
      </div>
    );
  }

  if (reason === 'abandonment') {
    return (
      <div
        role="img"
        aria-label={title}
        title={title}
        data-testid="endgame-badge-loser"
        className={`w-full h-full rounded-full flex items-center justify-center shadow-md ring-[2px] ring-white antialiased ${className}`}
        style={{ backgroundColor: '#991b1b' }}
      >
        <svg
          viewBox="0 0 24 24"
          shapeRendering="geometricPrecision"
          className="w-[68%] h-[68%] stroke-white"
          fill="none"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4.2 12.2a11.5 11.5 0 0 1 5.6-2.8M14.8 9.9a11.5 11.5 0 0 1 5 2.7M8.2 16.4a6.6 6.6 0 0 1 7.6 0M12 20.2h.01M2.8 2.8l18.4 18.4" />
        </svg>
      </div>
    );
  }

  // Resignation / default decisive loss -> optically centered bold white flag on solid flat charcoal
  return (
    <div
      role="img"
      aria-label={title}
      title={title}
      data-testid="endgame-badge-loser"
      className={`w-full h-full rounded-full flex items-center justify-center shadow-md ring-[2px] ring-white antialiased ${className}`}
      style={{ backgroundColor: '#52525b' }}
    >
      <svg
        viewBox="0 0 24 24"
        shapeRendering="geometricPrecision"
        className="w-[68%] h-[68%]"
        aria-hidden="true"
      >
        <path d="M7.6 3.6v16.8" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M8.8 4.8h9.6l-2.3 4.0 2.3 4.0H8.8Z" fill="#ffffff" />
      </svg>
    </div>
  );
};
