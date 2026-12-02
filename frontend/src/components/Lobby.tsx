import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  Radio,
} from 'lucide-react';
import { BACKEND_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { useLenisScroll } from '../hooks/useLenisScroll';
import { useToast } from './Toast';
import BrandMark from './BrandMark';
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
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useLenisScroll(scrollContainerRef, true);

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
    <div
      ref={scrollContainerRef}
      className="h-[100dvh] w-full bg-[#07070b] relative overflow-y-auto thin-scroll"
    >
      <div className="min-h-full w-full flex flex-col relative">
      {/* Nocturnal Ambient Atmosphere */}
      <div className="ambient-stage" aria-hidden="true">
        <div className="ambient-mesh" />
        <div className="ambient-vignette" />
      </div>

      {/* Floating Minimal Top Bar */}
      <header className="relative z-10 w-full max-w-5xl mx-auto px-5 sm:px-8 pt-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <BrandMark className="w-8 h-8" />
          <span className="text-[16px] font-semibold tracking-[-0.02em] text-[#f5f6fa]">
            Sangeetkar
          </span>
        </div>

        <div className="flex items-center gap-2">
          {identity && (
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="glass-pill flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full cursor-pointer"
              title="Change display name"
            >
              {identity.avatar ? (
                <img
                  src={identity.avatar}
                  alt={identity.username}
                  className="w-6 h-6 rounded-full object-cover ring-1 ring-white/15"
                />
              ) : (
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold text-white ring-1 ring-white/20"
                  style={{ backgroundColor: identity.avatarColor }}
                >
                  {identity.username.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="text-xs font-medium text-white/90 max-w-[120px] truncate">
                {identity.username}
              </span>
              <Pencil className="w-3 h-3 text-white/40" />
            </button>
          )}

          {identity?.isDiscord ? (
            <button
              type="button"
              onClick={logout}
              className="glass-pill w-8 h-8 rounded-full flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
              title="Sign out of Discord"
              aria-label="Sign out of Discord"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          ) : (
            discordAuthEnabled && (
              <button
                type="button"
                onClick={() => loginWithDiscord('/')}
                className="glass-pill px-3.5 py-1.5 rounded-full text-xs font-medium text-white/85 hover:text-white cursor-pointer"
              >
                Discord Sign In
              </button>
            )
          )}
        </div>
      </header>

      {/* Main Centered Listening Console */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 py-10">
        <div className="w-full max-w-[460px] flex flex-col items-center">
          <div className="text-center mb-8">
            <h1 className="text-[42px] sm:text-[54px] font-semibold text-[#f5f6fa] leading-[1.04] tracking-[-0.035em] text-balance">
              Listen together,
              <br />
              <span className="text-white/55 font-normal">in real time.</span>
            </h1>
            <p className="text-sm sm:text-[15px] text-[var(--ink-secondary)] mt-4 max-w-[360px] mx-auto leading-relaxed">
              Ad-free synchronized listening rooms. Share one link and scrub, queue, and react together from anywhere.
            </p>
          </div>

          {/* Sculpted Liquid-Glass Action Console */}
          <div className="w-full glass-panel rounded-[26px] p-6 sm:p-7 flex flex-col gap-5">
            <button
              type="button"
              onClick={createRoom}
              disabled={isCreating || needsNickname}
              className="glass-cta w-full py-3.5 px-5 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {isCreating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Opening room…</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" strokeWidth={2.3} />
                  <span>Start a Listening Room</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-3">
              <div className="h-px bg-white/[0.08] flex-1" />
              <span className="text-[11px] font-medium text-[var(--ink-tertiary)]">or join a room</span>
              <div className="h-px bg-white/[0.08] flex-1" />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                joinRoom(roomInput);
              }}
              className="glass-input rounded-2xl p-1.5 pl-4 flex items-center gap-2"
            >
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                placeholder="Paste room code or invite link"
                aria-label="Room code or invite link"
                className="flex-1 min-w-0 bg-transparent py-2 text-sm text-[#f5f6fa] placeholder:text-white/40 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!roomInput.trim()}
                aria-label="Join room"
                className={`tactile-icon w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                  roomInput.trim()
                    ? 'bg-white text-[#090a10] hover:brightness-105'
                    : 'bg-white/[0.08] text-white/70'
                }`}
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {recentRooms.length > 0 && (
              <div className="pt-3 border-t border-white/[0.08]">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-tertiary)] mb-2.5">
                  <Clock className="w-3 h-3" />
                  <span>Recent rooms</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentRooms.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => navigate(`/room/${code}`)}
                      className="group glass-pill px-3 py-1.5 rounded-full font-mono-num text-[11px] uppercase tracking-wider text-white/85 hover:text-white flex items-center gap-1 cursor-pointer"
                    >
                      <span>{code}</span>
                      <ArrowUpRight className="w-3 h-3 text-white/45 group-hover:text-white transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Sign in with Discord to Save Playlists */}
            {!identity?.isDiscord && (
              <div className="pt-3 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    if (discordAuthEnabled) {
                      loginWithDiscord('/');
                    } else {
                      showToast('Discord sign-in is not configured on this server yet.', 'info', 3200);
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-2xl bg-[#5865F2]/20 hover:bg-[#5865F2]/30 ring-1 ring-[#5865F2]/35 text-xs font-medium text-[#e4e7ff] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                  </svg>
                  <span>Sign in with Discord to save playlists</span>
                </button>
              </div>
            )}
          </div>

          {/* Subtle Server Status */}
          {serverStatus === 'waking' && (
            <div className="mt-5 glass-pill px-3.5 py-1.5 rounded-full flex items-center gap-2 text-xs text-amber-200/90">
              <Radio className="w-3.5 h-3.5 animate-pulse text-amber-300" />
              <span>Waking audio server in the background…</span>
            </div>
          )}
        </div>
      </main>

      {/* Quiet Capability Footer */}
      <footer className="relative z-10 w-full max-w-5xl mx-auto px-5 sm:px-8 pb-6 pt-2 flex flex-col sm:flex-row items-center justify-center gap-x-5 gap-y-1.5 text-xs text-[var(--ink-tertiary)] shrink-0">
        <span>Clock-synced playback</span>
        <span aria-hidden="true" className="hidden sm:inline text-white/25">·</span>
        <span>YouTube, Spotify &amp; Apple Music links</span>
        <span aria-hidden="true" className="hidden sm:inline text-white/25">·</span>
        <span>Synced lyrics &amp; live reactions</span>
      </footer>

      {/* One-time Guest Nickname Modal */}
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
    </div>
  );
};

export default Lobby;
