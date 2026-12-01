import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { BACKEND_URL } from '../config';
import { reconnectSocketWithAuth } from '../lib/socket';

export interface DiscordUser {
  id: string;
  discordId: string;
  username: string;
  avatar: string | null;
}

export interface GuestProfile {
  guestId: string;
  nickname: string;
  avatarColor: string;
}

export interface ActiveIdentity {
  id: string;
  username: string;
  avatar: string | null;
  avatarColor: string;
  isGuest: boolean;
  isDiscord: boolean;
}

export type ServerStatus = 'checking' | 'online' | 'waking';

const GUEST_STORAGE_KEY = 'sangeetkar_guest_profile';
const AVATAR_PALETTE = [
  '#d98b48',
  '#4e9f78',
  '#5a88c8',
  '#c96b6b',
  '#b89c4a',
  '#519da3',
  '#c77952',
  '#7c9a5e',
];

function randomColor(): string {
  return AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];
}

function createGuestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `guest-${crypto.randomUUID()}`;
  }
  return `guest-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function loadGuestProfile(): GuestProfile | null {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.guestId === 'string' && typeof parsed.nickname === 'string' && parsed.nickname.trim()) {
      return {
        guestId: parsed.guestId,
        nickname: parsed.nickname.trim(),
        avatarColor: parsed.avatarColor || randomColor(),
      };
    }
  } catch {
    // Ignore corrupt storage
  }
  return null;
}

interface AuthContextType {
  /** Logged-in Discord user (optional) */
  user: DiscordUser | null;
  /** Persistent guest profile stored in localStorage */
  guestProfile: GuestProfile | null;
  /** Resolved active identity (Discord if connected, otherwise Guest) */
  identity: ActiveIdentity | null;
  /** True if user has neither Discord auth nor a saved guest nickname yet */
  needsNickname: boolean;
  isAuthenticated: boolean;
  loading: boolean;
  discordAuthEnabled: boolean;
  directStreamAvailable: boolean;
  serverStatus: ServerStatus;
  setGuestNickname: (nickname: string, avatarColor?: string) => GuestProfile;
  loginWithDiscord: (returnTo?: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  guestProfile: null,
  identity: null,
  needsNickname: false,
  isAuthenticated: false,
  loading: true,
  discordAuthEnabled: false,
  directStreamAvailable: false,
  serverStatus: 'checking',
  setGuestNickname: () => ({ guestId: '', nickname: '', avatarColor: AVATAR_PALETTE[0] }),
  loginWithDiscord: () => {},
  logout: () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<DiscordUser | null>(null);
  const [guestProfile, setGuestProfile] = useState<GuestProfile | null>(() => loadGuestProfile());
  const [loading, setLoading] = useState(true);
  const [discordAuthEnabled, setDiscordAuthEnabled] = useState(false);
  const [directStreamAvailable, setDirectStreamAvailable] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerStatus>('checking');

  // Check backend health (detects free-tier cold start gracefully)
  useEffect(() => {
    let cancelled = false;
    const wakingTimer = setTimeout(() => {
      if (!cancelled) setServerStatus((s) => (s === 'checking' ? 'waking' : s));
    }, 2200);

    const checkHealth = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/api/health`, {
          headers: { 'ngrok-skip-browser-warning': 'true' },
        });
        if (!cancelled && res.ok) {
          const data = await res.json();
          setDiscordAuthEnabled(Boolean(data.discordAuthEnabled));
          setDirectStreamAvailable(Boolean(data.directStreamAvailable));
          setServerStatus('online');
        }
      } catch {
        if (!cancelled) setServerStatus('waking');
      } finally {
        clearTimeout(wakingTimer);
      }
    };

    checkHealth();
    return () => {
      cancelled = true;
      clearTimeout(wakingTimer);
    };
  }, []);

  // Optional Discord session hydration (never blocks guest usage!)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenFromUrl = params.get('token');

    if (tokenFromUrl) {
      localStorage.setItem('auth_token', tokenFromUrl);
      params.delete('token');
      const remaining = params.toString();
      const cleanUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`;
      window.history.replaceState({}, document.title, cleanUrl);
      reconnectSocketWithAuth();
    }

    const currentToken = localStorage.getItem('auth_token');
    if (!currentToken) {
      setLoading(false);
      return;
    }

    fetch(`${BACKEND_URL}/api/auth/me`, {
      headers: {
        'ngrok-skip-browser-warning': 'true',
        Authorization: `Bearer ${currentToken}`,
      },
    })
      .then((res) => {
        if (res.ok) {
          return res.json().then((data: DiscordUser) => {
            setUser(data);
          });
        }
        localStorage.removeItem('auth_token');
      })
      .catch(() => {
        // Keep token intact on temporary network/cold-start hiccup
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const setGuestNickname = useCallback((nickname: string, avatarColor?: string): GuestProfile => {
    const trimmed = nickname.trim().slice(0, 28);
    const existing = loadGuestProfile();
    const profile: GuestProfile = {
      guestId: existing?.guestId || createGuestId(),
      nickname: trimmed || 'Listener',
      avatarColor: avatarColor || existing?.avatarColor || randomColor(),
    };
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(profile));
    setGuestProfile(profile);
    return profile;
  }, []);

  const loginWithDiscord = useCallback((returnTo?: string) => {
    const path = returnTo || window.location.pathname;
    window.location.href = `${BACKEND_URL}/api/auth/discord?returnTo=${encodeURIComponent(path)}`;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('auth_token');
    setUser(null);
    reconnectSocketWithAuth();
  }, []);

  const identity: ActiveIdentity | null = useMemo(() => {
    if (user) {
      return {
        id: user.id,
        username: user.username,
        avatar: user.avatar,
        avatarColor: guestProfile?.avatarColor || AVATAR_PALETTE[0],
        isGuest: false,
        isDiscord: true,
      };
    }
    if (guestProfile) {
      return {
        id: guestProfile.guestId,
        username: guestProfile.nickname,
        avatar: null,
        avatarColor: guestProfile.avatarColor,
        isGuest: true,
        isDiscord: false,
      };
    }
    return null;
  }, [user, guestProfile]);

  const needsNickname = !loading && !identity;

  return (
    <AuthContext.Provider
      value={{
        user,
        guestProfile,
        identity,
        needsNickname,
        isAuthenticated: Boolean(user),
        loading,
        discordAuthEnabled,
        directStreamAvailable,
        serverStatus,
        setGuestNickname,
        loginWithDiscord,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
export { AVATAR_PALETTE };
