import React, { useState } from 'react';
import {
  Check,
  Link2,
  LogOut,
  PanelRight,
  RefreshCw,
  Shield,
  ShieldOff,
  Trash2,
  Users,
  WifiOff,
} from 'lucide-react';
import type { ActiveIdentity } from '../../context/AuthContext';
import type { ClockStats } from '../../lib/socket';

interface TopBarProps {
  roomId: string;
  isHost: boolean;
  allowGuestControl: boolean;
  listenerCount: number;
  queueCount: number;
  isSidebarOpen: boolean;
  isBuffering: boolean;
  clockStats: ClockStats;
  driftMs: number;
  identity: ActiveIdentity | null;
  onGoHome: () => void;
  onCopyInvite: () => void;
  onToggleGuestControl: () => void;
  onForceResync: () => void;
  onToggleSidebar: () => void;
  onOpenProfileModal: () => void;
  onLeaveOrDelete: () => void;
}

const TopBar: React.FC<TopBarProps> = ({
  roomId,
  isHost,
  allowGuestControl,
  listenerCount,
  queueCount,
  isSidebarOpen,
  isBuffering,
  clockStats,
  driftMs,
  identity,
  onGoHome,
  onCopyInvite,
  onToggleGuestControl,
  onForceResync,
  onToggleSidebar,
  onOpenProfileModal,
  onLeaveOrDelete,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    onCopyInvite();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const syncLabel = !clockStats.connected
    ? 'Reconnecting'
    : isBuffering
    ? 'Buffering'
    : clockStats.rttMs !== null
    ? `Synced · ${clockStats.rttMs}ms`
    : 'Synced';

  const syncDotClass = !clockStats.connected
    ? 'bg-red-400'
    : isBuffering || driftMs > 500
    ? 'bg-amber-400'
    : 'bg-emerald-400';

  return (
    <header className="flex items-center justify-between gap-2 w-full z-20 shrink-0">
      {/* Left: Brand & Room Invite Pill */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onGoHome}
          className="font-display text-2xl sm:text-[26px] leading-none tracking-wide text-[#f4f1ea] hover:text-white transition-colors shrink-0"
          title="Back to Lobby"
        >
          Sangeetkar
        </button>

        <div className="h-4 w-px bg-white/10 hidden sm:block" />

        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-2 px-3 py-1.5 rounded-full studio-surface hover:bg-white/[0.09] transition-colors text-xs text-white/80 hover:text-white shrink-0"
          title="Copy room invite link"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-300 font-medium">Link copied</span>
            </>
          ) : (
            <>
              <Link2 className="w-3.5 h-3.5 text-white/45" />
              <span className="font-mono-num uppercase tracking-wider text-[11px] text-white/80">
                {roomId}
              </span>
              <span className="hidden md:inline text-[11px] text-white/40">Invite</span>
            </>
          )}
        </button>
      </div>

      {/* Right: Sync Status, Host Controls, Identity, Drawer Toggle, Leave */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {/* Live Sync Status (click to force resync) */}
        <button
          type="button"
          onClick={onForceResync}
          className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full studio-surface hover:bg-white/[0.09] transition-colors text-[11px] text-white/65 hover:text-white group"
          title="Click to resync audio with room clock"
        >
          {!clockStats.connected ? (
            <WifiOff className="w-3.5 h-3.5 text-red-400" />
          ) : (
            <span className={`w-1.5 h-1.5 rounded-full ${syncDotClass}`} />
          )}
          <span className="font-mono-num">{syncLabel}</span>
          <RefreshCw className="w-3 h-3 text-white/30 group-hover:text-white/70 transition-colors" />
        </button>

        {/* Listener count quick badge */}
        <button
          type="button"
          onClick={onToggleSidebar}
          className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full studio-surface hover:bg-white/[0.09] transition-colors text-[11px] text-white/65"
          title={`${listenerCount} listening`}
        >
          <Users className="w-3.5 h-3.5 text-white/45" />
          <span className="font-mono-num">{listenerCount}</span>
        </button>

        {/* Host-only Guest Control Toggle */}
        {isHost && (
          <button
            type="button"
            onClick={onToggleGuestControl}
            className={`p-2 sm:px-3 sm:py-1.5 rounded-full studio-surface transition-colors flex items-center gap-1.5 text-[11px] ${
              allowGuestControl
                ? 'text-emerald-300 hover:bg-emerald-500/10'
                : 'text-white/45 hover:bg-white/[0.09] hover:text-white/75'
            }`}
            title={
              allowGuestControl
                ? 'Everyone can control playback & queue (click to lock to host only)'
                : 'Host-only controls (click to allow everyone)'
            }
          >
            {allowGuestControl ? (
              <Shield className="w-3.5 h-3.5" />
            ) : (
              <ShieldOff className="w-3.5 h-3.5" />
            )}
            <span className="hidden xl:inline">{allowGuestControl ? 'Open Jam' : 'Host Only'}</span>
          </button>
        )}

        {/* User Identity Chip (click to edit guest nickname) */}
        {identity && (
          <button
            type="button"
            onClick={onOpenProfileModal}
            className="hidden md:flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full studio-surface hover:bg-white/[0.09] transition-colors max-w-[150px]"
            title="Profile & nickname"
          >
            {identity.avatar ? (
              <img
                src={identity.avatar}
                alt={identity.username}
                className="w-5 h-5 rounded-full object-cover"
              />
            ) : (
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                style={{ backgroundColor: identity.avatarColor }}
              >
                {identity.username.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="text-xs text-white/80 truncate">{identity.username}</span>
          </button>
        )}

        {/* Sidebar / Queue Drawer Toggle */}
        <button
          type="button"
          onClick={onToggleSidebar}
          className={`relative p-2 sm:px-3 sm:py-1.5 rounded-full studio-surface transition-colors flex items-center gap-1.5 text-xs ${
            isSidebarOpen
              ? 'bg-white/[0.12] text-white'
              : 'text-white/65 hover:text-white hover:bg-white/[0.09]'
          }`}
          title="Toggle Queue & Search panel"
        >
          <PanelRight className="w-4 h-4" />
          <span className="hidden sm:inline text-[11px] font-medium">Queue</span>
          {queueCount > 0 && (
            <span className="font-mono-num text-[10px] px-1.5 py-0.2 rounded-full bg-white/15 text-white/90">
              {queueCount}
            </span>
          )}
        </button>

        {/* Leave / End Room */}
        <button
          type="button"
          onClick={onLeaveOrDelete}
          className="p-2 rounded-full studio-surface text-white/55 hover:text-red-300 hover:bg-red-500/12 transition-colors"
          title={isHost ? 'End Room' : 'Leave Room'}
          aria-label={isHost ? 'End Room' : 'Leave Room'}
        >
          {isHost ? <Trash2 className="w-4 h-4" /> : <LogOut className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
};

export default TopBar;
