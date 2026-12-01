import React, { useEffect, useState } from 'react';
import {
  Disc3,
  GripVertical,
  History,
  Link2,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { BACKEND_URL } from '../../config';
import type { ActiveIdentity } from '../../context/AuthContext';
import type { RoomUser, SavedPlaylist, Track } from '../../types/room';

type SidebarTab = 'queue' | 'history' | 'people' | 'playlists';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  isHost: boolean;
  canControl: boolean;
  identity: ActiveIdentity | null;
  discordAuthEnabled: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  queue: Track[];
  history: Track[];
  users: RoomUser[];
  onTogglePlay: () => void;
  onPlayTrack: (track: Track) => void;
  onAddToQueue: (track: Track, playNext?: boolean) => void;
  onAddBulkToQueue: (tracks: Track[]) => void;
  onReorderQueue: (newQueue: Track[]) => void;
  onRemoveFromQueue: (index: number) => void;
  onClearQueue: () => void;
  onKickUser: (socketId: string) => void;
  onBanUser: (socketId: string) => void;
  onLoginDiscord: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

function isMediaUrl(value: string): boolean {
  const v = value.trim().toLowerCase();
  return (
    v.startsWith('http://') ||
    v.startsWith('https://') ||
    v.includes('spotify.com/') ||
    v.includes('youtube.com/') ||
    v.includes('youtu.be/') ||
    v.includes('music.apple.com/')
  );
}

function SortableQueueRow({
  item,
  canControl,
  onPlay,
  onRemove,
}: {
  item: Track;
  canControl: boolean;
  onPlay: () => void;
  onRemove: () => void;
}) {
  const sortId = item.id || item.videoId || item.title;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: sortId,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : 'auto',
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 px-4 py-2.5 border-b border-white/[0.05] group transition-colors ${
        isDragging ? 'bg-white/12 rounded-xl shadow-2xl' : 'hover:bg-white/[0.04]'
      }`}
    >
      <button
        type="button"
        onClick={() => canControl && onPlay()}
        disabled={!canControl}
        className="relative w-10 h-10 rounded-lg overflow-hidden bg-white/[0.06] shrink-0 disabled:cursor-default"
        title={canControl ? 'Play now' : undefined}
      >
        {item.thumbnail ? (
          <img src={item.thumbnail} alt={item.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Disc3 className="w-4 h-4 text-white/25" />
          </div>
        )}
        {canControl && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Play className="w-4 h-4 text-white fill-current ml-0.5" />
          </div>
        )}
      </button>

      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-[#f4f1ea] truncate leading-snug">{item.title}</p>
        <div className="flex items-center gap-1.5 text-[11px] text-[#9a9790] truncate mt-0.5">
          <span className="truncate">{item.author}</span>
          {item.durationText && (
            <>
              <span className="text-white/20">·</span>
              <span className="font-mono-num shrink-0 text-white/40">{item.durationText}</span>
            </>
          )}
        </div>
      </div>

      {canControl && (
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onRemove}
            className="p-1.5 rounded-lg text-white/35 hover:text-red-400 hover:bg-red-500/10 transition-colors sm:opacity-0 sm:group-hover:opacity-100"
            title="Remove from queue"
            aria-label="Remove from queue"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <div
            className="p-1.5 text-white/25 hover:text-white/60 cursor-grab active:cursor-grabbing touch-none"
            title="Drag to reorder"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="w-4 h-4" />
          </div>
        </div>
      )}
    </div>
  );
}

const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  searchInputRef,
  isHost,
  canControl,
  identity,
  discordAuthEnabled,
  currentTrack,
  isPlaying,
  queue,
  history,
  users,
  onTogglePlay,
  onPlayTrack,
  onAddToQueue,
  onAddBulkToQueue,
  onReorderQueue,
  onRemoveFromQueue,
  onClearQueue,
  onKickUser,
  onBanUser,
  onLoginDiscord,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<SidebarTab>('queue');
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [playlists, setPlaylists] = useState<SavedPlaylist[]>([]);
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Fetch saved playlists when Discord user opens Library tab
  useEffect(() => {
    if (activeTab !== 'playlists' || !identity?.isDiscord) return;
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
  }, [activeTab, identity?.isDiscord]);

  if (!isOpen) return null;

  const isUrlInput = isMediaUrl(query);

  const handleSearchOrImport = async () => {
    const trimmed = query.trim();
    if (!trimmed || !canControl) return;

    setIsBusy(true);
    setSearchError('');

    try {
      if (isMediaUrl(trimmed)) {
        // Import Spotify / Apple Music / YouTube track or playlist
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        };
        const token = localStorage.getItem('auth_token');
        if (token) headers.Authorization = `Bearer ${token}`;

        const res = await fetch(`${BACKEND_URL}/api/import/resolve`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ url: trimmed }),
        });

        const data = await res.json();
        if (!res.ok) {
          setSearchError(data.error || 'Could not import that link.');
          return;
        }

        const tracks: Track[] = data.tracks || [];
        if (tracks.length === 0) {
          setSearchError('No tracks found at that link.');
          return;
        }

        onAddBulkToQueue(tracks);
        setQuery('');
        setSearchResults([]);
        setActiveTab('queue');
        onToast(
          tracks.length === 1
            ? `Added "${tracks[0].title}"`
            : `Imported ${tracks.length} tracks from ${data.title}`,
          'success'
        );
      } else {
        // Standard YouTube search
        const res = await fetch(`${BACKEND_URL}/api/search?q=${encodeURIComponent(trimmed)}`, {
          headers: { 'ngrok-skip-browser-warning': 'true' },
        });
        const data = await res.json();
        if (!res.ok) {
          setSearchError(data.error || 'Search failed.');
          return;
        }
        setSearchResults(Array.isArray(data) ? data : []);
      }
    } catch {
      setSearchError('Network error — please try again.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = queue.findIndex((t) => (t.id || t.videoId || t.title) === active.id);
    const newIndex = queue.findIndex((t) => (t.id || t.videoId || t.title) === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    onReorderQueue(arrayMove(queue, oldIndex, newIndex));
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

  return (
    <aside className="fixed inset-0 md:static md:inset-auto z-50 md:z-20 w-full md:w-[370px] lg:w-[400px] shrink-0 h-full studio-panel md:border-l border-white/[0.08] flex flex-col">
      {/* Mobile Header with Compact Mini-Player so users never lose playback controls */}
      <div className="md:hidden flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] bg-black/30 shrink-0">
        {currentTrack ? (
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <img
              src={currentTrack.thumbnail}
              alt={currentTrack.title}
              className="w-9 h-9 rounded-lg object-cover shrink-0 bg-white/5"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-[#f4f1ea] truncate">{currentTrack.title}</p>
              <p className="text-[11px] text-[#9a9790] truncate">{currentTrack.author}</p>
            </div>
            {canControl && (
              <button
                type="button"
                onClick={onTogglePlay}
                className="w-8 h-8 rounded-full bg-[#f4f1ea] text-[#0a0a0c] flex items-center justify-center shrink-0"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
              </button>
            )}
          </div>
        ) : (
          <span className="text-xs font-semibold uppercase tracking-widest text-white/70">
            Room Panel
          </span>
        )}
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-full bg-white/[0.06] text-white/70 hover:text-white shrink-0"
          aria-label="Close panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Unified Smart Search & URL Import Input */}
      {canControl && (
        <div className="p-3.5 border-b border-white/[0.07] relative shrink-0">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              {isUrlInput ? (
                <Link2 className="w-4 h-4 text-[#e5a94c] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              ) : (
                <Search className="w-4 h-4 text-white/35 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              )}
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchError('');
                  if (!e.target.value.trim()) setSearchResults([]);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSearchOrImport();
                  if (e.key === 'Escape') {
                    setSearchResults([]);
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                placeholder="Search songs or paste Spotify / YT link…"
                className="w-full bg-white/[0.045] border border-white/10 rounded-xl py-2.5 pl-9 pr-8 text-[13px] text-[#f4f1ea] placeholder:text-white/35 focus:outline-none focus:border-[#e5a94c]/55 focus:bg-white/[0.07] transition-all"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSearchResults([]);
                    setSearchError('');
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/35 hover:text-white/75"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleSearchOrImport}
              disabled={isBusy || !query.trim()}
              className="px-3.5 py-2.5 rounded-xl bg-[#f4f1ea] text-[#0a0a0c] text-xs font-semibold hover:bg-white transition-colors disabled:opacity-35 disabled:cursor-not-allowed shrink-0 flex items-center gap-1.5"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isUrlInput ? (
                'Import'
              ) : (
                'Go'
              )}
            </button>
          </div>

          {searchError && <p className="text-[11px] text-red-400 mt-2 px-1">{searchError}</p>}

          {/* Search Results Dropdown */}
          {searchResults.length > 0 && (
            <div className="absolute left-3.5 right-3.5 top-[calc(100%-4px)] mt-1 bg-[#16161c] border border-white/12 rounded-xl shadow-[0_20px_60px_rgba(0,0,0,0.75)] z-50 max-h-[360px] overflow-y-auto thin-scroll">
              <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-white/40">
                <span>Search Results</span>
                <button
                  type="button"
                  onClick={() => setSearchResults([])}
                  className="hover:text-white/75"
                >
                  Dismiss
                </button>
              </div>
              {searchResults.map((res) => (
                <div
                  key={res.videoId}
                  className="flex items-center gap-3 p-2.5 hover:bg-white/[0.06] transition-colors border-b border-white/[0.04] last:border-0"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onAddToQueue(res);
                      onToast(`Added "${res.title}"`, 'success');
                      setSearchResults([]);
                      setQuery('');
                    }}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                  >
                    <img
                      src={res.thumbnail}
                      alt={res.title}
                      className="w-10 h-10 rounded-lg object-cover bg-white/5 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium text-[#f4f1ea] truncate">{res.title}</p>
                      <p className="text-[11px] text-[#9a9790] truncate">
                        {res.author}
                        {res.durationText ? ` · ${res.durationText}` : ''}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onAddToQueue(res, true);
                      onToast(`Queued next: "${res.title}"`, 'success');
                      setSearchResults([]);
                      setQuery('');
                    }}
                    className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[10px] font-medium text-white/75 hover:text-white shrink-0"
                    title="Play next"
                  >
                    Next
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onAddToQueue(res);
                      onToast(`Added "${res.title}"`, 'success');
                      setSearchResults([]);
                      setQuery('');
                    }}
                    className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-[#f4f1ea] hover:text-[#0a0a0c] text-white/80 transition-colors shrink-0"
                    title="Add to queue"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Navigation Tabs */}
      <nav className="flex items-center px-3 pt-2 border-b border-white/[0.07] shrink-0 gap-1">
        {(
          [
            { id: 'queue', label: `Queue`, count: queue.length, icon: ListMusic },
            { id: 'people', label: `People`, count: users.length, icon: Users },
            { id: 'history', label: `History`, count: history.length, icon: History },
            { id: 'playlists', label: `Library`, count: playlists.length, icon: Disc3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 flex items-center justify-center gap-1.5 pb-2.5 pt-1 text-[11px] font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#e5a94c] text-[#f4f1ea]'
                  : 'border-transparent text-white/45 hover:text-white/75'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              {tab.count > 0 && tab.id !== 'playlists' && (
                <span className="font-mono-num text-[10px] text-white/45">{tab.count}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Scrollable Tab Content */}
      <div className="flex-1 overflow-y-auto thin-scroll">
        {activeTab === 'queue' && (
          <div>
            {!currentTrack && queue.length === 0 ? (
              <div className="py-16 px-6 text-center flex flex-col items-center gap-2.5 text-white/35">
                <ListMusic className="w-9 h-9 text-white/15" strokeWidth={1.5} />
                <p className="text-sm text-white/55 font-medium">Queue is empty</p>
                <p className="text-xs text-white/35 max-w-[230px]">
                  Search above or paste a Spotify, YouTube, or Apple Music URL to load tracks.
                </p>
              </div>
            ) : (
              <>
                {currentTrack && (
                  <div className="px-4 py-3 bg-white/[0.04] border-b border-white/[0.07] flex items-center gap-3">
                    <div className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-white/5">
                      <img
                        src={currentTrack.thumbnail}
                        alt={currentTrack.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] uppercase tracking-wider font-semibold text-[#e5a94c]">
                          Now Playing
                        </span>
                        {isPlaying && (
                          <span className="flex items-end gap-[2px] h-2.5">
                            <span className="w-[2px] h-full bg-[#e5a94c] rounded-full eq-bar" />
                            <span className="w-[2px] h-full bg-[#e5a94c] rounded-full eq-bar eq-bar-2" />
                            <span className="w-[2px] h-full bg-[#e5a94c] rounded-full eq-bar eq-bar-3" />
                          </span>
                        )}
                      </div>
                      <p className="text-[13px] font-medium text-[#f4f1ea] truncate mt-0.5">
                        {currentTrack.title}
                      </p>
                    </div>
                  </div>
                )}

                {queue.length > 0 && (
                  <div className="flex items-center justify-between px-4 py-2 bg-black/25 border-b border-white/[0.05] text-[10px] uppercase tracking-wider text-white/40">
                    <span>Up Next · {queue.length}</span>
                    {canControl && (
                      <button
                        type="button"
                        onClick={onClearQueue}
                        className="text-white/45 hover:text-red-400 transition-colors normal-case font-medium"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                )}

                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={queue.map((item) => item.id || item.videoId || item.title)}
                    strategy={verticalListSortingStrategy}
                  >
                    {queue.map((item, idx) => (
                      <SortableQueueRow
                        key={item.id || `${item.videoId}-${idx}`}
                        item={item}
                        canControl={canControl}
                        onPlay={() => onPlayTrack(item)}
                        onRemove={() => onRemoveFromQueue(idx)}
                      />
                    ))}
                  </SortableContext>
                </DndContext>
              </>
            )}
          </div>
        )}

        {activeTab === 'people' && (
          <div className="p-3.5 flex flex-col gap-2">
            {users.map((u) => {
              const isSelf = identity?.id === u.id;
              return (
                <div
                  key={u.socketId || u.id}
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06]"
                >
                  {u.avatar ? (
                    <img
                      src={u.avatar}
                      alt={u.username}
                      className="w-9 h-9 rounded-full object-cover shrink-0 border border-white/10"
                    />
                  ) : (
                    <div
                      className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold text-white shrink-0 border border-white/10"
                      style={{ backgroundColor: u.avatarColor || '#d98b48' }}
                    >
                      {(u.username || 'L').slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[13px] font-medium text-[#f4f1ea] truncate">{u.username}</p>
                      {isSelf && (
                        <span className="text-[10px] text-white/40">(You)</span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#9a9790]">
                      {u.isHost ? 'Host' : u.isGuest ? 'Guest listener' : 'Listener'}
                    </p>
                  </div>

                  {isHost && !isSelf && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onKickUser(u.socketId);
                          onToast(`Kicked ${u.username}`, 'warning');
                        }}
                        className="text-[11px] px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-white/75"
                      >
                        Kick
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onBanUser(u.socketId);
                          onToast(`Banned ${u.username}`, 'error');
                        }}
                        className="text-[11px] px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/30 text-red-300"
                      >
                        Ban
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'history' && (
          <div>
            {history.length === 0 ? (
              <div className="py-16 px-6 text-center flex flex-col items-center gap-2 text-white/35">
                <History className="w-8 h-8 text-white/15" strokeWidth={1.5} />
                <p className="text-sm text-white/50">No songs played yet</p>
              </div>
            ) : (
              [...history].reverse().map((item, idx) => (
                <div
                  key={`${item.id || item.videoId}-${idx}`}
                  className="flex items-center gap-3 px-4 py-2.5 border-b border-white/[0.05] hover:bg-white/[0.04] group"
                >
                  <button
                    type="button"
                    disabled={!canControl}
                    onClick={() => onPlayTrack(item)}
                    className="relative w-10 h-10 rounded-lg overflow-hidden bg-white/5 shrink-0"
                  >
                    <img src={item.thumbnail} alt={item.title} className="w-full h-full object-cover" />
                    {canControl && (
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                      </div>
                    )}
                  </button>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-[#f4f1ea] truncate">{item.title}</p>
                    <p className="text-[11px] text-[#9a9790] truncate">{item.author}</p>
                  </div>
                  {canControl && (
                    <button
                      type="button"
                      onClick={() => {
                        onAddToQueue(item);
                        onToast(`Re-queued "${item.title}"`, 'success');
                      }}
                      className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/[0.08]"
                      title="Add back to queue"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'playlists' && (
          <div className="p-3.5">
            {!identity?.isDiscord ? (
              <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.07] text-center flex flex-col items-center gap-3 mt-4">
                <Sparkles className="w-7 h-7 text-[#e5a94c]/80" strokeWidth={1.6} />
                <div>
                  <p className="text-sm font-medium text-[#f4f1ea]">Save playlists across sessions</p>
                  <p className="text-xs text-[#9a9790] mt-1 leading-relaxed">
                    Guests can already import any Spotify, YouTube, or Apple Music link directly into the queue. Connect Discord optionally to keep your playlists saved.
                  </p>
                </div>
                {discordAuthEnabled && (
                  <button
                    type="button"
                    onClick={onLoginDiscord}
                    className="mt-1 px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-xs font-medium text-white transition-colors"
                  >
                    Connect Discord
                  </button>
                )}
              </div>
            ) : playlists.length === 0 ? (
              <div className="py-12 px-4 text-center flex flex-col items-center gap-2 text-white/40">
                <Disc3 className="w-8 h-8 text-white/15" />
                <p className="text-sm text-white/60">No saved playlists yet</p>
                <p className="text-xs text-white/35">
                  Paste any Spotify, Apple Music, or YouTube playlist link into the search bar to import & save it automatically.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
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
                      className="rounded-xl border border-white/[0.07] bg-white/[0.03] overflow-hidden"
                    >
                      <div className="flex items-center gap-3 p-3">
                        <button
                          type="button"
                          onClick={() => setExpandedPlaylistId(expanded ? null : pl.id)}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left"
                        >
                          <div className="w-10 h-10 rounded-lg bg-white/[0.06] flex items-center justify-center shrink-0">
                            <Disc3 className="w-5 h-5 text-white/45" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[13px] font-medium text-[#f4f1ea] truncate">{pl.name}</p>
                            <p className="text-[11px] text-[#9a9790]">{tracks.length} tracks</p>
                          </div>
                        </button>
                        {canControl && (
                          <button
                            type="button"
                            onClick={() => {
                              onAddBulkToQueue(tracks);
                              setActiveTab('queue');
                              onToast(`Queued ${tracks.length} tracks from ${pl.name}`, 'success');
                            }}
                            className="p-2 rounded-lg bg-white/[0.07] hover:bg-[#f4f1ea] hover:text-[#0a0a0c] text-white/80 transition-colors"
                            title="Add all to queue"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeletePlaylist(pl.id)}
                          className="p-2 rounded-lg text-white/35 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                          title="Delete playlist"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {expanded && (
                        <div className="border-t border-white/[0.06] bg-black/25 max-h-56 overflow-y-auto thin-scroll p-2 flex flex-col gap-1">
                          {tracks.map((track, idx) => (
                            <div
                              key={`${track.videoId || track.title}-${idx}`}
                              className="flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-white/[0.05]"
                            >
                              <span className="font-mono-num text-[10px] text-white/30 w-4 text-right">
                                {idx + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs text-white/85 truncate">{track.title}</p>
                                <p className="text-[10px] text-white/40 truncate">{track.author}</p>
                              </div>
                              {canControl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onAddToQueue(track);
                                    onToast(`Added "${track.title}"`, 'success');
                                  }}
                                  className="p-1 rounded-md text-white/45 hover:text-white hover:bg-white/10"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              )}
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
    </aside>
  );
};

export default Sidebar;
