import { Chess } from 'chess.js';
import type { EngineBackendStatus, EngineEval, PositionAnalysis } from '../types/chess';
import { evaluatePositionFallback, parseUciInfoLine } from './uciParser';

type StatusListener = (status: EngineBackendStatus) => void;

export class StockfishEngineManager {
  private worker: Worker | null = null;
  private status: EngineBackendStatus = 'initializing';
  private statusListeners = new Set<StatusListener>();
  private readyPromise: Promise<void> | null = null;
  private isFallbackMode = false;

  // Active search tracking
  private currentSearchId = 0;
  private activeResolve: ((analysis: PositionAnalysis) => void) | null = null;
  private activeReject: ((err: Error) => void) | null = null;
  private activeFen = '';
  private activeLines = new Map<number, EngineEval>();
  private activeDepth = 0;
  private onUpdateCb: ((analysis: PositionAnalysis) => void) | null = null;
  private waitingForStop = false;
  private stopResolvers: Array<() => void> = [];
  private initWaiters: Array<(ok: boolean) => void> = [];
  private readyWaiters: Array<() => void> = [];

  public subscribeStatus(cb: StatusListener): () => void {
    this.statusListeners.add(cb);
    cb(this.status);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  private setStatus(s: EngineBackendStatus) {
    this.status = s;
    for (const cb of this.statusListeners) {
      cb(s);
    }
  }

  public getStatus(): EngineBackendStatus {
    return this.status;
  }

  public async ensureReady(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = this.initWorker();
    return this.readyPromise;
  }

  private async initWorker(): Promise<void> {
    if (typeof Worker === 'undefined') {
      this.isFallbackMode = true;
      this.setStatus('ready-fallback');
      return;
    }

    const tryBoot = (scriptUrl: string, targetStatus: EngineBackendStatus): Promise<boolean> => {
      return new Promise((resolve) => {
        let settled = false;
        let worker: Worker;
        try {
          worker = new Worker(scriptUrl);
        } catch {
          resolve(false);
          return;
        }

        const timeout = setTimeout(() => {
          if (!settled) {
            settled = true;
            try {
              worker.terminate();
            } catch {
              // ignore
            }
            resolve(false);
          }
        }, 7000);

        worker.onerror = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            try {
              worker.terminate();
            } catch {
              // ignore
            }
            resolve(false);
          }
        };

        worker.onmessage = (ev: MessageEvent) => {
          const line = String(ev.data || '').trim();
          if (line === 'uciok') {
            worker.postMessage('isready');
          } else if (line === 'readyok') {
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              this.worker = worker;
              this.attachWorkerHandlers(worker);
              this.setStatus(targetStatus);
              resolve(true);
            }
          }
        };

        worker.postMessage('uci');
      });
    };

    this.setStatus('initializing');
    const wasmOk = await tryBoot('/stockfish/stockfish-19-lite-single.js', 'ready-wasm');
    if (wasmOk) return;

    const asmOk = await tryBoot('/stockfish/stockfish-19-asm.js', 'ready-asm');
    if (asmOk) return;

    this.isFallbackMode = true;
    this.setStatus('ready-fallback');
  }

  private attachWorkerHandlers(worker: Worker) {
    worker.onmessage = (ev: MessageEvent) => {
      const raw = String(ev.data || '').trim();
      if (!raw) return;

      const lines = raw.split('\n');
      for (const line of lines) {
        this.handleUciLine(line.trim());
      }
    };

    worker.onerror = () => {
      this.isFallbackMode = true;
      this.setStatus('ready-fallback');
      if (this.activeResolve) {
        const res = this.activeResolve;
        this.activeResolve = null;
        this.activeReject = null;
        const fallback = evaluatePositionFallback(this.activeFen, 3);
        res({
          fen: this.activeFen,
          depth: 2,
          lines: fallback,
          bestMoveUci: fallback[0]?.pvUci[0] || null,
        });
      }
    };
  }

  private handleUciLine(line: string) {
    if (line === 'readyok') {
      const waiters = this.readyWaiters.splice(0);
      waiters.forEach((w) => w());
      return;
    }

    if (line === 'uciok') {
      const waiters = this.initWaiters.splice(0);
      waiters.forEach((w) => w(true));
      return;
    }

    if (line.startsWith('bestmove')) {
      if (this.waitingForStop) {
        this.waitingForStop = false;
        const resolvers = this.stopResolvers.splice(0);
        resolvers.forEach((r) => r());
        return;
      }

      const match = line.match(/^bestmove\s+(\S+)/);
      const bestMoveUci = match && match[1] !== '(none)' ? match[1] : null;
      const sortedLines = Array.from(this.activeLines.values()).sort((a, b) => a.multipv - b.multipv);

      const finalAnalysis: PositionAnalysis = {
        fen: this.activeFen,
        depth: this.activeDepth || sortedLines[0]?.depth || 0,
        lines: sortedLines,
        bestMoveUci: bestMoveUci || sortedLines[0]?.pvUci[0] || null,
      };

      const res = this.activeResolve;
      this.activeResolve = null;
      this.activeReject = null;
      this.onUpdateCb = null;

      if (!this.isFallbackMode) {
        this.setStatus(this.status === 'analyzing' ? 'ready-wasm' : this.status);
      }
      if (res) res(finalAnalysis);
      return;
    }

    if (line.startsWith('info ')) {
      if (this.waitingForStop || !this.activeResolve) return;
      const parsed = parseUciInfoLine(line, this.activeFen);
      if (!parsed) return;

      this.activeLines.set(parsed.multipv, parsed);
      if (parsed.depth > this.activeDepth) {
        this.activeDepth = parsed.depth;
      }

      if (this.onUpdateCb) {
        const sortedLines = Array.from(this.activeLines.values()).sort((a, b) => a.multipv - b.multipv);
        this.onUpdateCb({
          fen: this.activeFen,
          depth: this.activeDepth,
          lines: sortedLines,
          bestMoveUci: sortedLines[0]?.pvUci[0] || null,
        });
      }
    }
  }

  public async stopCurrentSearch(): Promise<void> {
    if (!this.worker || !this.activeResolve) {
      if (this.activeResolve) {
        const res = this.activeResolve;
        this.activeResolve = null;
        this.activeReject = null;
        this.onUpdateCb = null;
        const sortedLines = Array.from(this.activeLines.values()).sort((a, b) => a.multipv - b.multipv);
        res({
          fen: this.activeFen,
          depth: this.activeDepth,
          lines: sortedLines,
          bestMoveUci: sortedLines[0]?.pvUci[0] || null,
        });
      }
      return;
    }

    // Resolve previous caller immediately with partial results
    const prevResolve = this.activeResolve;
    const prevFen = this.activeFen;
    const prevDepth = this.activeDepth;
    const prevLines = Array.from(this.activeLines.values()).sort((a, b) => a.multipv - b.multipv);
    this.activeResolve = null;
    this.activeReject = null;
    this.onUpdateCb = null;
    prevResolve({
      fen: prevFen,
      depth: prevDepth,
      lines: prevLines,
      bestMoveUci: prevLines[0]?.pvUci[0] || null,
    });

    this.waitingForStop = true;
    this.worker.postMessage('stop');

    await Promise.race([
      new Promise<void>((resolve) => {
        this.stopResolvers.push(resolve);
      }),
      new Promise<void>((resolve) =>
        setTimeout(() => {
          this.waitingForStop = false;
          resolve();
        }, 450)
      ),
    ]);
  }

  public async analyzePosition(
    fen: string,
    options: {
      depth?: number;
      multiPv?: number;
      limitStrength?: boolean;
      uciElo?: number;
      skillLevel?: number;
      onUpdate?: (analysis: PositionAnalysis) => void;
    } = {}
  ): Promise<PositionAnalysis> {
    const depth = options.depth ?? 15;
    const multiPv = options.multiPv ?? 3;

    await this.ensureReady();
    const searchId = ++this.currentSearchId;

    // Check immediate checkmate/stalemate before invoking worker
    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      const mate = chess.isCheckmate() ? (chess.turn() === 'w' ? -0 : 0) : null;
      const evalObj: EngineEval = {
        cp: chess.isCheckmate() ? null : 0,
        mate: chess.isCheckmate() ? (chess.turn() === 'w' ? -1 : 1) : mate,
        depth: 0,
        pvUci: [],
        pvSan: [],
        multipv: 1,
      };
      const result: PositionAnalysis = {
        fen,
        depth: 0,
        lines: [evalObj],
        bestMoveUci: null,
      };
      options.onUpdate?.(result);
      return result;
    }

    if (this.isFallbackMode || !this.worker) {
      const lines = evaluatePositionFallback(fen, multiPv);
      const result: PositionAnalysis = {
        fen,
        depth: 2,
        lines,
        bestMoveUci: lines[0]?.pvUci[0] || null,
      };
      options.onUpdate?.(result);
      return result;
    }

    await this.stopCurrentSearch();
    if (searchId !== this.currentSearchId) {
      return {
        fen,
        depth: 0,
        lines: [],
        bestMoveUci: null,
      };
    }

    return new Promise<PositionAnalysis>((resolve, reject) => {
      this.activeFen = fen;
      this.activeLines = new Map();
      this.activeDepth = 0;
      this.activeResolve = resolve;
      this.activeReject = reject;
      this.onUpdateCb = options.onUpdate || null;
      this.waitingForStop = false;

      if (this.worker) {
        if (options.limitStrength) {
          const skill = Math.min(20, Math.max(0, Math.round(options.skillLevel ?? 10)));
          const uciElo = Math.min(3190, Math.max(1320, Math.round(options.uciElo ?? 1500)));
          this.worker.postMessage(`setoption name Skill Level value ${skill}`);
          this.worker.postMessage('setoption name UCI_LimitStrength value true');
          this.worker.postMessage(`setoption name UCI_Elo value ${uciElo}`);
        } else {
          // Always reset to full strength so AI gameplay settings never leak into Review or Spectator analysis
          this.worker.postMessage('setoption name Skill Level value 20');
          this.worker.postMessage('setoption name UCI_LimitStrength value false');
        }
        this.worker.postMessage(`setoption name MultiPV value ${multiPv}`);
        this.worker.postMessage(`position fen ${fen}`);
        this.worker.postMessage(`go depth ${depth}`);
      }
    });
  }

  public dispose() {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
  }
}

export const sharedStockfish = new StockfishEngineManager();
