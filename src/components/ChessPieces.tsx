import React from 'react';
import type { PieceColor, PieceType } from '../types/chess';

interface PieceIconProps {
  color: PieceColor;
  type: PieceType;
  className?: string;
}

const PIECE_FILE_MAP: Record<PieceType, string> = {
  p: 'P',
  n: 'N',
  b: 'B',
  r: 'R',
  q: 'Q',
  k: 'K',
};

const PIECE_ZH_NAME: Record<PieceType, string> = {
  p: '兵',
  n: '马',
  b: '象',
  r: '车',
  q: '后',
  k: '王',
};

export function getCburnettPieceUrl(color: PieceColor, type: PieceType): string {
  return `https://lichess1.org/assets/piece/cburnett/${color}${PIECE_FILE_MAP[type]}.svg`;
}

let preloaded = false;
export function preloadCburnettPieces(): void {
  if (preloaded || typeof window === 'undefined') return;
  preloaded = true;
  const colors: PieceColor[] = ['w', 'b'];
  const types: PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];
  for (const c of colors) {
    for (const t of types) {
      const img = new Image();
      img.src = getCburnettPieceUrl(c, t);
    }
  }
}

/**
 * Official Lichess cburnett SVG chess piece image component.
 */
export const ChessPieceSvg: React.FC<PieceIconProps> = ({
  color,
  type,
  className = 'w-full h-full',
}) => {
  const src = getCburnettPieceUrl(color, type);
  const alt = `${color === 'w' ? '白' : '黑'}${PIECE_ZH_NAME[type]}`;

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      decoding="async"
      className={`${className} object-contain pointer-events-none select-none`}
    />
  );
};
