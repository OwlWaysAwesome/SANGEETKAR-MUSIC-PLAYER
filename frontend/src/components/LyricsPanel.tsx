import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { BACKEND_URL } from '../config';

interface LyricLine {
  time: number;
  text: string;
}

interface LyricsPanelProps {
  currentTrack: { title: string; author: string; videoId: string } | null;
  progress: number;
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

const LyricsPanel: React.FC<LyricsPanelProps> = ({ currentTrack, progress }) => {
  const [state, setState] = useState<LyricsState>('idle');
  const [syncedLyrics, setSyncedLyrics] = useState<LyricLine[]>([]);
  const [plainLyrics, setPlainLyrics] = useState<string>('');
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const trackVideoId = currentTrack?.videoId || null;
  const trackTitle = currentTrack?.title || '';
  const trackAuthor = currentTrack?.author || '';

  useEffect(() => {
    if (!trackVideoId || !trackTitle) return;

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
      } catch (e: any) {
        if (!cancelled && e?.name !== 'AbortError') {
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

  const setLineRef = useCallback((index: number, el: HTMLDivElement | null) => {
    if (el) lineRefs.current.set(index, el);
    else lineRefs.current.delete(index);
  }, []);

  if (!trackVideoId || state === 'idle') {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center text-white/35 text-sm px-6">
        <p>Play a track to see synced lyrics</p>
      </div>
    );
  }

  if (state === 'loading') {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center text-white/45 text-sm gap-3">
        <div className="w-5 h-5 border-2 border-white/20 border-t-[#e5a94c] rounded-full animate-spin" />
        <p>Finding lyrics…</p>
      </div>
    );
  }

  if (state === 'not_found') {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center text-white/40 text-sm px-6 gap-1.5">
        <p className="font-medium text-white/60">No lyrics found</p>
        <p className="text-xs text-white/30 truncate max-w-full">{trackTitle}</p>
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center text-red-300/70 text-sm px-6">
        <p>Could not load lyrics right now</p>
      </div>
    );
  }

  if (syncedLyrics.length > 0) {
    return (
      <div
        ref={containerRef}
        className="lyrics-container flex flex-col px-6 py-6 overflow-y-auto h-full thin-scroll"
      >
        <div className="min-h-[28%]" />
        {syncedLyrics.map((line, i) => (
          <div
            key={i}
            ref={(el) => setLineRef(i, el)}
            className={`lyrics-line py-2 leading-snug ${
              i === activeLine
                ? 'text-[#f4f1ea] text-lg sm:text-xl font-semibold scale-[1.02]'
                : i < activeLine
                ? 'text-white/25 text-[15px]'
                : 'text-white/45 text-[15px]'
            }`}
          >
            {line.text}
          </div>
        ))}
        <div className="min-h-[38%]" />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="lyrics-container flex flex-col px-6 py-6 overflow-y-auto h-full thin-scroll"
    >
      {plainLyrics.split('\n').map((line, i) => (
        <p
          key={i}
          className={`py-1 text-white/65 text-sm leading-relaxed ${line.trim() === '' ? 'h-3' : ''}`}
        >
          {line || '\u00A0'}
        </p>
      ))}
    </div>
  );
};

export default LyricsPanel;
