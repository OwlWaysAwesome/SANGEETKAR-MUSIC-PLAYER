import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  Disc3,
  GripVertical,
  History,
  Link2,
  ListMusic,
  MessageCircle,
  Mic2,
  Pause,
  Play,
  Plus,
  Reply,
  Send,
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
import { useLenisScroll } from '../../hooks/useLenisScroll';
import LyricsPanel from '../LyricsPanel';
import EmojiPicker from '../EmojiPicker';
import SearchBar from './SearchBar';
import type { ActiveIdentity } from '../../context/AuthContext';
import type { ChatMessage, RoomUser, SavedPlaylist, Track, TrackSuggestion } from '../../types/room';

export type SidebarTab = 'queue' | 'chat' | 'lyrics' | 'people' | 'library';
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
          : 'hover:bg-white/45'
      }`}
    >
      <button
        type="button"
        onClick={() => canControl && onPlay()}
        disabled={!canControl}
        className="relative w-10 h-10 rounded-xl overflow-hidden bg-[#16222E]/[0.06] ring-1 ring-[#16222E]/[0.08] shrink-0 cursor-pointer disabled:cursor-default"
        title={canControl ? 'Play now' : undefined}
      >
        {item.thumbnail ? (
          <img src={item.thumbnail} alt={item.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Disc3 className="w-4 h-4 text-[#6B7F92]" />
          </div>
        )}
        {canControl && (
          <div className="absolute inset-0 bg-[#16222E]/48 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Play className="w-4 h-4 text-white fill-current ml-0.5" />
          </div>
        )}
      </button>

      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-[#16222E] truncate leading-snug">{item.title}</p>
        <p className="text-[11px] text-[#526577] truncate mt-0.5">{item.author}</p>
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        {item.durationText && (
          <span className="font-mono-num text-[11px] text-[#6B7F92] mr-1 group-hover:hidden sm:inline">
            {item.durationText}
          </span>
        )}
        {canControl && (
          <>
            <button
              type="button"
              onClick={onRemove}
              className="tactile-icon p-1.5 rounded-lg text-[#6B7F92] hover:text-rose-700 hover:bg-rose-500/10 sm:opacity-0 sm:group-hover:opacity-100 transition-all cursor-pointer"
              title="Remove from queue"
              aria-label={`Remove ${item.title}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <div
              className="p-1.5 text-[#6B7F92]/60 hover:text-[#16222E] cursor-grab active:cursor-grabbing touch-none"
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

  useLenisScroll(panelScrollRef, isOpen && activeTab !== 'chat' && activeTab !== 'lyrics');
  useLenisScroll(chatScrollRef, isOpen && activeTab === 'chat');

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
        className="fixed inset-0 z-[60] bg-[#142230]/[0.2] backdrop-blur-[10px] md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="sheet-enter md:animate-none fixed inset-x-0 bottom-0 top-[6dvh] md:static md:inset-auto z-[70] md:z-20 w-full md:w-[356px] xl:w-[380px] shrink-0 md:h-full sidebar-drawer-surface rounded-t-[28px] md:rounded-[26px] pb-[env(safe-area-inset-bottom)] md:pb-0 flex flex-col overflow-hidden">
        {/* Mobile Sheet Drag Indicator + Mini Player */}
        <div className="md:hidden shrink-0">
          <div className="flex justify-center pt-2.5 pb-1">
            <div className="w-10 h-1 rounded-full bg-[#16222E]/20" />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#16222E]/[0.08]">
            {currentTrack ? (
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <img
                  src={currentTrack.thumbnail}
                  alt={currentTrack.title}
                  className="w-9 h-9 rounded-xl object-cover shrink-0 ring-1 ring-[#16222E]/[0.08]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#16222E] truncate">{currentTrack.title}</p>
                  <p className="text-[11px] text-[#526577] truncate">{currentTrack.author}</p>
                </div>
                {canControl && (
                  <button
                    type="button"
                    onClick={onTogglePlay}
                    className="glass-play-ring w-8 h-8 rounded-full text-white flex items-center justify-center shrink-0"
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
              <span className="text-xs font-semibold text-[#16222E]">Room</span>
            )}

            <button
              type="button"
              onClick={onClose}
              className="glass-pill w-8 h-8 rounded-full flex items-center justify-center text-[#4A5E70] hover:text-[#16222E] shrink-0"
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

        {/* Floating Frosted Segmented Tab Bar with Luminous Milky-White Active Pill */}
        <div className="px-3 pt-3.5 pb-2.5 shrink-0">
          <div className="relative grid grid-cols-5 p-1 rounded-full bg-white/30 border border-white/55">
            <div
              className="absolute top-1 bottom-1 left-1 rounded-full bg-white/92 border border-white shadow-[0_6px_16px_rgba(28,48,68,0.08)] transition-transform duration-300"
              style={{
                width: 'calc(20% - 1.6px)',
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
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`relative z-10 flex items-center justify-center gap-1 py-1.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                    active ? 'text-[#16222E]' : 'text-[#526577] hover:text-[#16222E]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                  {showDot && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#16222E] shrink-0" />
                  )}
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
              className="flex-1 min-h-0 overflow-y-auto thin-scroll px-3.5 py-2"
            >
              {messages.length === 0 ? (
                <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-4 gap-2">
                  <div className="w-11 h-11 rounded-2xl bg-white/55 border border-white/75 flex items-center justify-center text-[#526577]">
                    <MessageCircle className="w-5 h-5" strokeWidth={1.6} />
                  </div>
                  <p className="text-sm font-semibold text-[#16222E]">
                    Room chat is quiet
                  </p>
                  <p className="text-xs text-[#526577] max-w-[230px] leading-relaxed">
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
                          <span className="text-[11px] text-[#526577] text-center bg-white/45 border border-white/65 px-2.5 py-0.5 rounded-full">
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
                            className={`flex items-center gap-1.5 mb-1 px-1 ${
                              isSelf ? 'flex-row-reverse' : 'flex-row'
                            }`}
                          >
                            {!isSelf &&
                              (msg.avatar ? (
                                <img
                                  src={msg.avatar}
                                  alt={msg.username}
                                  className="w-4 h-4 rounded-full object-cover ring-1 ring-white shrink-0"
                                />
                              ) : (
                                <span
                                  className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-semibold text-white shrink-0"
                                  style={{ backgroundColor: msg.avatarColor || '#5D7B93' }}
                                >
                                  {(msg.username || 'L').slice(0, 1).toUpperCase()}
                                </span>
                              ))}
                            <span className="text-[11px] font-medium text-[#16222E] flex items-center gap-1">
                              <span>{isSelf ? 'You' : msg.username}</span>
                              {msg.isHost && <Crown className="w-2.5 h-2.5 text-amber-600" />}
                            </span>
                            <span className="font-mono-num text-[9.5px] text-[#6B7F92]">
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
                                ? 'rounded-2xl rounded-tr-md bg-[#16222E] text-white shadow-xs'
                                : 'rounded-2xl rounded-tl-md bg-white/75 border border-white/85 text-[#16222E]'
                            }`}
                          >
                            {/* Quoted Reply Preview inside Bubble */}
                            {msg.replyTo && (
                              <div
                                className={`mb-1.5 px-2 py-1 rounded-xl text-[11px] leading-snug ${
                                  isSelf
                                    ? 'bg-white/12 text-white/90'
                                    : 'bg-[#16222E]/[0.06] text-[#4A5E70]'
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
                              className="tactile-icon w-6 h-6 rounded-full flex items-center justify-center text-[#526577] hover:text-[#16222E] hover:bg-white/65 cursor-pointer"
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
                              className="tactile-icon w-6 h-6 rounded-full flex items-center justify-center text-[#526577] hover:text-[#16222E] hover:bg-white/65 cursor-pointer"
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
                                  className="w-7 h-7 rounded-full flex items-center justify-center text-sm hover:bg-[#16222E]/[0.08] transition-transform hover:scale-120 cursor-pointer"
                                >
                                  {emoji}
                                </button>
                              ))}
                              <div className="w-px h-4 bg-[#16222E]/[0.1] mx-0.5" aria-hidden="true" />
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
                                className="w-7 h-7 rounded-full flex items-center justify-center text-[#4A5E70] hover:text-[#16222E] hover:bg-[#16222E]/[0.08] transition-colors cursor-pointer"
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
                                      ? 'bg-[#16222E] text-white'
                                      : 'bg-white/65 border border-white/80 text-[#16222E] hover:bg-white/90'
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
                              className="w-5 h-5 rounded-full bg-white/55 hover:bg-white/85 border border-white/75 flex items-center justify-center text-[#526577] hover:text-[#16222E] transition-colors cursor-pointer"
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
            <div className="relative px-3.5 py-2.5 border-t border-white/45 shrink-0 flex flex-col gap-2">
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
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/60 border border-white/80 text-xs">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10.5px] font-semibold text-[#16222E]">
                      Replying to {replyingTo.username}
                    </span>
                    <p className="text-[11px] text-[#526577] truncate">
                      {replyingTo.text}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    className="tactile-icon w-6 h-6 rounded-full flex items-center justify-center text-[#526577] hover:text-[#16222E] hover:bg-[#16222E]/[0.07] shrink-0 cursor-pointer"
                    aria-label="Cancel reply"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmitChat} className="w-full">
                <div className="glass-input rounded-full pl-2 pr-1.5 py-1 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setEmojiPickerMode((cur) =>
                        cur?.type === 'compose' ? null : { type: 'compose' }
                      )
                    }
                    className={`tactile-icon w-7 h-7 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
                      emojiPickerMode?.type === 'compose'
                        ? 'bg-[#16222E] text-white'
                        : 'text-[#526577] hover:text-[#16222E] hover:bg-[#16222E]/[0.07]'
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
                    className="flex-1 min-w-0 bg-transparent text-[13px] text-[#16222E] placeholder:text-[#6B7F92] focus:outline-none py-1"
                  />
                  <button
                    type="submit"
                    disabled={!chatDraft.trim()}
                    className={`tactile-icon w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-default ${
                      chatDraft.trim()
                        ? 'bg-[#16222E] text-white'
                        : 'text-[#6B7F92]'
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
        <div ref={panelScrollRef} className="flex-1 min-h-0 overflow-y-auto thin-scroll">
          <div>
          {/* ======================== QUEUE, REQUESTS & HISTORY ======================== */}
          {activeTab === 'queue' && (
            <div className="px-3 pb-4 flex flex-col gap-2">
              {currentTrack && (
                <div className="relative overflow-hidden rounded-2xl p-3 bg-white/70 border border-white/85 shadow-xs flex items-center gap-3">
                  <div className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-[#dce8f0] ring-1 ring-[#16222E]/[0.08]">
                    <img
                      src={currentTrack.thumbnail}
                      alt={currentTrack.title}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-[#16222E]/35 flex items-center justify-center">
                      <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                        <span
                          className={`w-[2.5px] h-full rounded-full eq-bar ${!isPlaying ? 'eq-paused' : ''}`}
                          style={{ backgroundColor: '#ffffff' }}
                        />
                        <span
                          className={`w-[2.5px] h-full rounded-full eq-bar eq-bar-2 ${!isPlaying ? 'eq-paused' : ''}`}
                          style={{ backgroundColor: '#ffffff' }}
                        />
                        <span
                          className={`w-[2.5px] h-full rounded-full eq-bar eq-bar-3 ${!isPlaying ? 'eq-paused' : ''}`}
                          style={{ backgroundColor: '#ffffff' }}
                        />
                      </span>
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-[#16222E] truncate">
                      {currentTrack.title}
                    </p>
                    <p className="text-[11px] text-[#526577] truncate mt-0.5">
                      {currentTrack.author}
                    </p>
                  </div>
                  {currentTrack.durationText && (
                    <span className="font-mono-num text-[11px] font-medium text-[#4A5E70] shrink-0">
                      {currentTrack.durationText}
                    </span>
                  )}

                  {/* Hairline Live Progress along bottom edge */}
                  <div className="absolute inset-x-0 bottom-0 h-[2px] bg-[#16222E]/[0.08]">
                    <div
                      className="h-full bg-[#16222E] transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Up Next / (Host-Only Requests) / Played Sub-Bar */}
              <div className="flex items-center justify-between gap-1 px-1 pt-1">
                <div className="flex items-center gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onQueueViewChange('upnext')}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                      queueView === 'upnext'
                        ? 'bg-white/85 text-[#16222E] shadow-xs'
                        : 'text-[#526577] hover:text-[#16222E]'
                    }`}
                  >
                    Up Next <span className="font-mono-num opacity-70">{queue.length}</span>
                  </button>

                  {!allowGuestControl && (
                    <button
                      type="button"
                      onClick={() => onQueueViewChange('requests')}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                        queueView === 'requests'
                          ? 'bg-white/85 text-[#16222E] shadow-xs'
                          : 'text-[#526577] hover:text-[#16222E]'
                      }`}
                    >
                      <span>Requests</span>
                      {suggestions.length > 0 && (
                        <span className="font-mono-num text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-[#16222E] text-white">
                          {suggestions.length}
                        </span>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onQueueViewChange('history')}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                      queueView === 'history'
                        ? 'bg-white/85 text-[#16222E] shadow-xs'
                        : 'text-[#526577] hover:text-[#16222E]'
                    }`}
                  >
                    <History className="w-3 h-3" />
                    <span>Played</span>
                    {history.length > 0 && (
                      <span className="font-mono-num opacity-70">{history.length}</span>
                    )}
                  </button>
                </div>

                {queueView === 'upnext' && queue.length > 0 && canControl && (
                  <button
                    type="button"
                    onClick={onClearQueue}
                    className="text-[11px] font-medium text-[#526577] hover:text-rose-700 transition-colors cursor-pointer px-2 py-1 shrink-0"
                  >
                    Clear
                  </button>
                )}
              </div>

              {queueView === 'upnext' ? (
                queue.length === 0 ? (
                  <div className="py-14 px-5 text-center flex flex-col items-center gap-2">
                    <div className="w-11 h-11 rounded-2xl bg-white/55 border border-white/75 flex items-center justify-center text-[#526577] mb-1">
                      <ListMusic className="w-5 h-5" strokeWidth={1.6} />
                    </div>
                    <p className="text-sm font-semibold text-[#16222E]">
                      {currentTrack ? 'No upcoming tracks' : 'Queue is empty'}
                    </p>
                    <p className="text-xs text-[#526577] max-w-[230px] leading-relaxed">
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
                  <div className="px-2.5 py-1.5 rounded-xl bg-white/45 border border-white/65 flex items-center justify-between gap-2 text-[11px] text-[#526577]">
                    <span>
                      <span className="font-mono-num font-semibold text-[#16222E]">{voteThreshold}</span> votes
                      auto-queue · Host can approve anytime
                    </span>
                  </div>

                  {suggestions.length === 0 ? (
                    <div className="py-11 px-5 text-center flex flex-col items-center gap-2.5">
                      <div className="w-11 h-11 rounded-2xl bg-white/55 border border-white/75 flex items-center justify-center text-[#526577]">
                        <Send className="w-4 h-4" strokeWidth={1.7} />
                      </div>
                      <p className="text-sm font-semibold text-[#16222E]">
                        No requests yet
                      </p>
                      <p className="text-xs text-[#526577] max-w-[240px] leading-relaxed">
                        Participants can search any track or paste a YouTube, Spotify, or Apple
                        Music playlist to put it up for room vote.
                      </p>
                      {!isHost && (
                        <button
                          type="button"
                          onClick={onFocusSearch}
                          className="glass-pill mt-1 px-4 py-2 rounded-full text-xs font-medium text-[#16222E] flex items-center gap-1.5 cursor-pointer"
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
                            className="rounded-2xl bg-white/60 border border-white/80 p-2.5 flex flex-col gap-2 transition-colors hover:bg-white/75"
                          >
                            {/* Main Row: Art + Meta + Live Vote Pill */}
                            <div className="flex items-center gap-2.5">
                              <div className="relative w-10 h-10 rounded-xl overflow-hidden bg-[#dce8f0] ring-1 ring-[#16222E]/[0.08] shrink-0">
                                {s.thumbnail ? (
                                  <img
                                    src={s.thumbnail}
                                    alt={s.title}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Disc3 className="w-4 h-4 text-[#6B7F92]" />
                                  </div>
                                )}
                                {s.kind === 'playlist' && (
                                  <div className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-md bg-[#16222E]/85 flex items-center justify-center">
                                    <ListMusic className="w-2.5 h-2.5 text-white" />
                                  </div>
                                )}
                              </div>

                              <div className="flex-1 min-w-0">
                                <p className="text-[13px] font-medium text-[#16222E] truncate leading-snug">
                                  {s.title}
                                </p>
                                <p className="text-[11px] text-[#526577] truncate mt-0.5">
                                  {s.kind === 'playlist'
                                    ? `${s.tracks.length} tracks · Playlist`
                                    : s.subtitle}
                                </p>
                              </div>

                              {/* Upvote Toggle Pill */}
                              <button
                                type="button"
                                onClick={() => onVoteSuggestion(s.id)}
                                aria-pressed={hasVoted}
                                title={hasVoted ? 'Remove your vote' : 'Vote to approve into queue'}
                                className={`tactile-icon px-2.5 py-1.5 rounded-full flex items-center gap-1 font-mono-num text-[11px] font-medium shrink-0 cursor-pointer transition-colors ${
                                  hasVoted
                                    ? 'bg-[#16222E] text-white'
                                    : 'glass-pill text-[#16222E]'
                                }`}
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span>
                                  {s.votes.length} of {voteThreshold}
                                </span>
                              </button>
                            </div>

                            {/* Footer Row */}
                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#16222E]/[0.07]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {s.suggestedBy.avatar ? (
                                  <img
                                    src={s.suggestedBy.avatar}
                                    alt={s.suggestedBy.username}
                                    className="w-4 h-4 rounded-full object-cover shrink-0 ring-1 ring-white"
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
                                <span className="text-[11px] text-[#526577] truncate">
                                  {s.suggestedBy.username}
                                </span>
                                {s.kind === 'playlist' && s.tracks.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedSuggestionId(isExpanded ? null : s.id)
                                    }
                                    className="text-[10.5px] font-medium text-[#4A5E70] hover:text-[#16222E] flex items-center gap-0.5 ml-1 shrink-0 cursor-pointer"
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
                                        onClick={() => onApproveSuggestion(s.id, true)}
                                        className="glass-pill px-2 py-1 rounded-full text-[10.5px] font-medium text-[#16222E] cursor-pointer"
                                        title="Approve and play next"
                                      >
                                        Next
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => onApproveSuggestion(s.id, false)}
                                      className="px-2.5 py-1 rounded-full text-[10.5px] font-semibold bg-emerald-600/12 hover:bg-emerald-600/20 text-emerald-800 border border-emerald-600/25 flex items-center gap-1 transition-colors cursor-pointer"
                                      title="Approve directly into queue"
                                    >
                                      <Check className="w-3 h-3" />
                                      <span>Approve</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onRejectSuggestion(s.id)}
                                      className="tactile-icon w-6 h-6 rounded-full flex items-center justify-center text-[#526577] hover:text-rose-700 hover:bg-rose-500/10 cursor-pointer"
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
                                    className="text-[10.5px] font-medium text-[#526577] hover:text-rose-700 px-2 py-0.5 rounded-full hover:bg-rose-500/10 transition-colors cursor-pointer"
                                  >
                                    Withdraw
                                  </button>
                                ) : null}
                              </div>
                            </div>

                            {/* Expandable Playlist Track Preview */}
                            {isExpanded && s.kind === 'playlist' && (
                              <div className="border-t border-[#16222E]/[0.07] pt-2 max-h-40 overflow-y-auto thin-scroll flex flex-col gap-1">
                                {s.tracks.slice(0, 25).map((track, idx) => (
                                  <div
                                    key={`${track.id || track.videoId || track.title}-${idx}`}
                                    className="flex items-center gap-2 px-1.5 py-1 rounded-lg bg-white/55"
                                  >
                                    <span className="font-mono-num text-[10px] text-[#6B7F92] w-4 text-right shrink-0">
                                      {idx + 1}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[11.5px] font-medium text-[#16222E] truncate">
                                        {track.title}
                                      </p>
                                      <p className="text-[10px] text-[#526577] truncate">
                                        {track.author}
                                      </p>
                                    </div>
                                  </div>
                                ))}
                                {s.tracks.length > 25 && (
                                  <p className="text-[10px] text-center text-[#6B7F92] py-1">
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
                  <div className="w-11 h-11 rounded-2xl bg-white/55 border border-white/75 flex items-center justify-center text-[#526577]">
                    <History className="w-5 h-5" strokeWidth={1.6} />
                  </div>
                  <p className="text-sm font-semibold text-[#16222E]">No songs played yet</p>
                </div>
              ) : (
                <div className="flex flex-col gap-0.5">
                  {[...history].reverse().map((item, idx) => (
                    <div
                      key={`${item.id || item.videoId}-${idx}`}
                      className="group flex items-center gap-3 px-2.5 py-2 rounded-2xl hover:bg-white/45 transition-colors"
                    >
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onPlayTrack(item)}
                        className="relative w-10 h-10 rounded-xl overflow-hidden bg-[#dce8f0] ring-1 ring-[#16222E]/[0.08] shrink-0 cursor-pointer disabled:cursor-default"
                      >
                        <img src={item.thumbnail} alt={item.title} className="w-full h-full object-cover" />
                        {canControl && (
                          <div className="absolute inset-0 bg-[#16222E]/48 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                          </div>
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-medium text-[#16222E] truncate">{item.title}</p>
                        <p className="text-[11px] text-[#526577] truncate">{item.author}</p>
                      </div>
                      {canControl ? (
                        <button
                          type="button"
                          onClick={() => {
                            onAddToQueue(item);
                            onToast(`Re-queued "${item.title}"`, 'success');
                          }}
                          className="tactile-icon p-1.5 rounded-full text-[#526577] hover:text-[#16222E] hover:bg-white/65 cursor-pointer"
                          title="Add back to queue"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onSuggestTrack(item);
                            onQueueViewChange('requests');
                            onToast(`Suggested "${item.title}" for room vote`, 'success');
                          }}
                          className="tactile-icon p-1.5 rounded-full text-[#526577] hover:text-[#16222E] hover:bg-white/65 cursor-pointer"
                          title="Suggest again"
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
                return (
                  <div
                    key={u.socketId || u.id}
                    className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/55 border border-white/75"
                  >
                    <div className="relative shrink-0">
                      {u.avatar ? (
                        <img
                          src={u.avatar}
                          alt={u.username}
                          className="w-9 h-9 rounded-full object-cover ring-1 ring-white"
                        />
                      ) : (
                        <div
                          className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold text-white ring-1 ring-white"
                          style={{ backgroundColor: u.avatarColor || '#5D7B93' }}
                        >
                          {(u.username || 'L').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-[13px] font-medium text-[#16222E] truncate">{u.username}</p>
                        {isSelf && (
                          <span className="text-[10px] text-[#6B7F92]">(You)</span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#526577] flex items-center gap-1 mt-0.5">
                        {u.isHost && <Crown className="w-3 h-3 text-amber-600" />}
                        <span>{u.isHost ? 'Host' : u.isGuest ? 'Guest listener' : 'Listener'}</span>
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
                          className="text-[11px] px-2 py-1 rounded-full bg-amber-500/12 hover:bg-amber-500/20 text-amber-800 border border-amber-500/25 flex items-center gap-1 transition-colors cursor-pointer"
                          title={`Make ${u.username} the room host`}
                        >
                          <Crown className="w-3 h-3" />
                          <span>Host</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onKickUser(u.socketId);
                            onToast(`Kicked ${u.username}`, 'warning');
                          }}
                          className="glass-pill text-[11px] px-2 py-1 rounded-full text-[#16222E] cursor-pointer"
                        >
                          Kick
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onBanUser(u.socketId);
                            onToast(`Banned ${u.username}`, 'error');
                          }}
                          className="text-[11px] px-2 py-1 rounded-full bg-rose-500/12 hover:bg-rose-500/20 text-rose-700 border border-rose-500/20 transition-colors cursor-pointer"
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
                className="frosted-anchor mt-2 w-full py-2.5 px-4 rounded-2xl text-xs font-medium text-[#16222E] flex items-center justify-center gap-2 cursor-pointer transition-transform duration-200 hover:-translate-y-[1px]"
              >
                <Link2 className="w-3.5 h-3.5 text-[#526577]" />
                <span>Copy room invite link</span>
              </button>
            </div>
          )}

          {/* ======================== SAVED PLAYLISTS TAB ======================== */}
          {activeTab === 'library' && (
            <div className="px-3.5 pb-4">
              {playlists.length === 0 ? (
                <div className="p-5 rounded-2xl bg-white/55 border border-white/75 text-center flex flex-col items-center gap-3 mt-2">
                  <div className="w-11 h-11 rounded-2xl bg-white/75 border border-white flex items-center justify-center text-[#4A5E70]">
                    <Sparkles className="w-5 h-5" strokeWidth={1.6} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#16222E]">Import any playlist link</p>
                    <p className="text-xs text-[#526577] mt-1.5 leading-relaxed">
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
                        className="rounded-2xl bg-white/60 border border-white/80 overflow-hidden"
                      >
                        <div className="flex items-center gap-3 p-3">
                          <button
                            type="button"
                            onClick={() => setExpandedPlaylistId(expanded ? null : pl.id)}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="w-10 h-10 rounded-xl bg-[#16222E]/[0.06] flex items-center justify-center shrink-0">
                              <Disc3 className="w-5 h-5 text-[#4A5E70]" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-[13px] font-medium text-[#16222E] truncate">{pl.name}</p>
                              <p className="text-[11px] text-[#526577]">
                                {tracks.length} tracks
                              </p>
                            </div>
                          </button>
                          {canControl ? (
                            <button
                              type="button"
                              onClick={() => {
                                onAddBulkToQueue(tracks);
                                onTabChange('queue');
                                onQueueViewChange('upnext');
                                onToast(`Queued ${tracks.length} tracks from ${pl.name}`, 'success');
                              }}
                              className="glass-pill w-8 h-8 rounded-full flex items-center justify-center text-[#16222E] cursor-pointer"
                              title="Add all to queue"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                onSuggestPlaylist(pl.name, tracks);
                                onTabChange('queue');
                                onQueueViewChange('requests');
                                onToast(`Suggested "${pl.name}" (${tracks.length} tracks)`, 'success');
                              }}
                              className="glass-pill w-8 h-8 rounded-full flex items-center justify-center text-[#16222E] cursor-pointer"
                              title="Suggest playlist for room vote"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeletePlaylist(pl.id)}
                            className="tactile-icon w-8 h-8 rounded-full flex items-center justify-center text-[#6B7F92] hover:text-rose-700 hover:bg-rose-500/10 cursor-pointer"
                            title="Delete playlist"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {expanded && (
                          <div className="border-t border-[#16222E]/[0.07] bg-white/45 max-h-56 overflow-y-auto thin-scroll p-2 flex flex-col gap-0.5">
                            {tracks.map((track, idx) => (
                              <div
                                key={`${track.videoId || track.title}-${idx}`}
                                className="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-white/65"
                              >
                                <span className="font-mono-num text-[10px] text-[#6B7F92] w-4 text-right">
                                  {idx + 1}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-medium text-[#16222E] truncate">{track.title}</p>
                                  <p className="text-[10px] text-[#526577] truncate">
                                    {track.author}
                                  </p>
                                </div>
                                {canControl ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onAddToQueue(track);
                                      onToast(`Added "${track.title}"`, 'success');
                                    }}
                                    className="tactile-icon p-1 rounded-full text-[#526577] hover:text-[#16222E] hover:bg-[#16222E]/[0.07] cursor-pointer"
                                    title="Add to queue"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSuggestTrack(track);
                                      onTabChange('queue');
                                      onQueueViewChange('requests');
                                      onToast(`Suggested "${track.title}" for room vote`, 'success');
                                    }}
                                    className="tactile-icon p-1 rounded-full text-[#526577] hover:text-[#16222E] hover:bg-[#16222E]/[0.07] cursor-pointer"
                                    title="Suggest track"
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
          </div>
        </div>
        )}
      </aside>
    </>
  );
};

export default Sidebar;
