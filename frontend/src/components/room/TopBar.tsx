import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Link2,
  LogOut,
  MoreHorizontal,
  PanelRight,
  RefreshCw,
  Shield,
  ShieldOff,
  Trash2,
  User,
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
  queueCount: number;
  suggestionCount: number;
  isSidebarOpen: boolean;
  isBuffering: boolean;
  clockStats: ClockStats;
  driftMs: number;
  identity: ActiveIdentity | null;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onGoHome: () => void;
  onCopyInvite: () => void;
  onToggleGuestControl: () => void;
  onForceResync: () => void;
  onToggleSidebar: () => void;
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
  queueCount,
  suggestionCount,
  isSidebarOpen,
  isBuffering,
  clockStats,
  driftMs,
  identity,
  searchInputRef,
  onGoHome,
  onCopyInvite,
  onToggleGuestControl,
  onForceResync,
  onToggleSidebar,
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
    <header className="relative z-40 w-full shrink-0 px-4 pt-3.5 pb-2 md:px-6 md:pt-4 md:pb-2.5">
      {/* ================================================================
          MOBILE HEADER (Clean minimal atmospheric bar)
          ================================================================ */}
      <div className="flex md:hidden items-center justify-between gap-2">
        <button
          type="button"
          onClick={onGoHome}
          className="glass-pill w-9 h-9 rounded-full flex items-center justify-center text-white/85 cursor-pointer"
          aria-label="Back to Lobby"
          title="Back to Lobby"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="glass-pill px-3.5 py-1.5 rounded-full flex items-center gap-2 text-xs cursor-pointer"
          title="Tap to copy room invite link"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-200 font-medium">Invite copied</span>
            </>
          ) : (
            <>
              <span className={`w-1.5 h-1.5 rounded-full ${syncDotClass}`} />
              <span className="font-mono-num uppercase tracking-wider text-[11px] text-white/90">
                {roomId}
              </span>
              <Link2 className="w-3 h-3 text-white/45" />
            </>
          )}
        </button>

        <div className="relative" ref={mobileMenuRef}>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="glass-pill w-9 h-9 rounded-full flex items-center justify-center text-white/85 cursor-pointer"
            aria-label="Room options"
            aria-expanded={mobileMenuOpen}
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {mobileMenuOpen && (
            <div className="popover-enter absolute right-0 top-full mt-2 w-56 rounded-2xl glass-popover p-1.5 z-50 flex flex-col gap-0.5">
              <button
                type="button"
                onClick={() => {
                  handleResync();
                  setMobileMenuOpen(false);
                }}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-white/85 hover:bg-white/[0.08] text-left cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 text-white/55" />
                <span>Resync audio clock</span>
              </button>

              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleGuestControl();
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-white/85 hover:bg-white/[0.08] text-left cursor-pointer"
                >
                  {allowGuestControl ? (
                    <Shield className="w-4 h-4 text-emerald-300" />
                  ) : (
                    <ShieldOff className="w-4 h-4 text-white/55" />
                  )}
                  <span>{allowGuestControl ? 'Controls: Open Jam' : 'Controls: Host Only'}</span>
                </button>
              )}

              {identity && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenProfileModal();
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-white/85 hover:bg-white/[0.08] text-left cursor-pointer"
                >
                  <User className="w-4 h-4 text-white/55" />
                  <span className="truncate">Profile · {identity.username}</span>
                </button>
              )}

              <div className="h-px bg-white/[0.08] my-1" />

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLeaveOrDelete();
                }}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-rose-300 hover:bg-rose-500/15 text-left cursor-pointer"
              >
                {isHost ? <Trash2 className="w-4 h-4" /> : <LogOut className="w-4 h-4" />}
                <span>{isHost ? 'End room for everyone' : 'Leave room'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ================================================================
          DESKTOP HEADER (Studio bar with centered Liquid-Glass Command Search)
          ================================================================ */}
      <div className="hidden md:grid grid-cols-[1fr_minmax(280px,460px)_1fr] items-center gap-4">
        {/* Left: Brand & Room Invite Pill */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onGoHome}
            className="group flex items-center gap-2.5 shrink-0 cursor-pointer"
            title="Back to Lobby"
          >
            <BrandMark className="w-7 h-7 transition-transform duration-200 group-hover:scale-105" />
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-[#f5f6fa] group-hover:text-white transition-colors">
              Sangeetkar
            </span>
          </button>

          <div className="h-4 w-px bg-white/12 shrink-0" />

          <button
            type="button"
            onClick={handleCopy}
            className="glass-pill flex items-center gap-2 px-3 py-1.5 rounded-full text-xs text-white/85 hover:text-white shrink-0 cursor-pointer"
            title="Copy room invite link"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-200 font-medium">Copied</span>
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5 text-[var(--ink-tertiary)]" />
                <span className="font-mono-num uppercase tracking-wider text-[11px] text-white/90">
                  {roomId}
                </span>
                <span className="hidden xl:inline text-[11px] text-[var(--ink-tertiary)]">
                  Invite
                </span>
              </>
            )}
          </button>
        </div>

        {/* Center: Liquid-Glass Command Search & URL Import / Suggest */}
        <div className="w-full flex justify-center">
          <SearchBar
            inputRef={searchInputRef}
            isHost={isHost}
            canControl={canControl}
            mode={canControl ? 'control' : 'suggest'}
            onAddToQueue={onAddToQueue}
            onAddBulkToQueue={onAddBulkToQueue}
            onSuggestTrack={onSuggestTrack}
            onSuggestPlaylist={onSuggestPlaylist}
            onAfterImport={onAfterSearchAction}
            onAfterSuggest={onAfterSuggestAction}
            onToast={onToast}
          />
        </div>

        {/* Right: Telemetry, Host Toggle, Identity, Panel Toggle, Leave */}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleResync}
            className="glass-pill hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] text-[var(--ink-secondary)] hover:text-white cursor-pointer"
            title="Click to resync audio with room clock"
          >
            {!clockStats.connected ? (
              <WifiOff className="w-3.5 h-3.5 text-rose-400" />
            ) : (
              <span className={`w-1.5 h-1.5 rounded-full ${syncDotClass}`} />
            )}
            <span className="font-mono-num">{syncLabel}</span>
            <RefreshCw
              className={`w-3 h-3 text-white/40 transition-transform duration-500 ${
                resyncSpin ? 'rotate-360 text-white' : ''
              }`}
            />
          </button>

          {isHost && (
            <button
              type="button"
              onClick={onToggleGuestControl}
              className={`glass-pill px-3 py-1.5 rounded-full flex items-center gap-1.5 text-[11px] font-medium cursor-pointer ${
                allowGuestControl ? 'text-emerald-200' : 'text-[var(--ink-secondary)]'
              }`}
              title={
                allowGuestControl
                  ? 'Everyone can control playback & queue (click to lock to host only)'
                  : 'Host-only controls — participants can still suggest songs & playlists'
              }
            >
              {allowGuestControl ? (
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <ShieldOff className="w-3.5 h-3.5 text-white/50" />
              )}
              <span className="hidden xl:inline">
                {allowGuestControl ? 'Open Jam' : 'Host Only'}
              </span>
            </button>
          )}

          {identity && (
            <button
              type="button"
              onClick={onOpenProfileModal}
              className="glass-pill flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full max-w-[140px] cursor-pointer"
              title="Edit display name & avatar"
            >
              {identity.avatar ? (
                <img
                  src={identity.avatar}
                  alt={identity.username}
                  className="w-6 h-6 rounded-full object-cover ring-1 ring-white/15 shrink-0"
                />
              ) : (
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0 ring-1 ring-white/20"
                  style={{ backgroundColor: identity.avatarColor }}
                >
                  {identity.username.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="text-xs font-medium text-white/90 truncate hidden xl:inline">
                {identity.username}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSidebar}
            className={`relative glass-pill h-9 px-3 rounded-full flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
              isSidebarOpen ? 'text-white ring-1 ring-white/20' : 'text-[var(--ink-secondary)]'
            }`}
            title={isSidebarOpen ? 'Hide side panel' : 'Show Queue, Requests, Lyrics & People'}
            aria-label="Toggle side panel"
          >
            <PanelRight className="w-4 h-4" />
            {(queueCount > 0 || suggestionCount > 0) && !isSidebarOpen && (
              <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded-full bg-white/14 text-white">
                {queueCount + suggestionCount}
              </span>
            )}
            {suggestionCount > 0 && !isSidebarOpen && (
              <span
                className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-[#0b0c12]"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--ambient-primary) 85%, #ffffff)',
                }}
              />
            )}
          </button>

          <button
            type="button"
            onClick={onLeaveOrDelete}
            className="glass-pill w-9 h-9 rounded-full flex items-center justify-center text-white/60 hover:text-rose-300 cursor-pointer"
            title={isHost ? 'End Room' : 'Leave Room'}
            aria-label={isHost ? 'End Room' : 'Leave Room'}
          >
            {isHost ? <Trash2 className="w-4 h-4" /> : <LogOut className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
};

export default TopBar;
