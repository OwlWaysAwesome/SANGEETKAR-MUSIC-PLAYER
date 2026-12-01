/**
 * Lightweight, reliable YouTube IFrame Audio Engine wrapper.
 * Plays YouTube tracks directly from the user's browser edge CDN (~300-600ms startup),
 * avoiding cloud datacenter IP bot blocks and zeroing out server streaming CPU/bandwidth.
 */

export interface YTPlayerCallbacks {
  onReady?: () => void;
  onPlaying?: () => void;
  onPaused?: () => void;
  onBuffering?: () => void;
  onEnded?: () => void;
  onAutoplayBlocked?: () => void;
  onError?: (code: number) => void;
}

interface RawYTPlayer {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getVideoLoadedFraction: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    element: HTMLElement,
    options: {
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    }
  ) => RawYTPlayer;
  PlayerState: {
    UNSTARTED: -1;
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoadPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeAPI(): Promise<YTGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise<YTGlobal>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('YouTube IFrame API failed to initialize'));
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        apiLoadPromise = null;
        reject(new Error('Failed to load YouTube IFrame API'));
      };
      document.head.appendChild(script);
    }

    // Safety poll in case API became ready between check and assignment
    const poll = setInterval(() => {
      if (window.YT?.Player) {
        clearInterval(poll);
        resolve(window.YT);
      }
    }, 100);
    setTimeout(() => clearInterval(poll), 12000);
  });

  return apiLoadPromise;
}

export class YouTubeAudioController {
  private player: RawYTPlayer | null = null;
  private ready = false;
  private destroyed = false;
  private callbacks: YTPlayerCallbacks;
  private pendingAction: (() => void) | null = null;
  private autoplayTimer: ReturnType<typeof setTimeout> | null = null;
  private volume = 80;
  private muted = false;
  private expectedPlaying = false;

  constructor(container: HTMLElement, callbacks: YTPlayerCallbacks) {
    this.callbacks = callbacks;
    this.init(container);
  }

  private async init(container: HTMLElement) {
    try {
      const YT = await loadYouTubeIframeAPI();
      if (this.destroyed) return;

      const mountEl = document.createElement('div');
      container.innerHTML = '';
      container.appendChild(mountEl);

      this.player = new YT.Player(mountEl, {
        width: 200,
        height: 200,
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            if (this.destroyed) return;
            this.ready = true;
            this.applyVolume();
            this.callbacks.onReady?.();
            if (this.pendingAction) {
              const fn = this.pendingAction;
              this.pendingAction = null;
              fn();
            }
          },
          onStateChange: (event) => {
            if (this.destroyed) return;
            const state = event.data;
            if (state === 1) {
              // PLAYING
              this.clearAutoplayTimer();
              this.callbacks.onPlaying?.();
            } else if (state === 2) {
              // PAUSED
              this.callbacks.onPaused?.();
            } else if (state === 3) {
              // BUFFERING
              this.callbacks.onBuffering?.();
            } else if (state === 0) {
              // ENDED
              this.clearAutoplayTimer();
              this.callbacks.onEnded?.();
            }
          },
          onError: (event) => {
            if (this.destroyed) return;
            this.clearAutoplayTimer();
            this.callbacks.onError?.(event.data);
          },
        },
      });
    } catch {
      this.callbacks.onError?.(-1);
    }
  }

  private clearAutoplayTimer() {
    if (this.autoplayTimer) {
      clearTimeout(this.autoplayTimer);
      this.autoplayTimer = null;
    }
  }

  private scheduleAutoplayCheck() {
    this.clearAutoplayTimer();
    this.autoplayTimer = setTimeout(() => {
      if (this.destroyed || !this.ready || !this.player || !this.expectedPlaying) return;
      const state = this.player.getPlayerState();
      // -1 (unstarted) or 5 (cued) after play request indicates browser autoplay block
      if (state === -1 || state === 5) {
        this.callbacks.onAutoplayBlocked?.();
      }
    }, 1800);
  }

  private applyVolume() {
    if (!this.ready || !this.player) return;
    try {
      this.player.setVolume(this.volume);
      if (this.muted) this.player.mute();
      else this.player.unMute();
    } catch {
      // ignore
    }
  }

  private runWhenReady(fn: () => void) {
    if (this.ready && this.player) {
      fn();
    } else {
      this.pendingAction = fn;
    }
  }

  loadVideo(videoId: string, startSeconds: number, autoPlay: boolean) {
    this.expectedPlaying = autoPlay;
    this.runWhenReady(() => {
      if (!this.player) return;
      try {
        this.applyVolume();
        const start = Math.max(0, startSeconds || 0);
        if (autoPlay) {
          this.player.loadVideoById({ videoId, startSeconds: start });
          this.scheduleAutoplayCheck();
        } else {
          this.clearAutoplayTimer();
          this.player.cueVideoById({ videoId, startSeconds: start });
        }
      } catch {
        this.callbacks.onError?.(-1);
      }
    });
  }

  play() {
    this.expectedPlaying = true;
    this.runWhenReady(() => {
      if (!this.player) return;
      try {
        this.applyVolume();
        this.player.playVideo();
        this.scheduleAutoplayCheck();
      } catch {
        // ignore
      }
    });
  }

  pause() {
    this.expectedPlaying = false;
    this.clearAutoplayTimer();
    this.runWhenReady(() => {
      if (!this.player) return;
      try {
        this.player.pauseVideo();
      } catch {
        // ignore
      }
    });
  }

  stop() {
    this.expectedPlaying = false;
    this.clearAutoplayTimer();
    if (!this.ready || !this.player) return;
    try {
      this.player.stopVideo();
    } catch {
      // ignore
    }
  }

  seekTo(seconds: number) {
    this.runWhenReady(() => {
      if (!this.player) return;
      try {
        this.player.seekTo(Math.max(0, seconds), true);
      } catch {
        // ignore
      }
    });
  }

  setVolume(vol: number) {
    this.volume = Math.min(100, Math.max(0, Math.round(vol)));
    this.applyVolume();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.applyVolume();
  }

  getCurrentTime(): number {
    if (!this.ready || !this.player) return 0;
    try {
      const t = this.player.getCurrentTime();
      return Number.isFinite(t) && t >= 0 ? t : 0;
    } catch {
      return 0;
    }
  }

  getDuration(): number {
    if (!this.ready || !this.player) return 0;
    try {
      const d = this.player.getDuration();
      return Number.isFinite(d) && d > 0 ? d : 0;
    } catch {
      return 0;
    }
  }

  getBufferedEnd(): number {
    if (!this.ready || !this.player) return 0;
    try {
      const dur = this.getDuration();
      const frac = this.player.getVideoLoadedFraction();
      if (dur > 0 && Number.isFinite(frac) && frac >= 0) {
        return Math.min(dur, dur * frac);
      }
    } catch {
      // ignore
    }
    return 0;
  }

  getPlayerState(): number {
    if (!this.ready || !this.player) return -1;
    try {
      return this.player.getPlayerState();
    } catch {
      return -1;
    }
  }

  destroy() {
    this.destroyed = true;
    this.clearAutoplayTimer();
    this.pendingAction = null;
    if (this.player) {
      try {
        this.player.destroy();
      } catch {
        // ignore
      }
      this.player = null;
    }
    this.ready = false;
  }
}
