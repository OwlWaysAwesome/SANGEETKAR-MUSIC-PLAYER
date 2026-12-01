import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { Maximize2, Minimize2, Music2 } from 'lucide-react';
import { BACKEND_URL } from '../config';

interface LyricLine {
  time: number;
  text: string;
}

interface LyricsPanelProps {
  currentTrack: { title: string; author: string; videoId: string } | null;
  progress: number;
  variant?: 'stage' | 'panel';
  canControl?: boolean;
  onSeek?: (seconds: number) => void;
  onToggleExpand?: () => void;
  isExpanded?: boolean;
}

type LyricsState = 'idle' | 'loading' | 'found' | 'not_found' | 'error';

const parseLRC = (lrc: string): LyricLine[] => {
  const lines: LyricLine[] = [];
  const regex = /\[(\d{2}):(\d{2})\.(\d{2,3})\]\s*(.*)/;

  for (const line of lrc.split('\n')) {
    const match = line.match(regex);
    if (match) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const ms = parseInt(match[3].padEnd(3, '0'), 10);
      const time = minutes * 60 + seconds + ms / 1000;
      const text = match[4].trim();
      if (text) lines.push({ time, text });
    }
  }

  return lines.sort((a, b) => a.time - b.time);
};

const cleanTitle = (title: string): string => {
  return title
    .replace(/\s*\(.*?(official|video|audio|lyric|visualizer|hd|hq|4k|full song|music video).*?\)/gi, '')
    .replace(/\s*\[.*?(official|video|audio|lyric|visualizer|hd|hq|4k|full song|music video).*?\]/gi, '')
    .replace(/\s*[-|]\s*(official|video|audio|lyric|visualizer).*$/gi, '')
    .replace(/\s*(ft|feat)\.?\s*.*/gi, '')
    .trim();
};

