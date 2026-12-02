/**
 * Lightweight silent audio keepalive for mobile background track transitions.
 *
 * When a track ends on iOS Safari or Android Chrome while the browser is backgrounded
 * or the screen is locked, dropping to 0 active audio streams for even ~300ms causes the
 * OS to revoke the tab's Audio Session and suspend JS timers/WebSockets.
 *
 * Playing a tiny in-memory silent WAV loop briefly across track handoffs keeps the OS
 * Audio Session continuous until the next track begins playing.
 */

let cachedSilentUrl: string | null = null;

function getSilentWavUrl(): string {
  if (cachedSilentUrl) return cachedSilentUrl;

  // 1 second of 8kHz 8-bit mono PCM silence (8000 bytes + 44-byte RIFF/WAV header)
  const sampleRate = 8000;
  const numSamples = sampleRate;
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // 1 channel
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byte rate
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);

  // 8-bit unsigned PCM silence is 128 (midpoint)
  const bytes = new Uint8Array(buffer, 44);
  bytes.fill(128);

  const blob = new Blob([buffer], { type: 'audio/wav' });
  cachedSilentUrl = URL.createObjectURL(blob);
  return cachedSilentUrl;
}

export class BackgroundAudioKeepalive {
  private audio: HTMLAudioElement | null = null;
  private releaseTimer: ReturnType<typeof setTimeout> | null = null;
  private primed = false;

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio) {
      const el = new Audio(getSilentWavUrl());
      el.loop = true;
      el.volume = 0.01;
      el.setAttribute('playsinline', '');
      this.audio = el;
    }
    return this.audio;
  }

  /**
   * Call once inside a user gesture (Play click / Unlock tap) so iOS Safari blesses
   * the keepalive element for background use later.
   */
  prime() {
    if (this.primed) return;
    const el = this.ensureAudio();
    if (!el) return;
    el.play()
      .then(() => {
        this.primed = true;
        // Pause immediately unless we are actively holding a transition
        if (!this.releaseTimer) {
          el.pause();
        }
      })
      .catch(() => {
        // Will retry on next user gesture
      });
  }

  /**
   * Hold the OS Audio Session open across a track transition (auto-releases after `durationMs`
   * or as soon as `release()` is called when the next track begins playing).
   */
  hold(durationMs = 4500) {
    const el = this.ensureAudio();
    if (!el) return;
    if (this.releaseTimer) clearTimeout(this.releaseTimer);
    el.play().catch(() => {});
    this.releaseTimer = setTimeout(() => {
      this.release();
    }, durationMs);
  }

  release() {
    if (this.releaseTimer) {
      clearTimeout(this.releaseTimer);
      this.releaseTimer = null;
    }
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
  }

  destroy() {
    this.release();
    if (this.audio) {
      this.audio.removeAttribute('src');
      this.audio = null;
    }
    this.primed = false;
  }
}
