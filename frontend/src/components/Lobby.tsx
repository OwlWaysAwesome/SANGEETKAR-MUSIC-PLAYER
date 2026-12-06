import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2, Pencil, Play } from 'lucide-react';
import { BACKEND_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import GuestNameModal from './GuestNameModal';
import AudioWaveMark from './lobby/AudioWaveMark';
import SculpturalVinylHero from './lobby/SculpturalVinylHero';
import RecentRoomChip from './lobby/RecentRoomChip';

const RECENT_ROOMS_KEY = 'sangeetkar_recent_rooms';

function loadRecentRooms(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_ROOMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .slice(0, 4)
      : [];
  } catch {
    return [];
  }
}

function extractRoomCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/room\/([a-zA-Z0-9_-]+)/i);
  if (match) return match[1].toLowerCase();
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
}

const Lobby: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { identity, needsNickname, serverStatus, setGuestNickname } = useAuth();

  const [roomInput, setRoomInput] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [recentRooms, setRecentRooms] = useState<string[]>(() => loadRecentRooms());

  useEffect(() => {
    setRecentRooms(loadRecentRooms());
  }, []);

  const createRoom = async () => {
    if (isCreating) return;
    setIsCreating(true);
    try {
      const token = localStorage.getItem('auth_token');
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true',
      };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`${BACKEND_URL}/api/rooms`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          guestId: identity?.isGuest ? identity.id : undefined,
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
      showToast('Server is waking up. Try again in a few seconds.', 'warning');
      setIsCreating(false);
    }
  };

  const joinRoom = (raw: string) => {
    const code = extractRoomCode(raw);
    if (!code) return;
    navigate(`/room/${code}`);
  };

  const hasValidInput = Boolean(extractRoomCode(roomInput));
  const avatarInitial = identity ? identity.username.slice(0, 1).toUpperCase() : 'O';

  return (
    <div className="h-[100dvh] w-full relative overflow-hidden select-none text-[#F5F7FA]">
      {/* Layer 1: Calm Dark Mineral Obsidian Atmospheric Stage */}
      <div className="mist-stage" aria-hidden="true">
        <div className="mist-cloud-1" />
        <div className="mist-cloud-2" />
        <div className="mist-cloud-3" />
        <div className="mist-vignette" />
        <div className="mist-grain" />
      </div>

      {/* Layer 2: Monumental Edge-to-Edge Uppercase Watermark (Classical Upright Serif ONLY) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-[9vh] sm:top-[11vh] lg:top-[12vh] z-[1] flex justify-center overflow-hidden px-2"
      >
        <span className="sanctuary-watermark-font watermark-fade-mask uppercase text-white/[0.08] text-[15.2vw] sm:text-[14.2vw] lg:text-[13.6vw] xl:text-[12.8vw] leading-[0.86] whitespace-nowrap select-none">
          SANGEETKAR
        </span>
      </div>

      {/* Layer 3: Static Sculptural Vinyl Disc Artwork (Zero WebGL) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-[7.5vh] sm:top-[11vh] lg:top-[11.5vh] z-[2] flex justify-center"
      >
        <SculpturalVinylHero
          bokeh
          className="w-[216px] h-[216px] sm:w-[356px] sm:h-[356px] lg:w-[464px] lg:h-[464px] xl:w-[504px] xl:h-[504px]"
        />
      </div>

      {/* Foreground Locked 100dvh Dark Mineral Sanctuary Shell */}
      <div className="relative z-10 pointer-events-none h-full w-full max-w-[1360px] mx-auto px-5 sm:px-9 lg:px-14 flex flex-col justify-between">
        {/* 1. Minimal Top Bar */}
        <header
          className="pointer-events-auto sanctuary-rise pt-4 sm:pt-6 lg:pt-7 pb-1 flex items-center justify-between gap-4 shrink-0"
          style={{ '--delay': '60ms' } as React.CSSProperties}
        >
          <div className="flex items-center gap-2.5 text-[#F5F7FA]">
            <AudioWaveMark className="w-[22px] h-[19px] text-[#F5F7FA]" />
            <span className="text-[16px] sm:text-[17px] font-semibold tracking-[-0.025em] text-[#F5F7FA]">
              Sangeetkar
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {serverStatus === 'waking' && (
              <span className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1 rounded-full frosted-airy text-[11px] sm:text-[11.5px] font-medium text-[#F5F7FA]/75">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
                <span className="sm:hidden">Waking…</span>
                <span className="hidden sm:inline">Waking audio server…</span>
              </span>
            )}

            {identity && (
              <button
                type="button"
                id="lobby-profile-capsule"
                onClick={() => setShowProfileModal(true)}
                className="frosted-anchor group flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full cursor-pointer transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.97]"
                title="Update display name"
              >
                <span className="relative inline-flex shrink-0">
                  {identity.avatar ? (
                    <img
                      src={identity.avatar}
                      alt={identity.username}
                      className="w-7 h-7 rounded-full object-cover ring-1 ring-white/20"
                    />
                  ) : (
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold text-white ring-1 ring-white/20 shadow-xs"
                      style={{
                        background: `linear-gradient(135deg, color-mix(in srgb, ${identity.avatarColor} 82%, #ffffff) 0%, ${identity.avatarColor} 62%, color-mix(in srgb, ${identity.avatarColor} 72%, #0B0E12) 100%)`,
                      }}
                      aria-hidden="true"
                    >
                      {avatarInitial}
                    </span>
                  )}
                  <span
                    className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5 items-center justify-center"
                    aria-hidden="true"
                  >
                    <span className="lobby-live-pulse absolute inline-flex h-full w-full rounded-full bg-emerald-400/70" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400 ring-[1.5px] ring-[#151B22]" />
                  </span>
                </span>

                <span className="text-[13px] font-semibold text-[#F5F7FA] max-w-[120px] truncate tracking-[-0.01em]">
                  {identity.username}
                </span>
                <Pencil
                  className="w-3.5 h-3.5 text-[#F5F7FA]/45 group-hover:text-[#F5F7FA] transition-colors duration-200"
                  strokeWidth={1.85}
                />
              </button>
            )}
          </div>
        </header>

        {/* Breathable Middle Air Space (Lets 3D Vinyl & Monumental Watermark Shine) */}
        <div className="flex-1 min-h-[140px] sm:min-h-[140px] lg:min-h-[160px]" aria-hidden="true" />

        {/* Lower Editorial Stage: Left Text Top-Aligned with Right Single Unified Action Module */}
        <main className="shrink-0 pb-6 sm:pb-8 lg:pb-10 flex flex-col lg:flex-row items-start justify-between gap-6 lg:gap-12">
          {/* 3. Lower-Left Editorial Copy ONLY (Aligned to the top of the right button card) */}
          <div
            className="pointer-events-auto sanctuary-rise flex flex-col items-start text-left max-w-[460px] lg:pt-1"
            style={{ '--delay': '140ms' } as React.CSSProperties}
          >
            <h1 className="text-[clamp(2.35rem,4.5vw,3.85rem)] tracking-[-0.03em] leading-[1.06] select-text">
              <span className="block font-semibold text-[#F5F7FA]">Listen together,</span>
              <span className="block font-light text-[#F5F7FA]/[0.68]">in real time.</span>
            </h1>
            <p className="text-[13.5px] sm:text-[14.5px] font-normal text-[#F5F7FA]/[0.68] mt-3.5 sm:mt-4 max-w-[40ch] leading-[1.6]">
              Ad-free synchronized listening rooms. Share one link and scrub, queue, and react together from anywhere.
            </p>
          </div>

          {/* 4. Lower-Right Unified Action Module (Concentric 30px outer / 16px pad / 14px inner controls) */}
          <section
            id="lobby-action-module"
            aria-label="Listening room actions"
            className="pointer-events-auto sanctuary-rise lobby-satin-card w-full sm:w-[424px] lg:w-[432px] rounded-[30px] p-4 flex flex-col gap-3.5 shrink-0"
            style={{ '--delay': '220ms' } as React.CSSProperties}
          >
            {/* Primary CTA: Full-width Luminous Soft-Alabaster Button (concentric 14px radius) */}
            <button
              type="button"
              id="lobby-start-room-btn"
              onClick={() => void createRoom()}
              disabled={isCreating || needsNickname}
              className="glass-cta w-full h-[50px] pl-3 pr-5 rounded-[14px] font-semibold text-[14.5px] tracking-[-0.01em] inline-flex items-center justify-center gap-3 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {isCreating ? (
                <>
                  <span className="w-7 h-7 rounded-full bg-[#0C1015]/10 flex items-center justify-center shrink-0">
                    <Loader2 className="w-4 h-4 animate-spin text-[#0C1015]" />
                  </span>
                  <span>Opening room…</span>
                </>
              ) : (
                <>
                  <span
                    className="w-7 h-7 rounded-full bg-[#0C1015] text-[#F2F5F8] flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <Play className="w-3 h-3 fill-[#F2F5F8] text-[#F2F5F8] translate-x-[0.5px]" />
                  </span>
                  <span className="whitespace-nowrap">Start a Listening Room</span>
                </>
              )}
            </button>

            {/* Quiet Low-Contrast Hairline Divider */}
            <div className="flex items-center gap-3.5 px-1">
              <div className="h-px flex-1 bg-white/[0.08]" aria-hidden="true" />
              <span className="text-[11.5px] font-medium text-[#F5F7FA]/45 tracking-[0.01em] whitespace-nowrap">
                or join a room
              </span>
              <div className="h-px flex-1 bg-white/[0.08]" aria-hidden="true" />
            </div>

            {/* Recessed Dark-Glass Join Input (concentric 14px outer / 5px pad / 9px submit) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                joinRoom(roomInput);
              }}
              className="glass-input rounded-[14px] p-[5px] pl-4 flex items-center gap-2"
            >
              <input
                id="lobby-join-room-input"
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                placeholder="Paste room code or invite link"
                aria-label="Paste room code or invite link"
                className="flex-1 min-w-0 bg-transparent py-1.5 text-[15px] sm:text-[13px] font-medium text-[#F5F7FA] placeholder:text-[#F5F7FA]/42 focus:outline-none focus-visible:outline-none font-mono-num select-text"
              />
              <button
                id="lobby-join-room-submit"
                type="submit"
                disabled={!hasValidInput}
                aria-label="Join room"
                className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer disabled:cursor-not-allowed ${
                  hasValidInput
                    ? 'bg-[#F2F5F8] text-[#0C1015] shadow-sm hover:scale-[1.04] active:scale-[0.95]'
                    : 'bg-white/[0.07] text-[#F5F7FA]/45'
                }`}
              >
                <ArrowRight className="w-4 h-4" strokeWidth={2} />
              </button>
            </form>

            {/* Recent Rooms Row with Tabular Counter */}
            <div className="pt-3.5 border-t border-white/[0.08] flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-[12px] font-medium text-[#F5F7FA]/56">Recent rooms</span>
                <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded-[8px] bg-white/[0.07] border border-white/[0.09] text-[#F5F7FA]/75">
                  {recentRooms.length}
                </span>
              </div>

              {recentRooms.length > 0 ? (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                  {recentRooms.map((code) => (
                    <RecentRoomChip
                      key={code}
                      code={code}
                      onSelect={(selectedCode) => navigate(`/room/${selectedCode}`)}
                    />
                  ))}
                </div>
              ) : (
                <p className="text-[12px] text-[#F5F7FA]/42 px-0.5">
                  Rooms you visit appear here for one-tap return.
                </p>
              )}
            </div>
          </section>
        </main>
      </div>

      {/* One-time Guest Nickname Modal */}
      {needsNickname && (
        <GuestNameModal
          title="Choose a nickname"
          subtitle="Zero accounts needed. Remembered on this device for every room you join."
          submitLabel="Start Listening"
          onSubmit={(nickname, color) => setGuestNickname(nickname, color)}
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
          onClose={() => setShowProfileModal(false)}
          onSubmit={(nickname, color) => {
            setGuestNickname(nickname, color);
            setShowProfileModal(false);
            showToast('Profile updated', 'success', 2000);
          }}
        />
      )}
    </div>
  );
};

export default Lobby;
