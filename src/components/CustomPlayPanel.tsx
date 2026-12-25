import React, { useCallback, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  FlipVertical2,
  History,
  RotateCcw,
  Undo2,
  Upload,
} from 'lucide-react';
import type { BoardThemeId, MoveInputMode, ParsedMove, PieceType } from '../types/chess';
import {
  STANDARD_START_FEN,
  buildCustomGamePgn,
  computeMaterialFromFen,
  parseCustomPositionInput,
} from '../utils/chessLogic';
import { playMoveFeedback } from '../utils/sound';
import { ChessBoard } from './ChessBoard';
import { PlayerBar } from './PlayerBar';
import type { ReviewReturnTarget } from './PlayView';

interface CustomPlayPanelProps {
  boardTheme: BoardThemeId;
  moveInputMode: MoveInputMode;
  onOpenReviewWithPgn: (
    pgn: string,
    title: string,
    returnTarget?: ReviewReturnTarget,
    initialTab?: 'review' | 'analysis'
  ) => void;
  onNotify: (text: string, type?: 'error' | 'success' | 'info') => void;
}

export const CustomPlayPanel: React.FC<CustomPlayPanelProps> = ({
  boardTheme,
  moveInputMode,
  onOpenReviewWithPgn,
  onNotify,
}) => {
  const [boardKey, setBoardKey] = useState(1);
  const [initialFen, setInitialFen] = useState(STANDARD_START_FEN);
  const [moves, setMoves] = useState<ParsedMove[]>([]);
  const [cursorPly, setCursorPly] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const [inputText, setInputText] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [copiedFen, setCopiedFen] = useState(false);
  const [copiedPgn, setCopiedPgn] = useState(false);

  const currentFen = useMemo(() => {
    if (cursorPly <= 0) return initialFen;
    return moves[cursorPly - 1]?.fen || initialFen;
  }, [initialFen, moves, cursorPly]);

  const currentLastMove = useMemo(() => {
    if (cursorPly <= 0) return null;
    const m = moves[cursorPly - 1];
    return m ? { from: m.from, to: m.to } : null;
  }, [moves, cursorPly]);

  const currentTurn: 'w' | 'b' = useMemo(
    () => ((currentFen.split(' ')[1] as 'w' | 'b') || 'w'),
    [currentFen]
  );

  const material = useMemo(() => computeMaterialFromFen(currentFen), [currentFen]);

  const gameResultStatus = useMemo(() => {
    try {
      const c = new Chess(currentFen);
      if (c.isCheckmate()) {
        return c.turn() === 'w' ? '黑方将死胜' : '白方将死胜';
      }
      if (c.isStalemate()) return '逼和';
      if (c.isDraw()) return '和棋';
      if (c.inCheck()) return c.turn() === 'w' ? '白方被将军' : '黑方被将军';
      return c.turn() === 'w' ? '轮到白方' : '轮到黑方';
    } catch {
      return '自由推演中';
    }
  }, [currentFen]);

  const handleBoardMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      try {
        const chess = currentFen === STANDARD_START_FEN ? new Chess() : new Chess(currentFen);
        const fenBefore = chess.fen();
        const moveObj = chess.move({ from, to, promotion: promotion || 'q' });
        if (!moveObj) return false;
        const fenAfter = chess.fen();

        const baseMoves = moves.slice(0, cursorPly);
        const nextPly = baseMoves.length + 1;
        const newMove: ParsedMove = {
          ply: nextPly,
          moveNumber: Math.floor((nextPly - 1) / 2) + 1,
          color: moveObj.color,
          san: moveObj.san,
          uci: `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`,
          from: moveObj.from,
          to: moveObj.to,
          piece: moveObj.piece,
          captured: moveObj.captured,
          promotion: moveObj.promotion,
          flags: moveObj.flags,
          fen: fenAfter,
          fenBefore,
          isCheck: chess.inCheck(),
          isCheckmate: chess.isCheckmate(),
        };

        setMoves([...baseMoves, newMove]);
        setCursorPly(nextPly);
        playMoveFeedback({
          isCheckmate: newMove.isCheckmate,
          isCapture: Boolean(newMove.captured),
          isCheck: newMove.isCheck,
          isCastle: newMove.flags.includes('k') || newMove.flags.includes('q'),
          isPromotion: Boolean(newMove.promotion),
        });
        return true;
      } catch {
        return false;
      }
    },
    [currentFen, moves, cursorPly]
  );

  const handleImport = () => {
    try {
      const parsed = parseCustomPositionInput(inputText);
      setInputError(null);
      setInitialFen(parsed.initialFen);
      setMoves(parsed.moves);
      setCursorPly(parsed.moves.length);
      setBoardKey((k) => k + 1);
      onNotify(
        parsed.kind === 'fen' ? '已导入自定义 FEN 局面' : `已导入 PGN（共 ${parsed.moves.length} 步）`,
        'success'
      );
    } catch (err) {
      setInputError(err instanceof Error ? err.message : '导入失败，请检查格式');
    }
  };

  const handleReset = () => {
    setInitialFen(STANDARD_START_FEN);
    setMoves([]);
    setCursorPly(0);
    setInputError(null);
    setBoardKey((k) => k + 1);
  };

  const handleUndo = () => {
    if (cursorPly <= 0) return;
    setCursorPly((p) => Math.max(0, p - 1));
  };

  const exportPgn = useCallback(
    () =>
      buildCustomGamePgn({
        initialFen,
        movesSan: moves.map((m) => m.san),
        event: '自定义推演',
        white: '白方',
        black: '黑方',
        result: '*',
      }),
    [initialFen, moves]
  );

  const handleCopyFen = () => {
    navigator.clipboard?.writeText(currentFen).catch(() => {});
    setCopiedFen(true);
    setTimeout(() => setCopiedFen(false), 1500);
    onNotify('已复制当前 FEN', 'success');
  };

  const handleCopyPgn = () => {
    const pgn = exportPgn();
    navigator.clipboard?.writeText(pgn).catch(() => {});
    setCopiedPgn(true);
    setTimeout(() => setCopiedPgn(false), 1500);
    onNotify('已复制当前 PGN', 'success');
  };

  const handleJumpToReview = (targetTab: 'review' | 'analysis') => {
    if (moves.length === 0) {
      onNotify('请先在棋盘走至少一步再进入分析或复盘', 'info');
      return;
    }
    onOpenReviewWithPgn(
      exportPgn(),
      '自定义推演',
      { mode: 'custom', label: '返回推演' },
      targetTab
    );
  };

  const moveRows = useMemo(() => {
    const out: Array<{ moveNumber: number; white?: ParsedMove; black?: ParsedMove }> = [];
    for (let i = 0; i < moves.length; i += 2) {
      out.push({
        moveNumber: moves[i].moveNumber,
        white: moves[i],
        black: moves[i + 1],
      });
    }
    return out;
  }, [moves]);

  const topColor: 'w' | 'b' = flipped ? 'w' : 'b';
  const bottomColor: 'w' | 'b' = flipped ? 'b' : 'w';

  return (
    <div className="play-board-layout" data-testid="custom-play-workspace">
      <div className="play-board-col">
        <PlayerBar
          name={topColor === 'w' ? '白方' : '黑方'}
          elo="自由操控"
          color={topColor}
          capturedPieces={topColor === 'w' ? material.whiteCaptured : material.blackCaptured}
          materialAdvantage={topColor === 'w' ? material.whiteAdvantage : -material.whiteAdvantage}
          isTurn={currentTurn === topColor}
        />

        <div className="play-board-frame">
          <ChessBoard
            fen={currentFen}
            boardKey={`custom-${boardKey}`}
            flipped={flipped}
            boardTheme={boardTheme}
            moveInputMode={moveInputMode}
            interactive={true}
            lastMove={currentLastMove}
            onMove={handleBoardMove}
          />
        </div>

        <PlayerBar
          name={bottomColor === 'w' ? '白方' : '黑方'}
          elo="自由操控"
          color={bottomColor}
          capturedPieces={bottomColor === 'w' ? material.whiteCaptured : material.blackCaptured}
          materialAdvantage={bottomColor === 'w' ? material.whiteAdvantage : -material.whiteAdvantage}
          isTurn={currentTurn === bottomColor}
        />
      </div>

      <aside className="play-side-panel" aria-label="自定义棋局导入与推演控制">
        <div className="play-panel-header">
          <h2 className="play-panel-title">自定义推演</h2>
          <span className="play-status-tag" data-testid="custom-turn-status">
            {gameResultStatus}
          </span>
        </div>

        {/* FEN / PGN Import Box */}
        <div className="play-control-group">
          <span className="play-control-label">导入 FEN / PGN</span>
          <textarea
            data-testid="custom-import-input"
            className="custom-io-textarea"
            placeholder="粘贴 FEN 局面或 PGN 棋局，支持自行推演与分支..."
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value);
              if (inputError) setInputError(null);
            }}
          />
          {inputError && (
            <div className="custom-error-text" data-testid="custom-import-error" role="alert">
              {inputError}
            </div>
          )}
          <div className="custom-action-row">
            <button
              type="button"
              data-testid="custom-import-btn"
              className="lan-btn lan-btn-primary"
              onClick={handleImport}
            >
              <Upload size={14} aria-hidden="true" />
              <span>导入加载</span>
            </button>
            <button
              type="button"
              data-testid="custom-reset-btn"
              className="lan-btn"
              onClick={handleReset}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>重置开局</span>
            </button>
          </div>
        </div>

        {/* Self-play Controls */}
        <div className="play-control-group">
          <span className="play-control-label">走子与导出</span>
          <div className="custom-action-row">
            <button
              type="button"
              data-testid="custom-undo-btn"
              className="lan-btn"
              disabled={cursorPly <= 0}
              onClick={handleUndo}
            >
              <Undo2 size={14} aria-hidden="true" />
              <span>撤销上一步</span>
            </button>
            <button
              type="button"
              data-testid="custom-flip-btn"
              className="lan-btn"
              onClick={() => setFlipped((f) => !f)}
            >
              <FlipVertical2 size={14} aria-hidden="true" />
              <span>翻转棋盘</span>
            </button>
          </div>
          <div className="custom-action-row">
            <button
              type="button"
              data-testid="custom-copy-fen-btn"
              className="custom-move-btn gap-1.5"
              onClick={handleCopyFen}
            >
              {copiedFen ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedFen ? '已复制 FEN' : '复制 FEN'}</span>
            </button>
            <button
              type="button"
              data-testid="custom-copy-pgn-btn"
              className="custom-move-btn gap-1.5"
              onClick={handleCopyPgn}
            >
              {copiedPgn ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedPgn ? '已复制 PGN' : '复制 PGN'}</span>
            </button>
          </div>
        </div>

        {/* Jump to Engine Analysis or Review */}
        <div className="play-control-group">
          <span className="play-control-label">分析与复盘</span>
          <div className="custom-action-row">
            <button
              type="button"
              data-testid="custom-open-analysis-btn"
              className="lan-btn"
              onClick={() => handleJumpToReview('analysis')}
            >
              <Compass size={14} aria-hidden="true" />
              <span>引擎分析</span>
            </button>
            <button
              type="button"
              data-testid="custom-open-review-btn"
              className="lan-btn"
              onClick={() => handleJumpToReview('review')}
            >
              <History size={14} aria-hidden="true" />
              <span>进入复盘</span>
            </button>
          </div>
        </div>

        {/* Step Navigation + Move Record */}
        <div className="play-moves-card">
          <div className="play-moves-header">着法记录（自由交替走子）</div>
          <div className="custom-nav-bar p-1.5 border-b border-[var(--border-subtle)]">
            <button
              type="button"
              aria-label="回到开局"
              className="custom-move-btn"
              disabled={cursorPly <= 0}
              onClick={() => setCursorPly(0)}
            >
              <ChevronFirst size={14} />
            </button>
            <button
              type="button"
              aria-label="上一步"
              className="custom-move-btn"
              disabled={cursorPly <= 0}
              onClick={() => setCursorPly((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              aria-label="下一步"
              className="custom-move-btn"
              disabled={cursorPly >= moves.length}
              onClick={() => setCursorPly((p) => Math.min(moves.length, p + 1))}
            >
              <ChevronRight size={14} />
            </button>
            <button
              type="button"
              aria-label="跳至末步"
              className="custom-move-btn"
              disabled={cursorPly >= moves.length}
              onClick={() => setCursorPly(moves.length)}
            >
              <ChevronLast size={14} />
            </button>
          </div>
          <div className="play-moves-scroll" data-testid="custom-move-list">
            {moveRows.length === 0 ? (
              <div className="play-moves-empty">在棋盘上交替走子开始推演</div>
            ) : (
              moveRows.map((row) => (
                <div key={row.moveNumber} className="play-move-row">
                  <span className="play-move-num">{row.moveNumber}.</span>
                  <button
                    type="button"
                    onClick={() => row.white && setCursorPly(row.white.ply)}
                    className={`play-move-san text-left rounded-xs px-1 cursor-pointer ${
                      row.white && cursorPly === row.white.ply
                        ? 'bg-[var(--accent-green)] text-white font-semibold'
                        : ''
                    }`}
                  >
                    {row.white?.san ?? ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => row.black && setCursorPly(row.black.ply)}
                    className={`play-move-san text-left rounded-xs px-1 cursor-pointer ${
                      row.black && cursorPly === row.black.ply
                        ? 'bg-[var(--accent-green)] text-white font-semibold'
                        : ''
                    }`}
                  >
                    {row.black?.san ?? ''}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};
