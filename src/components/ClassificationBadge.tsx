import React from 'react';
import type { MoveClassification } from '../types/chess';
import { CLASSIFICATION_META } from '../utils/chessLogic';

interface ClassificationBadgeProps {
  classification: MoveClassification;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'board';
  animated?: boolean;
  className?: string;
}

const SIZE_PX: Record<Exclude<NonNullable<ClassificationBadgeProps['size']>, 'board'>, number> = {
  xs: 17,
  sm: 21,
  md: 27,
  lg: 32,
};

/**
 * Circular solid flat colored SVG badge (zero gradients) with centered bold white vector glyph for move classifications.
 */
export const ClassificationBadge: React.FC<ClassificationBadgeProps> = ({
  classification,
  size = 'md',
  animated = false,
  className = '',
}) => {
  const meta = CLASSIFICATION_META[classification];
  const isFluidBoard = size === 'board';
  const px = isFluidBoard ? undefined : SIZE_PX[size];

  const renderGlyph = () => {
    switch (classification) {
      case 'brilliant':
        // Double bold exclamation marks (!!), slightly larger & centered
        return (
          <g fill="#ffffff" transform="translate(12 12) scale(1.08) translate(-12 -12)">
            <path d="M8.0 5.3h2.65l-.55 8.5H8.55L8.0 5.3zm.15 9.85h2.35v2.55H8.15v-2.55z" />
            <path d="M13.35 5.3H16l-.55 8.5H13.9l-.55-8.5zm.15 9.85h2.35v2.55H13.5v-2.55z" />
          </g>
        );

      case 'great':
        // Single bold exclamation mark (!), slightly larger & centered
        return (
          <path
            transform="translate(12 12) scale(1.08) translate(-12 -12)"
            d="M10.45 5.1h3.1l-.65 9.0h-1.8l-.65-9.0zm.25 10.45h2.6v2.75h-2.6v-2.75z"
            fill="#ffffff"
          />
        );

      case 'forced':
        // Clean bold white right arrow (→), dead-centered at (12, 12)
        return (
          <path
            d="M5.8 12h12m0 0-4.6-4.6M17.8 12l-4.6 4.6"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );

      case 'book':
        // Open book vector icon, centered at x=12
        return (
          <g
            transform="translate(12 12) scale(1.08) translate(-12 -12)"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.95"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M12 7.5c-1.55-1.15-3.5-1.35-5.35-.95v9.45c1.85-.4 3.8-.1 5.35 1.05 1.55-1.15 3.5-1.45 5.35-1.05V6.55c-1.85-.4-3.8-.2-5.35.95z"
              fill="rgba(255,255,255,0.24)"
            />
            <line x1="12" y1="7.7" x2="12" y2="16.9" />
          </g>
        );

      case 'best':
        // Solid 5-point star, slightly enlarged & centered at (12, 12)
        return (
          <path
            transform="translate(12 12) scale(1.1) translate(-12 -12)"
            d="M12 5.1l2.05 4.22 4.65.65-3.38 3.25.82 4.62L12 15.62l-4.14 2.22.82-4.62-3.38-3.25 4.65-.65L12 5.1z"
            fill="#ffffff"
          />
        );

      case 'excellent':
        // Bold geometric thumbs-up vector glyph
        return (
          <path
            transform="translate(12 12) scale(1.08) translate(-12 -12)"
            d="M6.9 11.1h2.25v6.5H6.9a.85.85 0 0 1-.85-.85v-4.8a.85.85 0 0 1 .85-.85zm3.4 0l2.15-4.2c.3-.58 1.02-.75 1.52-.38.46.34.56.98.25 1.46l-.82 1.72h3.15c.88 0 1.52.84 1.32 1.7l-.95 3.98a1.45 1.45 0 0 1-1.42 1.12h-4.3a.9.9 0 0 1-.9-.9v-4.5z"
            fill="#ffffff"
          />
        );

      case 'good':
        // Crisp thick single checkmark
        return (
          <path
            d="M6.0 12.4l3.8 3.8 8.2-8.3"
            fill="none"
            stroke="#ffffff"
            strokeWidth="3.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );

      case 'interesting':
        // Centered bold (!?) glyph around x=12
        return (
          <g fill="#ffffff" transform="translate(12 12) scale(1.08) translate(-12 -12)">
            <path d="M7.0 5.9h2.25l-.44 7.5H7.44L7.0 5.9zm.12 9.4h2.0v2.15h-2.0v-2.15z" />
            <path d="M11.1 8.2c.16-1.55 1.35-2.55 3.12-2.55 1.78 0 2.98.98 2.98 2.42 0 1.05-.56 1.72-1.5 2.32-.78.48-1.02.85-1.02 1.6v.44h-1.95v-.56c0-1.12.46-1.74 1.35-2.3.74-.48 1.05-.82 1.05-1.4 0-.64-.46-1.06-1.1-1.06-.7 0-1.16.45-1.26 1.2L11.1 8.2zm1.65 7.1h2.02v2.15h-2.02v-2.15z" />
          </g>
        );

      case 'inaccuracy':
        // Centered bold (?!) glyph around x=12
        return (
          <g fill="#ffffff" transform="translate(12 12) scale(1.08) translate(-12 -12)">
            <path d="M6.9 8.2c.16-1.55 1.35-2.55 3.12-2.55 1.78 0 2.98.98 2.98 2.42 0 1.05-.56 1.72-1.5 2.32-.78.48-1.02.85-1.02 1.6v.44H8.53v-.56c0-1.12.46-1.74 1.35-2.3.74-.48 1.05-.82 1.05-1.4 0-.64-.46-1.06-1.1-1.06-.7 0-1.16.45-1.26 1.2L6.9 8.2zm1.65 7.1h2.02v2.15H8.55v-2.15z" />
            <path d="M14.85 5.9h2.25l-.44 7.5h-1.37l-.44-7.5zm.12 9.4h2.0v2.15h-2.0v-2.15z" />
          </g>
        );

      case 'mistake':
        // Single bold question mark (?), centered around x=12
        return (
          <path
            transform="translate(12 12) scale(1.08) translate(-12 -12)"
            d="M8.5 8.35c.19-1.82 1.62-3.0 3.68-3.0 2.1 0 3.52 1.15 3.52 2.86 0 1.26-.66 2.06-1.78 2.76-.9.56-1.16.98-1.16 1.9v.54h-2.28v-.66c0-1.32.54-2.02 1.56-2.68.88-.56 1.24-.98 1.24-1.68 0-.76-.54-1.26-1.3-1.26-.8 0-1.32.52-1.45 1.44L8.5 8.35zm1.98 7.45h2.36v2.45h-2.36V15.8z"
            fill="#ffffff"
          />
        );

      case 'miss':
        // Crisp bold white cross (×), dead-centered at (12, 12)
        return (
          <path
            d="M7.3 7.3l9.4 9.4M16.7 7.3l-9.4 9.4"
            fill="none"
            stroke="#ffffff"
            strokeWidth="3.1"
            strokeLinecap="round"
          />
        );

      case 'blunder':
        // Double bold question marks (??), centered around x=12
        return (
          <g fill="#ffffff" transform="translate(12 12) scale(1.08) translate(-12 -12)">
            <path d="M5.75 8.55c.14-1.46 1.24-2.4 2.86-2.4 1.62 0 2.7.9 2.7 2.24 0 .99-.52 1.62-1.38 2.16-.69.45-.9.78-.9 1.5v.4H7.28v-.5c0-1.02.42-1.58 1.2-2.1.69-.45.96-.76.96-1.3 0-.59-.42-.98-1.0-.98-.62 0-1.02.4-1.12 1.1l-1.57-.12zm1.52 6.75h1.84v2.0H7.27v-2.0z" />
            <path d="M12.45 8.55c.14-1.46 1.24-2.4 2.86-2.4 1.62 0 2.7.9 2.7 2.24 0 .99-.52 1.62-1.38 2.16-.69.45-.9.78-.9 1.5v.4h-1.75v-.5c0-1.02.42-1.58 1.2-2.1.69-.45.96-.76.96-1.3 0-.59-.42-.98-1.0-.98-.62 0-1.02.4-1.12 1.1l-1.57-.12zm1.52 6.75h1.84v2.0h-1.84v-2.0z" />
          </g>
        );
    }
  };

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      role="img"
      aria-label={`${meta.zhLabel} (${meta.label})`}
      className={`shrink-0 drop-shadow-sm transition-transform duration-150 ${
        isFluidBoard ? 'w-full h-full' : ''
      } ${animated ? 'animate-badge-pop' : ''} ${className}`}
    >
      <circle cx="12" cy="12" r="11" fill={meta.color} stroke="rgba(0,0,0,0.26)" strokeWidth="1" />
      {renderGlyph()}
    </svg>
  );
};
