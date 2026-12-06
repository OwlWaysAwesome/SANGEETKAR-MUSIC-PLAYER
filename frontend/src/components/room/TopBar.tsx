import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Link2,
  LogOut,
  Minimize2,
  MoreHorizontal,
  PanelRight,
  RefreshCw,
  Shield,
  ShieldOff,
  Trash2,
  User,
  Users,
  WifiOff,
} from 'lucide-react';
import BrandMark from '../BrandMark';
import SearchBar from './SearchBar';
import type { ActiveIdentity } from '../../context/AuthContext';
import type { ClockStats } from '../../lib/socket';
import type { Track } from '../../types/room';

interface TopBarProps {
  roomId: string;
  isHost: boolean;
  canControl: boolean;
  allowGuestControl: boolean;
  isSongAddingLocked?: boolean;
  queueCount: number;
  suggestionCount: number;
  listenerCount?: number;
  isSidebarOpen: boolean;
  isBuffering: boolean;
  clockStats: ClockStats;
  driftMs: number;
  identity: ActiveIdentity | null;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onGoHome: () => void;
  onMinimize: () => void;
  onCopyInvite: () => void;
  onToggleGuestControl: () => void;
  onForceResync: () => void;
  onToggleSidebar: () => void;
  onOpenPeople?: () => void;
  onOpenProfileModal: () => void;
  onLeaveOrDelete: () => void;
  onAddToQueue: (track: Track, playNext?: boolean) => void;
  onAddBulkToQueue: (tracks: Track[]) => void;
  onSuggestTrack: (track: Track) => void;
  onSuggestPlaylist: (title: string, tracks: Track[]) => void;
  onAfterSearchAction?: () => void;
  onAfterSuggestAction?: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const TopBar: React.FC<TopBarProps> = ({
  roomId,
  isHost,
  canControl,
  allowGuestControl,
  isSongAddingLocked = false,
  queueCount,
  suggestionCount,
  listenerCount = 0,
  isSidebarOpen,
  isBuffering,
  clockStats,
  driftMs,
  identity,
  searchInputRef,
  onGoHome,
  onMinimize,
  onCopyInvite,
  onToggleGuestControl,
  onForceResync,
  onToggleSidebar,
  onOpenPeople,
  onOpenProfileModal,
  onLeaveOrDelete,
  onAddToQueue,
  onAddBulkToQueue,
  onSuggestTrack,
  onSuggestPlaylist,
  onAfterSearchAction,
  onAfterSuggestAction,
  onToast,
}) => {
  const [copied, setCopied] = useState(false);
  const [resyncSpin, setResyncSpin] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const handleCopy = () => {
    onCopyInvite();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleResync = () => {
    onForceResync();
    setResyncSpin(true);
    setTimeout(() => setResyncSpin(false), 650);
  };

  const syncLabel = !clockStats.connected
    ? 'Offline'
    : isBuffering
    ? 'Buffering'
    : clockStats.rttMs !== null
    ? `${clockStats.rttMs}ms`
    : 'Synced';

  const syncDotClass = !clockStats.connected
    ? 'bg-rose-400'
    : isBuffering || driftMs > 500
    ? 'bg-amber-400'
    : 'bg-emerald-400';

  return (
    <header className="relative z-40 w-full shrink-0 px-3.5 pt-3 pb-2 md:px-6 md:pt-4 md:pb-2.5">
      {/* ================================================================
          MOBILE HEADER (Self-explanatory labeled Home, Invite & Menu bar)
          ================================================================ */}
      <div className="flex md:hidden items-center justify-between gap-2">
        <button
          type="button"
          onClick={onGoHome}
          className="glass-pill h-9 px-2.5 rounded-full flex items-center gap-1 text-[#F5F7FA] shrink-0 cursor-pointer"
          aria-label="Leave or minimize room"
        >
          <ChevronLeft className="w-4 h-4 -ml-0.5 text-[#F5F7FA]/80" />
          <span className="text-xs font-medium">Home</span>
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="glass-pill h-9 px-3 rounded-full flex items-center gap-1.5 text-xs min-w-0 cursor-pointer"
          aria-label="Copy room invite link"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-emerald-200 font-semibold whitespace-nowrap">Link copied!</span>
            </>
          ) : (
            <>
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${syncDotClass}`} />
              <span className="text-[11.5px] font-medium text-[#F5F7FA]/75 shrink-0">Invite</span>
              <span className="text-[#F5F7FA]/30 shrink-0">·</span>
              <span className="font-mono-num uppercase tracking-wider text-[11px] font-semibold text-[#F5F7FA] truncate max-w-[92px]">
                {roomId}
              </span>
              <Link2 className="w-3.5 h-3.5 text-[#F5F7FA]/55 shrink-0" />
            </>
          )}
        </button>

        <div className="relative shrink-0" ref={mobileMenuRef}>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="glass-pill h-9 px-2.5 rounded-full flex items-center gap-1 text-[#F5F7FA] cursor-pointer"
            aria-label="Room menu"
            aria-expanded={mobileMenuOpen}
          >
            <MoreHorizontal className="w-4 h-4" />
            <span className="text-xs font-medium">Menu</span>
          </button>

          {mobileMenuOpen && (
            <div className="popover-enter absolute right-0 top-full mt-2 w-64 rounded-2xl glass-popover p-2 z-50 flex flex-col gap-1">
              {/* Clear Sync Health & One-Tap Resync */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.045] border border-white/[0.07]">
                <div className="flex items-center gap-2 min-w-0">
                  {!clockStats.connected ? (
                    <WifiOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  ) : (
                    <span className={`w-2 h-2 rounded-full shrink-0 ${syncDotClass}`} />
                  )}
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold text-[#F5F7FA] leading-tight">
                      {!clockStats.connected
                        ? 'Reconnecting…'
                        : isBuffering
                        ? 'Buffering audio…'
                        : 'Audio in sync'}
                    </p>
                    <p className="font-mono-num text-[10px] text-[#F5F7FA]/50">{syncLabel}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    handleResync();
                    setMobileMenuOpen(false);
                  }}
                  className="glass-pill h-7 px-2.5 rounded-full text-[11px] font-medium text-[#F5F7FA] flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${resyncSpin ? 'animate-spin' : ''}`} />
                  <span>Resync</span>
                </button>
              </div>

              {onOpenPeople && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenPeople();
                  }}
                  className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium text-[#F5F7FA] active:bg-white/[0.08] text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Users className="w-4 h-4 text-[#F5F7FA]/65" />
                    <span>People in room</span>
                  </span>
                  <span className="font-mono-num text-[11px] px-2 py-0.5 rounded-full bg-white/[0.09] text-[#F5F7FA]/80">
                    {listenerCount}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onMinimize();
                }}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium text-[#F5F7FA] active:bg-white/[0.08] text-left cursor-pointer"
              >
                <Minimize2 className="w-4 h-4 text-[#F5F7FA]/65 shrink-0" />
                <div className="min-w-0">
                  <p className="leading-tight">Minimize player</p>
                  <p className="text-[10.5px] text-[#F5F7FA]/48 font-normal">
                    Keep listening while browsing
                  </p>
                </div>
              </button>

              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleGuestControl();
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium text-[#F5F7FA] active:bg-white/[0.08] text-left cursor-pointer"
                >
                  {allowGuestControl ? (
                    <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <ShieldOff className="w-4 h-4 text-[#F5F7FA]/55 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="leading-tight">
                      {allowGuestControl ? 'Mode: Open Jam' : 'Mode: Host Only'}
                    </p>
                    <p className="text-[10.5px] text-[#F5F7FA]/48 font-normal">
                      {allowGuestControl
                        ? 'Everyone controls · Tap to lock'
                        : 'Only you control · Tap to open'}
                    </p>
                  </div>
                </button>
              )}

              {identity && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenProfileModal();
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium text-[#F5F7FA] active:bg-white/[0.08] text-left cursor-pointer"
                >
                  <User className="w-4 h-4 text-[#F5F7FA]/65 shrink-0" />
                  <span className="truncate">Nickname · {identity.username}</span>
                </button>
              )}

              <div className="h-px bg-white/[0.08] my-1" />

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLeaveOrDelete();
                }}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium text-rose-300 active:bg-rose-500/15 text-left cursor-pointer"
              >
                {isHost ? <Trash2 className="w-4 h-4" /> : <LogOut className="w-4 h-4" />}
                <span>{isHost ? 'Leave or End room' : 'Leave room'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ================================================================
          DESKTOP HEADER (Serene dark atmospheric bar with frosted search pill)
          ================================================================ */}
      <div className="hidden md:grid grid-cols-[1fr_minmax(280px,460px)_1fr] items-center gap-4">
        {/* Left: Brand & Room Invite Pill */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onGoHome}
            className="group flex items-center gap-2.5 shrink-0 cursor-pointer"
            title="Leave or minimize room"
          >
            <BrandMark className="w-6 h-6 text-[#F5F7FA] transition-transform duration-200 group-hover:scale-105" />
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-[#F5F7FA] group-hover:text-white transition-colors">
              Sangeetkar
            </span>
          </button>

          <div className="h-4 w-px bg-white/14 shrink-0" />

          <button
            type="button"
            onClick={handleCopy}
            className="glass-pill flex items-center gap-2 px-3 py-1.5 rounded-full text-xs text-[#F5F7FA] shrink-0 cursor-pointer"
            title="Copy room invite link"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-200 font-medium">Copied</span>
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5 text-[#F5F7FA]/50" />
                <span className="font-mono-num uppercase tracking-wider text-[11px] font-semibold text-[#F5F7FA]">
                  {roomId}
                </span>
                <span className="hidden xl:inline text-[11px] font-medium text-[#F5F7FA]/50">
                  Invite
                </span>
              </>
            )}
          </button>
        </div>

