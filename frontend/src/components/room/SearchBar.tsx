import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Disc3, Link2, Loader2, Play, Plus, Search, Send, X } from 'lucide-react';
import { BACKEND_URL } from '../../config';
import type { Track } from '../../types/room';

interface SearchBarProps {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  isHost?: boolean;
  canControl: boolean;
  mode?: 'control' | 'suggest';
  placeholder?: string;
  compact?: boolean;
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
  isHost = false,
  canControl,
  mode,
  placeholder,
  compact = false,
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
  const showSuggestAction = !isHost && Boolean(onSuggestTrack);
  const resolvedPlaceholder =
    placeholder ??
    (isSuggestMode
      ? 'Suggest a song or paste a playlist link…'
      : 'Search songs or paste Spotify, YouTube, Apple link…');

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [results, setResults] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [error, setError] = useState('');

  const wrapperRef = useRef<HTMLDivElement>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const trimmedQuery = query.trim();
  const isUrlInput = isMediaUrl(trimmedQuery);
  const isBusy = isImporting || isSearching;

  // Close popover when clicking outside
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsFocused(false);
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
        setError(data.error || 'Search failed — please try again.');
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
      setError('Network hiccup — try searching again.');
    } finally {
      if (!controller.signal.aborted) {
        setIsSearching(false);
      }
    }
  }, []);

  // Real-time debounced autocomplete suggestions (150ms) + instant live track results (420ms)
  useEffect(() => {
    if (!trimmedQuery || isUrlInput || trimmedQuery.length < 2) {
      suggestAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      setSuggestions([]);
      if (!trimmedQuery || isUrlInput) {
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
  }, [trimmedQuery, isUrlInput, runTrackSearch]);

  const handleImportUrl = async (urlToImport: string, forceSuggest = false) => {
    if (!urlToImport) return;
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
      setError('Network error — please try again.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleSubmit = () => {
    if (!trimmedQuery) return;
    if (isUrlInput) {
      handleImportUrl(trimmedQuery, false);
    } else {
      setIsOpen(true);
      runTrackSearch(trimmedQuery, true);
    }
  };

  const handlePickSuggestion = (text: string) => {
    setQuery(text);
    setSuggestions([]);
    setActiveIndex(-1);
    setIsOpen(true);
    runTrackSearch(text, true);
    inputRef?.current?.focus();
  };

  const handleSuggestSingle = (track: Track) => {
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
        }`}
      >
        <span className="shrink-0 flex items-center justify-center transition-colors">
          {isBusy ? (
            <Loader2 className="w-4 h-4 text-white/80 animate-spin" />
          ) : isUrlInput ? (
            <Link2
              className="w-4 h-4"
              style={{ color: 'color-mix(in srgb, var(--ambient-primary) 78%, #ffffff)' }}
            />
          ) : (
            <Search className="w-4 h-4 text-[var(--ink-tertiary)]" />
          )}
        </span>

        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          value={query}
          onFocus={() => {
            setIsFocused(true);
            if (trimmedQuery && (isUrlInput || visibleSuggestions.length > 0 || visibleTracks.length > 0)) {
              setIsOpen(true);
            }
          }}
          onChange={(e) => {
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
          aria-label={isSuggestMode ? 'Suggest songs or paste playlist link' : 'Search songs or paste music link'}
          className="flex-1 min-w-0 bg-transparent text-[13px] text-[#f5f6fa] placeholder:text-white/42 focus:outline-none py-1"
        />

        {query ? (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={clearAll}
              className="tactile-icon w-7 h-7 rounded-full flex items-center justify-center text-white/45 hover:text-white hover:bg-white/10 cursor-pointer"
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
        ) : (
          !compact &&
          !isFocused && (
            <kbd className="hidden lg:inline-flex items-center gap-0.5 px-2 py-0.5 mr-1.5 rounded-full bg-white/[0.06] ring-1 ring-white/10 font-mono-num text-[10px] text-[var(--ink-tertiary)] select-none">
              ⌘K
            </kbd>
          )
        )}
      </div>

      {/* Inline Error Banner */}
      {error && (
        <div className="popover-enter absolute left-0 right-0 top-full mt-2 px-4 py-2.5 rounded-2xl glass-popover text-xs text-rose-200 flex items-center justify-between gap-2 z-[70]">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="text-white/50 hover:text-white cursor-pointer"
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
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ring-1 ring-white/15"
                  style={{
                    background:
                      'color-mix(in srgb, var(--ambient-primary) 26%, rgba(255,255,255,0.06))',
                  }}
                >
                  {isImporting ? (
                    <Loader2 className="w-4 h-4 text-white animate-spin" />
                  ) : (
                    <Link2 className="w-4 h-4 text-white" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-[#f5f6fa]">
                    {isImporting
                      ? `${isSuggestMode ? 'Resolving' : 'Importing'} ${getPlatformLabel(trimmedQuery)} link…`
                      : `${isSuggestMode ? 'Suggest' : 'Import'} from ${getPlatformLabel(trimmedQuery)}`}
                  </p>
                  <p className="text-[11px] text-[var(--ink-secondary)] truncate mt-0.5">
                    {trimmedQuery}
                  </p>
                </div>
              </button>

              {!isSuggestMode && showSuggestAction && (
                <button
                  type="button"
                  onClick={() => handleImportUrl(trimmedQuery, true)}
                  disabled={isImporting}
                  className="glass-pill px-2.5 py-1.5 rounded-full text-[11px] font-medium text-white/85 hover:text-white flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                  title="Suggest for room vote or host approval"
                >
                  <Send className="w-3 h-3" />
                  <span>Suggest</span>
                </button>
              )}

              <span className="glass-pill px-2.5 py-1 rounded-full font-mono-num text-[10px] text-white/80 shrink-0">
                Enter
              </span>
            </div>
          ) : (
            <div className="overflow-y-auto thin-scroll">
              {/* Real-Time Autocomplete Query Suggestions */}
              {visibleSuggestions.length > 0 && (
                <div className="p-1.5 border-b border-white/[0.07]">
                  {visibleSuggestions.map((suggestion, idx) => {
                    const isActive = activeIndex === idx;
                    return (
                      <button
                        key={suggestion}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handlePickSuggestion(suggestion)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                          isActive ? 'bg-white/[0.11] text-white' : 'text-[var(--ink-secondary)] hover:bg-white/[0.07] hover:text-white'
                        }`}
                      >
                        <Search className="w-3.5 h-3.5 text-[var(--ink-tertiary)] shrink-0" />
                        <span className="text-[13px] truncate flex-1">{suggestion}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-white/30 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Live Track Results */}
              {visibleTracks.length > 0 ? (
                <div className="p-1.5">
                  <div className="flex items-center justify-between px-2.5 pt-1 pb-1.5">
                    <span className="text-[10.5px] font-medium text-[var(--ink-tertiary)]">
                      {isSuggestMode ? 'Suggest a track' : 'Tracks'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      className="text-[10.5px] font-medium text-[var(--ink-tertiary)] hover:text-white transition-colors cursor-pointer"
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
                          isActive ? 'bg-white/[0.1]' : 'hover:bg-white/[0.07]'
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
                                <Disc3 className="w-4 h-4 text-white/30" />
                              </div>
                            )}
                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              {isSuggestMode ? (
                                <Send className="w-3.5 h-3.5 text-white" />
                              ) : (
                                <Play className="w-3.5 h-3.5 text-white fill-current ml-0.5" />
                              )}
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-medium text-[#f5f6fa] truncate">
                              {res.title}
                            </p>
                            <p className="text-[11px] text-[var(--ink-secondary)] truncate mt-0.5">
                              {res.author}
                              {res.durationText ? (
                                <span className="font-mono-num text-[var(--ink-tertiary)]">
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
                            className="glass-pill px-3 py-1.5 rounded-full text-[11px] font-medium text-white/90 hover:text-white flex items-center gap-1.5 shrink-0 cursor-pointer"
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
                                className="tactile-icon w-7 h-7 rounded-full text-white/55 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer"
                                title="Suggest for room vote"
                                aria-label={`Suggest ${res.title}`}
                              >
                                <Send className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSelectTrack(res, true)}
                              className="glass-pill px-2.5 py-1 rounded-full text-[11px] font-medium text-white/80 hover:text-white shrink-0 cursor-pointer"
                              title="Play next"
                            >
                              Next
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectTrack(res, false)}
                              className="tactile-icon w-8 h-8 rounded-full bg-white/[0.1] hover:bg-white text-white hover:text-[#090a10] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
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
