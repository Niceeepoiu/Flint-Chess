import React, { createContext, useContext } from 'react';
import type { PieceColor, PieceStyleId, PieceType } from '../types/chess';

const PieceStyleContext = createContext<PieceStyleId>('cburnett');

export const PieceStyleProvider: React.FC<{
  style: PieceStyleId;
  children: React.ReactNode;
}> = ({ style, children }) => (
  <PieceStyleContext.Provider value={style}>{children}</PieceStyleContext.Provider>
);

export function usePieceStyle(): PieceStyleId {
  return useContext(PieceStyleContext);
}

interface PieceIconProps {
  color: PieceColor;
  type: PieceType;
  className?: string;
  styleOverride?: PieceStyleId;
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

export function getPieceUrl(
  color: PieceColor,
  type: PieceType,
  style: PieceStyleId = 'cburnett'
): string {
  return `https://lichess1.org/assets/piece/${style}/${color}${PIECE_FILE_MAP[type]}.svg`;
}

export function getCburnettPieceUrl(color: PieceColor, type: PieceType): string {
  return getPieceUrl(color, type, 'cburnett');
}

const preloadedStyles = new Set<PieceStyleId>();

export function preloadPieceStyle(style: PieceStyleId = 'cburnett'): void {
  if (preloadedStyles.has(style) || typeof window === 'undefined') return;
  preloadedStyles.add(style);
  const colors: PieceColor[] = ['w', 'b'];
  const types: PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];
  for (const c of colors) {
    for (const t of types) {
      const img = new Image();
      img.decoding = 'async';
      img.src = getPieceUrl(c, t, style);
    }
  }
}

export function preloadCburnettPieces(): void {
  preloadPieceStyle('cburnett');
}

/**
 * Standard Lichess SVG chess piece component supporting cburnett, merida, and alpha sets via context.
 */
const ChessPieceSvgInner: React.FC<PieceIconProps> = ({
  color,
  type,
  className = 'w-full h-full',
  styleOverride,
}) => {
  const ctxStyle = usePieceStyle();
  const activeStyle = styleOverride ?? ctxStyle;
  const src = getPieceUrl(color, type, activeStyle);
  const alt = `${color === 'w' ? '白' : '黑'}${PIECE_ZH_NAME[type]}`;

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      decoding="async"
      className={`${className} chess-piece-img chess-piece-style-${activeStyle} object-contain pointer-events-none select-none`}
    />
  );
};

export const ChessPieceSvg = React.memo(ChessPieceSvgInner);
