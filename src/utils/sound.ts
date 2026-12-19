// Official Lichess Standard sound set with Web Audio buffer preloading and silent fallback
export const LICHESS_SOUND_URLS = {
  move: 'https://lichess1.org/assets/sound/standard/Move.mp3',
  capture: 'https://lichess1.org/assets/sound/standard/Capture.mp3',
  check: 'https://lichess1.org/assets/sound/standard/Check.mp3',
  promote: 'https://lichess1.org/assets/sound/standard/Confirmation.mp3',
  end: 'https://lichess1.org/assets/sound/standard/GenericNotify.mp3',
} as const;

export const SOUND_LEVELS = {
  move: 0.92,
  castle: 0.88,
  capture: 0.86,
  check: 0.82,
  promote: 0.78,
  end: 0.75,
} as const;

export type ChessSoundType = 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'end';

class ChessSoundPlayer {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();
  private fallbackElements = new Map<string, HTMLAudioElement>();
  private enabled = true;
  private preloaded = false;

  public setEnabled(val: boolean) {
    this.enabled = val;
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
        } catch {
          return null;
        }
      }
    }
    return this.ctx;
  }

  public preloadAll() {
    if (this.preloaded || typeof window === 'undefined') return;
    this.preloaded = true;
    const urls = new Set<string>(Object.values(LICHESS_SOUND_URLS));
    for (const url of urls) {
      this.ensureBuffer(url).catch(() => {});
      try {
        const audio = new Audio();
        audio.crossOrigin = 'anonymous';
        audio.preload = 'auto';
        audio.src = url;
        this.fallbackElements.set(url, audio);
      } catch {
        // silent degradation
      }
    }
  }

  private ensureBuffer(url: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(url);
    if (cached) return Promise.resolve(cached);

    const inflight = this.loadingPromises.get(url);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        const resp = await fetch(url, { mode: 'cors' });
        if (!resp.ok) return null;
        const arr = await resp.arrayBuffer();
        const ctx = this.getContext();
        if (!ctx) return null;
        const decoded = await ctx.decodeAudioData(arr.slice(0));
        this.buffers.set(url, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loadingPromises.delete(url);
      }
    })();

    this.loadingPromises.set(url, promise);
    return promise;
  }

  private playBuffer(url: string, volume: number, delaySec = 0): boolean {
    const ctx = this.getContext();
    const buffer = this.buffers.get(url);
    if (!ctx || !buffer) return false;

    try {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, ctx.currentTime + delaySec);
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(ctx.currentTime + delaySec);
      return true;
    } catch {
      return false;
    }
  }

  private playHtmlAudioFallback(url: string, volume: number) {
    try {
      const base = this.fallbackElements.get(url);
      const audio = base ? (base.cloneNode(true) as HTMLAudioElement) : new Audio(url);
      audio.volume = Math.max(0, Math.min(1, volume));
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    } catch {
      // silent fallback
    }
  }

  private triggerSound(url: string, volume: number, delaySec = 0) {
    if (this.playBuffer(url, volume, delaySec)) return;

    this.ensureBuffer(url)
      .then((buf) => {
        if (!buf) {
          if (delaySec > 0) {
            setTimeout(() => this.playHtmlAudioFallback(url, volume), delaySec * 1000);
          } else {
            this.playHtmlAudioFallback(url, volume);
          }
        }
      })
      .catch(() => {});

    if (delaySec > 0) {
      setTimeout(() => this.playHtmlAudioFallback(url, volume), delaySec * 1000);
    } else {
      this.playHtmlAudioFallback(url, volume);
    }
  }

  public playMove(type: ChessSoundType = 'move') {
    if (!this.enabled || typeof window === 'undefined') return;
    if (!this.preloaded) this.preloadAll();

    if (type === 'move') {
      this.triggerSound(LICHESS_SOUND_URLS.move, SOUND_LEVELS.move);
    } else if (type === 'castle') {
      // Staggered double wooden move matching Lichess castling feel
      this.triggerSound(LICHESS_SOUND_URLS.move, SOUND_LEVELS.castle, 0);
      this.triggerSound(LICHESS_SOUND_URLS.move, SOUND_LEVELS.castle * 0.9, 0.085);
    } else if (type === 'capture') {
      this.triggerSound(LICHESS_SOUND_URLS.capture, SOUND_LEVELS.capture);
    } else if (type === 'check') {
      this.triggerSound(LICHESS_SOUND_URLS.check, SOUND_LEVELS.check);
    } else if (type === 'promote') {
      this.triggerSound(LICHESS_SOUND_URLS.promote, SOUND_LEVELS.promote);
    } else if (type === 'end') {
      this.triggerSound(LICHESS_SOUND_URLS.end, SOUND_LEVELS.end);
    }
  }
}

export const soundPlayer = new ChessSoundPlayer();
