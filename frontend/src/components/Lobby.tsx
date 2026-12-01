import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, Loader2, LogOut, Pencil, Plus } from 'lucide-react';
import { BACKEND_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import GuestNameModal from './GuestNameModal';

const RECENT_ROOMS_KEY = 'sangeetkar_recent_rooms';

function loadRecentRooms(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_ROOMS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 4) : [];
  } catch {
    return [];
  }
}

function extractRoomCode(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/room\/([a-zA-Z0-9_-]+)/i);
  if (match) return match[1].toLowerCase();
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
}

const Lobby: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    identity,
    needsNickname,
    discordAuthEnabled,
    serverStatus,
    setGuestNickname,
    loginWithDiscord,
    logout,
  } = useAuth();

  const [roomInput, setRoomInput] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [recentRooms] = useState<string[]>(() => loadRecentRooms());

  const createRoom = async () => {
    if (!identity) return;
    setIsCreating(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true',
      };
      const token = localStorage.getItem('auth_token');
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`${BACKEND_URL}/api/rooms`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          guestId: identity.isGuest ? identity.id : undefined,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        navigate(`/room/${data.roomId}`);
      } else {
        showToast('Could not create room. Please try again.', 'error');
        setIsCreating(false);
      }
    } catch {
      showToast('Server is waking up — try again in a few seconds.', 'warning');
      setIsCreating(false);
    }
  };

  const joinRoom = (raw: string) => {
    const code = extractRoomCode(raw);
    if (!code) return;
    navigate(`/room/${code}`);
  };

  return (
    <div className="min-h-[100dvh] w-full flex flex-col bg-[#0a0a0c] relative overflow-hidden">
      <div className="ambient-backdrop" />
      <div className="surface-grain" />

      {/* Minimal Top Navigation */}
      <header className="relative z-10 w-full max-w-5xl mx-auto px-5 sm:px-8 pt-6 flex items-center justify-between">
        <span className="font-display text-2xl tracking-wide text-[#f4f1ea]">Sangeetkar</span>

        <div className="flex items-center gap-2.5">
          {identity && (
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full studio-surface hover:bg-white/[0.09] transition-colors"
              title="Change display name"
            >
              {identity.avatar ? (
                <img
                  src={identity.avatar}
                  alt={identity.username}
                  className="w-6 h-6 rounded-full object-cover"
                />
              ) : (
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold text-white"
                  style={{ backgroundColor: identity.avatarColor }}
                >
                  {identity.username.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="text-xs font-medium text-white/85 max-w-[120px] truncate">
                {identity.username}
              </span>
              <Pencil className="w-3 h-3 text-white/35" />
            </button>
          )}

          {identity?.isDiscord ? (
            <button
              type="button"
              onClick={logout}
              className="p-2 rounded-full studio-surface text-white/50 hover:text-white transition-colors"
              title="Sign out of Discord"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          ) : (
            discordAuthEnabled && (
              <button
                type="button"
                onClick={() => loginWithDiscord('/')}
                className="px-3.5 py-1.5 rounded-full studio-surface hover:bg-white/[0.09] text-xs font-medium text-white/75 hover:text-white transition-colors"
              >
                Discord Sign In
              </button>
            )
          )}
        </div>
      </header>

      {/* Main Centered Stage */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 py-10">
        <div className="w-full max-w-[440px]">
          {/* Editorial Headline */}
          <div className="text-center mb-8">
            <h1 className="font-display text-5xl sm:text-6xl text-[#f4f1ea] leading-[1.05] tracking-tight">
              Listen together,
              <br />
              <span className="italic text-[#e5a94c]">miles apart.</span>
            </h1>
            <p className="text-sm text-[#9a9790] mt-3.5 max-w-xs mx-auto leading-relaxed">
              Ad-free synchronized listening rooms. Everyone can scrub, queue, and vibe — no subscription required.
            </p>
          </div>

          {/* Primary Action Card */}
          <div className="studio-panel rounded-2xl p-6 sm:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.55)] flex flex-col gap-5">
            <button
              type="button"
              onClick={createRoom}
              disabled={isCreating || needsNickname}
              className="w-full py-3.5 px-5 rounded-xl bg-[#f4f1ea] text-[#0a0a0c] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-white active:scale-[0.99] transition-all disabled:opacity-50"
            >
              {isCreating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating room…</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Start a Listening Room</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-3">
              <div className="h-px bg-white/8 flex-1" />
              <span className="text-[11px] uppercase tracking-widest text-white/35">or join</span>
              <div className="h-px bg-white/8 flex-1" />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                joinRoom(roomInput);
              }}
              className="relative"
            >
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                placeholder="Paste room code or invite link"
                className="w-full bg-white/[0.04] border border-white/10 rounded-xl py-3 pl-4 pr-12 text-sm text-[#f4f1ea] placeholder:text-white/35 focus:outline-none focus:border-[#e5a94c]/60 focus:bg-white/[0.06] transition-all"
              />
              <button
                type="submit"
                disabled={!roomInput.trim()}
                aria-label="Join room"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-white/10 hover:bg-[#f4f1ea] hover:text-[#0a0a0c] text-white/80 flex items-center justify-center transition-colors disabled:opacity-30"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Recent Rooms Quick Rejoin */}
            {recentRooms.length > 0 && (
              <div className="pt-1 border-t border-white/[0.06]">
                <div className="flex items-center gap-1.5 text-[11px] text-white/40 mb-2">
                  <Clock className="w-3 h-3" />
                  <span>Recent rooms</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentRooms.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => navigate(`/room/${code}`)}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] font-mono-num text-[11px] uppercase tracking-wider text-white/75 hover:text-white transition-colors"
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Subtle Free-Tier Server Wake Indicator */}
          {serverStatus === 'waking' && (
            <p className="text-center text-xs text-amber-200/75 mt-5">
              Waking up free audio server in the background…
            </p>
          )}
        </div>
      </main>

      {/* One-time Guest Nickname Modal (only shown on very first visit) */}
      {needsNickname && (
        <GuestNameModal
          title="Choose a nickname"
          subtitle="Zero accounts needed. Remembered on this device for every room you join."
          submitLabel="Start Listening"
          discordAuthEnabled={discordAuthEnabled}
          onSubmit={(nickname, color) => setGuestNickname(nickname, color)}
          onDiscordLogin={() => loginWithDiscord('/')}
        />
      )}

      {/* Optional Profile Editor */}
      {showProfileModal && identity && (
        <GuestNameModal
          initialName={identity.username}
          initialColor={identity.avatarColor}
          title="Update your nickname"
          subtitle="Saved locally so friends always recognize you."
          submitLabel="Save"
          allowClose
          discordAuthEnabled={discordAuthEnabled && !identity.isDiscord}
          onClose={() => setShowProfileModal(false)}
          onSubmit={(nickname, color) => {
            setGuestNickname(nickname, color);
            setShowProfileModal(false);
            showToast('Nickname saved', 'success', 2000);
          }}
          onDiscordLogin={() => loginWithDiscord('/')}
        />
      )}
    </div>
  );
};

export default Lobby;
