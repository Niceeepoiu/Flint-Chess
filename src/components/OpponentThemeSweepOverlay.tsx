import React, { useEffect, useMemo, useRef } from 'react';
import { Chess } from 'chess.js';
import type { BoardThemeId, PieceColor, PieceStyleId, PieceType } from '../types/chess';
import { BOARD_THEMES } from '../utils/settings';
import { ChessPieceSvg } from './ChessPieces';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

interface OpponentThemeSweepOverlayProps {
  fen: string;
  flipped: boolean;
  opponentBoardTheme: BoardThemeId;
  opponentPieceStyle: PieceStyleId;
  onComplete: () => void;
}

/**
 * Full-board opening sweep overlay (Chess.com style):
 * Renders the opponent's exact board palette and piece style aligned pixel-for-pixel
 * over the local board, sweeps down from the top edge to the center (50%), pauses
 * briefly (~275ms), retracts upward, fades out, and unmounts.
 */
export const OpponentThemeSweepOverlay: React.FC<OpponentThemeSweepOverlayProps> = ({
  fen,
  flipped,
  opponentBoardTheme,
  opponentPieceStyle,
  onComplete,
}) => {
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const doneRef = useRef(false);

  const finishOnce = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCompleteRef.current();
  };

  useEffect(() => {
    doneRef.current = false;
    // Safety fallback in case prefers-reduced-motion suppresses animationend
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(finishOnce, reduced ? 40 : 1450);
    return () => clearTimeout(timer);
  }, []);

  const palette = BOARD_THEMES[opponentBoardTheme] || BOARD_THEMES['lichess-brown'];

  const squares = useMemo(() => {
    const chess = new Chess(fen);
    const matrix = chess.board();
    const out: Array<{
      square: string;
      isLight: boolean;
      rankLabel: string | null;
      fileLabel: string | null;
      piece: { color: PieceColor; type: PieceType } | null;
    }> = [];

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const boardRow = flipped ? 7 - row : row;
        const boardCol = flipped ? 7 - col : col;
        const square = `${FILES[boardCol]}${RANKS[boardRow]}`;
        const isLight = (boardRow + boardCol) % 2 === 0;
        const rawPiece = matrix[boardRow][boardCol];
        out.push({
          square,
          isLight,
          rankLabel: col === 0 ? square[1] : null,
          fileLabel: row === 7 ? square[0] : null,
          piece: rawPiece ? { color: rawPiece.color, type: rawPiece.type } : null,
        });
      }
    }
    return out;
  }, [fen, flipped]);

  return (
    <div
      className="opponent-theme-sweep-overlay"
      data-testid="opponent-theme-sweep"
      data-opponent-board-theme={opponentBoardTheme}
      data-opponent-piece-style={opponentPieceStyle}
      aria-hidden="true"
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) {
          finishOnce();
        }
      }}
    >
      <div className="opponent-theme-sweep-grid">
        {squares.map(({ square, isLight, rankLabel, fileLabel, piece }) => {
          const coordColor = isLight ? palette.coordOnLight : palette.coordOnDark;
          return (
            <div
              key={square}
              className="opponent-theme-sweep-square"
              style={{ backgroundColor: isLight ? palette.light : palette.dark }}
            >
              {rankLabel && (
                <span
                  className="opponent-theme-sweep-coord-rank tabular-nums"
                  style={{ color: coordColor }}
                >
                  {rankLabel}
                </span>
              )}
              {fileLabel && (
                <span
                  className="opponent-theme-sweep-coord-file tabular-nums"
                  style={{ color: coordColor }}
                >
                  {fileLabel}
                </span>
              )}
              {piece && (
                <div className="opponent-theme-sweep-piece">
                  <ChessPieceSvg
                    color={piece.color}
                    type={piece.type}
                    styleOverride={opponentPieceStyle}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
