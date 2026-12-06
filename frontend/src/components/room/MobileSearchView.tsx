import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Disc3,
  Link2,
  Loader2,
  Lock,
  Music,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { BACKEND_URL } from '../../config';
import { isMediaUrl } from './SearchBar';
import type { ActiveIdentity } from '../../context/AuthContext';
import type { SavedPlaylist, Track } from '../../types/room';

interface MobileSearchViewProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  canControl: boolean;
  identity: ActiveIdentity | null;
  disabled?: boolean;
  onAddToQueue: (track: Track, playNext?: boolean) => void;
  onAddBulkToQueue: (tracks: Track[]) => void;
  onSuggestTrack: (track: Track) => void;
  onSuggestPlaylist: (title: string, tracks: Track[]) => void;
  onAfterPlaylistImport: () => void;
  onAfterSuggest: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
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

const MobileSearchView: React.FC<MobileSearchViewProps> = ({
  inputRef,
  canControl,
  identity,
  disabled = false,
  onAddToQueue,
  onAddBulkToQueue,
  onSuggestTrack,
  onSuggestPlaylist,
  onAfterPlaylistImport,
  onAfterSuggest,
  onToast,
}) => {
  const isSuggestMode = !canControl;

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [results, setResults] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState('');
  const [recentlyAddedIds, setRecentlyAddedIds] = useState<Record<string, boolean>>({});
  const [playlists, setPlaylists] = useState<SavedPlaylist[]>([]);
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);

  const suggestAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const trimmedQuery = query.trim();
  const isUrlInput = isMediaUrl(trimmedQuery);
  const isBusy = !disabled && (isImporting || isSearching);

  // Fetch saved Discord playlists so they're effortlessly accessible inside Search on mobile
  useEffect(() => {
    if (!identity?.isDiscord) return;
    const token = localStorage.getItem('auth_token');
    if (!token) return;

    fetch(`${BACKEND_URL}/api/playlists`, {
      headers: {
        'ngrok-skip-browser-warning': 'true',
        Authorization: `Bearer ${token}`,
      },
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setPlaylists(data);
      })
      .catch(() => {});
  }, [identity?.isDiscord]);

  useEffect(() => {
    return () => {
      suggestAbortRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, []);

  const markRecentlyAdded = useCallback((key: string) => {
    setRecentlyAddedIds((prev) => ({ ...prev, [key]: true }));
    setTimeout(() => {
      setRecentlyAddedIds((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }, 1800);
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
      if (showEmptyError && list.length === 0) {
        setError('No matching songs found. Try a different title or artist.');
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError('Network hiccup. Please try searching again.');
    } finally {
      if (!controller.signal.aborted) {
        setIsSearching(false);
      }
    }
  }, []);

  useEffect(() => {
    if (disabled || !trimmedQuery || isUrlInput || trimmedQuery.length < 2) {
      suggestAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      setSuggestions([]);
      if (disabled || !trimmedQuery || isUrlInput) {
        setResults([]);
        setIsSearching(false);
      }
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
        const filtered = list
          .filter((item) => item.toLowerCase() !== trimmedQuery.toLowerCase())
          .slice(0, 4);
        setSuggestions(filtered);
      } catch {
        // silent
      }
    }, 150);

    const searchTimer = setTimeout(() => {
      runTrackSearch(trimmedQuery, false);
    }, 380);

    return () => {
      clearTimeout(suggestTimer);
      clearTimeout(searchTimer);
    };
  }, [disabled, trimmedQuery, isUrlInput, runTrackSearch]);

  const handleImportUrl = async (urlToImport: string) => {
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
        setError(data.error || 'Could not load that link.');
        return;
      }

      const tracks: Track[] = data.tracks || [];
      if (tracks.length === 0) {
        setError('No songs found at that link.');
        return;
      }

      if (isSuggestMode) {
        if (tracks.length === 1) {
          onSuggestTrack(tracks[0]);
          onToast(`Suggested "${tracks[0].title}" for room vote`, 'success');
        } else {
          const playlistTitle = data.title || `${getPlatformLabel(urlToImport)} Playlist`;
          onSuggestPlaylist(playlistTitle, tracks);
          onToast(`Suggested "${playlistTitle}" (${tracks.length} songs)`, 'success');
        }
        setQuery('');
        setSuggestions([]);
        setResults([]);
        onAfterSuggest();
        return;
      }

      onAddBulkToQueue(tracks);
      setQuery('');
      setSuggestions([]);
      setResults([]);
      if (tracks.length > 1) {
        onAfterPlaylistImport();
      }
      onToast(
        tracks.length === 1
          ? `Added "${tracks[0].title}"`
          : `Added ${tracks.length} songs from ${data.title}`,
        'success'
      );
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || !trimmedQuery) return;
    if (isUrlInput) {
      void handleImportUrl(trimmedQuery);
    } else {
      void runTrackSearch(trimmedQuery, true);
      inputRef.current?.blur();
    }
  };

  const handleSelectTrack = (track: Track, playNext = false) => {
    if (disabled) return;
    const key = track.videoId || track.id || track.title;
    if (isSuggestMode) {
      onSuggestTrack(track);
      markRecentlyAdded(key);
      onToast(`Suggested "${track.title}" for room vote`, 'success');
      return;
    }

    onAddToQueue(track, playNext);
    markRecentlyAdded(key);
    onToast(playNext ? `Playing next: "${track.title}"` : `Added "${track.title}"`, 'success');
  };

  const handleDeletePlaylist = async (playlistId: string) => {
    const token = localStorage.getItem('auth_token');
    if (!token) return;
    const res = await fetch(`${BACKEND_URL}/api/playlists/${playlistId}`, {
      method: 'DELETE',
      headers: {
        'ngrok-skip-browser-warning': 'true',
        Authorization: `Bearer ${token}`,
      },
    });
    if (res.ok) {
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      onToast('Playlist deleted', 'info');
    }
  };

  const clearAll = () => {
    suggestAbortRef.current?.abort();
    searchAbortRef.current?.abort();
    setQuery('');
    setSuggestions([]);
    setResults([]);
    setError('');
    setIsSearching(false);
    inputRef.current?.focus();
  };

  return (
    <section className="md:hidden flex-1 min-h-0 w-full flex flex-col px-4 pt-1 pb-2 overflow-hidden">
      {/* Clear Section Title */}
      <div className="shrink-0 mb-2.5">
        <h1 className="text-[20px] font-semibold tracking-[-0.025em] text-[#F5F7FA] leading-tight">
          {isSuggestMode ? 'Suggest Music' : 'Add Music'}
        </h1>
        <p className="text-[12px] text-[#F5F7FA]/56 mt-0.5">
          {isSuggestMode
            ? 'Search a song or paste a playlist link for room votes.'
            : 'Search any song or paste a Spotify, YouTube, or Apple Music link.'}
        </p>
      </div>

      {/* Sticky Thumb-Friendly Search Bar (15px font prevents iOS Safari auto-zoom) */}
      <form onSubmit={handleSubmit} className="shrink-0 mb-3">
        <div
          className={`glass-input rounded-2xl pl-3.5 pr-1.5 py-1.5 flex items-center gap-2.5 ${
            disabled ? 'opacity-55' : ''
          }`}
        >
          <span className="shrink-0 flex items-center justify-center">
            {disabled ? (
              <Lock className="w-4 h-4 text-amber-300/80" />
            ) : isBusy ? (
              <Loader2 className="w-4 h-4 text-[#F5F7FA] animate-spin" />
            ) : isUrlInput ? (
              <Link2 className="w-4 h-4 text-[#F5F7FA]" />
            ) : (
              <Search className="w-4 h-4 text-[#F5F7FA]/55" />
            )}
          </span>

          <input
            ref={inputRef}
            type="text"
            disabled={disabled}
            value={disabled ? '' : query}
            onChange={(e) => {
              setQuery(e.target.value);
              setError('');
            }}
            placeholder={
              disabled
                ? 'Paused during Guess the Song'
                : isSuggestMode
                ? 'Song name or link…'
                : 'Song name, artist, or link…'
            }
            aria-label={isSuggestMode ? 'Suggest songs or paste link' : 'Search songs or paste link'}
            className="flex-1 min-w-0 bg-transparent text-[15px] text-[#F5F7FA] placeholder:text-[#F5F7FA]/45 focus:outline-none py-1.5"
          />

          {!disabled && query && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={clearAll}
                className="tactile-icon w-8 h-8 rounded-full flex items-center justify-center text-[#F5F7FA]/55 active:bg-white/[0.1]"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
              <button
                type="submit"
                disabled={isImporting}
                className="glass-cta h-8 px-3.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-45"
              >
                {isImporting
                  ? 'Loading…'
                  : isUrlInput
                  ? isSuggestMode
                    ? 'Suggest'
                    : 'Import'
                  : 'Go'}
              </button>
            </div>
          )}
        </div>
      </form>

      {/* Scrollable Inline Results & Helper Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain thin-scroll flex flex-col gap-3 pb-2">
        {disabled && (
          <div className="px-3.5 py-3 rounded-2xl bg-amber-400/10 border border-amber-300/22 text-xs text-amber-200/90 flex items-center gap-2.5">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Adding or suggesting songs is paused while Guess the Song is running.</span>
          </div>
        )}

        {error && (
          <div className="px-3.5 py-2.5 rounded-2xl bg-rose-500/12 border border-rose-400/25 text-xs font-medium text-rose-200 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError('')}
              className="p-1 text-rose-200/70"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Direct Link Import Card */}
        {!disabled && isUrlInput && (
          <button
            type="button"
            disabled={isImporting}
            onClick={() => void handleImportUrl(trimmedQuery)}
            className="lobby-satin-card rounded-2xl p-4 flex items-center gap-3.5 text-left cursor-pointer active:scale-[0.99] transition-transform disabled:opacity-60"
          >
            <div className="w-11 h-11 rounded-xl bg-white/[0.1] border border-white/[0.14] flex items-center justify-center shrink-0">
              {isImporting ? (
                <Loader2 className="w-5 h-5 text-[#F5F7FA] animate-spin" />
              ) : (
                <Link2 className="w-5 h-5 text-[#F5F7FA]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold text-[#F5F7FA]">
                {isImporting
                  ? `Loading ${getPlatformLabel(trimmedQuery)} link…`
                  : `${isSuggestMode ? 'Suggest' : 'Import'} from ${getPlatformLabel(trimmedQuery)}`}
              </p>
              <p className="text-[11.5px] text-[#F5F7FA]/55 truncate mt-0.5">{trimmedQuery}</p>
            </div>
            <span className="glass-cta px-3 py-1.5 rounded-full text-xs font-semibold shrink-0">
              {isSuggestMode ? 'Suggest' : 'Import'}
            </span>
          </button>
        )}

        {/* Quick Autocomplete Suggestions */}
        {!disabled && !isUrlInput && suggestions.length > 0 && (
          <div className="flex flex-col gap-1">
            {suggestions.map((text) => (
              <button
                key={text}
                type="button"
                onClick={() => {
                  setQuery(text);
                  setSuggestions([]);
                  void runTrackSearch(text, true);
                  inputRef.current?.blur();
                }}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/[0.035] active:bg-white/[0.09] text-left cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-[#F5F7FA]/45 shrink-0" />
                <span className="text-[13.5px] text-[#F5F7FA]/85 truncate flex-1">{text}</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#F5F7FA]/40 shrink-0" />
              </button>
            ))}
          </div>
        )}

        {/* Search Loading Skeleton */}
        {!disabled && !isUrlInput && isSearching && results.length === 0 && (
          <div className="flex flex-col gap-2.5 pt-1" aria-label="Searching songs">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3 p-2">
                <div className="w-12 h-12 rounded-xl skeleton-shimmer shrink-0" />
                <div className="flex-1 flex flex-col gap-2">
                  <div className="h-3.5 rounded-full skeleton-shimmer w-3/4" />
                  <div className="h-2.5 rounded-full skeleton-shimmer w-1/2" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Live Track Results */}
        {!disabled && !isUrlInput && results.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <p className="text-[11px] font-medium text-[#F5F7FA]/50 px-1">
              Tap a song to {isSuggestMode ? 'suggest it' : 'add to queue'}
            </p>
            {results.map((track) => {
              const key = track.videoId || track.id || track.title;
              const wasAdded = Boolean(recentlyAddedIds[key]);

              return (
                <div
                  key={track.videoId}
                  className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.045] border border-white/[0.07]"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectTrack(track, false)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer active:opacity-80"
                  >
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-white/[0.06] ring-1 ring-white/[0.08] shrink-0">
                      {track.thumbnail ? (
                        <img
                          src={track.thumbnail}
                          alt={track.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Disc3 className="w-5 h-5 text-[#F5F7FA]/40" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-medium text-[#F5F7FA] truncate leading-snug">
                        {track.title}
                      </p>
                      <p className="text-[11.5px] text-[#F5F7FA]/58 truncate mt-0.5">
                        {track.author}
                        {track.durationText ? (
                          <span className="font-mono-num text-[#F5F7FA]/42">
                            {' '}
                            · {track.durationText}
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </button>

                  {isSuggestMode ? (
                    <button
                      type="button"
                      onClick={() => handleSelectTrack(track, false)}
                      className={`h-9 px-3 rounded-full text-[11.5px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                        wasAdded
                          ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/30'
                          : 'glass-pill text-[#F5F7FA]'
                      }`}
                    >
                      {wasAdded ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Sent</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3 h-3" />
                          <span>Suggest</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSelectTrack(track, true)}
                        className="h-9 px-2.5 rounded-full bg-white/[0.08] active:bg-white/[0.15] text-[11.5px] font-medium text-[#F5F7FA]/85 cursor-pointer"
                      >
                        Next
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectTrack(track, false)}
                        className={`h-9 px-3 rounded-full text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                          wasAdded
                            ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/30'
                            : 'bg-[#F2F5F8] text-[#0C1015]'
                        }`}
                        aria-label={`Add ${track.title} to queue`}
                      >
                        {wasAdded ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Added</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Empty State: Crystal-clear tips + Saved Playlists */}
        {!trimmedQuery && !disabled && (
          <div className="flex flex-col gap-3">
            <div className="rounded-2xl bg-white/[0.045] border border-white/[0.08] p-4 flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/[0.07] border border-white/[0.1] flex items-center justify-center shrink-0 text-[#F5F7FA]/75">
                  <Music className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-[13px] font-semibold text-[#F5F7FA]">Search any song</p>
                  <p className="text-[11.5px] text-[#F5F7FA]/55 mt-0.5 leading-relaxed">
                    Type a song name or artist above, then tap any result to play it in sync with everyone.
                  </p>
                </div>
              </div>

              <div className="h-px bg-white/[0.07]" />

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/[0.07] border border-white/[0.1] flex items-center justify-center shrink-0 text-[#F5F7FA]/75">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-[13px] font-semibold text-[#F5F7FA]">Paste any playlist link</p>
                  <p className="text-[11.5px] text-[#F5F7FA]/55 mt-0.5 leading-relaxed">
                    Copy a track or playlist link from Spotify, YouTube, or Apple Music and paste it in the box above.
                  </p>
                </div>
              </div>
            </div>

            {/* Saved Playlists (Discord users) */}
            {playlists.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-[#F5F7FA]">Your Saved Playlists</span>
                  <span className="font-mono-num text-[11px] text-[#F5F7FA]/50">
                    {playlists.length}
                  </span>
                </div>

                {playlists.map((pl) => {
                  let tracks: Track[] = [];
                  try {
                    tracks = JSON.parse(pl.tracks);
                  } catch {
                    tracks = [];
                  }
                  const expanded = expandedPlaylistId === pl.id;

                  return (
                    <div
                      key={pl.id}
                      className="rounded-2xl bg-white/[0.045] border border-white/[0.08] overflow-hidden"
                    >
                      <div className="flex items-center gap-3 p-3">
                        <button
                          type="button"
                          onClick={() => setExpandedPlaylistId(expanded ? null : pl.id)}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0">
                            <Disc3 className="w-5 h-5 text-[#F5F7FA]/60" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-medium text-[#F5F7FA] truncate">
                              {pl.name}
                            </p>
                            <p className="text-[11px] text-[#F5F7FA]/55 flex items-center gap-1">
                              <span>{tracks.length} songs</span>
                              <ChevronDown
                                className={`w-3 h-3 transition-transform ${
                                  expanded ? 'rotate-180' : ''
                                }`}
                              />
                            </p>
                          </div>
                        </button>

                        {canControl ? (
                          <button
                            type="button"
                            onClick={() => {
                              onAddBulkToQueue(tracks);
                              onAfterPlaylistImport();
                              onToast(`Queued ${tracks.length} tracks from ${pl.name}`, 'success');
                            }}
                            className="glass-pill h-8 px-3 rounded-full text-[11px] font-semibold text-[#F5F7FA] flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add All</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onSuggestPlaylist(pl.name, tracks);
                              onAfterSuggest();
                              onToast(`Suggested "${pl.name}" (${tracks.length} tracks)`, 'success');
                            }}
                            className="glass-pill h-8 px-3 rounded-full text-[11px] font-semibold text-[#F5F7FA] flex items-center gap-1 cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            <span>Suggest</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleDeletePlaylist(pl.id)}
                          className="tactile-icon w-8 h-8 rounded-full flex items-center justify-center text-[#F5F7FA]/45 active:text-rose-300"
                          aria-label={`Delete ${pl.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {expanded && (
                        <div className="border-t border-white/[0.08] bg-white/[0.025] max-h-56 overflow-y-auto thin-scroll p-2 flex flex-col gap-1">
                          {tracks.map((track, idx) => (
                            <div
                              key={`${track.videoId || track.title}-${idx}`}
                              className="flex items-center gap-2.5 p-2 rounded-xl active:bg-white/[0.06]"
                            >
                              <span className="font-mono-num text-[10.5px] text-[#F5F7FA]/42 w-4 text-right">
                                {idx + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-[#F5F7FA] truncate">
                                  {track.title}
                                </p>
                                <p className="text-[10.5px] text-[#F5F7FA]/54 truncate">
                                  {track.author}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleSelectTrack(track, false)}
                                className="glass-pill h-7 px-2.5 rounded-full text-[11px] font-medium text-[#F5F7FA] cursor-pointer"
                              >
                                {canControl ? 'Add' : 'Suggest'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

export default MobileSearchView;
