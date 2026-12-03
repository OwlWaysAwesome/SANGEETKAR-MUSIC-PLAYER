import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { Maximize2, Minimize2, Minus, Music2, Plus, RotateCcw, Search, X } from 'lucide-react';
import { BACKEND_URL } from '../config';

interface LyricLine {
  time: number;
  text: string;
}

interface LyricsPanelProps {
  currentTrack: { title: string; author: string; videoId: string; duration?: number } | null;
  progress: number;
  duration?: number;
  variant?: 'stage' | 'panel' | 'card';
  canControl?: boolean;
  onSeek?: (seconds: number) => void;
  onToggleExpand?: () => void;
  isExpanded?: boolean;
}

type LyricsState = 'idle' | 'loading' | 'found' | 'not_found' | 'error';

const parseLRC = (lrc: string): LyricLine[] => {
  const lines: LyricLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)/;

  for (const line of lrc.split('\n')) {
    const match = line.match(regex);
    if (match) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const ms = match[3] ? parseInt(match[3].padEnd(3, '0'), 10) : 0;
      const time = minutes * 60 + seconds + ms / 1000;
      const text = match[4].trim();
      if (text) lines.push({ time, text });
    }
  }

  return lines.sort((a, b) => a.time - b.time);
};

function formatLyricTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = Math.floor(clamped % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const DEFAULT_LYRICS_OFFSET_SEC = 0;

const LyricsPanel: React.FC<LyricsPanelProps> = ({
  currentTrack,
  progress,
  duration,
  variant = 'stage',
  canControl = false,
  onSeek,
  onToggleExpand,
  isExpanded = false,
}) => {
  const [state, setState] = useState<LyricsState>('idle');
  const [syncedLyrics, setSyncedLyrics] = useState<LyricLine[]>([]);
  const [plainLyrics, setPlainLyrics] = useState<string>('');
  const [matchedMeta, setMatchedMeta] = useState<{ trackName?: string; artistName?: string } | null>(null);
  const [offsetSec, setOffsetSec] = useState<number>(DEFAULT_LYRICS_OFFSET_SEC);
  const [showManualSearch, setShowManualSearch] = useState(false);
  const [manualQuery, setManualQuery] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Map<number, HTMLElement>>(new Map());
  const abortRef = useRef<AbortController | null>(null);
  const scrollRafRef = useRef<number | null>(null);

  const trackVideoId = currentTrack?.videoId || null;
  const trackTitle = currentTrack?.title || '';
  const trackAuthor = currentTrack?.author || '';
  const effectiveDuration = duration || currentTrack?.duration || 0;
  const effectiveDurationRef = useRef(effectiveDuration);
  effectiveDurationRef.current = effectiveDuration;

  const fetchLyrics = useCallback(
    async (opts: { title?: string; artist?: string; duration?: number; manualQ?: string }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setState('loading');
      setSyncedLyrics([]);
      setPlainLyrics('');
      setMatchedMeta(null);

      try {
        const params = new URLSearchParams();
        if (opts.manualQ) {
          params.set('q', opts.manualQ);
        } else {
          if (opts.title) params.set('title', opts.title);
          if (opts.artist) params.set('artist', opts.artist);
        }
        if (opts.duration && opts.duration > 10) {
          params.set('duration', String(Math.round(opts.duration)));
        }

        const res = await fetch(`${BACKEND_URL}/api/lyrics?${params.toString()}`, {
          signal: controller.signal,
          headers: { 'ngrok-skip-browser-warning': 'true' },
        });

        if (controller.signal.aborted) return;
        if (!res.ok) {
          setState('not_found');
          return;
        }

        const data = await res.json();
        if (controller.signal.aborted) return;

        setMatchedMeta({ trackName: data.trackName, artistName: data.artistName });

        if (data.syncedLyrics) {
          const parsed = parseLRC(data.syncedLyrics);
          if (parsed.length > 0) {
            setSyncedLyrics(parsed);
            setState('found');
            return;
          }
        }

        if (data.plainLyrics) {
          setPlainLyrics(data.plainLyrics);
          setState('found');
          return;
        }

        setState('not_found');
      } catch (e: unknown) {
        if (!controller.signal.aborted && !(e instanceof Error && e.name === 'AbortError')) {
          setState('error');
        }
      }
    },
    []
  );

  // Fetch lyrics automatically whenever the track changes (delayed 1.5s by default)
  useEffect(() => {
    setOffsetSec(DEFAULT_LYRICS_OFFSET_SEC);
    setShowManualSearch(false);
    setManualQuery('');

    if (!trackVideoId || !trackTitle) {
      abortRef.current?.abort();
      setState('idle');
      setSyncedLyrics([]);
      setPlainLyrics('');
      setMatchedMeta(null);
      return;
    }

    fetchLyrics({ title: trackTitle, artist: trackAuthor, duration: effectiveDurationRef.current });

    return () => {
      abortRef.current?.abort();
    };
  }, [trackVideoId, trackTitle, trackAuthor, fetchLyrics]);

  const effectiveProgress = progress + offsetSec;

  const activeLine = useMemo(() => {
    if (syncedLyrics.length === 0) return -1;
    for (let i = syncedLyrics.length - 1; i >= 0; i--) {
      if (effectiveProgress >= syncedLyrics[i].time) {
        return i;
      }
    }
    return -1;
  }, [effectiveProgress, syncedLyrics]);

  // Silky RAF eased scroll projection (easeOutQuart over 640ms)
  useEffect(() => {
    if (activeLine < 0) return;
    const lineEl = lineRefs.current.get(activeLine);
    const container = containerRef.current;
    if (!lineEl || !container) return;

    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const lineRect = lineEl.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const targetTop = Math.max(
      0,
      container.scrollTop +
        (lineRect.top - containerRect.top) -
        container.clientHeight * 0.44 +
        lineRect.height / 2
    );

    if (prefersReduced) {
      container.scrollTop = targetTop;
      return;
    }

    const startTop = container.scrollTop;
    const distance = targetTop - startTop;
    if (Math.abs(distance) < 1) return;

    const durationMs = 640;
    const startTime = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 4);
      container.scrollTop = startTop + distance * eased;
      if (t < 1) {
        scrollRafRef.current = requestAnimationFrame(step);
      } else {
        scrollRafRef.current = null;
      }
    };

    scrollRafRef.current = requestAnimationFrame(step);

    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, [activeLine]);

  const setLineRef = useCallback((index: number, el: HTMLElement | null) => {
    if (el) lineRefs.current.set(index, el);
    else lineRefs.current.delete(index);
  }, []);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = manualQuery.trim();
    if (!q) return;
    setShowManualSearch(false);
    setOffsetSec(DEFAULT_LYRICS_OFFSET_SEC);
    fetchLyrics({ manualQ: q, duration: effectiveDuration });
  };

  const isStage = variant === 'stage';
  const isCard = variant === 'card';

  if (!trackVideoId || state === 'idle') {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-2.5">
        <div className="w-11 h-11 rounded-[14px] bg-white/[0.05] border border-white/[0.09] flex items-center justify-center text-[#F5F7FA]/55">
          <Music2 className="w-5 h-5" strokeWidth={1.6} />
        </div>
        <p className="text-sm font-semibold text-[#F5F7FA]">No track playing</p>
        <p className="text-xs text-[#F5F7FA]/55 max-w-[220px] leading-relaxed">
          Start any song to follow along with live synced lyrics.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full flex flex-col min-h-0">
      {/* Compact Lyrics Controls Toolbar */}
      <div
        className={`flex items-center justify-between gap-3 shrink-0 border-b border-white/[0.06] ${
          isCard ? 'px-5 py-2.5' : isStage ? 'px-6 sm:px-10 pt-3.5 pb-2.5' : 'px-5 pt-3.5 pb-2.5'
        }`}
      >
        <div className="min-w-0 flex items-center gap-2">
          <span className="text-[11px] font-medium text-[#F5F7FA]/52 truncate">
            {state === 'found' && syncedLyrics.length > 0
              ? isCard
                ? 'Synced'
                : canControl
                ? 'Synced · tap line to seek'
                : 'Synced lyrics'
              : state === 'found'
              ? 'Lyrics'
              : matchedMeta?.trackName || 'Lyrics'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Sync timing offset nudge (-0.5s / +0.5s) */}
          {state === 'found' && syncedLyrics.length > 0 && (
            <div className="flex items-center gap-0.5 rounded-full bg-white/[0.05] border border-white/[0.09] px-1 py-0.5">
              <button
                type="button"
                onClick={() => setOffsetSec((v) => Math.round((v - 0.5) * 10) / 10)}
                className="w-5 h-5 rounded-full flex items-center justify-center text-[#F5F7FA]/60 hover:text-[#F5F7FA] hover:bg-white/[0.09] cursor-pointer"
                title="Delay lyrics by 0.5s"
                aria-label="Delay lyrics by 0.5 seconds"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setOffsetSec(DEFAULT_LYRICS_OFFSET_SEC)}
                disabled={offsetSec === DEFAULT_LYRICS_OFFSET_SEC}
                className="font-mono-num text-[10px] font-medium px-1.5 text-[#F5F7FA] hover:text-[#F5F7FA]/75 disabled:text-[#F5F7FA]/45 cursor-pointer disabled:cursor-default"
                title="Lyrics timing offset (click to reset to 0s)"
              >
                {`${offsetSec > 0 ? '+' : ''}${offsetSec.toFixed(1)}s`}
              </button>
              <button
                type="button"
                onClick={() => setOffsetSec((v) => Math.round((v + 0.5) * 10) / 10)}
                className="w-5 h-5 rounded-full flex items-center justify-center text-[#F5F7FA]/60 hover:text-[#F5F7FA] hover:bg-white/[0.09] cursor-pointer"
                title="Advance lyrics by 0.5s"
                aria-label="Advance lyrics by 0.5 seconds"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Manual lyrics search toggle */}
          <button
            type="button"
            onClick={() => {
              setShowManualSearch((v) => !v);
              if (!manualQuery) setManualQuery(trackTitle);
            }}
            className={`glass-pill w-7 h-7 rounded-full flex items-center justify-center cursor-pointer ${
              showManualSearch
                ? 'bg-white/[0.16] text-white border-white/[0.22]'
                : 'text-[#F5F7FA]/65 hover:text-[#F5F7FA]'
            }`}
            title="Search different lyrics"
            aria-label="Search lyrics manually"
          >
            {showManualSearch ? <X className="w-3.5 h-3.5" /> : <Search className="w-3.5 h-3.5" />}
          </button>

          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="glass-pill px-2.5 py-1 rounded-full text-[11px] font-medium text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
              title={isExpanded ? 'Return to artwork' : 'Expand lyrics to stage'}
            >
              {isExpanded ? (
                <>
                  <Minimize2 className="w-3 h-3" />
                  <span>Artwork</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3 h-3" />
                  <span>Stage</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Optional Manual Lyrics Search Bar */}
      {showManualSearch && (
        <form onSubmit={handleManualSubmit} className={isCard ? 'px-5 pt-2.5 pb-1 shrink-0' : 'px-5 pt-2.5 pb-1 shrink-0'}>
          <div className="glass-input rounded-[12px] pl-3.5 pr-1.5 py-1 flex items-center gap-2">
            <input
              type="text"
              value={manualQuery}
              onChange={(e) => setManualQuery(e.target.value)}
              placeholder="Song title and artist…"
              autoFocus
              className="flex-1 min-w-0 bg-transparent text-xs text-[#F5F7FA] placeholder:text-[#F5F7FA]/42 focus:outline-none py-1"
            />
            <button
              type="submit"
              disabled={!manualQuery.trim()}
              className="glass-cta px-3 py-1 rounded-[8px] text-[11px] font-medium cursor-pointer disabled:opacity-40"
            >
              Find
            </button>
          </div>
        </form>
      )}

      {/* Body States */}
      {state === 'loading' ? (
        <div className="flex-1 flex flex-col justify-center gap-4 px-6 sm:px-8" aria-label="Loading lyrics">
          {[68, 86, 54, 78, 62, 48].map((w, i) => (
            <div
              key={i}
              className={`skeleton-shimmer rounded-full ${isStage ? 'h-6' : 'h-4'}`}
              style={{ width: `${w}%`, opacity: 1 - i * 0.1 }}
            />
          ))}
        </div>
      ) : state === 'not_found' ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-6 gap-2.5">
          <p className="text-sm font-semibold text-[#F5F7FA]">No lyrics matched automatically</p>
          <p className="text-xs text-[#F5F7FA]/54 truncate max-w-[260px]">{trackTitle}</p>
          <button
            type="button"
            onClick={() => {
              setShowManualSearch(true);
              setManualQuery(trackTitle);
            }}
            className="glass-pill mt-1 px-3.5 py-1.5 rounded-full text-xs font-medium text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search lyrics manually</span>
          </button>
        </div>
      ) : state === 'error' ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-6 gap-2">
          <p className="text-sm font-medium text-rose-300">Couldn&apos;t load lyrics</p>
          <button
            type="button"
            onClick={() =>
              fetchLyrics({ title: trackTitle, artist: trackAuthor, duration: effectiveDuration })
            }
            className="glass-pill px-3.5 py-1.5 rounded-full text-xs font-medium text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : syncedLyrics.length > 0 ? (
        <div
          ref={containerRef}
          className={`lyrics-container flex-1 flex flex-col overflow-y-auto thin-scroll ${
            isStage ? 'px-6 sm:px-10 py-6 gap-1' : isCard ? 'px-5 py-5 gap-1' : 'px-5 py-5 gap-1'
          }`}
        >
          <div className={isStage ? 'min-h-[26%]' : 'min-h-[22%]'} />
          {syncedLyrics.map((line, i) => {
            const isActive = i === activeLine;
            const distance = activeLine >= 0 ? Math.abs(i - activeLine) : 1;
            const clickable = Boolean(canControl && onSeek);

            return (
              <button
                key={`${line.time}-${i}`}
                type="button"
                disabled={!clickable}
                ref={(el) => setLineRef(i, el)}
                onClick={() => clickable && onSeek?.(Math.max(0, line.time - offsetSec))}
                className={`lyrics-line group w-full text-left flex items-baseline justify-between gap-3 rounded-[12px] transition-colors ${
                  isStage ? 'py-2.5 px-3.5' : isCard ? 'py-2.5 px-2.5' : 'py-2.5 px-2.5'
                } ${clickable ? 'cursor-pointer hover:bg-white/[0.06]' : 'cursor-default'} ${
                  isActive
                    ? isStage
                      ? 'text-white text-2xl sm:text-3xl lg:text-[34px] font-semibold tracking-[-0.025em] leading-[1.26] [text-shadow:0_0_24px_rgba(255,255,255,0.28)]'
                      : isCard
                      ? 'text-white text-[17px] font-semibold tracking-[-0.015em] leading-[1.42] [text-shadow:0_0_20px_rgba(255,255,255,0.28)]'
                      : 'text-white text-[18px] font-semibold tracking-[-0.015em] leading-[1.42] [text-shadow:0_0_20px_rgba(255,255,255,0.3)]'
                    : i < activeLine
                    ? isStage
                      ? 'text-[#F5F7FA]/24 text-lg sm:text-xl font-medium leading-snug'
                      : 'text-[#F5F7FA]/26 text-[14px] leading-relaxed'
                    : isStage
                    ? 'text-[#F5F7FA]/46 text-lg sm:text-xl font-medium leading-snug'
                    : 'text-[#F5F7FA]/48 text-[14px] leading-relaxed'
                }`}
                style={{
                  filter: !isActive && distance > 3 ? 'blur(0.45px)' : 'none',
                }}
              >
                <span className="flex-1">{line.text}</span>
                {clickable && (
                  <span className="font-mono-num text-[10px] text-[#F5F7FA]/45 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    {formatLyricTimestamp(line.time)}
                  </span>
                )}
              </button>
            );
          })}
          <div className={isStage ? 'min-h-[38%]' : 'min-h-[32%]'} />
        </div>
      ) : (
        <div
          ref={containerRef}
          className={`lyrics-container flex-1 flex flex-col overflow-y-auto thin-scroll ${
            isStage ? 'px-6 sm:px-10 py-6' : 'px-5 py-5'
          }`}
        >
          {plainLyrics.split('\n').map((line, i) => (
            <p
              key={i}
              className={`py-1.5 leading-relaxed text-[#F5F7FA]/72 ${
                isStage ? 'text-base sm:text-lg' : 'text-[13.5px]'
              } ${line.trim() === '' ? 'h-3' : ''}`}
            >
              {line || '\u00A0'}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};

export default LyricsPanel;
