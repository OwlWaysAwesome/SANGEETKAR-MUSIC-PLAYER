import { io, Socket } from 'socket.io-client';
import { BACKEND_URL } from '../config';

export const socket: Socket = io(BACKEND_URL, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 6000,
  auth: (cb) => {
    cb({ token: localStorage.getItem('auth_token') });
  },
  withCredentials: true,
  extraHeaders: {
    'ngrok-skip-browser-warning': 'true',
  },
});

export interface ClockStats {
  connected: boolean;
  offsetMs: number;
  rttMs: number | null;
  synced: boolean;
}

let serverOffsetMs = 0;
let lastRttMs: number | null = null;
let isSynced = false;
let syncIntervalId: ReturnType<typeof setInterval> | null = null;
let burstTimeouts: ReturnType<typeof setTimeout>[] = [];

// Keep recent samples in a burst and pick the minimum-RTT one (lowest network queuing jitter)
let burstSamples: { rtt: number; offset: number }[] = [];
const listeners = new Set<(stats: ClockStats) => void>();

function notifyListeners() {
  const snapshot: ClockStats = {
    connected: socket.connected,
    offsetMs: serverOffsetMs,
    rttMs: lastRttMs,
    synced: isSynced,
  };
  listeners.forEach((fn) => fn(snapshot));
}

export function subscribeClockStats(fn: (stats: ClockStats) => void): () => void {
  listeners.add(fn);
  fn({
    connected: socket.connected,
    offsetMs: serverOffsetMs,
    rttMs: lastRttMs,
    synced: isSynced,
  });
  return () => {
    listeners.delete(fn);
  };
}

export function syncClockSingle() {
  if (!socket.connected) return;
  socket.emit('ntp:sync', { clientSendTime: Date.now() });
}

export function runClockBurst(samples = 5) {
  burstSamples = [];
  burstTimeouts.forEach((t) => clearTimeout(t));
  burstTimeouts = [];

  for (let i = 0; i < samples; i++) {
    const t = setTimeout(() => {
      syncClockSingle();
    }, i * 160);
    burstTimeouts.push(t);
  }
}

socket.on('ntp:reply', (data: { clientSendTime: number; serverTime: number }) => {
  const receiveTime = Date.now();
  const rtt = Math.max(0, receiveTime - data.clientSendTime);
  const estimatedServerTime = data.serverTime + rtt / 2;
  const offset = estimatedServerTime - receiveTime;

  burstSamples.push({ rtt, offset });
  if (burstSamples.length > 6) {
    burstSamples = burstSamples.slice(-6);
  }

  // Pick sample with minimum RTT for lowest asymmetry/jitter
  const best = burstSamples.reduce((min, cur) => (cur.rtt < min.rtt ? cur : min), burstSamples[0]);
  serverOffsetMs = best.offset;
  lastRttMs = Math.round(best.rtt);
  isSynced = true;
  notifyListeners();
});

socket.on('connect', () => {
  notifyListeners();
  runClockBurst(5);

  if (syncIntervalId) clearInterval(syncIntervalId);
  syncIntervalId = setInterval(() => {
    // Periodic gentle 3-sample refresh every 30s
    runClockBurst(3);
  }, 30000);
});

socket.on('disconnect', () => {
  if (syncIntervalId) {
    clearInterval(syncIntervalId);
    syncIntervalId = null;
  }
  burstTimeouts.forEach((t) => clearTimeout(t));
  burstTimeouts = [];
  notifyListeners();
});

export function reconnectSocketWithAuth() {
  if (socket.connected) {
    socket.disconnect();
  }
  socket.connect();
}

export function getServerTime(): number {
  return Date.now() + serverOffsetMs;
}

export function getClockStats(): ClockStats {
  return {
    connected: socket.connected,
    offsetMs: serverOffsetMs,
    rttMs: lastRttMs,
    synced: isSynced,
  };
}
