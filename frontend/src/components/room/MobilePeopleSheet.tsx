import React, { useEffect, useRef, useState } from 'react';
import { Check, Crown, Link2, Shield, Users, X } from 'lucide-react';
import type { ActiveIdentity } from '../../context/AuthContext';
import type { RoomUser } from '../../types/room';

interface MobilePeopleSheetProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  users: RoomUser[];
  identity: ActiveIdentity | null;
  isHost: boolean;
  allowGuestControl: boolean;
  leaderboardLeaderId: string | null;
  onCopyInvite: () => void;
  onTransferHost: (socketId: string) => void;
  onKickUser: (socketId: string) => void;
  onBanUser: (socketId: string) => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const MobilePeopleSheet: React.FC<MobilePeopleSheetProps> = ({
  isOpen,
  onClose,
  roomId,
  users,
  identity,
  isHost,
  allowGuestControl,
  leaderboardLeaderId,
  onCopyInvite,
  onTransferHost,
  onKickUser,
  onBanUser,
  onToast,
}) => {
  const [copied, setCopied] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartYRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = () => {
    onCopyInvite();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartYRef.current = e.clientY;
    setIsDragging(true);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const delta = Math.max(0, e.clientY - dragStartYRef.current);
    setDragY(delta);
  };

  const handleDragEnd = () => {
    if (dragStartYRef.current === null) return;
    dragStartYRef.current = null;
    setIsDragging(false);
    if (dragY > 85) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
  };

  return (
    <div className="md:hidden fixed inset-0 z-[75]" role="dialog" aria-modal="true" aria-label="Listeners in room">
      {/* Backdrop Scrim */}
      <div
        className="absolute inset-0 bg-[#05080C]/65 backdrop-blur-[8px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Swipe-Down-to-Dismiss Sheet */}
      <div
        className="sheet-enter absolute inset-x-0 bottom-0 max-h-[82dvh] sidebar-drawer-surface rounded-t-[28px] pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col overflow-hidden"
        style={{
          transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
          transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Real Swipeable Drag Handle + Header */}
        <div
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          className="shrink-0 touch-none cursor-grab active:cursor-grabbing"
        >
          <div className="flex justify-center pt-3 pb-1.5">
            <div className="w-10 h-1.5 rounded-full bg-white/25" />
          </div>

          <div className="flex items-center justify-between gap-3 px-5 pb-3 border-b border-white/[0.08]">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#8FA3B8]" />
                <h2 className="text-[16px] font-semibold text-[#F5F7FA]">
                  Listening Together
                </h2>
                <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/[0.09] text-[#F5F7FA]/85">
                  {users.length}
                </span>
              </div>
              <p className="text-[11.5px] text-[#F5F7FA]/55 mt-0.5">
                Room {roomId.toUpperCase()} ·{' '}
                {allowGuestControl ? 'Everyone can control music' : 'Host controls · Guests suggest'}
              </p>
            </div>

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onClose}
              className="glass-pill w-9 h-9 rounded-full flex items-center justify-center text-[#F5F7FA]/75 shrink-0 cursor-pointer"
              aria-label="Close people sheet"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Invite Friends Primary CTA */}
        <div className="px-4 pt-3.5 pb-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="glass-cta w-full h-11 rounded-2xl text-[13.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-700" />
                <span>Invite Link Copied!</span>
              </>
            ) : (
              <>
                <Link2 className="w-4 h-4" />
                <span>Copy Room Invite Link</span>
              </>
            )}
          </button>
        </div>

        {/* Listener Roster */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain thin-scroll px-4 py-2 flex flex-col gap-2">
          {users.map((u) => {
            const isSelf = identity?.id === u.id;
            const isChampion = Boolean(leaderboardLeaderId && u.id === leaderboardLeaderId);

            return (
              <div
                key={u.socketId || u.id}
                className={`flex items-center gap-3 p-3 rounded-2xl border ${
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
                      className="w-10 h-10 rounded-full object-cover ring-1 ring-white/15"
                    />
                  ) : (
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-semibold text-white ring-1 ring-white/15"
                      style={{ backgroundColor: u.avatarColor || '#5D7B93' }}
                    >
                      {(u.username || 'L').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#151B22]" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    {isChampion && (
                      <Crown
                        className="w-3.5 h-3.5 text-amber-300 fill-amber-300/25 shrink-0"
                        aria-label="Room leaderboard leader"
                      />
                    )}
                    <p className="text-[13.5px] font-medium text-[#F5F7FA] truncate">
                      {u.username}
                    </p>
                    {isSelf && (
                      <span className="text-[11px] text-[#F5F7FA]/48 shrink-0">(You)</span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-[#F5F7FA]/55 flex items-center gap-1 mt-0.5">
                    {u.isHost && <Shield className="w-3 h-3 text-[#8FA3B8]" />}
                    <span>{u.isHost ? 'Host' : u.isGuest ? 'Guest listener' : 'Listener'}</span>
                    {isChampion && <span className="text-amber-200/85">· #1</span>}
                  </p>
                </div>

                {isHost && !isSelf && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Transfer room host to ${u.username}?`)) {
                          onTransferHost(u.socketId);
                        }
                      }}
                      className="glass-pill text-[11px] px-2.5 py-1.5 rounded-full text-[#F5F7FA]/85 flex items-center gap-1 cursor-pointer"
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
                      className="glass-pill text-[11px] px-2.5 py-1.5 rounded-full text-[#F5F7FA] cursor-pointer"
                    >
                      Kick
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onBanUser(u.socketId);
                        onToast(`Banned ${u.username}`, 'error');
                      }}
                      className="text-[11px] px-2.5 py-1.5 rounded-full bg-rose-400/14 text-rose-200 border border-rose-400/25 cursor-pointer"
                    >
                      Ban
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default React.memo(MobilePeopleSheet);
