import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Disc3, Link2, Loader2, Lock, Play, Plus, Search, Send, X } from 'lucide-react';
import { BACKEND_URL } from '../../config';
import type { Track } from '../../types/room';

interface SearchBarProps {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  isHost?: boolean;
  canControl: boolean;
  mode?: 'control' | 'suggest';
  placeholder?: string;
  compact?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onAddToQueue: (track: Track, playNext?: boolean) => void;
  onAddBulkToQueue: (tracks: Track[]) => void;
  onSuggestTrack?: (track: Track) => void;
  onSuggestPlaylist?: (title: string, tracks: Track[]) => void;
  onAfterImport?: () => void;
  onAfterSuggest?: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export function isMediaUrl(value: string): boolean {
  const v = value.trim().toLowerCase();
  return (
    v.startsWith('http://') ||
    v.startsWith('https://') ||
    v.includes('spotify.com/') ||
    v.includes('spotify.link/') ||
    v.includes('spoti.fi/') ||
    v.includes('youtube.com/') ||
    v.includes('youtu.be/') ||
    v.includes('music.apple.com/')
  );
}

function getPlatformLabel(url: string): string {
  const v = url.toLowerCase();
  if (v.includes('spotify.com') || v.includes('spotify.link') || v.includes('spoti.fi')) {
    return 'Spotify';
  }
  if (v.includes('apple.com')) return 'Apple Music';
  if (v.includes('youtube.com') || v.includes('youtu.be')) return 'YouTube';
  return 'Media';
}

const SearchBar: React.FC<SearchBarProps> = ({
  inputRef,
  canControl,
  mode,
  placeholder,
  compact = false,
  disabled = false,
  disabledReason = 'Adding songs is disabled during Guess the Song',
  onAddToQueue,
  onAddBulkToQueue,
  onSuggestTrack,
  onSuggestPlaylist,
  onAfterImport,
  onAfterSuggest,
  onToast,
}) => {
  const effectiveMode: 'control' | 'suggest' = mode ?? (canControl ? 'control' : 'suggest');
  const isSuggestMode = effectiveMode === 'suggest';
  const showSuggestAction = false;
  const resolvedPlaceholder = disabled
    ? disabledReason
    : placeholder ??
      (isSuggestMode
        ? 'Suggest a song or paste a playlist link…'
        : 'Search songs or paste Spotify, YouTube, Apple link…');

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [results, setResults] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [error, setError] = useState('');

  const wrapperRef = useRef<HTMLDivElement>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const trimmedQuery = query.trim();
  const isUrlInput = isMediaUrl(trimmedQuery);
  const isBusy = !disabled && (isImporting || isSearching);

  // Immediately close popover and abort in-flight searches when locked
  useEffect(() => {
    if (!disabled) return;
    suggestAbortRef.current?.abort();
    searchAbortRef.current?.abort();
    setIsOpen(false);
    setSuggestions([]);
    setResults([]);
    setIsSearching(false);
    setError('');
    setActiveIndex(-1);
  }, [disabled]);

  // Close popover when clicking outside
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  // Cleanup active fetches on unmount
  useEffect(() => {
    return () => {
      suggestAbortRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, []);

  const runTrackSearch = useCallback(async (searchText: string, showEmptyError = false) => {
    const q = searchText.trim();
    if (!q || isMediaUrl(q)) return;

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setIsSearching(true);
    setError('');

    try {
      const res = await fetch(`${BACKEND_URL}/api/search?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
        headers: { 'ngrok-skip-browser-warning': 'true' },
      });
      const data = await res.json();
      if (controller.signal.aborted) return;

      if (!res.ok) {
        setError(data.error || 'Search failed. Please try again.');
        setResults([]);
        return;
      }

      const list = Array.isArray(data) ? data : [];
      setResults(list);
      setIsOpen(true);
      if (showEmptyError && list.length === 0) {
        setError('No matching tracks found.');
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError('Network hiccup. Try searching again.');
    } finally {
      if (!controller.signal.aborted) {
        setIsSearching(false);
      }
    }
  }, []);

  // Real-time debounced autocomplete suggestions (150ms) + instant live track results (420ms)
  useEffect(() => {
    if (disabled || !trimmedQuery || isUrlInput || trimmedQuery.length < 2) {
      suggestAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      setSuggestions([]);
      if (disabled || !trimmedQuery || isUrlInput) {
        setResults([]);
        setIsSearching(false);
      }
      setActiveIndex(-1);
      return;
    }

    const suggestTimer = setTimeout(async () => {
      suggestAbortRef.current?.abort();
      const controller = new AbortController();
      suggestAbortRef.current = controller;

      try {
        const res = await fetch(
          `${BACKEND_URL}/api/search/suggest?q=${encodeURIComponent(trimmedQuery)}`,
          {
            signal: controller.signal,
            headers: { 'ngrok-skip-browser-warning': 'true' },
          }
        );
        if (!res.ok || controller.signal.aborted) return;
        const data = await res.json();
        if (controller.signal.aborted) return;

        const list: string[] = Array.isArray(data?.suggestions) ? data.suggestions : [];
        // Exclude exact match of what's already typed
        const filtered = list
          .filter((item) => item.toLowerCase() !== trimmedQuery.toLowerCase())
          .slice(0, 5);
        setSuggestions(filtered);
        if (filtered.length > 0) setIsOpen(true);
      } catch {
        // Silent — suggestions are progressive enhancement
      }
    }, 150);

    const searchTimer = setTimeout(() => {
      runTrackSearch(trimmedQuery, false);
    }, 420);

    return () => {
      clearTimeout(suggestTimer);
      clearTimeout(searchTimer);
    };
  }, [disabled, trimmedQuery, isUrlInput, runTrackSearch]);

  const handleImportUrl = async (urlToImport: string, forceSuggest = false) => {
    if (disabled || !urlToImport) return;
    setIsImporting(true);
    setError('');

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true',
      };
      const token = localStorage.getItem('auth_token');
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`${BACKEND_URL}/api/import/resolve`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ url: urlToImport }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not resolve that link.');
        return;
      }

      const tracks: Track[] = data.tracks || [];
      if (tracks.length === 0) {
        setError('No tracks found at that link.');
        return;
      }

      if (isSuggestMode || forceSuggest) {
        if (tracks.length === 1) {
          onSuggestTrack?.(tracks[0]);
          onToast(`Suggested "${tracks[0].title}" for room vote`, 'success');
        } else {
          const playlistTitle = data.title || `${getPlatformLabel(urlToImport)} Playlist`;
          onSuggestPlaylist?.(playlistTitle, tracks);
          onToast(`Suggested "${playlistTitle}" (${tracks.length} tracks)`, 'success');
        }
        setQuery('');
        setSuggestions([]);
        setResults([]);
        setIsOpen(false);
        setActiveIndex(-1);
        onAfterSuggest?.();
        return;
      }

      onAddBulkToQueue(tracks);
      setQuery('');
      setSuggestions([]);
      setResults([]);
      setIsOpen(false);
      setActiveIndex(-1);
      onAfterImport?.();
      onToast(
        tracks.length === 1
          ? `Added "${tracks[0].title}"`
          : `Imported ${tracks.length} tracks from ${data.title}`,
        'success'
      );
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleSubmit = () => {
    if (disabled || !trimmedQuery) return;
    if (isUrlInput) {
      handleImportUrl(trimmedQuery, false);
    } else {
      setIsOpen(true);
      runTrackSearch(trimmedQuery, true);
    }
  };

  const handlePickSuggestion = (text: string) => {
    if (disabled) return;
    setQuery(text);
    setSuggestions([]);
    setActiveIndex(-1);
    setIsOpen(true);
    runTrackSearch(text, true);
    inputRef?.current?.focus();
  };

  const handleSuggestSingle = (track: Track) => {
    if (disabled) return;
    onSuggestTrack?.(track);
    onToast(`Suggested "${track.title}" for room vote`, 'success');
    setResults([]);
    setSuggestions([]);
    setQuery('');
    setError('');
    setIsOpen(false);
    setActiveIndex(-1);
    onAfterSuggest?.();
  };

  const handleSelectTrack = (track: Track, playNext = false) => {
    if (disabled) return;
    if (isSuggestMode) {
      handleSuggestSingle(track);
      return;
    }

    onAddToQueue(track, playNext);
    onToast(playNext ? `Queued next: "${track.title}"` : `Added "${track.title}"`, 'success');
    setResults([]);
    setSuggestions([]);
    setQuery('');
    setError('');
    setIsOpen(false);
    setActiveIndex(-1);
    onAfterImport?.();
  };

  const clearAll = () => {
    suggestAbortRef.current?.abort();
    searchAbortRef.current?.abort();
    setQuery('');
    setSuggestions([]);
    setResults([]);
    setError('');
    setIsOpen(false);
    setActiveIndex(-1);
    setIsSearching(false);
  };

  // Total navigable items = suggestions + tracks
  const visibleSuggestions = isUrlInput ? [] : suggestions;
  const visibleTracks = isUrlInput ? [] : results;
  const totalItems = visibleSuggestions.length + visibleTracks.length;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' && totalItems > 0) {
      e.preventDefault();
      setIsOpen(true);
      setActiveIndex((prev) => (prev + 1) % totalItems);
      return;
    }

    if (e.key === 'ArrowUp' && totalItems > 0) {
      e.preventDefault();
      setIsOpen(true);
      setActiveIndex((prev) => (prev <= 0 ? totalItems - 1 : prev - 1));
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (isOpen && activeIndex >= 0 && activeIndex < totalItems) {
        if (activeIndex < visibleSuggestions.length) {
          handlePickSuggestion(visibleSuggestions[activeIndex]);
        } else {
          const track = visibleTracks[activeIndex - visibleSuggestions.length];
          if (track) handleSelectTrack(track, false);
        }
      } else {
        handleSubmit();
      }
      return;
    }

    if (e.key === 'Escape') {
      setIsOpen(false);
      setError('');
      setActiveIndex(-1);
      (e.target as HTMLInputElement).blur();
    }
  };

  const showDropdown =
    !disabled &&
    isOpen &&
    (isUrlInput ||
      visibleSuggestions.length > 0 ||
      visibleTracks.length > 0 ||
      (isSearching && trimmedQuery.length >= 2));

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div
        className={`glass-input flex items-center gap-2 rounded-full ${
          compact ? 'pl-3.5 pr-1.5 py-1.5' : 'pl-4 pr-1.5 py-1.5'
        } ${disabled ? 'opacity-55 cursor-not-allowed' : ''}`}
        title={disabled ? disabledReason : undefined}
      >
        <span className="shrink-0 flex items-center justify-center transition-colors">
          {disabled ? (
            <Lock className="w-3.5 h-3.5 text-amber-300/75" />
          ) : isBusy ? (
            <Loader2 className="w-4 h-4 text-[#F5F7FA] animate-spin" />
          ) : isUrlInput ? (
            <Link2 className="w-4 h-4 text-[#F5F7FA]" />
          ) : (
            <Search className="w-4 h-4 text-[#F5F7FA]/45" />
          )}
        </span>

        <input
          ref={inputRef}
          type="text"
          role="combobox"
          disabled={disabled}
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          value={disabled ? '' : query}
          onFocus={() => {
            if (disabled) return;
            if (trimmedQuery && (isUrlInput || visibleSuggestions.length > 0 || visibleTracks.length > 0)) {
              setIsOpen(true);
            }
          }}
          onChange={(e) => {
            if (disabled) return;
            const val = e.target.value;
            setQuery(val);
            setError('');
            setActiveIndex(-1);
            if (val.trim().length >= 2 || isMediaUrl(val)) {
              setIsOpen(true);
            } else {
              setIsOpen(false);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={resolvedPlaceholder}
          aria-label={
            disabled
              ? disabledReason
              : isSuggestMode
              ? 'Suggest songs or paste playlist link'
              : 'Search songs or paste music link'
          }
          className="flex-1 min-w-0 bg-transparent text-[13px] text-[#F5F7FA] placeholder:text-[#F5F7FA]/42 focus:outline-none py-1 disabled:cursor-not-allowed"
        />

        {!disabled && query ? (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={clearAll}
              className="tactile-icon w-7 h-7 rounded-full flex items-center justify-center text-[#F5F7FA]/45 hover:text-[#F5F7FA] hover:bg-white/[0.08] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isImporting}
              className="glass-cta px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-45"
            >
              {isImporting
                ? isSuggestMode
                  ? 'Resolving…'
                  : 'Importing…'
                : isUrlInput
                ? isSuggestMode
                  ? 'Suggest'
                  : 'Import'
                : 'Search'}
            </button>
          </div>
        ) : null}
      </div>

      {/* Inline Error Banner */}
      {error && (
        <div className="popover-enter absolute left-0 right-0 top-full mt-2 px-4 py-2.5 rounded-2xl glass-popover text-xs font-medium text-rose-300 flex items-center justify-between gap-2 z-[70]">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="text-[#F5F7FA]/55 hover:text-[#F5F7FA] cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Real-Time Suggestions, Instant Tracks & Link Import Popover */}
      {showDropdown && !error && (
        <div className="popover-enter absolute left-0 right-0 top-full mt-2.5 rounded-[22px] glass-popover z-[70] max-h-[440px] overflow-hidden flex flex-col">
          {/* Smart URL Paste Action */}
          {isUrlInput ? (
            <div className="w-full flex items-center gap-2 px-4 py-3.5 hover:bg-white/[0.05] transition-colors">
              <button
                type="button"
                onClick={() => handleImportUrl(trimmedQuery, false)}
                disabled={isImporting}
                className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer disabled:opacity-60"
              >
                <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-white/[0.08] border border-white/[0.1]">
                  {isImporting ? (
                    <Loader2 className="w-4 h-4 text-[#F5F7FA] animate-spin" />
                  ) : (
                    <Link2 className="w-4 h-4 text-[#F5F7FA]" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[#F5F7FA]">
                    {isImporting
                      ? `${isSuggestMode ? 'Resolving' : 'Importing'} ${getPlatformLabel(trimmedQuery)} link…`
                      : `${isSuggestMode ? 'Suggest' : 'Import'} from ${getPlatformLabel(trimmedQuery)}`}
                  </p>
                  <p className="text-[11px] text-[#F5F7FA]/55 truncate mt-0.5">
                    {trimmedQuery}
                  </p>
                </div>
              </button>

              {!isSuggestMode && showSuggestAction && (
                <button
                  type="button"
                  onClick={() => handleImportUrl(trimmedQuery, true)}
                  disabled={isImporting}
                  className="glass-pill px-2.5 py-1.5 rounded-full text-[11px] font-medium text-[#F5F7FA] flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                  title="Suggest for room vote or host approval"
                >
                  <Send className="w-3 h-3" />
                  <span>Suggest</span>
                </button>
              )}

              <span className="px-2.5 py-1 rounded-full bg-white/[0.07] font-mono-num text-[10px] font-medium text-[#F5F7FA]/70 shrink-0">
                Enter
              </span>
            </div>
          ) : (
            <div className="overflow-y-auto thin-scroll">
              {/* Real-Time Autocomplete Query Suggestions */}
              {visibleSuggestions.length > 0 && (
                <div className="p-1.5 border-b border-white/[0.08]">
                  {visibleSuggestions.map((suggestion, idx) => {
                    const isActive = activeIndex === idx;
                    return (
                      <button
                        key={suggestion}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handlePickSuggestion(suggestion)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-white/[0.1] text-[#F5F7FA]'
                            : 'text-[#F5F7FA]/68 hover:bg-white/[0.06] hover:text-[#F5F7FA]'
                        }`}
                      >
                        <Search className="w-3.5 h-3.5 text-[#F5F7FA]/45 shrink-0" />
                        <span className="text-[13px] truncate flex-1">{suggestion}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#F5F7FA]/40 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Live Track Results */}
              {visibleTracks.length > 0 ? (
                <div className="p-1.5">
                  <div className="flex items-center justify-between px-2.5 pt-1 pb-1.5">
                    <span className="text-[10.5px] font-medium text-[#F5F7FA]/45">
                      {isSuggestMode ? 'Suggest a track' : 'Tracks'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      className="text-[10.5px] font-medium text-[#F5F7FA]/45 hover:text-[#F5F7FA] transition-colors cursor-pointer"
                    >
                      Close
                    </button>
                  </div>

                  {visibleTracks.map((res, idx) => {
                    const itemIndex = visibleSuggestions.length + idx;
                    const isActive = activeIndex === itemIndex;
                    return (
                      <div
                        key={res.videoId}
                        onMouseEnter={() => setActiveIndex(itemIndex)}
                        className={`group flex items-center gap-3 p-2 rounded-xl transition-colors ${
                          isActive ? 'bg-white/[0.09]' : 'hover:bg-white/[0.06]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectTrack(res, false)}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-white/[0.06] shrink-0">
                            {res.thumbnail ? (
                              <img
                                src={res.thumbnail}
                                alt={res.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Disc3 className="w-4 h-4 text-[#F5F7FA]/35" />
                              </div>
                            )}
                            <div className="absolute inset-0 bg-[#0B0E12]/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              {isSuggestMode ? (
                                <Send className="w-3.5 h-3.5 text-white" />
                              ) : (
                                <Play className="w-3.5 h-3.5 text-white fill-current ml-0.5" />
                              )}
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-medium text-[#F5F7FA] truncate">
                              {res.title}
                            </p>
                            <p className="text-[11px] text-[#F5F7FA]/55 truncate mt-0.5">
                              {res.author}
                              {res.durationText ? (
                                <span className="font-mono-num text-[#F5F7FA]/42">
                                  {' '}
                                  · {res.durationText}
                                </span>
                              ) : null}
                            </p>
                          </div>
                        </button>

                        {isSuggestMode ? (
                          <button
                            type="button"
                            onClick={() => handleSelectTrack(res, false)}
                            className="glass-pill px-3 py-1.5 rounded-full text-[11px] font-medium text-[#F5F7FA] flex items-center gap-1.5 shrink-0 cursor-pointer"
                            title="Suggest for room vote or host approval"
                          >
                            <Send className="w-3 h-3" />
                            <span>Suggest</span>
                          </button>
                        ) : (
                          <>
                            {showSuggestAction && (
                              <button
                                type="button"
                                onClick={() => handleSuggestSingle(res)}
                                className="tactile-icon w-7 h-7 rounded-full text-[#F5F7FA]/55 hover:text-[#F5F7FA] hover:bg-white/[0.08] flex items-center justify-center shrink-0 cursor-pointer"
                                title="Suggest for room vote"
                                aria-label={`Suggest ${res.title}`}
                              >
                                <Send className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSelectTrack(res, true)}
                              className="px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.13] text-[11px] font-medium text-[#F5F7FA]/75 hover:text-[#F5F7FA] shrink-0 cursor-pointer transition-colors"
                              title="Play next"
                            >
                              Next
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectTrack(res, false)}
                              className="tactile-icon w-8 h-8 rounded-full bg-white/[0.09] hover:bg-[#F2F5F8] text-[#F5F7FA] hover:text-[#0C1015] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                              title="Add to queue"
                              aria-label={`Add ${res.title} to queue`}
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                isSearching && (
                  <div className="p-3 flex flex-col gap-2.5" aria-label="Searching tracks">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="flex items-center gap-3 px-1">
                        <div className="w-10 h-10 rounded-lg skeleton-shimmer shrink-0" />
                        <div className="flex-1 flex flex-col gap-1.5">
                          <div className="h-3.5 rounded-full skeleton-shimmer w-3/4" />
                          <div className="h-2.5 rounded-full skeleton-shimmer w-1/2" />
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SearchBar;
