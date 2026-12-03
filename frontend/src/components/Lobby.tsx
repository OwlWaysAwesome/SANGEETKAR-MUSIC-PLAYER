import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  Radio,
} from 'lucide-react';
import { BACKEND_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import {
  CURATED_ARTWORKS,
  createShuffledArtworkOrder,
  rememberArtworkIndex,
} from '../data/curatedArtworks';
import { useLenisScroll } from '../hooks/useLenisScroll';
import { useToast } from './Toast';
import GuestNameModal from './GuestNameModal';
import AudioWaveMark from './lobby/AudioWaveMark';
import LiquidGlassStage, { type LiquidGlassController } from './lobby/LiquidGlassStage';
import RecentRoomChip from './lobby/RecentRoomChip';
import { useGlassSlab } from './lobby/useGlassSlab';

const RECENT_ROOMS_KEY = 'sangeetkar_recent_rooms';
const AMBIENT_SHUFFLE_MS = 22500;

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
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [recentRooms] = useState<string[]>(() => loadRecentRooms());
  const [webglReady, setWebglReady] = useState(true);
  const [shuffleTick, setShuffleTick] = useState(0);
  const [orbSpinCount, setOrbSpinCount] = useState(0);

  // Shuffled curated artwork sequence across visits and ambient intervals
  const [shuffleQueue, setShuffleQueue] = useState<number[]>(() => createShuffledArtworkOrder());
  const [queueCursor, setQueueCursor] = useState(0);
  const activeArtworkIndex = shuffleQueue[queueCursor] ?? 0;
  const activeArtwork = CURATED_ARTWORKS[activeArtworkIndex];

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const glassControllerRef = useRef<LiquidGlassController | null>(null);
  const ctaButtonRef = useRef<HTMLButtonElement | null>(null);

  useLenisScroll(scrollContainerRef, true);

  useEffect(() => {
    rememberArtworkIndex(activeArtworkIndex);
  }, [activeArtworkIndex]);

  const advanceAtmosphere = useCallback(
    (originX?: number, originY?: number, rippleStrength = 0.72) => {
      setQueueCursor((prevCursor) => {
        const nextCursor = prevCursor + 1;
        if (nextCursor < shuffleQueue.length) {
          return nextCursor;
        }
        const lastShown = shuffleQueue[prevCursor];
        setShuffleQueue(createShuffledArtworkOrder(lastShown));
        return 0;
      });
      glassControllerRef.current?.triggerRipple(originX, originY, rippleStrength);
    },
    [shuffleQueue]
  );

  // Ambient artwork shuffle every 22.5 seconds (resets cleanly on manual shift)
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        advanceAtmosphere(undefined, undefined, 0.45);
      }
    }, AMBIENT_SHUFFLE_MS);
    return () => window.clearInterval(timer);
  }, [advanceAtmosphere, shuffleTick]);

  const handleManualShuffle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setOrbSpinCount((c) => c + 1);
    setShuffleTick((t) => t + 1);
    advanceAtmosphere(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, 0.92);
  };

  // Register synchronized WebGL2 optical liquid glass surfaces
  const monolithSlab = useGlassSlab<HTMLDivElement>({
    id: 'monolith',
    controllerRef: glassControllerRef,
    style: 'monolith',
    radius: 32,
    order: 10,
  });

  const profileSlab = useGlassSlab<HTMLButtonElement>({
    id: 'profile-capsule',
    controllerRef: glassControllerRef,
    style: 'capsule',
    radius: 999,
    order: 12,
    active: Boolean(identity),
  });

  const logoutSlab = useGlassSlab<HTMLButtonElement>({
    id: 'logout-capsule',
    controllerRef: glassControllerRef,
    style: 'capsule',
    radius: 999,
    order: 13,
    active: Boolean(identity?.isDiscord),
  });

  const inputSlab = useGlassSlab<HTMLFormElement>({
    id: 'join-input',
    controllerRef: glassControllerRef,
    style: 'recessed',
    radius: 999,
    order: 20,
    elevated: isInputFocused || Boolean(roomInput.trim()),
  });

  const discordSlab = useGlassSlab<HTMLButtonElement>({
    id: 'discord-pill',
    controllerRef: glassControllerRef,
    style: 'indigo',
    radius: 999,
    order: 25,
    active: !identity?.isDiscord,
  });

  const wakingSlab = useGlassSlab<HTMLDivElement>({
    id: 'server-waking',
    controllerRef: glassControllerRef,
    style: 'capsule',
    radius: 999,
    order: 40,
    active: serverStatus === 'waking',
  });

  const shuffleOrbSlab = useGlassSlab<HTMLButtonElement>({
    id: 'atmosphere-orb',
    controllerRef: glassControllerRef,
    style: 'capsule',
    radius: 999,
    order: 50,
  });

  // Subtle magnetic lift & cursor-tracking inner caustic sheen on alabaster CTA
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
    el.style.setProperty('--mag-x', `${(nx * 2.4).toFixed(2)}px`);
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
      ref={scrollContainerRef}
      className="lobby-editorial h-[100dvh] w-full relative overflow-y-auto thin-scroll select-none"
      style={
        {
          '--lobby-glow': activeArtwork.glowHex,
          '--lobby-accent': activeArtwork.accentHex,
        } as React.CSSProperties
      }
    >
      {/* Living Veiled Artwork Canvas & Real-Time Optical Liquid Glass Layer */}
      {!webglReady && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none select-none z-0 overflow-hidden"
          style={{ background: activeArtwork.fallbackGradient }}
        >
          {CURATED_ARTWORKS.map((art, idx) => (
            <div
              key={art.id}
              className="absolute inset-[-12%] bg-cover bg-center transition-opacity duration-[2200ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                backgroundImage: `url(${art.src})`,
                opacity: idx === activeArtworkIndex ? 0.85 : 0,
                filter: 'blur(54px) saturate(135%) brightness(0.76)',
                transform: 'scale(1.16)',
              }}
            />
          ))}
        </div>
      )}
      <LiquidGlassStage
        activeIndex={activeArtworkIndex}
        controllerRef={glassControllerRef}
        onWebGLStatus={setWebglReady}
      />

      <div className="min-h-full w-full flex flex-col relative z-10">
        {/* Floating Weightless Edge-Aligned Top Bar */}
        <header className="lobby-reveal-chrome w-full max-w-[1380px] mx-auto px-6 sm:px-10 lg:px-14 pt-6 sm:pt-8 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 text-white">
            <AudioWaveMark className="w-[26px] h-[20px] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.28)]" />
            <span className="text-[16px] sm:text-[17px] font-semibold tracking-[-0.02em] text-white lobby-copy-shadow">
              Sangeetkar
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {identity && (
              <button
                ref={profileSlab.ref}
                type="button"
                id="lobby-profile-capsule"
                onClick={() => setShowProfileModal(true)}
                {...profileSlab.bindHover}
                className={`group flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full cursor-pointer transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.97] ${
                  webglReady ? 'bg-transparent' : 'lobby-fallback-capsule'
                }`}
                title="Change display name"
              >
                {identity.avatar ? (
                  <img
                    src={identity.avatar}
                    alt={identity.username}
                    className="w-7 h-7 rounded-full object-cover ring-1 ring-white/30"
                  />
                ) : (
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold text-white ring-1 ring-white/30 shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)]"
                    style={{ backgroundColor: identity.avatarColor }}
                  >
                    {identity.username.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="text-[13px] font-medium text-white/95 max-w-[128px] truncate tracking-[-0.005em]">
                  {identity.username}
                </span>
                <Pencil
                  className="w-3.5 h-3.5 text-white/55 group-hover:text-white/95 transition-colors duration-200"
                  strokeWidth={1.8}
                />
              </button>
            )}

            {identity?.isDiscord && (
              <button
                ref={logoutSlab.ref}
                type="button"
                id="lobby-discord-logout"
                onClick={logout}
                {...logoutSlab.bindHover}
                className={`w-10 h-10 rounded-full flex items-center justify-center text-white/70 hover:text-white cursor-pointer transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.95] ${
                  webglReady ? 'bg-transparent' : 'lobby-fallback-capsule'
                }`}
                title="Sign out of Discord"
                aria-label="Sign out of Discord"
              >
                <LogOut className="w-4 h-4" strokeWidth={1.8} />
              </button>
            )}
          </div>
        </header>

        {/* Editorial Gallery Stage */}
        <main className="flex-1 flex flex-col items-center justify-center px-5 sm:px-8 py-8 sm:py-10">
          <div className="w-full max-w-[520px] flex flex-col items-center">
            {/* Sculptural Editorial Hero Statement */}
            <div className="text-center mb-8 sm:mb-10">
              <h1 className="lobby-serif lobby-headline-shadow text-[54px] sm:text-[74px] md:text-[84px] text-white select-text">
                <span className="lobby-line-mask">
                  <span className="lobby-reveal-line-1">Listen together,</span>
                </span>
                <span className="lobby-line-mask">
                  <span className="lobby-reveal-line-2 italic text-white/94">in real time.</span>
                </span>
              </h1>
              <p className="lobby-reveal-sub lobby-copy-shadow text-[14px] sm:text-[15.5px] font-normal text-white/82 mt-5 max-w-[410px] mx-auto leading-[1.65] tracking-[-0.005em]">
                Ad-free synchronized listening rooms. Share one link and scrub, queue, and react together from anywhere.
              </p>
            </div>

            {/* Central Liquid Glass Monolith */}
            <div
              ref={monolithSlab.ref}
              id="lobby-liquid-monolith"
              {...monolithSlab.bindHover}
              className={`lobby-reveal-monolith w-full rounded-[28px] sm:rounded-[32px] p-6 sm:p-8 flex flex-col gap-5 sm:gap-6 ${
                webglReady ? 'bg-transparent' : 'lobby-fallback-monolith'
              }`}
            >
              {/* 1. Primary Alabaster-White CTA Pill */}
              <button
                ref={ctaButtonRef}
                type="button"
                id="lobby-start-room-btn"
                onClick={(e) => {
                  glassControllerRef.current?.triggerRipple(e.clientX, e.clientY, 0.85);
                  void createRoom();
                }}
                onPointerMove={handleCtaPointerMove}
                onPointerLeave={handleCtaPointerLeave}
                disabled={isCreating || needsNickname}
                className="lobby-alabaster-cta w-full h-[54px] px-6 rounded-full font-semibold text-[15px] tracking-[-0.01em] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {isCreating ? (
                  <>
                    <Loader2 className="w-[17px] h-[17px] animate-spin relative z-10" />
                    <span className="relative z-10">Opening room…</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-[17px] h-[17px] relative z-10" strokeWidth={2.25} />
                    <span className="relative z-10">Start a Listening Room</span>
                  </>
                )}
              </button>

              {/* 2. Join Room Divider & Recessed Clear-Glass Capsule */}
              <div className="flex flex-col gap-3.5">
                <div className="flex items-center gap-3.5 px-1">
                  <div className="h-px flex-1 bg-gradient-to-r from-transparent via-white/26 to-white/26" />
                  <span className="text-[12px] font-medium tracking-[0.02em] text-white/76 lobby-copy-shadow">
                    or join a room
                  </span>
                  <div className="h-px flex-1 bg-gradient-to-l from-transparent via-white/26 to-white/26" />
                </div>

                <form
                  ref={inputSlab.ref}
                  onSubmit={(e) => {
                    e.preventDefault();
                    joinRoom(roomInput);
                  }}
                  {...inputSlab.bindHover}
                  className={`rounded-full p-1.5 pl-5 flex items-center gap-2.5 transition-all duration-300 ${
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
                    className="flex-1 min-w-0 bg-transparent py-2.5 text-[14px] text-white placeholder:text-white/62 focus:outline-none focus-visible:outline-none tabular-nums tracking-[-0.005em] select-text"
                  />
                  <button
                    id="lobby-join-room-submit"
                    type="submit"
                    disabled={!hasValidInput}
                    aria-label="Join room"
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer disabled:cursor-not-allowed ${
                      hasValidInput
                        ? 'bg-white text-[#100f18] shadow-[0_6px_20px_-4px_rgba(255,255,255,0.55)] hover:scale-[1.04] active:scale-[0.95]'
                        : inputActive
                          ? 'bg-white/24 text-white/92'
                          : 'bg-white/14 text-white/65'
                    }`}
                  >
                    <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
                  </button>
                </form>
              </div>

              {/* 3. Recent Rooms Chips */}
              {recentRooms.length > 0 && (
                <div className="pt-4 border-t border-white/[0.16] flex flex-col gap-3">
                  <span className="text-[12px] font-medium tracking-[0.02em] text-white/76 lobby-copy-shadow px-0.5">
                    Recent rooms
                  </span>
                  <div className="flex flex-wrap gap-2">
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

              {/* 4. Optically Blended Translucent Indigo Discord Glass Pill */}
              {!identity?.isDiscord && (
                <div className={recentRooms.length > 0 ? 'pt-1' : 'pt-4 border-t border-white/[0.16]'}>
                  <button
                    ref={discordSlab.ref}
                    type="button"
                    id="lobby-discord-signin-btn"
                    onClick={(e) => {
                      glassControllerRef.current?.triggerRipple(e.clientX, e.clientY, 0.65);
                      if (discordAuthEnabled) {
                        loginWithDiscord('/');
                      } else {
                        showToast('Discord sign-in is not configured on this server yet.', 'info', 3200);
                      }
                    }}
                    {...discordSlab.bindHover}
                    className={`w-full h-[46px] px-5 rounded-full text-[13px] font-medium tracking-[-0.005em] text-white/96 hover:text-white flex items-center justify-center gap-2.5 cursor-pointer transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.985] ${
                      webglReady ? 'bg-transparent' : 'lobby-fallback-indigo'
                    }`}
                  >
                    <svg className="w-[17px] h-[17px] shrink-0 text-[#dce0ff]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                    </svg>
                    <span>Sign in with Discord to save playlists</span>
                  </button>
                </div>
              )}
            </div>

            {/* Quiet Server Waking Indicator */}
            {serverStatus === 'waking' && (
              <div
                ref={wakingSlab.ref}
                className={`mt-5 px-4 py-1.5 rounded-full flex items-center gap-2 text-[12px] text-amber-100/92 ${
                  webglReady ? 'bg-transparent' : 'lobby-fallback-capsule'
                }`}
              >
                <Radio className="w-3.5 h-3.5 animate-pulse text-amber-200" />
                <span>Waking audio server in the background…</span>
              </div>
            )}
          </div>
        </main>

        {/* Minimal Editorial Footer Strip */}
        <footer className="lobby-reveal-chrome w-full max-w-[1380px] mx-auto px-6 sm:px-14 pb-6 sm:pb-7 pt-2 flex flex-col sm:flex-row items-center justify-center gap-x-4 gap-y-1.5 text-[12px] tracking-[0.01em] text-white/80 lobby-copy-shadow shrink-0">
          <span>Clock-synced playback</span>
          <span aria-hidden="true" className="hidden sm:inline text-white/50">
            ·
          </span>
          <span>YouTube, Spotify &amp; Apple Music links</span>
          <span aria-hidden="true" className="hidden sm:inline text-white/50">
            ·
          </span>
          <span>Synced lyrics &amp; live reactions</span>
        </footer>
      </div>

      {/* Discreet Corner Atmosphere Shuffle Orb */}
      <button
        ref={shuffleOrbSlab.ref}
        type="button"
        id="lobby-atmosphere-shuffle"
        onClick={handleManualShuffle}
        {...shuffleOrbSlab.bindHover}
        aria-label="Shift atmosphere"
        title="Shift atmosphere"
        className={`lobby-reveal-chrome fixed bottom-5 right-5 sm:bottom-7 sm:right-8 z-20 w-10 h-10 rounded-full flex items-center justify-center text-white/78 hover:text-white cursor-pointer transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.06] active:scale-[0.94] ${
          webglReady ? 'bg-transparent' : 'lobby-fallback-capsule'
        }`}
      >
        <svg
          viewBox="0 0 20 20"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="w-[15px] h-[15px] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ transform: `rotate(${orbSpinCount * 90}deg)` }}
        >
          <path
            d="M10 2.25C10.55 6.45 13.55 9.45 17.75 10C13.55 10.55 10.55 13.55 10 17.75C9.45 13.55 6.45 10.55 2.25 10C6.45 9.45 9.45 6.45 10 2.25Z"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="10" r="1.35" fill="currentColor" opacity="0.85" />
        </svg>
      </button>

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
  );
};

export default Lobby;
