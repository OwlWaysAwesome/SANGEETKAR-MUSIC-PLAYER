import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2, Pencil, Play } from 'lucide-react';
import { BACKEND_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import {
  CURATED_ARTWORKS,
  pickRandomArtworkIndex,
  rememberArtworkIndex,
} from '../data/curatedArtworks';
import { useToast } from './Toast';
import GuestNameModal from './GuestNameModal';
import AcousticGlassPrism from './lobby/AcousticGlassPrism';
import AudioWaveMark from './lobby/AudioWaveMark';
import LiquidGlassStage, { type LiquidGlassController } from './lobby/LiquidGlassStage';
import RecentRoomChip from './lobby/RecentRoomChip';
import { useGlassSlab } from './lobby/useGlassSlab';

const RECENT_ROOMS_KEY = 'sangeetkar_recent_rooms';
const AUTO_ROTATE_MS = 22000;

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
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [recentRooms] = useState<string[]>(() => loadRecentRooms());
  const [webglReady, setWebglReady] = useState(true);

  // Automatic random artwork selection on load and silent 22-second rotation
  const [activeArtworkIndex, setActiveArtworkIndex] = useState<number>(() =>
    pickRandomArtworkIndex()
  );
  const activeArtwork = CURATED_ARTWORKS[activeArtworkIndex];

  const glassControllerRef = useRef<LiquidGlassController | null>(null);
  const ctaButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    rememberArtworkIndex(activeArtworkIndex);
  }, [activeArtworkIndex]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        setActiveArtworkIndex((prev) => pickRandomArtworkIndex(prev));
      }
    }, AUTO_ROTATE_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Register Tier 2 Smoked Obsidian Liquid Glass surfaces with the WebGL2 engine
  const profileSlab = useGlassSlab<HTMLButtonElement>({
    id: 'profile-capsule',
    controllerRef: glassControllerRef,
    style: 'smoked',
    radius: 999,
    order: 12,
    active: Boolean(identity),
  });

  const consoleDockSlab = useGlassSlab<HTMLDivElement>({
    id: 'console-dock',
    controllerRef: glassControllerRef,
    style: 'smoked',
    radius: 28,
    order: 15,
  });

  const inputSlab = useGlassSlab<HTMLFormElement>({
    id: 'join-input',
    controllerRef: glassControllerRef,
    style: 'recessed',
    radius: 999,
    order: 22,
    elevated: isInputFocused || Boolean(roomInput.trim()),
  });

  // Subtle magnetic lift & cursor-tracking caustic sheen on the alabaster transport button
  const handleCtaPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = ctaButtonRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const rx = e.clientX - rect.left;
    const ry = e.clientY - rect.top;
    const nx = (rx / rect.width - 0.5) * 2;
    const ny = (ry / rect.height - 0.5) * 2;
    el.style.setProperty('--cta-x', `${rx.toFixed(1)}px`);
    el.style.setProperty('--cta-y', `${ry.toFixed(1)}px`);
    el.style.setProperty('--mag-x', `${(nx * 2.5).toFixed(2)}px`);
    el.style.setProperty('--mag-y', `${(ny * 1.6).toFixed(2)}px`);
  };

  const handleCtaPointerLeave = () => {
    const el = ctaButtonRef.current;
    if (!el) return;
    el.style.setProperty('--mag-x', '0px');
    el.style.setProperty('--mag-y', '0px');
  };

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
  const inputActive = isInputFocused || hasValidInput;

  return (
    <div
      className="lobby-editorial h-[100dvh] w-full relative overflow-hidden select-none bg-[#06070c]"
      style={
        {
          '--lobby-glow': activeArtwork.glowHex,
          '--lobby-accent': activeArtwork.accentHex,
        } as React.CSSProperties
      }
    >
      {/* Graceful darkroom veiled artwork fallback when WebGL2 is unavailable */}
      {!webglReady && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none select-none z-0 overflow-hidden"
          style={{ background: activeArtwork.fallbackGradient }}
        >
          {CURATED_ARTWORKS.map((art, idx) => (
            <div
              key={art.id}
              className="absolute inset-[-12%] bg-cover bg-center transition-opacity duration-[4000ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                backgroundImage: `url(${art.src})`,
                opacity: idx === activeArtworkIndex ? 0.56 : 0,
                filter: 'blur(44px) saturate(140%) brightness(0.68)',
                transform: 'scale(1.18)',
              }}
            />
          ))}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 56% 52% at 68% 45%, transparent 0%, rgba(6, 7, 12, 0.72) 66%, rgba(5, 6, 10, 0.94) 100%)',
            }}
          />
        </div>
      )}

      {/* Living Darkroom Art Stage & Two-Tier Optical Liquid Glass WebGL2 Canvas */}
      <LiquidGlassStage
        activeIndex={activeArtworkIndex}
        controllerRef={glassControllerRef}
        onWebGLStatus={setWebglReady}
      />

      {/* Locked Single-Viewport 100dvh Editorial Sanctuary */}
      <div className="relative z-10 h-full w-full max-w-[1320px] mx-auto px-5 sm:px-9 lg:px-14 flex flex-col justify-between">
        {/* 1. Floating Weightless Top Bar */}
        <header className="lobby-reveal-chrome pt-4 sm:pt-6 lg:pt-7 pb-1 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 text-white">
            <AudioWaveMark className="w-[22px] h-[19px] text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.55)]" />
            <span className="text-[16px] sm:text-[17px] font-semibold tracking-[-0.02em] text-white lobby-copy-shadow">
              Sangeetkar
            </span>
          </div>

          <div className="flex items-center gap-3">
            {serverStatus === 'waking' && (
              <span className="hidden sm:inline-flex items-center gap-2 text-[11.5px] font-medium text-amber-200/90 lobby-copy-shadow">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" aria-hidden="true" />
                <span>Waking audio server…</span>
              </span>
            )}

            {identity && (
              <button
                ref={profileSlab.ref}
                type="button"
                id="lobby-profile-capsule"
                onClick={() => setShowProfileModal(true)}
                {...profileSlab.bindHover}
                className={`group flex items-center gap-2.5 pl-2.5 pr-3.5 py-1.5 rounded-full cursor-pointer transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.97] ${
                  webglReady ? 'bg-transparent' : 'lobby-fallback-smoked'
                }`}
                title="Change display name"
              >
                {identity.avatar ? (
                  <img
                    src={identity.avatar}
                    alt={identity.username}
                    className="w-5 h-5 rounded-full object-cover ring-1 ring-white/30"
                  />
                ) : (
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-white/25"
                    style={{
                      backgroundColor: identity.avatarColor,
                      boxShadow: `0 0 10px ${identity.avatarColor}`,
                    }}
                    aria-hidden="true"
                  />
                )}
                <span className="text-[13px] font-medium text-white max-w-[120px] truncate tracking-[-0.005em]">
                  {identity.username}
                </span>
                <Pencil
                  className="w-3.5 h-3.5 text-white/60 group-hover:text-white transition-colors duration-200"
                  strokeWidth={1.8}
                />
              </button>
            )}
          </div>
        </header>

        {/* 2. Asymmetric Editorial Hero & Pure Optical Crystal Acoustic Lens */}
        <main className="flex-1 min-h-0 flex items-center py-2 sm:py-4">
          <div className="w-full grid grid-cols-1 lg:grid-cols-[1.18fr_0.82fr] items-center gap-5 sm:gap-7 lg:gap-12">
            {/* Left Side: Generous Negative Space & Sculptural Serif Headline */}
            <div className="lobby-hero-aura flex flex-col items-start text-left max-w-[580px]">
              <h1 className="lobby-serif lobby-headline-shadow text-[clamp(3.05rem,7.6vw,6.2rem)] text-white select-text">
                <span className="lobby-line-mask">
                  <span className="lobby-reveal-line-1">Listen together,</span>
                </span>
                <span className="lobby-line-mask">
                  <span className="lobby-reveal-line-2 italic text-white/95">in real time.</span>
                </span>
              </h1>
              <p className="lobby-reveal-sub lobby-copy-shadow text-[14px] sm:text-[15.5px] lg:text-[16px] font-normal text-white/88 mt-3.5 sm:mt-5 max-w-[440px] leading-[1.62] tracking-[-0.005em]">
                Ad-free synchronized listening rooms. Share one link and scrub, queue, and react together from anywhere.
              </p>
            </div>

            {/* Right Side: Floating Pure Optical Crystal Acoustic Lens */}
            <div className="w-full flex items-center justify-center lg:justify-end">
              <AcousticGlassPrism
                controllerRef={glassControllerRef}
                webglReady={webglReady}
              />
            </div>
          </div>
        </main>

        {/* 3. Lower Stage: Hi-Fi Smoked Obsidian Liquid Glass Transport Console Dock */}
        <section
          aria-label="Listening room controls"
          className="lobby-reveal-dock shrink-0 pb-2.5 sm:pb-3.5"
        >
          <div
            ref={consoleDockSlab.ref}
            id="lobby-console-dock"
            {...consoleDockSlab.bindHover}
            className={`w-full rounded-[24px] sm:rounded-[28px] p-3.5 sm:p-5 flex flex-col ${
              webglReady ? 'bg-transparent' : 'lobby-fallback-smoked'
            }`}
          >
            {/* Top Row: Primary Alabaster Transport Pill + Recessed Dark-Crystal Join Bar */}
            <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] items-center gap-3 sm:gap-4">
              <button
                ref={ctaButtonRef}
                type="button"
                id="lobby-start-room-btn"
                onClick={(e) => {
                  glassControllerRef.current?.triggerRipple(e.clientX, e.clientY, 0.86);
                  void createRoom();
                }}
                onPointerMove={handleCtaPointerMove}
                onPointerLeave={handleCtaPointerLeave}
                disabled={isCreating || needsNickname}
                className="lobby-alabaster-cta w-full md:w-auto h-[48px] sm:h-[52px] px-6 sm:px-7 rounded-full font-semibold text-[14.5px] sm:text-[15px] tracking-[-0.012em] flex items-center justify-center gap-3 cursor-pointer shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {isCreating ? (
                  <>
                    <Loader2 className="w-[17px] h-[17px] animate-spin relative z-10" />
                    <span className="relative z-10">Opening room…</span>
                  </>
                ) : (
                  <>
                    <span
                      className="relative z-10 w-6 h-6 rounded-full bg-[#0b0c12]/[0.09] flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <Play className="w-3 h-3 fill-[#0b0c12] text-[#0b0c12] translate-x-[0.5px]" />
                    </span>
                    <span className="relative z-10">Start a Listening Room</span>
                  </>
                )}
              </button>

              <form
                ref={inputSlab.ref}
                onSubmit={(e) => {
                  e.preventDefault();
                  joinRoom(roomInput);
                }}
                {...inputSlab.bindHover}
                className={`w-full h-[48px] sm:h-[52px] rounded-full p-1.5 pl-5 flex items-center gap-2.5 transition-all duration-300 ${
                  webglReady ? 'bg-transparent' : 'lobby-fallback-recessed'
                }`}
              >
                <input
                  id="lobby-join-room-input"
                  type="text"
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value)}
                  onFocus={() => setIsInputFocused(true)}
                  onBlur={() => setIsInputFocused(false)}
                  placeholder="Paste room code or invite link"
                  aria-label="Paste room code or invite link"
                  className="flex-1 min-w-0 bg-transparent text-[14px] text-white placeholder:text-white/70 focus:outline-none focus-visible:outline-none tabular-nums tracking-[-0.005em] select-text"
                />
                <button
                  id="lobby-join-room-submit"
                  type="submit"
                  disabled={!hasValidInput}
                  aria-label="Join room"
                  className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer disabled:cursor-not-allowed ${
                    hasValidInput
                      ? 'bg-white text-[#0b0c12] shadow-[0_6px_20px_-4px_rgba(255,255,255,0.6)] hover:scale-[1.04] active:scale-[0.95]'
                      : inputActive
                        ? 'bg-white/24 text-white'
                        : 'bg-white/12 text-white/72'
                  }`}
                >
                  <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
                </button>
              </form>
            </div>

            {/* Bottom Row: Recent Rooms Audio Strip */}
            {recentRooms.length > 0 && (
              <div className="mt-3.5 pt-3.5 border-t border-white/[0.12] flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="text-[12px] font-medium tracking-[0.015em] text-white/80 shrink-0 pl-1">
                  Recent rooms
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {recentRooms.map((code, index) => (
                    <RecentRoomChip
                      key={code}
                      code={code}
                      index={index}
                      controllerRef={glassControllerRef}
                      webglReady={webglReady}
                      onSelect={(selectedCode) => navigate(`/room/${selectedCode}`)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 4. Anchored Capability Footer Inside 100dvh Safe Area */}
        <footer className="lobby-reveal-chrome pt-1 pb-[max(0.95rem,env(safe-area-inset-bottom))] flex flex-col sm:flex-row items-center justify-center gap-x-3.5 gap-y-0.5 text-[11.5px] sm:text-[12px] tracking-[0.01em] text-white/78 lobby-copy-shadow shrink-0 text-center">
          <span>Clock-synced playback</span>
          <span aria-hidden="true" className="hidden sm:inline text-white/45">
            ·
          </span>
          <span>YouTube, Spotify &amp; Apple Music links</span>
          <span aria-hidden="true" className="hidden sm:inline text-white/45">
            ·
          </span>
          <span>Synced lyrics &amp; live reactions</span>
        </footer>
      </div>

      {/* One-time Guest Nickname Modal (Zero Discord / Social Clutter) */}
      {needsNickname && (
        <GuestNameModal
          title="Choose a nickname"
          subtitle="Zero accounts needed. Remembered on this device for every room you join."
          submitLabel="Start Listening"
          discordAuthEnabled={false}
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
          discordAuthEnabled={false}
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
