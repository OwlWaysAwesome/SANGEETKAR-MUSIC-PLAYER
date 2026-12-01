import { useEffect, useState, useRef, useCallback } from 'react';
import { BACKEND_URL } from '../config';
import { socket, getServerTime, subscribeClockStats, runClockBurst, type ClockStats } from '../lib/socket';
import type { ActiveIdentity } from '../context/AuthContext';
import type { ClientRoomState, LoopMode, RoomUser, SyncStatePayload, Track } from '../types/room';

const VOLUME_STORAGE_KEY = 'sangeetkar_volume';

function loadSavedVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (!Number.isNaN(n) && n >= 0 && n <= 100) return n;
    }
  } catch {
    // ignore
  }
  return 80;
}

interface UseRoomSyncOptions {
  roomId: string;
  identity: ActiveIdentity | null;
  onForceDisconnect: (reason: string) => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info' | 'warning', duration?: number, avatar?: string) => void;
}

export function useRoomSync({ roomId, identity, onForceDisconnect, onToast }: UseRoomSyncOptions) {
  const [isHost, setIsHost] = useState(false);
  const [allowGuestControl, setAllowGuestControl] = useState(true);
  const [loopMode, setLoopMode] = useState<LoopMode>('off');
  const [isShuffle, setIsShuffle] = useState(false);
  const [users, setUsers] = useState<RoomUser[]>([]);
  const [queue, setQueue] = useState<Track[]>([]);
  const [history, setHistory] = useState<Track[]>([]);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [videoId, setVideoId] = useState<string | null>(null);
  const [roomStatus, setRoomStatus] = useState<'playing' | 'paused'>('paused');

  // Local audio element state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [driftMs, setDriftMs] = useState<number>(0);
  const [clockStats, setClockStats] = useState<ClockStats>({
    connected: socket.connected,
    offsetMs: 0,
    rttMs: null,
    synced: false,
  });

  // Volume & Mute
  const [volume, setVolumeState] = useState<number>(() => loadSavedVolume());
  const [isMuted, setIsMuted] = useState(false);
  const preMuteVolumeRef = useRef<number>(volume || 80);

  // Refs for single-source-of-truth audio synchronization
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedVideoIdRef = useRef<string | null>(null);
  const retryCountRef = useRef<number>(0);
  const startTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isUserSeekingRef = useRef(false);
  const playbackRef = useRef<SyncStatePayload>({
    currentVideoId: null,
    currentTrack: null,
    status: 'paused',
    anchorPosition: 0,
    anchorServerTime: 0,
    playbackVersion: 0,
    serverTime: 0,
  });

  const canControl = isHost || allowGuestControl;
  const canControlRef = useRef(canControl);
  const isHostRef = useRef(isHost);
  const historyRef = useRef(history);
  const onToastRef = useRef(onToast);
  const onForceDisconnectRef = useRef(onForceDisconnect);

  useEffect(() => { canControlRef.current = canControl; }, [canControl]);
  useEffect(() => { isHostRef.current = isHost; }, [isHost]);
  useEffect(() => { historyRef.current = history; }, [history]);
  useEffect(() => { onToastRef.current = onToast; }, [onToast]);
  useEffect(() => { onForceDisconnectRef.current = onForceDisconnect; }, [onForceDisconnect]);

  // Subscribe to NTP clock & socket connection stats
  useEffect(() => subscribeClockStats(setClockStats), []);

  // Apply volume & mute to audio element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : Math.min(1, Math.max(0, volume / 100));
  }, [volume, isMuted]);

  const setVolume = useCallback((val: number) => {
    const clamped = Math.min(100, Math.max(0, Math.round(val)));
    setVolumeState(clamped);
    if (clamped > 0) {
      setIsMuted(false);
      preMuteVolumeRef.current = clamped;
    }
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // ignore
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      if (prev) {
        if (volume === 0) setVolumeState(preMuteVolumeRef.current || 80);
        return false;
      }
      if (volume > 0) preMuteVolumeRef.current = volume;
      return true;
    });
  }, [volume]);

  const getExpectedPosition = useCallback((): number => {
    const pb = playbackRef.current;
    if (pb.status !== 'playing') {
      return Math.max(0, pb.anchorPosition);
    }
    const elapsedSec = Math.max(0, (getServerTime() - pb.anchorServerTime) / 1000);
    return Math.max(0, pb.anchorPosition + elapsedSec);
  }, []);

  const safePlayAudio = useCallback((audio: HTMLAudioElement) => {
    audio
      .play()
      .then(() => {
        setAutoplayBlocked(false);
        setAudioError(null);
      })
      .catch((err) => {
        if (err?.name === 'NotAllowedError') {
          setAutoplayBlocked(true);
        } else if (err?.name !== 'AbortError') {
          console.warn('[Sync] audio.play() error:', err);
        }
      });
  }, []);

  /**
   * Align loaded audio element to canonical room playback state (respecting scheduled lead time).
   */
  const alignAudioToPlayback = useCallback(
    (forceSeek = false) => {
      const audio = audioRef.current;
      const pb = playbackRef.current;
      if (!audio || !pb.currentVideoId) return;

      if (startTimerRef.current) {
        clearTimeout(startTimerRef.current);
        startTimerRef.current = null;
      }

      if (pb.status === 'paused') {
        audio.playbackRate = 1.0;
        if (!audio.paused) audio.pause();
        if (audio.readyState >= 1) {
          const target = Math.max(0, pb.anchorPosition);
          if (forceSeek || Math.abs(audio.currentTime - target) > 0.15) {
            try {
              audio.currentTime = target;
            } catch {
              // ignore seek before metadata
            }
          }
        }
        setProgress(pb.anchorPosition);
        setIsBuffering(false);
        return;
      }

      // Status is 'playing'
      const delayMs = pb.anchorServerTime - getServerTime();

      const executeStart = () => {
        if (!audioRef.current) return;
        const currentPb = playbackRef.current;
        if (currentPb.status !== 'playing' || !currentPb.currentVideoId) return;

        const target = getExpectedPosition();
        if (audio.readyState >= 1) {
          const clampedTarget =
            audio.duration && Number.isFinite(audio.duration)
              ? Math.min(target, Math.max(0, audio.duration - 0.25))
              : target;

          if (forceSeek || Math.abs(audio.currentTime - clampedTarget) > 0.22) {
            try {
              audio.currentTime = clampedTarget;
            } catch {
              // ignore
            }
          }
          setProgress(clampedTarget);
        }
        audio.playbackRate = 1.0;
        safePlayAudio(audio);
      };

      if (delayMs > 45 && !document.hidden) {
        // Pre-position before scheduled start so everyone hits play on the same beat
        if (audio.readyState >= 1) {
          try {
            audio.currentTime = Math.max(0, pb.anchorPosition);
          } catch {
            // ignore
          }
        }
        if (!audio.paused) audio.pause();
        startTimerRef.current = setTimeout(executeStart, delayMs);
      } else {
        executeStart();
      }
    },
    [getExpectedPosition, safePlayAudio]
  );

  /**
   * Apply incoming canonical sync payload from server.
   */
  const applySyncState = useCallback(
    (sync: SyncStatePayload, isInitialHydration = false) => {
      // Ignore strictly older versions unless this is an explicit full room_state sync
      if (!isInitialHydration && sync.playbackVersion < playbackRef.current.playbackVersion) {
        return;
      }

      const prevVideoId = loadedVideoIdRef.current;
      playbackRef.current = sync;
      setRoomStatus(sync.status);
      setVideoId(sync.currentVideoId);
      setCurrentTrack(sync.currentTrack);

      const audio = audioRef.current;
      if (!audio) return;

      if (!sync.currentVideoId) {
        if (startTimerRef.current) clearTimeout(startTimerRef.current);
        loadedVideoIdRef.current = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        setIsPlaying(false);
        setIsBuffering(false);
        setAutoplayBlocked(false);
        setAudioError(null);
        setProgress(0);
        setDuration(0);
        setBufferedEnd(0);
        return;
      }

      if (sync.currentVideoId !== prevVideoId) {
        // Track changed — load fresh stream once and let `canplay` align to exact live position
        if (startTimerRef.current) clearTimeout(startTimerRef.current);
        loadedVideoIdRef.current = sync.currentVideoId;
        retryCountRef.current = 0;
        setAudioError(null);
        setIsBuffering(true);
        setBufferedEnd(0);
        setDuration(sync.currentTrack?.duration || 0);
        setProgress(getExpectedPosition());

        audio.playbackRate = 1.0;
        audio.src = `${BACKEND_URL}/api/stream/${sync.currentVideoId}`;
        audio.load();
      } else {
        // Same track — align play/pause/seek immediately
        alignAudioToPlayback(true);
      }
    },
    [alignAudioToPlayback, getExpectedPosition]
  );

  // Audio element lifecycle listeners (registered ONCE cleanly)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      // Seek immediately to live canonical position as soon as metadata arrives
      alignAudioToPlayback(true);
    };

    const onCanPlay = () => {
      setIsBuffering(false);
      if (playbackRef.current.status === 'playing' && audio.paused && !autoplayBlocked) {
        alignAudioToPlayback(false);
      }
    };

    const onWaiting = () => {
      if (playbackRef.current.currentVideoId) setIsBuffering(true);
    };

    const onPlaying = () => {
      setIsPlaying(true);
      setIsBuffering(false);
      setAutoplayBlocked(false);
      setAudioError(null);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
    };

    const onPause = () => {
      setIsPlaying(false);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
    };

    const onProgress = () => {
      if (audio.buffered.length > 0) {
        setBufferedEnd(audio.buffered.end(audio.buffered.length - 1));
      }
    };

    const onEnded = () => {
      setIsPlaying(false);
      const pb = playbackRef.current;
      if (pb.currentVideoId && pb.status === 'playing') {
        socket.emit('track:ended', {
          roomId,
          videoId: pb.currentVideoId,
          playbackVersion: pb.playbackVersion,
        });
      }
    };

    const onError = () => {
      const activeId = loadedVideoIdRef.current;
      if (!activeId) return;

      // Retry once with cache-busting query before failing over
      if (retryCountRef.current < 1) {
        retryCountRef.current += 1;
        setIsBuffering(true);
        setTimeout(() => {
          if (audioRef.current && loadedVideoIdRef.current === activeId) {
            audioRef.current.src = `${BACKEND_URL}/api/stream/${activeId}?r=${retryCountRef.current}`;
            audioRef.current.load();
          }
        }, 700);
        return;
      }

      setIsBuffering(false);
      setAudioError('Could not load audio stream');
      onToastRef.current('Audio failed to load — skipping to next track', 'error', 3500);

      if (isHostRef.current) {
        const pb = playbackRef.current;
        setTimeout(() => {
          if (loadedVideoIdRef.current === activeId) {
            socket.emit('track:ended', {
              roomId,
              videoId: activeId,
              playbackVersion: pb.playbackVersion,
            });
          }
        }, 900);
      }
    };

    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('progress', onProgress);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('progress', onProgress);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [roomId, alignAudioToPlayback, autoplayBlocked]);

  // Smooth UI progress ticker (250ms) + continuous gentle drift correction (every 1.5s)
  useEffect(() => {
    let tickCount = 0;

    const timer = setInterval(() => {
      const audio = audioRef.current;
      if (!audio || !playbackRef.current.currentVideoId) return;

      if (!isUserSeekingRef.current) {
        setProgress(audio.currentTime || 0);
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
        }
        if (audio.buffered.length > 0) {
          setBufferedEnd(audio.buffered.end(audio.buffered.length - 1));
        }
      }

      tickCount += 1;
      // Every 6 ticks (~1.5s), check and softly correct drift while playing
      if (
        tickCount % 6 === 0 &&
        playbackRef.current.status === 'playing' &&
        !audio.paused &&
        !audio.seeking &&
        audio.readyState >= 3 &&
        !isUserSeekingRef.current
      ) {
        const expected = getExpectedPosition();
        const drift = audio.currentTime - expected; // >0 ahead, <0 behind
        const absDrift = Math.abs(drift);
        setDriftMs(Math.round(absDrift * 1000));

        if (absDrift < 0.08) {
          if (audio.playbackRate !== 1.0) audio.playbackRate = 1.0;
        } else if (absDrift <= 0.65) {
          // Imperceptible speed nudge to glide seamlessly back into sync
          audio.playbackRate = drift > 0 ? 0.97 : 1.03;
        } else {
          // Larger drift (e.g. after network stall or device sleep) — snap directly
          audio.playbackRate = 1.0;
          const clamped =
            Number.isFinite(audio.duration) && audio.duration > 0
              ? Math.min(expected, Math.max(0, audio.duration - 0.25))
              : expected;
          try {
            audio.currentTime = clamped;
          } catch {
            // ignore
          }
        }
      }
    }, 250);

    return () => clearInterval(timer);
  }, [getExpectedPosition]);

  // Re-align immediately when user returns from background tab / device wake
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && playbackRef.current.status === 'playing') {
        runClockBurst(3);
        alignAudioToPlayback(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [alignAudioToPlayback]);

  // Socket room lifecycle (re-joins automatically on reconnect or when identity becomes ready)
  useEffect(() => {
    if (!identity) return;

    const normalizedRoomId = roomId.trim().toLowerCase();

    const emitJoin = () => {
      socket.emit('join_room', {
        roomId: normalizedRoomId,
        guestId: identity.isGuest ? identity.id : undefined,
        username: identity.username,
        avatarColor: identity.avatarColor,
      });
    };

    const handleConnect = () => emitJoin();

    const handleRoleAssigned = (data: { isHost: boolean }) => {
      setIsHost(Boolean(data.isHost));
    };

    const handleRoomState = (room: ClientRoomState) => {
      if (!room) return;
      const myEntry = room.users?.find((u) => u.socketId === socket.id || u.id === identity.id);
      setIsHost(Boolean(myEntry?.isHost || room.hostId === identity.id));
      setAllowGuestControl(room.allowGuestControl ?? true);
      setLoopMode(room.loopMode || 'off');
      setIsShuffle(Boolean(room.isShuffle));
      setUsers(room.users || []);
      setQueue(room.queue || []);
      setHistory(room.history || []);

      applySyncState(
        {
          currentVideoId: room.currentVideoId,
          currentTrack: room.currentTrack,
          status: room.status,
          anchorPosition: room.anchorPosition,
          anchorServerTime: room.anchorServerTime,
          playbackVersion: room.playbackVersion,
          serverTime: room.serverTime,
        },
        true
      );
    };

    const handleSyncState = (sync: SyncStatePayload) => {
      applySyncState(sync, false);
    };

    const handleQueueUpdated = (newQueue: Track[]) => {
      setQueue(newQueue || []);
    };

    const handleHistoryUpdated = (newHistory: Track[]) => {
      setHistory(newHistory || []);
    };

    const handleUserJoined = (data: { username: string; avatar?: string }) => {
      onToastRef.current(`${data.username} joined the room`, 'info', 2800, data.avatar);
    };

    const handleUserLeft = (data: { username: string; avatar?: string }) => {
      onToastRef.current(`${data.username} left`, 'info', 2400, data.avatar);
    };

    const handleForceDisconnect = (data: { reason: string }) => {
      onForceDisconnectRef.current(data?.reason || 'kicked');
    };

    socket.on('connect', handleConnect);
    socket.on('role_assigned', handleRoleAssigned);
    socket.on('room_state', handleRoomState);
    socket.on('sync:state', handleSyncState);
    socket.on('queue_updated', handleQueueUpdated);
    socket.on('history_updated', handleHistoryUpdated);
    socket.on('user:joined', handleUserJoined);
    socket.on('user:left', handleUserLeft);
    socket.on('force_disconnect', handleForceDisconnect);

    if (socket.connected) {
      emitJoin();
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('role_assigned', handleRoleAssigned);
      socket.off('room_state', handleRoomState);
      socket.off('sync:state', handleSyncState);
      socket.off('queue_updated', handleQueueUpdated);
      socket.off('history_updated', handleHistoryUpdated);
      socket.off('user:joined', handleUserJoined);
      socket.off('user:left', handleUserLeft);
      socket.off('force_disconnect', handleForceDisconnect);
      if (startTimerRef.current) clearTimeout(startTimerRef.current);
    };
  }, [roomId, identity, applySyncState]);

  // --- Room Control Actions ---
  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !playbackRef.current.currentVideoId) return;

    // If autoplay was blocked locally while room is playing, tap unlocks audio directly
    if (autoplayBlocked && playbackRef.current.status === 'playing') {
      const target = getExpectedPosition();
      if (audio.readyState >= 1) {
        try {
          audio.currentTime = target;
        } catch {
          // ignore
        }
      }
      safePlayAudio(audio);
      return;
    }

    if (!canControlRef.current) return;
    const timestamp = audio.currentTime || 0;
    if (playbackRef.current.status === 'playing') {
      socket.emit('host:pause', { roomId, timestamp });
    } else {
      socket.emit('host:play', {
        roomId,
        videoId: playbackRef.current.currentVideoId,
        timestamp,
      });
    }
  }, [roomId, autoplayBlocked, getExpectedPosition, safePlayAudio]);

  const unlockAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = getExpectedPosition();
    if (audio.readyState >= 1) {
      try {
        audio.currentTime = target;
      } catch {
        // ignore
      }
    }
    safePlayAudio(audio);
    socket.emit('request_sync', { roomId });
  }, [roomId, getExpectedPosition, safePlayAudio]);

  const forceResync = useCallback(() => {
    runClockBurst(5);
    socket.emit('request_sync', { roomId });
    onToastRef.current('Resynced with room clock', 'info', 2000);
  }, [roomId]);

  const seekTo = useCallback(
    (seconds: number) => {
      if (!canControlRef.current) return;
      const clamped = Math.max(0, seconds);
      setProgress(clamped);
      socket.emit('host:seek', { roomId, timestamp: clamped });
    },
    [roomId]
  );

  const playNext = useCallback(() => {
    if (!canControlRef.current) return;
    socket.emit('host:play_next', { roomId });
  }, [roomId]);

  const playPrevious = useCallback(() => {
    if (!canControlRef.current || historyRef.current.length === 0) return;
    socket.emit('host:play_previous', { roomId });
  }, [roomId]);

  const playTrack = useCallback(
    (track: Track) => {
      if (!canControlRef.current) return;
      socket.emit('host:play_track', { roomId, track, timestamp: 0 });
    },
    [roomId]
  );

  const addToQueue = useCallback(
    (item: Track, playNextFlag = false) => {
      if (!canControlRef.current) return;
      socket.emit('host:queue_add', { roomId, item, playNext: playNextFlag });
    },
    [roomId]
  );

  const addBulkToQueue = useCallback(
    (items: Track[]) => {
      if (!canControlRef.current || items.length === 0) return;
      socket.emit('host:queue_add_bulk', { roomId, items });
    },
    [roomId]
  );

  const reorderQueue = useCallback(
    (newQueue: Track[]) => {
      if (!canControlRef.current) return;
      setQueue(newQueue);
      socket.emit('host:reorder_queue', { roomId, newQueue });
    },
    [roomId]
  );

  const removeFromQueue = useCallback(
    (index: number) => {
      if (!canControlRef.current) return;
      socket.emit('host:queue_remove', { roomId, index });
    },
    [roomId]
  );

  const clearQueue = useCallback(() => {
    if (!canControlRef.current) return;
    socket.emit('host:queue_clear', { roomId });
  }, [roomId]);

  const cycleLoopMode = useCallback(() => {
    if (!canControlRef.current) return;
    const next: LoopMode = loopMode === 'off' ? 'queue' : loopMode === 'queue' ? 'track' : 'off';
    socket.emit('host:set_loop', { roomId, mode: next });
  }, [roomId, loopMode]);

  const toggleShuffle = useCallback(() => {
    if (!canControlRef.current) return;
    socket.emit('host:set_shuffle', { roomId, shuffle: !isShuffle });
  }, [roomId, isShuffle]);

  const toggleGuestControl = useCallback(() => {
    if (!isHostRef.current) return;
    socket.emit('host:toggle_guest_control', { roomId, allow: !allowGuestControl });
  }, [roomId, allowGuestControl]);

  const kickUser = useCallback(
    (targetSocketId: string) => {
      if (!isHostRef.current) return;
      socket.emit('host:kick_user', { roomId, targetSocketId });
    },
    [roomId]
  );

  const banUser = useCallback(
    (targetSocketId: string) => {
      if (!isHostRef.current) return;
      socket.emit('host:ban_user', { roomId, targetSocketId });
    },
    [roomId]
  );

  const leaveRoom = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
    }
    socket.emit('leave_room', { roomId });
  }, [roomId]);

  const deleteRoom = useCallback(() => {
    if (!isHostRef.current) return;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
    }
    socket.emit('host:delete_room', { roomId });
  }, [roomId]);

  const updateRoomProfile = useCallback(
    (username: string, avatarColor?: string) => {
      socket.emit('user:update_profile', { roomId, username, avatarColor });
    },
    [roomId]
  );

  // Sync OS lock-screen / MediaSession metadata & hardware keys
  useEffect(() => {
    if (currentTrack) {
      document.title = `${currentTrack.title} · Sangeetkar`;
      if ('mediaSession' in navigator) {
        const vid = currentTrack.videoId;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: currentTrack.title,
          artist: currentTrack.author || 'Sangeetkar',
          artwork: vid
            ? [
                { src: `https://img.youtube.com/vi/${vid}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' },
                { src: `https://img.youtube.com/vi/${vid}/mqdefault.jpg`, sizes: '320x180', type: 'image/jpeg' },
              ]
            : [],
        });
        navigator.mediaSession.setActionHandler('play', togglePlay);
        navigator.mediaSession.setActionHandler('pause', togglePlay);
        navigator.mediaSession.setActionHandler('previoustrack', playPrevious);
        navigator.mediaSession.setActionHandler('nexttrack', playNext);
      }
    } else {
      document.title = `Room ${roomId.toUpperCase()} · Sangeetkar`;
    }
  }, [currentTrack, roomId, togglePlay, playPrevious, playNext]);

  return {
    audioRef,
    isHost,
    canControl,
    allowGuestControl,
    loopMode,
    isShuffle,
    users,
    queue,
    history,
    currentTrack,
    videoId,
    roomStatus,
    isPlaying,
    isBuffering,
    autoplayBlocked,
    audioError,
    progress,
    setProgress,
    duration,
    bufferedEnd,
    driftMs,
    clockStats,
    volume,
    isMuted,
    isUserSeekingRef,
    setVolume,
    toggleMute,
    togglePlay,
    unlockAudio,
    forceResync,
    seekTo,
    playNext,
    playPrevious,
    playTrack,
    addToQueue,
    addBulkToQueue,
    reorderQueue,
    removeFromQueue,
    clearQueue,
    cycleLoopMode,
    toggleShuffle,
    toggleGuestControl,
    kickUser,
    banUser,
    leaveRoom,
    deleteRoom,
    updateRoomProfile,
  };
}