        {/* Center: Frosted Command Search & URL Import / Suggest */}
        <div className="w-full flex justify-center">
          <SearchBar
            inputRef={searchInputRef}
            isHost={isHost}
            canControl={canControl}
            mode={canControl ? 'control' : 'suggest'}
            disabled={isSongAddingLocked}
            onAddToQueue={onAddToQueue}
            onAddBulkToQueue={onAddBulkToQueue}
            onSuggestTrack={onSuggestTrack}
            onSuggestPlaylist={onSuggestPlaylist}
            onAfterImport={onAfterSearchAction}
            onAfterSuggest={onAfterSuggestAction}
            onToast={onToast}
          />
        </div>

        {/* Right: Telemetry, Host Toggle, Identity, Panel Toggle, Minimize, Leave */}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleResync}
            className="glass-pill hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-medium text-[#F5F7FA]/68 hover:text-[#F5F7FA] cursor-pointer"
            title="Click to resync audio with room clock"
          >
            {!clockStats.connected ? (
              <WifiOff className="w-3.5 h-3.5 text-rose-400" />
            ) : (
              <span className={`w-1.5 h-1.5 rounded-full ${syncDotClass}`} />
            )}
            <span className="font-mono-num">{syncLabel}</span>
            <RefreshCw
              className={`w-3 h-3 text-[#F5F7FA]/45 transition-transform duration-500 ${
                resyncSpin ? 'rotate-360 text-[#F5F7FA]' : ''
              }`}
            />
          </button>

          {isHost && (
            <button
              type="button"
              onClick={onToggleGuestControl}
              className={`glass-pill px-3 py-1.5 rounded-full flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                allowGuestControl ? 'text-emerald-200' : 'text-[#F5F7FA]/68'
              }`}
              title={
                allowGuestControl
                  ? 'Everyone can control playback and queue (click to lock to host only)'
                  : 'Host Only controls. Participants can still suggest songs and playlists.'
              }
            >
              {allowGuestControl ? (
                <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <ShieldOff className="w-3.5 h-3.5 text-[#F5F7FA]/55 shrink-0" />
              )}
              <span className="hidden lg:inline">
                {allowGuestControl ? 'Open Jam' : 'Host Only'}
              </span>
            </button>
          )}

          {identity && (
            <button
              type="button"
              onClick={onOpenProfileModal}
              className="frosted-anchor flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full max-w-[144px] cursor-pointer transition-transform duration-200 hover:-translate-y-[1px]"
              title="Edit display name and avatar"
            >
              {identity.avatar ? (
                <img
                  src={identity.avatar}
                  alt={identity.username}
                  className="w-6 h-6 rounded-full object-cover ring-1 ring-white/20 shrink-0"
                />
              ) : (
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0 ring-1 ring-white/20"
                  style={{ backgroundColor: identity.avatarColor }}
                >
                  {identity.username.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="text-xs font-medium text-[#F5F7FA] truncate hidden xl:inline">
                {identity.username}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSidebar}
            className={`relative h-9 rounded-full flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer transition-all ${
              isSidebarOpen
                ? 'w-9 bg-white/[0.14] border border-white/[0.18] text-[#F5F7FA] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                : queueCount > 0 || suggestionCount > 0
                ? 'glass-pill px-3 text-[#F5F7FA]/72 hover:text-[#F5F7FA]'
                : 'glass-pill w-9 text-[#F5F7FA]/72 hover:text-[#F5F7FA]'
            }`}
            title={isSidebarOpen ? 'Hide side panel' : 'Show Queue, Requests, Lyrics and People'}
            aria-label="Toggle side panel"
          >
            <PanelRight className="w-4 h-4" />
            {(queueCount > 0 || suggestionCount > 0) && !isSidebarOpen && (
              <span className="font-mono-num text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-white/[0.14] text-[#F5F7FA]">
                {queueCount + suggestionCount}
              </span>
            )}
            {suggestionCount > 0 && !isSidebarOpen && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#F5F7FA] ring-2 ring-[#0B0E12]" />
            )}
          </button>

          <button
            type="button"
            onClick={onMinimize}
            className="glass-pill w-9 h-9 rounded-full flex items-center justify-center text-[#F5F7FA]/65 hover:text-[#F5F7FA] cursor-pointer"
            title="Minimize player (stay in room)"
            aria-label="Minimize player"
          >
            <Minimize2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onLeaveOrDelete}
            className="glass-pill w-9 h-9 rounded-full flex items-center justify-center text-[#F5F7FA]/60 hover:text-rose-300 cursor-pointer"
            title={isHost ? 'Leave or End Room' : 'Leave Room'}
            aria-label={isHost ? 'Leave or End Room' : 'Leave Room'}
          >
            {isHost ? <Trash2 className="w-4 h-4" /> : <LogOut className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
};

export default React.memo(TopBar);