function formatLyricTimestamp(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const LyricsPanel: React.FC<LyricsPanelProps> = ({
  currentTrack,
  progress,
  variant = 'stage',
  canControl = false,
  onSeek,
  onToggleExpand,
  isExpanded = false,
}) => {
  const [state, setState] = useState<LyricsState>('idle');
  const [syncedLyrics, setSyncedLyrics] = useState<LyricLine[]>([]);
  const [plainLyrics, setPlainLyrics] = useState<string>('');
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Map<number, HTMLElement>>(new Map());

  const trackVideoId = currentTrack?.videoId || null;
  const trackTitle = currentTrack?.title || '';
  const trackAuthor = currentTrack?.author || '';

  useEffect(() => {
    if (!trackVideoId || !trackTitle) {
      setState('idle');
      setSyncedLyrics([]);
      setPlainLyrics('');
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const run = async () => {
      setState('loading');
      setSyncedLyrics([]);
      setPlainLyrics('');

      try {
        const cleaned = cleanTitle(trackTitle);
        const res = await fetch(
          `${BACKEND_URL}/api/lyrics?title=${encodeURIComponent(cleaned)}&artist=${encodeURIComponent(trackAuthor)}`,
          {
            signal: controller.signal,
            headers: { 'ngrok-skip-browser-warning': 'true' },
          }
        );

        if (cancelled) return;
        if (!res.ok) {
          setState('not_found');
          return;
        }

        const data = await res.json();
        if (cancelled) return;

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
        if (!cancelled && !(e instanceof Error && e.name === 'AbortError')) {
          setState('error');
        }
      }
    };

    run();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [trackVideoId, trackTitle, trackAuthor]);

  const activeLine = useMemo(() => {
    if (syncedLyrics.length === 0) return -1;
    for (let i = syncedLyrics.length - 1; i >= 0; i--) {
      if (progress >= syncedLyrics[i].time - 0.25) {
        return i;
      }
    }
    return -1;
  }, [progress, syncedLyrics]);

  useEffect(() => {
    if (activeLine < 0) return;
    const lineEl = lineRefs.current.get(activeLine);
    if (lineEl && containerRef.current) {
      lineEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLine]);

  const setLineRef = useCallback((index: number, el: HTMLElement | null) => {
    if (el) lineRefs.current.set(index, el);
    else lineRefs.current.delete(index);
  }, []);

  const isStage = variant === 'stage';

  if (!trackVideoId || state === 'idle') {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-2.5">
        <div className="w-11 h-11 rounded-2xl glass-pill flex items-center justify-center text-white/45">
          <Music2 className="w-5 h-5" strokeWidth={1.6} />
        </div>
        <p className="text-sm font-medium text-[var(--ink-secondary)]">No track playing</p>
        <p className="text-xs text-[var(--ink-tertiary)] max-w-[220px] leading-relaxed">
          Start any song to follow along with live synced lyrics.
        </p>
      </div>
    );
  }

  if (state === 'loading') {
    return (
      <div className="h-full flex flex-col justify-center gap-4 px-6 sm:px-8" aria-label="Loading lyrics">
        {[68, 86, 54, 78, 62, 48].map((w, i) => (
          <div
            key={i}
            className={`skeleton-shimmer rounded-full ${isStage ? 'h-6' : 'h-4'}`}
            style={{ width: `${w}%`, opacity: 1 - i * 0.1 }}
          />
        ))}
      </div>
    );
  }

  if (state === 'not_found') {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-2">
        <p className="text-sm font-medium text-[var(--ink-secondary)]">No lyrics available</p>
        <p className="text-xs text-[var(--ink-tertiary)] truncate max-w-[240px]">{trackTitle}</p>
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-1.5">
        <p className="text-sm font-medium text-rose-300/90">Couldn&apos;t load lyrics</p>
        <p className="text-xs text-[var(--ink-tertiary)]">Playback stays unaffected.</p>
      </div>
    );
  }

  return (
    <div className="relative h-full flex flex-col min-h-0">
      {onToggleExpand && (
        <div className="flex items-center justify-between px-4 pt-3 pb-1 shrink-0">
          <span className="text-[11px] font-medium text-[var(--ink-tertiary)]">
            {syncedLyrics.length > 0
              ? canControl
                ? 'Synced · tap a line to seek'
                : 'Synced lyrics'
              : 'Lyrics'}
          </span>
          <button
            type="button"
            onClick={onToggleExpand}
            className="glass-pill px-2.5 py-1 rounded-full text-[11px] font-medium text-white/80 hover:text-white flex items-center gap-1.5 cursor-pointer"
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
        </div>
      )}

      {syncedLyrics.length > 0 ? (
        <div
          ref={containerRef}
          className={`lyrics-container flex-1 flex flex-col overflow-y-auto thin-scroll ${
            isStage ? 'px-5 sm:px-10 py-6' : 'px-4 py-4'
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
                onClick={() => clickable && onSeek?.(line.time)}
                className={`lyrics-line group w-full text-left flex items-baseline justify-between gap-3 rounded-xl transition-colors ${
                  isStage ? 'py-2.5 px-3' : 'py-2 px-2'
                } ${clickable ? 'cursor-pointer hover:bg-white/[0.04]' : 'cursor-default'} ${
                  isActive
                    ? isStage
                      ? 'text-[#ffffff] text-2xl sm:text-3xl lg:text-[34px] font-semibold tracking-[-0.025em] leading-[1.24]'
                      : 'text-[#ffffff] text-[17px] font-semibold tracking-[-0.015em] leading-snug'
                    : i < activeLine
                    ? isStage
                      ? 'text-white/28 text-lg sm:text-xl font-medium leading-snug'
                      : 'text-white/30 text-[14px] leading-snug'
                    : isStage
                    ? 'text-white/50 text-lg sm:text-xl font-medium leading-snug'
                    : 'text-white/52 text-[14px] leading-snug'
                }`}
                style={{
                  filter: !isActive && distance > 3 ? 'blur(0.45px)' : 'none',
                }}
              >
                <span className="flex-1">{line.text}</span>
                {clickable && (
                  <span className="font-mono-num text-[10px] text-white/40 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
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
            isStage ? 'px-6 sm:px-10 py-6' : 'px-4 py-4'
          }`}
        >
          {plainLyrics.split('\n').map((line, i) => (
            <p
              key={i}
              className={`py-1 leading-relaxed text-[var(--ink-secondary)] ${
                isStage ? 'text-base sm:text-lg' : 'text-[13px]'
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
