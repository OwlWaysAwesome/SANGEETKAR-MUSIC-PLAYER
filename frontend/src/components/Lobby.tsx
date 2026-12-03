import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Headphones, Loader2, Mic2, Pencil, Play } from 'lucide-react';
import { BACKEND_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import GuestNameModal from './GuestNameModal';
import AudioWaveMark from './lobby/AudioWaveMark';
import RecentRoomChip from './lobby/RecentRoomChip';
import SculpturalVinylHero from './lobby/SculpturalVinylHero';

const RECENT_ROOMS_KEY = 'sangeetkar_recent_rooms';

const AMBIENT_LISTENER_TONES = [
  { initial: 'A', bg: '#6C8EA4' },
  { initial: 'M', bg: '#8FA79C' },
  { initial: 'R', bg: '#B49386' },
];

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
    serverStatus,
    setGuestNickname,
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
    <div className="h-[100dvh] w-full relative overflow-hidden select-none text-[#16222E]">
      {/* Layer 1: Serene Misty Daylight Atmospheric Canvas */}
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
        <span className="sanctuary-watermark-font watermark-fade-mask uppercase text-white/[0.64] text-[15.2vw] sm:text-[14.2vw] lg:text-[13.6vw] xl:text-[12.8vw] leading-[0.86] whitespace-nowrap select-none">
          SANGEETKAR
        </span>
      </div>

      {/* Layer 3: Sculptural Floating Vinyl Disc Overlapping Watermark & Lower Frosted Cards */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-[9.5vh] sm:top-[13vh] lg:top-[14vh] z-[2] flex justify-center"
      >
        <SculpturalVinylHero className="w-[186px] h-[186px] sm:w-[340px] sm:h-[340px] lg:w-[436px] lg:h-[436px] xl:w-[474px] xl:h-[474px]" />
      </div>

      {/* Foreground Locked 100dvh Editorial Sanctuary Shell */}
      <div className="relative z-10 h-full w-full max-w-[1360px] mx-auto px-5 sm:px-9 lg:px-14 flex flex-col justify-between">
        {/* Floating Minimal Header */}
        <header
          className="sanctuary-rise pt-4 sm:pt-6 lg:pt-7 pb-1 flex items-center justify-between gap-4 shrink-0"
          style={{ '--delay': '60ms' } as React.CSSProperties}
        >
          <div className="flex items-center gap-2.5 text-[#16222E]">
            <AudioWaveMark className="w-[22px] h-[19px] text-[#16222E]" />
            <span className="text-[16px] sm:text-[17px] font-semibold tracking-[-0.025em] text-[#16222E]">
              Sangeetkar
            </span>
          </div>

          <div className="flex items-center gap-3">
            {serverStatus === 'waking' && (
              <span className="hidden sm:inline-flex items-center gap-2 px-3 py-1 rounded-full frosted-airy text-[11.5px] font-medium text-[#3F5467]">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" aria-hidden="true" />
                <span>Waking audio server…</span>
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
                      className="w-7 h-7 rounded-full object-cover ring-1 ring-white"
                    />
                  ) : (
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold text-white ring-1 ring-white/90 shadow-xs"
                      style={{
                        background: `linear-gradient(135deg, color-mix(in srgb, ${identity.avatarColor} 80%, #ffffff) 0%, ${identity.avatarColor} 62%, color-mix(in srgb, ${identity.avatarColor} 78%, #16222E) 100%)`,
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
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500 ring-[1.5px] ring-white" />
                  </span>
                </span>

                <span className="text-[13px] font-semibold text-[#16222E] max-w-[120px] truncate tracking-[-0.01em]">
                  {identity.username}
                </span>
                <Pencil
                  className="w-3.5 h-3.5 text-[#627789] group-hover:text-[#16222E] transition-colors duration-200"
                  strokeWidth={1.85}
                />
              </button>
            )}
          </div>
        </header>

        {/* Breathable Middle Air Space (Lets Sculptural Vinyl & Monumental Watermark Shine) */}
        <div className="flex-1 min-h-[48px] sm:min-h-[90px] lg:min-h-[140px]" aria-hidden="true" />

        {/* Lower Editorial Stage: Left Headline & Primary CTA + Right Frosted Trio */}
        <main className="shrink-0 pb-5 sm:pb-7 lg:pb-9 flex flex-col lg:grid lg:grid-cols-[minmax(280px,0.88fr)_minmax(0,1.32fr)] items-stretch lg:items-end gap-5 sm:gap-6 lg:gap-10">
          {/* Lower-Left: Editorial Copy & Primary Action */}
          <div
            className="sanctuary-rise flex flex-col items-start text-left"
            style={{ '--delay': '140ms' } as React.CSSProperties}
          >
            <h1 className="text-[clamp(2.25rem,4.4vw,3.65rem)] tracking-[-0.035em] leading-[1.03] text-[#16222E] select-text">
              <span className="block font-semibold text-[#16222E]">Listen together,</span>
              <span className="block font-light text-[#364C60]">in real time.</span>
            </h1>
            <p className="text-[13.5px] sm:text-[14.5px] font-normal text-[#3F5467] mt-3 sm:mt-4 max-w-[38ch] leading-[1.6]">
              Ad-free synchronized listening rooms. Share one link and scrub, queue, and react together from anywhere.
            </p>

            <div className="mt-4 sm:mt-6 flex items-center gap-3">
              <button
                type="button"
                id="lobby-start-room-btn"
                onClick={() => void createRoom()}
                disabled={isCreating || needsNickname}
                className="glass-cta h-[48px] sm:h-[52px] pl-2.5 pr-6 rounded-full font-semibold text-[14px] sm:text-[14.5px] tracking-[-0.01em] inline-flex items-center gap-3 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {isCreating ? (
                  <>
                    <span className="w-8 h-8 rounded-full bg-white/16 flex items-center justify-center shrink-0">
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                    </span>
                    <span>Opening room…</span>
                  </>
                ) : (
                  <>
                    <span
                      className="w-8 h-8 rounded-full bg-white text-[#16222E] flex items-center justify-center shrink-0 shadow-xs"
                      aria-hidden="true"
                    >
                      <Play className="w-3.5 h-3.5 fill-[#16222E] text-[#16222E] translate-x-[0.5px]" />
                    </span>
                    <span className="whitespace-nowrap">Start a Listening Room</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Lower-Right: Floating Room Charm Pill + Three Harmonized Frosted Cards */}
          <div className="flex flex-col gap-3 sm:gap-3.5 min-w-0">
            {/* Subtle Floating Frosted Presence Pill */}
            <div
              className="sanctuary-rise hidden sm:flex justify-end"
              style={{ '--delay': '190ms' } as React.CSSProperties}
            >
              <div className="frosted-airy inline-flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full">
                <div className="flex -space-x-1.5" aria-hidden="true">
                  {AMBIENT_LISTENER_TONES.map((item) => (
                    <span
                      key={item.initial}
                      className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold text-white ring-2 ring-white/80"
                      style={{ backgroundColor: item.bg }}
                    >
                      {item.initial}
                    </span>
                  ))}
                </div>
                <span className="text-[12px] font-medium text-[#2A3D4F] tracking-[-0.005em]">
                  Clock-synced rooms
                </span>
              </div>
            </div>

            {/* Three Harmonized Frosted Glass Cards Overlapping Blurred Lower Vinyl Arc */}
            <div
              className="sanctuary-rise grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.16fr_1.1fr_0.94fr] items-stretch lg:items-end gap-3 sm:gap-3.5"
              style={{ '--delay': '250ms' } as React.CSSProperties}
            >
              {/* Card 1: Airy Frosted Glass — Join a Room */}
              <div
                id="lobby-join-card"
                className="frosted-airy rounded-[24px] p-4 sm:p-5 flex flex-col justify-between gap-3.5 min-h-[138px] lg:min-h-[164px]"
              >
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#4A5E70]">
                    Join a Room
                  </span>
                  <p className="text-[12.5px] text-[#3F5467] mt-1 leading-snug">
                    Enter a room code or invite link to jump right in.
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    joinRoom(roomInput);
                  }}
                  className="glass-input rounded-full p-1 pl-3.5 flex items-center gap-1.5"
                >
                  <input
                    id="lobby-join-room-input"
                    type="text"
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value)}
                    placeholder="Room code or invite link"
                    aria-label="Room code or invite link"
                    className="flex-1 min-w-0 bg-transparent py-1.5 text-[12.5px] font-medium text-[#16222E] placeholder:text-[#6B7F92] focus:outline-none focus-visible:outline-none font-mono-num select-text"
                  />
                  <button
                    id="lobby-join-room-submit"
                    type="submit"
                    disabled={!hasValidInput}
                    aria-label="Join room"
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer disabled:cursor-not-allowed ${
                      hasValidInput
                        ? 'bg-[#16222E] text-white shadow-sm hover:scale-[1.04] active:scale-[0.95]'
                        : 'bg-[#16222E]/[0.08] text-[#526577]'
                    }`}
                  >
                    <ArrowRight className="w-4 h-4" strokeWidth={2} />
                  </button>
                </form>
              </div>

              {/* Card 2: Luminous Milky-White Anchor Card — Recent Rooms (Elevated Taller Anchor) */}
              <div
                id="lobby-recent-card"
                className="frosted-anchor rounded-[24px] p-4 sm:p-5 flex flex-col justify-between gap-3.5 min-h-[146px] lg:min-h-[188px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#16222E]">
                      Recent Rooms
                    </h2>
                    <p className="text-[12px] text-[#526577] mt-0.5">
                      Return to a live session in one tap
                    </p>
                  </div>
                </div>

                {recentRooms.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {recentRooms.map((code) => (
                      <RecentRoomChip
                        key={code}
                        code={code}
                        onSelect={(selectedCode) => navigate(`/room/${selectedCode}`)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#16222E]/[0.035] border border-[#16222E]/[0.06] px-3.5 py-3">
                    <p className="text-[12px] text-[#526577] leading-relaxed">
                      Rooms you join appear here automatically for quick return.
                    </p>
                  </div>
                )}
              </div>

              {/* Card 3: Airy Frosted Glass — Built for Music */}
              <div
                id="lobby-music-card"
                className="frosted-airy hidden lg:flex rounded-[24px] p-5 flex-col justify-between gap-3 min-h-[164px]"
              >
                <div className="flex items-center gap-2 text-[#16222E]">
                  <span className="w-8 h-8 rounded-full bg-white/55 border border-white/80 flex items-center justify-center shrink-0">
                    <Headphones className="w-4 h-4 text-[#16222E]" strokeWidth={1.7} />
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#4A5E70]">
                    Built for Music
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  <p className="text-[12.5px] font-medium text-[#16222E] leading-snug">
                    YouTube, Spotify &amp; Apple Music links
                  </p>
                  <div className="flex items-center gap-1.5 text-[12px] text-[#4A5E70]">
                    <Mic2 className="w-3.5 h-3.5 shrink-0 text-[#526577]" strokeWidth={1.7} />
                    <span>Synced lyrics &amp; live reactions</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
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
            showToast('Nickname saved', 'success', 2000);
          }}
        />
      )}
    </div>
  );
};

export default Lobby;
