// Official Lichess Standard sound set with non-blocking preloaded HTMLAudioElement pools.
// Note: No dedicated check.mp3 is loaded; non-terminal checks cleanly reuse Move.mp3
// with an isolated branch so a custom check.mp3 can be dropped in later if desired.
export const LICHESS_SOUND_URLS = {
  move: 'https://lichess1.org/assets/sound/standard/Move.mp3',
  capture: 'https://lichess1.org/assets/sound/standard/Capture.mp3',
  check: 'https://lichess1.org/assets/sound/standard/Move.mp3',
  promote: 'https://lichess1.org/assets/sound/standard/Move.mp3',
  end: 'https://lichess1.org/assets/sound/standard/GenericNotify.mp3',
} as const;

export const SOUND_LEVELS = {
  move: 0.92,
  castle: 0.88,
  capture: 0.86,
  check: 0.92,
  promote: 0.9,
  end: 0.78,
} as const;

export const SOUND_COOLDOWN_MS = 70;
const POOL_SIZE = 3;

export type ChessSoundType = 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'end';

export interface MoveFeedbackInput {
  isCheckmate?: boolean;
  isGameOver?: boolean;
  isCapture?: boolean;
  isCheck?: boolean;
  isCastle?: boolean;
  isPromotion?: boolean;
}

/**
 * Pure, strictly mutually exclusive sound selector:
 * 1. Checkmate / Game over -> 'end'
 * 2. Capture (even if it also gives check) -> 'capture'
 * 3. Check (reuses Move.mp3) / normal move / castle / promotion -> 'check' | 'move'
 */
export function resolveMoveSoundType(move: MoveFeedbackInput): ChessSoundType {
  if (move.isCheckmate || move.isGameOver) {
    return 'end';
  }
  if (move.isCapture) {
    return 'capture';
  }
  if (move.isCheck) {
    // Clean dedicated branch: currently reuses Move.mp3 until a separate check.mp3 exists
    return 'check';
  }
  return 'move';
}

interface AudioPool {
  elements: HTMLAudioElement[];
  cursor: number;
}

class ChessSoundPlayer {
  private pools = new Map<string, AudioPool>();
  private lastPlayedAt = new Map<string, number>();
  private enabled = true;
  private preloaded = false;

  public setEnabled(val: boolean) {
    this.enabled = val;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public preloadAll() {
    if (this.preloaded || typeof window === 'undefined' || typeof Audio === 'undefined') return;
    this.preloaded = true;
    const uniqueUrls = Array.from(new Set<string>(Object.values(LICHESS_SOUND_URLS)));
    for (const url of uniqueUrls) {
      this.ensurePool(url);
    }
  }

  private ensurePool(url: string): AudioPool | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    const existing = this.pools.get(url);
    if (existing) return existing;

    const elements: HTMLAudioElement[] = [];
    for (let i = 0; i < POOL_SIZE; i++) {
      try {
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = url;
        elements.push(audio);
      } catch {
        // silent degradation
      }
    }
    if (elements.length === 0) return null;
    const pool: AudioPool = { elements, cursor: 0 };
    this.pools.set(url, pool);
    return pool;
  }

  private triggerSound(url: string, volume: number) {
    const now = Date.now();
    const prev = this.lastPlayedAt.get(url) ?? 0;
    if (now - prev < SOUND_COOLDOWN_MS) {
      return;
    }
    this.lastPlayedAt.set(url, now);

    const pool = this.ensurePool(url);
    if (!pool) return;

    const el = pool.elements[pool.cursor];
    pool.cursor = (pool.cursor + 1) % pool.elements.length;

    try {
      el.volume = Math.max(0, Math.min(1, volume));
      try {
        el.currentTime = 0;
      } catch {
        // ignore if metadata not yet loaded
      }
      // Strictly non-blocking fire-and-forget playback
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }
    } catch {
      // swallow autoplay / AbortError cleanly
    }
  }

  public playMove(type: ChessSoundType = 'move') {
    if (!this.enabled || typeof window === 'undefined') return;
    if (!this.preloaded) this.preloadAll();

    if (type === 'end') {
      this.triggerSound(LICHESS_SOUND_URLS.end, SOUND_LEVELS.end);
    } else if (type === 'capture') {
      this.triggerSound(LICHESS_SOUND_URLS.capture, SOUND_LEVELS.capture);
    } else if (type === 'check') {
      // Dedicated branch reusing Move.mp3 so check.mp3 can be swapped in cleanly later
      this.triggerSound(LICHESS_SOUND_URLS.check, SOUND_LEVELS.check);
    } else if (type === 'promote') {
      this.triggerSound(LICHESS_SOUND_URLS.promote, SOUND_LEVELS.promote);
    } else if (type === 'castle') {
      this.triggerSound(LICHESS_SOUND_URLS.move, SOUND_LEVELS.castle);
    } else {
      this.triggerSound(LICHESS_SOUND_URLS.move, SOUND_LEVELS.move);
    }
  }
}

export const soundPlayer = new ChessSoundPlayer();

/**
 * Shared move audio feedback entry point used by BOTH Play (AI / LAN PK) and Review.
 * Fire-and-forget, strictly mutually exclusive priority, throttled (70ms), and respects Settings switch.
 */
export function playMoveFeedback(moveResult: MoveFeedbackInput): ChessSoundType | null {
  if (!soundPlayer.isEnabled()) return null;
  const type = resolveMoveSoundType(moveResult);
  soundPlayer.playMove(type);
  return type;
}
