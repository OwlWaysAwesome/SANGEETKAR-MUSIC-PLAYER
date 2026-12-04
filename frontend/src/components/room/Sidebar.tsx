import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  Disc3,
  Gamepad2,
  GripVertical,
  History,
  Link2,
  ListMusic,
  Lock,
  MessageCircle,
  Mic2,
  Pause,
  Play,
  Plus,
  Reply,
  Send,
  Shield,
  Smile,
  SmilePlus,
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
import type { StartGtsOptions } from '../../hooks/useGameSync';
import LyricsPanel from '../LyricsPanel';
import EmojiPicker from '../EmojiPicker';
import GamesDrawerPanel from '../games/GamesDrawerPanel';
import SearchBar from './SearchBar';
import type { ActiveIdentity } from '../../context/AuthContext';
import type {
  ChatMessage,
  ClientGameState,
  GameLeaderboardEntry,
  RoomUser,
  SavedPlaylist,
  Track,
  TrackSuggestion,
} from '../../types/room';

export type SidebarTab = 'queue' | 'chat' | 'lyrics' | 'people' | 'library' | 'games';
export type QueueSubView = 'upnext' | 'requests' | 'history';

const CHAT_QUICK_REACTIONS = ['🔥', '❤️', '😂', '😮', '😢', '🙌'];

interface SidebarProps {
  isOpen: boolean;
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  queueView: QueueSubView;
  onQueueViewChange: (view: QueueSubView) => void;
  onClose: () => void;
  mobileSearchInputRef: React.RefObject<HTMLInputElement | null>;
  chatInputRef: React.RefObject<HTMLInputElement | null>;
  isHost: boolean;
  allowGuestControl: boolean;
  canControl: boolean;
  identity: ActiveIdentity | null;
  currentTrack: Track | null;
  isPlaying: boolean;
  progress: number;
  duration: number;
  showStageLyrics: boolean;
  queue: Track[];
  history: Track[];
  suggestions: TrackSuggestion[];
  messages: ChatMessage[];
  unreadChatCount: number;
  voteThreshold: number;
  users: RoomUser[];
  gameState: ClientGameState | null;
  gameLeaderboard: GameLeaderboardEntry[];
  leaderboardLeaderId: string | null;
  isGtsMasked: boolean;
  isPeekingDeck: boolean;
  onReturnToGame: () => void;
  onStartGloble: () => void;
  onStartGuessTheSong: (opts: StartGtsOptions) => void;
  onEndGame: () => void;
  onTogglePlay: () => void;
  onPlayTrack: (track: Track) => void;
  onAddToQueue: (track: Track, playNext?: boolean) => void;
  onAddBulkToQueue: (tracks: Track[]) => void;
  onSuggestTrack: (track: Track) => void;
  onSuggestPlaylist: (title: string, tracks: Track[]) => void;
  onVoteSuggestion: (suggestionId: string) => void;
  onApproveSuggestion: (suggestionId: string, playNext?: boolean) => void;
  onRejectSuggestion: (suggestionId: string) => void;
  onSendChatMessage: (text: string, replyToId?: string) => void;
  onReactChatMessage: (messageId: string, emoji: string) => void;
  onReorderQueue: (newQueue: Track[]) => void;
  onRemoveFromQueue: (index: number) => void;
  onClearQueue: () => void;
  onKickUser: (socketId: string) => void;
  onBanUser: (socketId: string) => void;
  onTransferHost: (socketId: string) => void;
  onCopyInvite: () => void;
  onSeek: (sec: number) => void;
  onToggleStageLyrics: () => void;
  onFocusSearch: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const TABS: { id: SidebarTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'queue', label: 'Queue', icon: ListMusic },
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'lyrics', label: 'Lyrics', icon: Mic2 },
  { id: 'people', label: 'People', icon: Users },
  { id: 'library', label: 'Saved', icon: Disc3 },
  { id: 'games', label: 'Games', icon: Gamepad2 },
];

function formatChatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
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
      className={`group flex items-center gap-3 px-2.5 py-2 rounded-2xl transition-colors ${
        isDragging
          ? 'glass-popover shadow-lg scale-[1.01]'
          : 'hover:bg-white/[0.055]'
      }`}
    >
      <button
        type="button"
        onClick={() => canControl && onPlay()}
        disabled={!canControl}
        className="relative w-10 h-10 rounded-xl overflow-hidden bg-white/[0.05] ring-1 ring-white/[0.08] shrink-0 cursor-pointer disabled:cursor-default"
        title={canControl ? 'Play now' : undefined}
      >
        {item.thumbnail ? (
          <img src={item.thumbnail} alt={item.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Disc3 className="w-4 h-4 text-[#F5F7FA]/45" />
          </div>
        )}
        {canControl && (
          <div className="absolute inset-0 bg-[#0B0E12]/55 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Play className="w-4 h-4 text-[#F5F7FA] fill-current ml-0.5" />
          </div>
        )}
      </button>

      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-[#F5F7FA] truncate leading-snug">{item.title}</p>
        <p className="text-[11px] text-[#F5F7FA]/54 truncate mt-0.5">{item.author}</p>
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        {item.durationText && (
          <span className="font-mono-num text-[11px] text-[#F5F7FA]/45 mr-1 group-hover:hidden sm:inline">
            {item.durationText}
          </span>
        )}
        {canControl && (
          <>
            <button
              type="button"
              onClick={onRemove}
              className="tactile-icon p-1.5 rounded-lg text-[#F5F7FA]/45 hover:text-rose-300 hover:bg-rose-400/15 sm:opacity-0 sm:group-hover:opacity-100 transition-all cursor-pointer"
              title="Remove from queue"
              aria-label={`Remove ${item.title}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <div
              className="p-1.5 text-[#F5F7FA]/35 hover:text-[#F5F7FA] cursor-grab active:cursor-grabbing touch-none"
              title="Drag to reorder"
              {...attributes}
              {...listeners}
            >
              <GripVertical className="w-4 h-4" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  activeTab,
  onTabChange,
  queueView,
  onQueueViewChange,
  onClose,
  mobileSearchInputRef,
  chatInputRef,
  isHost,
  allowGuestControl,
  canControl,
  identity,
  currentTrack,
  isPlaying,
  progress,
  duration,
  showStageLyrics,
  queue,
  history,
  suggestions,
  messages,
  unreadChatCount,
  voteThreshold,
  users,
  gameState,
  gameLeaderboard,
  leaderboardLeaderId,
  isGtsMasked,
  isPeekingDeck,
  onReturnToGame,
  onStartGloble,
  onStartGuessTheSong,
  onEndGame,
  onTogglePlay,
  onPlayTrack,
  onAddToQueue,
  onAddBulkToQueue,
  onSuggestTrack,
  onSuggestPlaylist,
  onVoteSuggestion,
  onApproveSuggestion,
  onRejectSuggestion,
  onSendChatMessage,
  onReactChatMessage,
  onReorderQueue,
  onRemoveFromQueue,
  onClearQueue,
  onKickUser,
  onBanUser,
  onTransferHost,
  onCopyInvite,
  onSeek,
  onToggleStageLyrics,
  onFocusSearch,
  onToast,
}) => {
  const [playlists, setPlaylists] = useState<SavedPlaylist[]>([]);
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const [expandedSuggestionId, setExpandedSuggestionId] = useState<string | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [reactingToMsgId, setReactingToMsgId] = useState<string | null>(null);
  const [emojiPickerMode, setEmojiPickerMode] = useState<
    null | { type: 'compose' } | { type: 'react'; messageId: string; username: string }
  >(null);

  const panelScrollRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Requests sub-tab only applies in Host-Only mode; return to Up Next when Open Jam is active
  useEffect(() => {
    if (allowGuestControl && queueView === 'requests') {
      onQueueViewChange('upnext');
    }
  }, [allowGuestControl, queueView, onQueueViewChange]);

  useEffect(() => {
    if (activeTab !== 'library' || !identity?.isDiscord) return;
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

  // Keep chat pinned to newest messages when chat tab is active
  useEffect(() => {
    if (!isOpen || activeTab !== 'chat') return;
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [isOpen, activeTab, messages.length]);

  if (!isOpen) return null;

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = chatDraft.trim();
    if (!cleaned) return;
    onSendChatMessage(cleaned, replyingTo?.id);
    setChatDraft('');
    setReplyingTo(null);
    setEmojiPickerMode(null);
  };

  const handleInsertEmoji = (emoji: string) => {
    setChatDraft((prev) => `${prev}${emoji}`.slice(0, 400));
    chatInputRef.current?.focus();
  };

  const activeTabIndex = TABS.findIndex((t) => t.id === activeTab);
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (progress / duration) * 100)) : 0;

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
    <>
      {/* Mobile Backdrop Scrim */}
      <div
        className="fixed inset-0 z-[60] bg-[#06090D]/60 backdrop-blur-[10px] md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="sheet-enter md:animate-none fixed inset-x-0 bottom-0 top-[6dvh] md:static md:inset-auto z-[70] md:z-20 w-full md:w-[376px] xl:w-[396px] shrink-0 md:h-full sidebar-drawer-surface rounded-t-[28px] md:rounded-[26px] pb-[env(safe-area-inset-bottom)] md:pb-0 flex flex-col overflow-hidden">
        {/* Mobile Sheet Drag Indicator + Mini Player */}
        <div className="md:hidden shrink-0">
          <div className="flex justify-center pt-2.5 pb-1">
            <div className="w-10 h-1 rounded-full bg-white/20" />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/[0.08]">
            {isGtsMasked ? (
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-xl bg-white/[0.06] ring-1 ring-white/[0.1] flex items-center justify-center shrink-0">
                  <Disc3 className="w-4 h-4 text-[#F5F7FA]/70" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#F5F7FA] truncate">
                    Mystery Track Playing
                  </p>
                  <p className="text-[11px] text-[#F5F7FA]/54 truncate">
                    Guess the Song in progress
                  </p>
                </div>
              </div>
            ) : currentTrack ? (
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <img
                  src={currentTrack.thumbnail}
                  alt={currentTrack.title}
                  className="w-9 h-9 rounded-xl object-cover shrink-0 ring-1 ring-white/[0.1]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#F5F7FA] truncate">{currentTrack.title}</p>
                  <p className="text-[11px] text-[#F5F7FA]/54 truncate">{currentTrack.author}</p>
                </div>
                {canControl && (
                  <button
                    type="button"
                    onClick={onTogglePlay}
                    className="glass-play-ring w-8 h-8 rounded-full text-[#0C1015] flex items-center justify-center shrink-0"
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? (
                      <Pause className="w-3.5 h-3.5 fill-current" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    )}
                  </button>
                )}
              </div>
            ) : (
              <span className="text-xs font-semibold text-[#F5F7FA]">Room</span>
            )}

            <button
              type="button"
              onClick={onClose}
              className="glass-pill w-8 h-8 rounded-full flex items-center justify-center text-[#F5F7FA]/65 hover:text-[#F5F7FA] shrink-0"
              aria-label="Close panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mobile Embedded Search / Suggest Bar */}
          <div className="px-4 pt-3 pb-1">
            <SearchBar
              inputRef={mobileSearchInputRef}
              isHost={isHost}
              canControl={canControl}
              mode={canControl ? 'control' : 'suggest'}
              compact
              disabled={isGtsMasked}
              placeholder={
                canControl
                  ? 'Search songs or paste link…'
                  : 'Suggest a song or playlist link…'
              }
              onAddToQueue={onAddToQueue}
              onAddBulkToQueue={onAddBulkToQueue}
              onSuggestTrack={onSuggestTrack}
              onSuggestPlaylist={onSuggestPlaylist}
              onAfterImport={() => {
                onTabChange('queue');
                onQueueViewChange('upnext');
              }}
              onAfterSuggest={() => {
                onTabChange('queue');
                onQueueViewChange('requests');
              }}
              onToast={onToast}
            />
          </div>
        </div>

        {/* Floating Frosted 6-Tab Segmented Bar (Icon above label for crisp fit across laptop and mobile widths) */}
        <div className="px-3 pt-3 pb-2.5 shrink-0">
          <div className="relative grid grid-cols-6 p-1 rounded-[14px] bg-white/[0.045] border border-white/[0.08]">
            <div
              className="absolute top-1 bottom-1 left-1 rounded-[10px] bg-white/[0.12] border border-white/[0.16] shadow-[0_6px_18px_rgba(4,7,11,0.28),inset_0_1px_0_rgba(255,255,255,0.14)] transition-transform duration-300"
              style={{
                width: 'calc((100% - 8px) / 6)',
                transform: `translateX(calc(${Math.max(0, activeTabIndex)} * 100%))`,
                transitionTimingFunction: 'var(--ease-sanctuary)',
              }}
              aria-hidden="true"
            />
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              const showDot =
                (tab.id === 'queue' && !allowGuestControl && suggestions.length > 0) ||
                (tab.id === 'chat' && unreadChatCount > 0 && !active);
              const showLiveGameDot = tab.id === 'games' && Boolean(gameState);
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`relative z-10 flex flex-col items-center justify-center gap-0.5 py-1.5 px-0.5 rounded-[10px] text-[10px] leading-none font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active ? 'text-[#F5F7FA] font-semibold' : 'text-[#F5F7FA]/54 hover:text-[#F5F7FA]/85'
                  }`}
                >
                  <span className="relative">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    {showDot && (
                      <span className="absolute -top-0.5 -right-1.5 w-1.5 h-1.5 rounded-full bg-[#F5F7FA]/90" />
                    )}
                    {showLiveGameDot && (
                      <span className="absolute -top-0.5 -right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    )}
                  </span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ======================== LIVE ROOM CHAT TAB ======================== */}
        {activeTab === 'chat' ? (
          <div className="flex-1 min-h-0 flex flex-col">
            <div
              ref={chatScrollRef}
              onClick={() => {
                if (reactingToMsgId) setReactingToMsgId(null);
                if (emojiPickerMode) setEmojiPickerMode(null);
              }}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain thin-scroll px-3.5 py-2"
            >
              {messages.length === 0 ? (
                <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-4 gap-2">
                  <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center text-[#F5F7FA]/55">
                    <MessageCircle className="w-5 h-5" strokeWidth={1.6} />
                  </div>
                  <p className="text-sm font-semibold text-[#F5F7FA]">
                    Room chat is quiet
                  </p>
                  <p className="text-xs text-[#F5F7FA]/54 max-w-[230px] leading-relaxed">
                    Start typing to send a message. Reply, react, or share emojis live.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5 pb-2">
                  {messages.map((msg, idx) => {
                    if (msg.kind === 'system') {
                      return (
                        <div
                          key={msg.id}
                          className="my-1.5 px-3 py-1 flex items-center justify-center"
                        >
                          <span className="text-[11px] text-[#F5F7FA]/58 text-center bg-white/[0.05] border border-white/[0.08] px-2.5 py-0.5 rounded-full">
                            {msg.text}
                          </span>
                        </div>
                      );
                    }

                    const isSelf = Boolean(identity && msg.userId === identity.id);
                    const prev = idx > 0 ? messages[idx - 1] : null;
                    const grouped =
                      Boolean(prev) &&
                      prev!.kind !== 'system' &&
                      prev!.userId === msg.userId &&
                      msg.timestamp - prev!.timestamp < 3 * 60 * 1000;

                    const reactionEntries = Object.entries(msg.reactions || {}).filter(
                      ([, usersList]) => Array.isArray(usersList) && usersList.length > 0
                    );
                    const isPickingReaction = reactingToMsgId === msg.id;

                    return (
                      <div
                        key={msg.id}
                        className={`group/msg flex flex-col ${isSelf ? 'items-end' : 'items-start'} ${
                          grouped ? 'mt-0' : 'mt-2'
                        }`}
                      >
                        {!grouped && (
                          <div
                            className={`flex items-end gap-1.5 mb-1 px-1 ${
                              isSelf ? 'flex-row-reverse' : 'flex-row'
                            }`}
                          >
                            {!isSelf &&
                              (msg.avatar ? (
                                <img
                                  src={msg.avatar}
                                  alt={msg.username}
                                  className="w-4 h-4 rounded-full object-cover ring-1 ring-white/15 shrink-0 mb-0.5"
                                />
                              ) : (
                                <span
                                  className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-semibold text-white shrink-0 mb-0.5"
                                  style={{ backgroundColor: msg.avatarColor || '#5D7B93' }}
                                >
                                  {(msg.username || 'L').slice(0, 1).toUpperCase()}
                                </span>
                              ))}
                            <div
                              className={`flex flex-col ${
                                isSelf ? 'items-end' : 'items-start'
                              }`}
                            >
                              {leaderboardLeaderId === msg.userId && (
                                <Crown
                                  className="w-3 h-3 text-amber-300 fill-amber-300/25 -mb-0.5"
                                  aria-label="Room leaderboard leader"
                                />
                              )}
                              <span className="text-[11px] font-medium text-[#F5F7FA]/88 flex items-center gap-1">
                                <span>{isSelf ? 'You' : msg.username}</span>
                                {msg.isHost && (
                                  <Shield
                                    className="w-2.5 h-2.5 text-[#8FA3B8]"
                                    aria-label="Room host"
                                  />
                                )}
                              </span>
                            </div>
                            <span className="font-mono-num text-[9.5px] text-[#F5F7FA]/40 pb-0.5">
                              {formatChatTime(msg.timestamp)}
                            </span>
                          </div>
                        )}

                        <div
                          className={`relative flex items-center gap-1 max-w-[92%] ${
                            isSelf ? 'flex-row-reverse' : 'flex-row'
                          }`}
                        >
                          <div
                            className={`px-3 py-2 text-[13px] leading-relaxed break-words min-w-0 ${
                              isSelf
                                ? 'rounded-2xl rounded-tr-md bg-white/[0.14] border border-white/[0.16] text-[#F5F7FA]'
                                : 'rounded-2xl rounded-tl-md bg-white/[0.055] border border-white/[0.085] text-[#F5F7FA]/92'
                            }`}
                          >
                            {/* Quoted Reply Preview inside Bubble */}
                            {msg.replyTo && (
                              <div
                                className={`mb-1.5 px-2 py-1 rounded-xl text-[11px] leading-snug ${
                                  isSelf
                                    ? 'bg-white/[0.09] text-[#F5F7FA]/85'
                                    : 'bg-white/[0.06] text-[#F5F7FA]/68'
                                }`}
                              >
                                <p className="font-semibold truncate">{msg.replyTo.username}</p>
                                <p className="opacity-80 truncate">{msg.replyTo.text}</p>
                              </div>
                            )}
                            <span>{msg.text}</span>
                          </div>

                          {/* Hover / Tap Quick Actions: Reply & React */}
                          <div
                            className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                              isPickingReaction
                                ? 'opacity-100'
                                : 'opacity-60 sm:opacity-0 sm:group-hover/msg:opacity-100'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReplyingTo(msg);
                                setReactingToMsgId(null);
                                chatInputRef.current?.focus();
                              }}
                              className="tactile-icon w-6 h-6 rounded-full flex items-center justify-center text-[#F5F7FA]/52 hover:text-[#F5F7FA] hover:bg-white/[0.09] cursor-pointer"
                              title="Reply"
                              aria-label={`Reply to ${msg.username}`}
                            >
                              <Reply className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReactingToMsgId((cur) => (cur === msg.id ? null : msg.id));
                              }}
                              className="tactile-icon w-6 h-6 rounded-full flex items-center justify-center text-[#F5F7FA]/52 hover:text-[#F5F7FA] hover:bg-white/[0.09] cursor-pointer"
                              title="React"
                              aria-label="Add emoji reaction"
                            >
                              <SmilePlus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Floating Per-Message Quick Reaction Bar */}
                          {isPickingReaction && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={`popover-enter absolute bottom-full mb-1.5 z-30 flex items-center gap-0.5 px-1.5 py-1 rounded-full glass-popover ${
                                isSelf ? 'right-0' : 'left-0'
                              }`}
                            >
                              {CHAT_QUICK_REACTIONS.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => {
                                    onReactChatMessage(msg.id, emoji);
                                    setReactingToMsgId(null);
                                  }}
                                  className="w-7 h-7 rounded-full flex items-center justify-center text-sm hover:bg-white/[0.1] transition-transform hover:scale-120 cursor-pointer"
                                >
                                  {emoji}
                                </button>
                              ))}
                              <div className="w-px h-4 bg-white/[0.1] mx-0.5" aria-hidden="true" />
                              <button
                                type="button"
                                onClick={() => {
                                  setReactingToMsgId(null);
                                  setEmojiPickerMode({
                                    type: 'react',
                                    messageId: msg.id,
                                    username: msg.username,
                                  });
                                }}
                                className="w-7 h-7 rounded-full flex items-center justify-center text-[#F5F7FA]/62 hover:text-[#F5F7FA] hover:bg-white/[0.1] transition-colors cursor-pointer"
                                title="All emojis"
                                aria-label="Choose any emoji reaction"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Active Message Reactions Chips */}
                        {reactionEntries.length > 0 && (
                          <div
                            className={`flex flex-wrap items-center gap-1 mt-1 px-1 ${
                              isSelf ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            {reactionEntries.map(([emoji, userIds]) => {
                              const reactedByMe = Boolean(identity && userIds.includes(identity.id));
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => onReactChatMessage(msg.id, emoji)}
                                  className={`px-1.5 py-0.5 rounded-full text-[11px] flex items-center gap-1 font-mono-num transition-colors cursor-pointer ${
                                    reactedByMe
                                      ? 'bg-[#F2F5F8] text-[#0C1015]'
                                      : 'bg-white/[0.06] border border-white/[0.1] text-[#F5F7FA]/88 hover:bg-white/[0.12]'
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  <span className="text-[10px]">{userIds.length}</span>
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReactingToMsgId(null);
                                setEmojiPickerMode({
                                  type: 'react',
                                  messageId: msg.id,
                                  username: msg.username,
                                });
                              }}
                              className="w-5 h-5 rounded-full bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.09] flex items-center justify-center text-[#F5F7FA]/58 hover:text-[#F5F7FA] transition-colors cursor-pointer"
                              title="Add another emoji reaction"
                              aria-label="Add another emoji reaction"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>
              )}
            </div>

            {/* Chat Composer Dock */}
            <div className="relative px-3.5 py-2.5 border-t border-white/[0.08] shrink-0 flex flex-col gap-2">
              {emojiPickerMode && (
                <div className="popover-enter absolute bottom-full left-3 right-3 mb-2 z-40">
                  <EmojiPicker
                    autoFocusSearch
                    maxHeightClass="h-[220px]"
                    title={
                      emojiPickerMode.type === 'react'
                        ? `React to ${emojiPickerMode.username}`
                        : 'Emojis'
                    }
                    onClose={() => setEmojiPickerMode(null)}
                    onSelect={(emoji) => {
                      if (emojiPickerMode.type === 'react') {
                        onReactChatMessage(emojiPickerMode.messageId, emoji);
                        setEmojiPickerMode(null);
                      } else {
                        handleInsertEmoji(emoji);
                      }
                    }}
                  />
                </div>
              )}

              {replyingTo && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/[0.1] text-xs">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10.5px] font-semibold text-[#F5F7FA]">
                      Replying to {replyingTo.username}
                    </span>
                    <p className="text-[11px] text-[#F5F7FA]/58 truncate">
                      {replyingTo.text}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    className="tactile-icon w-6 h-6 rounded-full flex items-center justify-center text-[#F5F7FA]/55 hover:text-[#F5F7FA] hover:bg-white/[0.09] shrink-0 cursor-pointer"
                    aria-label="Cancel reply"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmitChat} className="w-full">
                <div className="glass-input rounded-[14px] pl-1.5 pr-1.5 py-1 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setEmojiPickerMode((cur) =>
                        cur?.type === 'compose' ? null : { type: 'compose' }
                      )
                    }
                    className={`tactile-icon w-7 h-7 rounded-[9px] flex items-center justify-center shrink-0 cursor-pointer ${
                      emojiPickerMode?.type === 'compose'
                        ? 'bg-white/[0.16] text-white'
                        : 'text-[#F5F7FA]/55 hover:text-[#F5F7FA] hover:bg-white/[0.08]'
                    }`}
                    title="All emojis"
                    aria-label="Insert emoji"
                  >
                    <Smile className="w-4 h-4" />
                  </button>
                  <input
                    ref={chatInputRef}
                    type="text"
                    value={chatDraft}
                    onChange={(e) => setChatDraft(e.target.value)}
                    maxLength={400}
                    placeholder={replyingTo ? `Reply to ${replyingTo.username}…` : 'Message the room…'}
                    aria-label="Message the room"
                    className="flex-1 min-w-0 bg-transparent text-[13px] text-[#F5F7FA] placeholder:text-[#F5F7FA]/42 focus:outline-none py-1"
                  />
                  <button
                    type="submit"
                    disabled={!chatDraft.trim()}
                    className={`tactile-icon w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-default ${
                      chatDraft.trim()
                        ? 'bg-[#F2F5F8] text-[#0C1015]'
                        : 'text-[#F5F7FA]/40'
                    }`}
                    aria-label="Send message"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : (
        /* Tab Content Area (Queue / Lyrics / People / Saved) */
        <div ref={panelScrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain thin-scroll">
          <div>
          {/* ======================== QUEUE, REQUESTS & HISTORY ======================== */}
          {activeTab === 'queue' && (
            <div className="px-3 pb-4 flex flex-col gap-2">
              {isGtsMasked && (
                <div className="px-3 py-2 rounded-xl bg-amber-400/10 border border-amber-300/22 text-[11.5px] text-amber-200/90 flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Adding or suggesting songs is locked during Guess the Song.</span>
                </div>
              )}

              {currentTrack && (
                <div className="relative overflow-hidden rounded-[14px] p-2.5 bg-white/[0.06] border border-white/[0.1] flex items-center gap-3">
                  <div className="relative w-11 h-11 rounded-[8px] overflow-hidden shrink-0 bg-[#151B22] ring-1 ring-white/[0.08]">
                    <img
                      src={currentTrack.thumbnail}
                      alt={currentTrack.title}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-[#0B0E12]/48 flex items-center justify-center">
                      <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                        <span
                          className={`w-[2.5px] h-full rounded-full eq-bar ${!isPlaying ? 'eq-paused' : ''}`}
                          style={{ backgroundColor: '#F5F7FA' }}
                        />
                        <span
                          className={`w-[2.5px] h-full rounded-full eq-bar eq-bar-2 ${!isPlaying ? 'eq-paused' : ''}`}
                          style={{ backgroundColor: '#F5F7FA' }}
                        />
                        <span
                          className={`w-[2.5px] h-full rounded-full eq-bar eq-bar-3 ${!isPlaying ? 'eq-paused' : ''}`}
                          style={{ backgroundColor: '#F5F7FA' }}
                        />
                      </span>
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-[#F5F7FA] truncate">
                      {currentTrack.title}
                    </p>
                    <p className="text-[11px] text-[#F5F7FA]/54 truncate mt-0.5">
                      {currentTrack.author}
                    </p>
                  </div>
                  {currentTrack.durationText && (
                    <span className="font-mono-num text-[11px] font-medium text-[#F5F7FA]/50 shrink-0">
                      {currentTrack.durationText}
                    </span>
                  )}

                  {/* Hairline Live Progress along bottom edge */}
                  <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.08]">
                    <div
                      className="h-full bg-[#F2F5F8] transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Up Next / (Host-Only Requests) / Played Sub-Bar */}
              <div className="flex items-center justify-between gap-1 px-1.5 pt-1 border-b border-white/[0.06]">
                <div className="flex items-center gap-3.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onQueueViewChange('upnext')}
                    className={`relative pb-2 pt-0.5 text-[11.5px] transition-colors cursor-pointer ${
                      queueView === 'upnext'
                        ? 'text-[#F5F7FA] font-semibold'
                        : 'text-[#F5F7FA]/48 font-medium hover:text-[#F5F7FA]/80'
                    }`}
                  >
                    Up Next <span className="font-mono-num opacity-65 ml-0.5">{queue.length}</span>
                    {queueView === 'upnext' && (
                      <span
                        className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#F5F7FA]/80"
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  {!allowGuestControl && (
                    <button
                      type="button"
                      onClick={() => onQueueViewChange('requests')}
                      className={`relative pb-2 pt-0.5 text-[11.5px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                        queueView === 'requests'
                          ? 'text-[#F5F7FA] font-semibold'
                          : 'text-[#F5F7FA]/48 font-medium hover:text-[#F5F7FA]/80'
                      }`}
                    >
                      <span>Requests</span>
                      {suggestions.length > 0 && (
                        <span className="font-mono-num text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-white/[0.12] text-[#F5F7FA]/90">
                          {suggestions.length}
                        </span>
                      )}
                      {queueView === 'requests' && (
                        <span
                          className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#F5F7FA]/80"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onQueueViewChange('history')}
                    className={`relative pb-2 pt-0.5 text-[11.5px] flex items-center gap-1 transition-colors cursor-pointer ${
                      queueView === 'history'
                        ? 'text-[#F5F7FA] font-semibold'
                        : 'text-[#F5F7FA]/48 font-medium hover:text-[#F5F7FA]/80'
                    }`}
                  >
                    <History className="w-3 h-3" />
                    <span>Played</span>
                    {history.length > 0 && (
                      <span className="font-mono-num opacity-65">{history.length}</span>
                    )}
                    {queueView === 'history' && (
                      <span
                        className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#F5F7FA]/80"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </div>

                {queueView === 'upnext' && queue.length > 0 && canControl && (
                  <button
                    type="button"
                    onClick={onClearQueue}
                    className="text-[11px] font-medium text-[#F5F7FA]/48 hover:text-rose-300 transition-colors cursor-pointer px-2 pb-2 pt-0.5 shrink-0"
                  >
                    Clear
                  </button>
                )}
              </div>

              {queueView === 'upnext' ? (
                queue.length === 0 ? (
                  <div className="py-14 px-5 text-center flex flex-col items-center gap-2">
                    <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center text-[#F5F7FA]/55 mb-1">
                      <ListMusic className="w-5 h-5" strokeWidth={1.6} />
                    </div>
                    <p className="text-sm font-semibold text-[#F5F7FA]">
                      {currentTrack ? 'No upcoming tracks' : 'Queue is empty'}
                    </p>
                    <p className="text-xs text-[#F5F7FA]/54 max-w-[230px] leading-relaxed">
                      {canControl
                        ? 'Search above or paste a Spotify, YouTube, or Apple Music link to line up the next track.'
                        : 'Suggest a song or playlist above. Room votes or the host will add it to the queue.'}
                    </p>
                  </div>
                ) : (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                  >
                    <SortableContext
                      items={queue.map((item) => item.id || item.videoId || item.title)}
                      strategy={verticalListSortingStrategy}
                    >
                      <div className="flex flex-col gap-0.5">
                        {queue.map((item, idx) => (
                          <SortableQueueRow
                            key={item.id || `${item.videoId}-${idx}`}
                            item={item}
                            canControl={canControl}
                            onPlay={() => onPlayTrack(item)}
                            onRemove={() => onRemoveFromQueue(idx)}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                )
              ) : queueView === 'requests' ? (
                <div className="flex flex-col gap-2">
                  {/* Voting Rule Micro-Banner */}
                  <div className="px-2.5 py-1.5 rounded-xl bg-white/[0.045] border border-white/[0.08] flex items-center justify-between gap-2 text-[11px] text-[#F5F7FA]/58">
                    <span>
                      <span className="font-mono-num font-semibold text-[#F5F7FA]">{voteThreshold}</span> votes
                      auto-queue · Host can approve anytime
                    </span>
                  </div>

                  {suggestions.length === 0 ? (
                    <div className="py-11 px-5 text-center flex flex-col items-center gap-2.5">
                      <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center text-[#F5F7FA]/55">
                        <Send className="w-4 h-4" strokeWidth={1.7} />
                      </div>
                      <p className="text-sm font-semibold text-[#F5F7FA]">
                        No requests yet
                      </p>
                      <p className="text-xs text-[#F5F7FA]/54 max-w-[240px] leading-relaxed">
                        Participants can search any track or paste a YouTube, Spotify, or Apple
                        Music playlist to put it up for room vote.
                      </p>
                      {!isHost && !isGtsMasked && (
                        <button
                          type="button"
                          onClick={onFocusSearch}
                          className="glass-pill mt-1 px-4 py-2 rounded-full text-xs font-medium text-[#F5F7FA] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Suggest a song or playlist</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {suggestions.map((s) => {
                        const hasVoted = Boolean(identity && s.votes.includes(identity.id));
                        const isSuggester = Boolean(identity && identity.id === s.suggestedBy.userId);
                        const isExpanded = expandedSuggestionId === s.id;

                        return (
                          <div
                            key={s.id}
                            className="rounded-2xl bg-white/[0.05] border border-white/[0.09] p-2.5 flex flex-col gap-2 transition-colors hover:bg-white/[0.075]"
                          >
                            {/* Main Row: Art + Meta + Live Vote Pill */}
                            <div className="flex items-center gap-2.5">
                              <div className="relative w-10 h-10 rounded-xl overflow-hidden bg-[#151B22] ring-1 ring-white/[0.08] shrink-0">
                                {s.thumbnail ? (
                                  <img
                                    src={s.thumbnail}
                                    alt={s.title}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Disc3 className="w-4 h-4 text-[#F5F7FA]/45" />
                                  </div>
                                )}
                                {s.kind === 'playlist' && (
                                  <div className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-md bg-[#0C1015]/85 flex items-center justify-center">
                                    <ListMusic className="w-2.5 h-2.5 text-[#F5F7FA]" />
                                  </div>
                                )}
                              </div>

                              <div className="flex-1 min-w-0">
                                <p className="text-[13px] font-medium text-[#F5F7FA] truncate leading-snug">
                                  {s.title}
                                </p>
                                <p className="text-[11px] text-[#F5F7FA]/54 truncate mt-0.5">
                                  {s.kind === 'playlist'
                                    ? `${s.tracks.length} tracks · Playlist`
                                    : s.subtitle}
                                </p>
                              </div>

                              {/* Upvote Toggle Pill */}
                              <button
                                type="button"
                                disabled={isGtsMasked}
                                onClick={() => onVoteSuggestion(s.id)}
                                aria-pressed={hasVoted}
                                title={
                                  isGtsMasked
                                    ? 'Voting is paused during Guess the Song'
                                    : hasVoted
                                    ? 'Remove your vote'
                                    : 'Vote to approve into queue'
                                }
                                className={`tactile-icon px-2.5 py-1.5 rounded-full flex items-center gap-1 font-mono-num text-[11px] font-medium shrink-0 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                                  hasVoted
                                    ? 'bg-[#F2F5F8] text-[#0C1015]'
                                    : 'glass-pill text-[#F5F7FA]'
                                }`}
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span>
                                  {s.votes.length} of {voteThreshold}
                                </span>
                              </button>
                            </div>

                            {/* Footer Row */}
                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.08]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {s.suggestedBy.avatar ? (
                                  <img
                                    src={s.suggestedBy.avatar}
                                    alt={s.suggestedBy.username}
                                    className="w-4 h-4 rounded-full object-cover shrink-0 ring-1 ring-white/15"
                                  />
                                ) : (
                                  <span
                                    className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-semibold text-white shrink-0"
                                    style={{
                                      backgroundColor: s.suggestedBy.avatarColor || '#5D7B93',
                                    }}
                                  >
                                    {(s.suggestedBy.username || 'G').slice(0, 1).toUpperCase()}
                                  </span>
                                )}
                                <span className="text-[11px] text-[#F5F7FA]/56 truncate">
                                  {s.suggestedBy.username}
                                </span>
                                {s.kind === 'playlist' && s.tracks.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedSuggestionId(isExpanded ? null : s.id)
                                    }
                                    className="text-[10.5px] font-medium text-[#F5F7FA]/62 hover:text-[#F5F7FA] flex items-center gap-0.5 ml-1 shrink-0 cursor-pointer"
                                  >
                                    <span>{isExpanded ? 'Hide' : 'Tracks'}</span>
                                    <ChevronDown
                                      className={`w-3 h-3 transition-transform ${
                                        isExpanded ? 'rotate-180' : ''
                                      }`}
                                    />
                                  </button>
                                )}
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {canControl ? (
                                  <>
                                    {s.kind === 'track' && (
                                      <button
                                        type="button"
                                        disabled={isGtsMasked}
                                        onClick={() => onApproveSuggestion(s.id, true)}
                                        className="glass-pill px-2 py-1 rounded-full text-[10.5px] font-medium text-[#F5F7FA] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                        title={
                                          isGtsMasked
                                            ? 'Disabled during Guess the Song'
                                            : 'Approve and play next'
                                        }
                                      >
                                        Next
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={isGtsMasked}
                                      onClick={() => onApproveSuggestion(s.id, false)}
                                      className="px-2.5 py-1 rounded-full text-[10.5px] font-semibold bg-emerald-400/14 hover:bg-emerald-400/22 text-emerald-200 border border-emerald-400/25 flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                      title={
                                        isGtsMasked
                                          ? 'Disabled during Guess the Song'
                                          : 'Approve directly into queue'
                                      }
                                    >
                                      <Check className="w-3 h-3" />
                                      <span>Approve</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onRejectSuggestion(s.id)}
                                      className="tactile-icon w-6 h-6 rounded-full flex items-center justify-center text-[#F5F7FA]/52 hover:text-rose-300 hover:bg-rose-400/15 cursor-pointer"
                                      title="Dismiss suggestion"
                                      aria-label={`Dismiss ${s.title}`}
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                ) : isSuggester ? (
                                  <button
                                    type="button"
                                    onClick={() => onRejectSuggestion(s.id)}
                                    className="text-[10.5px] font-medium text-[#F5F7FA]/55 hover:text-rose-300 px-2 py-0.5 rounded-full hover:bg-rose-400/15 transition-colors cursor-pointer"
                                  >
                                    Withdraw
                                  </button>
                                ) : null}
                              </div>
                            </div>

                            {/* Expandable Playlist Track Preview */}
                            {isExpanded && s.kind === 'playlist' && (
                              <div className="border-t border-white/[0.08] pt-2 max-h-40 overflow-y-auto thin-scroll flex flex-col gap-1">
                                {s.tracks.slice(0, 25).map((track, idx) => (
                                  <div
                                    key={`${track.id || track.videoId || track.title}-${idx}`}
                                    className="flex items-center gap-2 px-1.5 py-1 rounded-lg bg-white/[0.045]"
                                  >
                                    <span className="font-mono-num text-[10px] text-[#F5F7FA]/42 w-4 text-right shrink-0">
                                      {idx + 1}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[11.5px] font-medium text-[#F5F7FA] truncate">
                                        {track.title}
                                      </p>
                                      <p className="text-[10px] text-[#F5F7FA]/54 truncate">
                                        {track.author}
                                      </p>
                                    </div>
                                  </div>
                                ))}
                                {s.tracks.length > 25 && (
                                  <p className="text-[10px] text-center text-[#F5F7FA]/45 py-1">
                                    +{s.tracks.length - 25} more tracks
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : history.length === 0 ? (
                <div className="py-14 px-5 text-center flex flex-col items-center gap-2">
                  <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center text-[#F5F7FA]/55">
                    <History className="w-5 h-5" strokeWidth={1.6} />
                  </div>
                  <p className="text-sm font-semibold text-[#F5F7FA]">No songs played yet</p>
                </div>
              ) : (
                <div className="flex flex-col gap-0.5">
                  {[...history].reverse().map((item, idx) => (
                    <div
                      key={`${item.id || item.videoId}-${idx}`}
                      className="group flex items-center gap-3 px-2.5 py-2 rounded-2xl hover:bg-white/[0.055] transition-colors"
                    >
                      <button
                        type="button"
                        disabled={!canControl || isGtsMasked}
                        onClick={() => onPlayTrack(item)}
                        className="relative w-10 h-10 rounded-xl overflow-hidden bg-[#151B22] ring-1 ring-white/[0.08] shrink-0 cursor-pointer disabled:cursor-default disabled:opacity-60"
                      >
                        <img src={item.thumbnail} alt={item.title} className="w-full h-full object-cover" />
                        {canControl && !isGtsMasked && (
                          <div className="absolute inset-0 bg-[#0B0E12]/55 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <Play className="w-4 h-4 text-[#F5F7FA] fill-current ml-0.5" />
                          </div>
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-medium text-[#F5F7FA] truncate">{item.title}</p>
                        <p className="text-[11px] text-[#F5F7FA]/54 truncate">{item.author}</p>
                      </div>
                      {canControl ? (
                        <button
                          type="button"
                          disabled={isGtsMasked}
                          onClick={() => {
                            if (isGtsMasked) return;
                            onAddToQueue(item);
                            onToast(`Re-queued "${item.title}"`, 'success');
                          }}
                          className="tactile-icon p-1.5 rounded-full text-[#F5F7FA]/55 hover:text-[#F5F7FA] hover:bg-white/[0.09] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          title={isGtsMasked ? 'Disabled during Guess the Song' : 'Add back to queue'}
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isGtsMasked}
                          onClick={() => {
                            if (isGtsMasked) return;
                            onSuggestTrack(item);
                            onQueueViewChange('requests');
                            onToast(`Suggested "${item.title}" for room vote`, 'success');
                          }}
                          className="tactile-icon p-1.5 rounded-full text-[#F5F7FA]/55 hover:text-[#F5F7FA] hover:bg-white/[0.09] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          title={isGtsMasked ? 'Disabled during Guess the Song' : 'Suggest again'}
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ======================== SYNCED LYRICS TAB ======================== */}
          {activeTab === 'lyrics' && (
            <div className="h-full min-h-[320px]">
              <LyricsPanel
                currentTrack={currentTrack}
                progress={progress}
                duration={duration}
                variant="panel"
                canControl={canControl}
                onSeek={onSeek}
                onToggleExpand={onToggleStageLyrics}
                isExpanded={showStageLyrics}
              />
            </div>
          )}

          {/* ======================== PEOPLE TAB ======================== */}
          {activeTab === 'people' && (
            <div className="px-3.5 pb-4 flex flex-col gap-2">
              {users.map((u) => {
                const isSelf = identity?.id === u.id;
                const isChampion = Boolean(leaderboardLeaderId && u.id === leaderboardLeaderId);
                return (
                  <div
                    key={u.socketId || u.id}
                    className={`flex items-center gap-3 p-2.5 rounded-2xl border ${
                      isChampion
                        ? 'bg-white/[0.075] border-amber-300/25'
                        : 'bg-white/[0.05] border-white/[0.09]'
                    }`}
                  >
                    <div className="relative shrink-0">
                      {u.avatar ? (
                        <img
                          src={u.avatar}
                          alt={u.username}
                          className="w-9 h-9 rounded-full object-cover ring-1 ring-white/15"
                        />
                      ) : (
                        <div
                          className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold text-white ring-1 ring-white/15"
                          style={{ backgroundColor: u.avatarColor || '#5D7B93' }}
                        >
                          {(u.username || 'L').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#151B22]" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-col items-start">
                        {isChampion && (
                          <Crown
                            className="w-3.5 h-3.5 text-amber-300 fill-amber-300/25 -mb-0.5"
                            aria-label="Room leaderboard leader"
                          />
                        )}
                        <div className="flex items-center gap-1.5 max-w-full">
                          <p className="text-[13px] font-medium text-[#F5F7FA] truncate">
                            {u.username}
                          </p>
                          {isSelf && (
                            <span className="text-[10px] text-[#F5F7FA]/45 shrink-0">(You)</span>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-[#F5F7FA]/54 flex items-center gap-1 mt-0.5">
                        {u.isHost && <Shield className="w-3 h-3 text-[#8FA3B8]" />}
                        <span>
                          {u.isHost ? 'Host' : u.isGuest ? 'Guest listener' : 'Listener'}
                        </span>
                        {isChampion && (
                          <span className="text-amber-200/85">· Leaderboard #1</span>
                        )}
                      </p>
                    </div>

                    {isHost && !isSelf && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Transfer room host to ${u.username}?`)) {
                              onTransferHost(u.socketId);
                            }
                          }}
                          className="glass-pill text-[11px] px-2 py-1 rounded-full text-[#F5F7FA]/85 flex items-center gap-1 transition-colors cursor-pointer"
                          title={`Make ${u.username} the room host`}
                        >
                          <Shield className="w-3 h-3 text-[#8FA3B8]" />
                          <span>Host</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onKickUser(u.socketId);
                            onToast(`Kicked ${u.username}`, 'warning');
                          }}
                          className="glass-pill text-[11px] px-2 py-1 rounded-full text-[#F5F7FA] cursor-pointer"
                        >
                          Kick
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onBanUser(u.socketId);
                            onToast(`Banned ${u.username}`, 'error');
                          }}
                          className="text-[11px] px-2 py-1 rounded-full bg-rose-400/14 hover:bg-rose-400/22 text-rose-200 border border-rose-400/25 transition-colors cursor-pointer"
                        >
                          Ban
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={onCopyInvite}
                className="glass-pill mt-2 w-full py-2.5 px-4 rounded-2xl text-xs font-medium text-[#F5F7FA] flex items-center justify-center gap-2 cursor-pointer transition-transform duration-200 hover:-translate-y-[1px]"
              >
                <Link2 className="w-3.5 h-3.5 text-[#F5F7FA]/65" />
                <span>Copy room invite link</span>
              </button>
            </div>
          )}

          {/* ======================== SAVED PLAYLISTS TAB ======================== */}
          {activeTab === 'library' && (
            <div className="px-3.5 pb-4">
              {isGtsMasked && (
                <div className="mb-2.5 px-3 py-2 rounded-xl bg-amber-400/10 border border-amber-300/22 text-[11.5px] text-amber-200/90 flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Adding playlists or songs is locked during Guess the Song.</span>
                </div>
              )}
              {playlists.length === 0 ? (
                <div className="p-5 rounded-2xl bg-white/[0.05] border border-white/[0.09] text-center flex flex-col items-center gap-3 mt-2">
                  <div className="w-11 h-11 rounded-2xl bg-white/[0.07] border border-white/[0.1] flex items-center justify-center text-[#F5F7FA]/65">
                    <Sparkles className="w-5 h-5" strokeWidth={1.6} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#F5F7FA]">Import any playlist link</p>
                    <p className="text-xs text-[#F5F7FA]/54 mt-1.5 leading-relaxed">
                      Paste a Spotify, YouTube, or Apple Music playlist URL in the search bar to load every track straight into the room queue.
                    </p>
                  </div>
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
                        className="rounded-2xl bg-white/[0.05] border border-white/[0.09] overflow-hidden"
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
                            <div className="min-w-0">
                              <p className="text-[13px] font-medium text-[#F5F7FA] truncate">{pl.name}</p>
                              <p className="text-[11px] text-[#F5F7FA]/54">
                                {tracks.length} tracks
                              </p>
                            </div>
                          </button>
                          {canControl ? (
                            <button
                              type="button"
                              disabled={isGtsMasked}
                              onClick={() => {
                                if (isGtsMasked) return;
                                onAddBulkToQueue(tracks);
                                onTabChange('queue');
                                onQueueViewChange('upnext');
                                onToast(`Queued ${tracks.length} tracks from ${pl.name}`, 'success');
                              }}
                              className="glass-pill w-8 h-8 rounded-full flex items-center justify-center text-[#F5F7FA] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              title={isGtsMasked ? 'Disabled during Guess the Song' : 'Add all to queue'}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isGtsMasked}
                              onClick={() => {
                                if (isGtsMasked) return;
                                onSuggestPlaylist(pl.name, tracks);
                                onTabChange('queue');
                                onQueueViewChange('requests');
                                onToast(`Suggested "${pl.name}" (${tracks.length} tracks)`, 'success');
                              }}
                              className="glass-pill w-8 h-8 rounded-full flex items-center justify-center text-[#F5F7FA] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              title={
                                isGtsMasked
                                  ? 'Disabled during Guess the Song'
                                  : 'Suggest playlist for room vote'
                              }
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeletePlaylist(pl.id)}
                            className="tactile-icon w-8 h-8 rounded-full flex items-center justify-center text-[#F5F7FA]/45 hover:text-rose-300 hover:bg-rose-400/15 cursor-pointer"
                            title="Delete playlist"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {expanded && (
                          <div className="border-t border-white/[0.08] bg-white/[0.03] max-h-56 overflow-y-auto thin-scroll p-2 flex flex-col gap-0.5">
                            {tracks.map((track, idx) => (
                              <div
                                key={`${track.videoId || track.title}-${idx}`}
                                className="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-white/[0.06]"
                              >
                                <span className="font-mono-num text-[10px] text-[#F5F7FA]/42 w-4 text-right">
                                  {idx + 1}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-medium text-[#F5F7FA] truncate">{track.title}</p>
                                  <p className="text-[10px] text-[#F5F7FA]/54 truncate">
                                    {track.author}
                                  </p>
                                </div>
                                {canControl ? (
                                  <button
                                    type="button"
                                    disabled={isGtsMasked}
                                    onClick={() => {
                                      if (isGtsMasked) return;
                                      onAddToQueue(track);
                                      onToast(`Added "${track.title}"`, 'success');
                                    }}
                                    className="tactile-icon p-1 rounded-full text-[#F5F7FA]/55 hover:text-[#F5F7FA] hover:bg-white/[0.09] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                    title={isGtsMasked ? 'Disabled during Guess the Song' : 'Add to queue'}
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isGtsMasked}
                                    onClick={() => {
                                      if (isGtsMasked) return;
                                      onSuggestTrack(track);
                                      onTabChange('queue');
                                      onQueueViewChange('requests');
                                      onToast(`Suggested "${track.title}" for room vote`, 'success');
                                    }}
                                    className="tactile-icon p-1 rounded-full text-[#F5F7FA]/55 hover:text-[#F5F7FA] hover:bg-white/[0.09] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                    title={isGtsMasked ? 'Disabled during Guess the Song' : 'Suggest track'}
                                  >
                                    <Send className="w-3.5 h-3.5" />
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

          {/* ======================== MULTIPLAYER GAMES TAB ======================== */}
          {activeTab === 'games' && (
            <GamesDrawerPanel
              gameState={gameState}
              leaderboard={gameLeaderboard}
              leaderboardLeaderId={leaderboardLeaderId}
              canControl={canControl}
              isPeekingDeck={isPeekingDeck}
              onReturnToGame={onReturnToGame}
              onStartGloble={onStartGloble}
              onStartGuessTheSong={onStartGuessTheSong}
              onEndGame={onEndGame}
            />
          )}
          </div>
        </div>
        )}
      </aside>
    </>
  );
};

export default React.memo(Sidebar);
