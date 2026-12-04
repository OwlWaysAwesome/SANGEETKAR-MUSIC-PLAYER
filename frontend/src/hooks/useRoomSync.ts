import { useEffect, useState, useRef, useCallback } from 'react';
import { BACKEND_URL } from '../config';
import { socket, getServerTime, subscribeClockStats, runClockBurst, type ClockStats } from '../lib/socket';
import { YouTubeAudioController } from '../lib/youtubePlayer';
import { BackgroundAudioKeepalive } from '../lib/backgroundAudio';
import type { ActiveIdentity } from '../context/AuthContext';
import type {
  ChatMessage,
  ClientRoomState,
  LoopMode,
  RoomUser,
  SyncStatePayload,
  Track,
  TrackSuggestion,
} from '../types/room';

const VOLUME_STORAGE_KEY = 'sangeetkar_volume';

type AudioEngine = 'youtube' | 'audio';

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
  directStreamAvailable: boolean;
  maskMediaMetadata?: boolean;
  /** Multiplier 0..1 applied smoothly on top of the user's volume (e.g. 0.25 during games) */
  volumeScale?: number;
  onForceDisconnect: (reason: string) => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info' | 'warning', duration?: number, avatar?: string) => void;
}

export function useRoomSync({
  roomId,
  identity,
  directStreamAvailable,
  maskMediaMetadata = false,
  volumeScale = 1,
  onForceDisconnect,
  onToast,
}: UseRoomSyncOptions) {
  const [isHost, setIsHost] = useState(false);
  const [allowGuestControl, setAllowGuestControl] = useState(true);
  const [loopMode, setLoopMode] = useState<LoopMode>('off');
  const [isShuffle, setIsShuffle] = useState(false);
  const [users, setUsers] = useState<RoomUser[]>([]);
  const [queue, setQueue] = useState<Track[]>([]);
  const [history, setHistory] = useState<Track[]>([]);
  const [suggestions, setSuggestions] = useState<TrackSuggestion[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [voteThreshold, setVoteThreshold] = useState<number>(2);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [videoId, setVideoId] = useState<string | null>(null);
  const [roomStatus, setRoomStatus] = useState<'playing' | 'paused'>('paused');

  // Local playback state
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

  // Volume & Mute (with smooth ducking scale for background music during games)
  const [volume, setVolumeState] = useState<number>(() => loadSavedVolume());
  const [isMuted, setIsMuted] = useState(false);
  const preMuteVolumeRef = useRef<number>(volume || 80);
  const currentScaleRef = useRef<number>(Math.min(1, Math.max(0, volumeScale)));
  const volumeRampRafRef = useRef<number | null>(null);

  // Dual-Engine Refs: HTML5 <audio> (authenticated direct proxy) + YouTube IFrame Audio Engine
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytControllerRef = useRef<YouTubeAudioController | null>(null);
  const keepaliveRef = useRef<BackgroundAudioKeepalive | null>(null);
  const activeEngineRef = useRef<AudioEngine>(directStreamAvailable ? 'audio' : 'youtube');
  const directStreamAvailableRef = useRef<boolean>(directStreamAvailable);

  const loadedVideoIdRef = useRef<string | null>(null);
  const optimisticNextVideoIdRef = useRef<string | null>(null);
  const reportedDurationForRef = useRef<string | null>(null);
  const failedEnginesRef = useRef<Set<AudioEngine>>(new Set());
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
  const queueRef = useRef(queue);
  const historyRef = useRef(history);
  const loopModeRef = useRef(loopMode);
  const onToastRef = useRef(onToast);
  const onForceDisconnectRef = useRef(onForceDisconnect);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);

  useEffect(() => { canControlRef.current = canControl; }, [canControl]);
  useEffect(() => { isHostRef.current = isHost; }, [isHost]);
  useEffect(() => { queueRef.current = queue; }, [queue]);
  useEffect(() => { historyRef.current = history; }, [history]);
  useEffect(() => { loopModeRef.current = loopMode; }, [loopMode]);
  useEffect(() => { onToastRef.current = onToast; }, [onToast]);
  useEffect(() => { onForceDisconnectRef.current = onForceDisconnect; }, [onForceDisconnect]);
  useEffect(() => { directStreamAvailableRef.current = directStreamAvailable; }, [directStreamAvailable]);
  useEffect(() => { volumeRef.current = volume; }, [volume]);
  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);

  const applyEffectiveVolume = useCallback((vol: number, muted: boolean, scale: number) => {
    const effective = muted ? 0 : Math.min(100, Math.max(0, vol * scale));
    const audio = audioRef.current;
    if (audio) {
      audio.volume = effective / 100;
    }
    if (ytControllerRef.current) {
      ytControllerRef.current.setVolume(Math.round(effective));
      ytControllerRef.current.setMuted(muted);
    }
  }, []);

  // Initialize silent transition keepalive once per room mount
  useEffect(() => {
    const ka = new BackgroundAudioKeepalive();
    keepaliveRef.current = ka;
    return () => {
      ka.destroy();
      keepaliveRef.current = null;
    };
  }, []);

  // Subscribe to NTP clock & socket connection stats
  useEffect(() => subscribeClockStats(setClockStats), []);

  // Apply manual volume & mute changes immediately using current ducking scale
  useEffect(() => {
    applyEffectiveVolume(volume, isMuted, currentScaleRef.current);
  }, [volume, isMuted, applyEffectiveVolume]);

  // Smoothly ramp volumeScale when games commence or end (~500ms gentle fade)
  useEffect(() => {
    const targetScale = Math.min(1, Math.max(0, volumeScale));
    const startScale = currentScaleRef.current;

    if (volumeRampRafRef.current !== null) {
      cancelAnimationFrame(volumeRampRafRef.current);
      volumeRampRafRef.current = null;
    }

    if (Math.abs(targetScale - startScale) < 0.01) {
      currentScaleRef.current = targetScale;
      applyEffectiveVolume(volumeRef.current, isMutedRef.current, targetScale);
      return;
    }

    const durationMs = 520;
    const startTime = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextScale = startScale + (targetScale - startScale) * eased;
      currentScaleRef.current = nextScale;
      applyEffectiveVolume(volumeRef.current, isMutedRef.current, nextScale);

      if (t < 1) {
        volumeRampRafRef.current = requestAnimationFrame(step);
      } else {
        volumeRampRafRef.current = null;
      }
    };

    volumeRampRafRef.current = requestAnimationFrame(step);
    return () => {
      if (volumeRampRafRef.current !== null) {
        cancelAnimationFrame(volumeRampRafRef.current);
        volumeRampRafRef.current = null;
      }
    };
  }, [volumeScale, applyEffectiveVolume]);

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

  const reportDurationIfNeeded = useCallback(
    (targetVideoId: string | null, dur: number) => {
      if (!targetVideoId || !Number.isFinite(dur) || dur <= 3) return;
      if (reportedDurationForRef.current === targetVideoId) return;
      reportedDurationForRef.current = targetVideoId;
      socket.emit('track:duration', { roomId, videoId: targetVideoId, duration: Math.round(dur) });
    },
    [roomId]
  );

  const stopHtmlAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }, []);

  const stopYouTubeEngine = useCallback(() => {
    ytControllerRef.current?.stop();
  }, []);

  const safePlayHtmlAudio = useCallback((audio: HTMLAudioElement) => {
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
   * Zero-Gap Mobile Background Handoff:
   * Called synchronously inside `ended` so mobile OSes (iOS Safari / Android Chrome)
   * never see an audio session drop while waiting for a Socket.IO round-trip.
   */
  const handleTrackNaturallyEnded = useCallback(() => {
    const pb = playbackRef.current;
    if (!pb.currentVideoId || pb.status !== 'playing') return;

    const endedVideoId = pb.currentVideoId;
    const endedVersion = pb.playbackVersion;

    // Determine next track locally from pre-resolved queue[0] or track loop
    const nextTrack =
      loopModeRef.current === 'track'
        ? pb.currentTrack
        : queueRef.current.find((t) => Boolean(t.videoId)) || null;

    if (nextTrack?.videoId) {
      optimisticNextVideoIdRef.current = nextTrack.videoId;
      loadedVideoIdRef.current = nextTrack.videoId;
      failedEnginesRef.current.clear();
      setVideoId(nextTrack.videoId);
      setCurrentTrack(nextTrack);
      setProgress(0);
      setDuration(nextTrack.duration || 0);

      // Synchronously start next track right inside the `ended` callback!
      if (activeEngineRef.current === 'audio' && audioRef.current) {
        // Hold OS Audio Session open with silent keepalive across native <audio> handoff
        keepaliveRef.current?.hold(4500);
        audioRef.current.playbackRate = 1.0;
        audioRef.current.src = `${BACKEND_URL}/api/stream/${nextTrack.videoId}`;
        audioRef.current.load();
        safePlayHtmlAudio(audioRef.current);
      } else if (ytControllerRef.current) {
        ytControllerRef.current.loadVideo(nextTrack.videoId, 0, true);
      }
    }

    // Notify server so room state advances & broadcasts canonical sync:state to all peers
    socket.emit('track:ended', {
      roomId,
      videoId: endedVideoId,
      playbackVersion: endedVersion,
    });
  }, [roomId, safePlayHtmlAudio]);

  /**
   * Ensure the YouTube IFrame Audio Engine is lazily initialized when needed.
   */
  const ensureYouTubeController = useCallback((): YouTubeAudioController | null => {
    if (ytControllerRef.current) return ytControllerRef.current;
    const container = ytContainerRef.current;
    if (!container) return null;

    const ctrl = new YouTubeAudioController(container, {
      onReady: () => {
        ctrl.setVolume(Math.round(volumeRef.current * currentScaleRef.current));
        ctrl.setMuted(isMutedRef.current);
      },
      onPlaying: () => {
        if (activeEngineRef.current !== 'youtube') return;
        keepaliveRef.current?.release();
        setIsPlaying(true);
        setIsBuffering(false);
        setAutoplayBlocked(false);
        setAudioError(null);
        const dur = ctrl.getDuration();
        if (dur > 0) {
          setDuration(dur);
          reportDurationIfNeeded(loadedVideoIdRef.current, dur);
        }
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'playing';
        }
      },
      onPaused: () => {
        if (activeEngineRef.current !== 'youtube') return;
        setIsPlaying(false);
        setIsBuffering(false);
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'paused';
        }
      },
      onBuffering: () => {
        if (activeEngineRef.current !== 'youtube') return;
        if (playbackRef.current.currentVideoId) setIsBuffering(true);
      },
      onEnded: () => {
        if (activeEngineRef.current !== 'youtube') return;
        setIsPlaying(false);
        handleTrackNaturallyEnded();
      },
      onAutoplayBlocked: () => {
        if (activeEngineRef.current !== 'youtube') return;
        if (playbackRef.current.status === 'playing') {
          setIsBuffering(false);
          setAutoplayBlocked(true);
        }
      },
      onError: (code) => {
        if (activeEngineRef.current !== 'youtube') return;
        const activeId = loadedVideoIdRef.current;
        if (!activeId) return;

        console.warn(`[Sync] YouTube engine error ${code} for ${activeId}`);
        failedEnginesRef.current.add('youtube');

        if (directStreamAvailableRef.current && !failedEnginesRef.current.has('audio') && audioRef.current) {
          activeEngineRef.current = 'audio';
          ctrl.stop();
          setIsBuffering(true);
          audioRef.current.playbackRate = 1.0;
          audioRef.current.src = `${BACKEND_URL}/api/stream/${activeId}`;
          audioRef.current.load();
          return;
        }

        setIsBuffering(false);
        setAudioError('Track cannot be embedded, skipping');
        onToastRef.current('Track restricted by YouTube, skipping to next', 'warning', 3200);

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
          }, 800);
        }
      },
    });

    ctrl.setVolume(Math.round(volumeRef.current * currentScaleRef.current));
    ctrl.setMuted(isMutedRef.current);
    ytControllerRef.current = ctrl;
    return ctrl;
  }, [handleTrackNaturallyEnded, reportDurationIfNeeded, roomId]);

  useEffect(() => {
    return () => {
      ytControllerRef.current?.destroy();
      ytControllerRef.current = null;
    };
  }, []);

  /**
   * Load a track into the chosen engine cleanly (stopping the other engine first).
   */
  const loadTrackInEngine = useCallback(
    (targetVideoId: string, engine: AudioEngine) => {
      activeEngineRef.current = engine;
      const pb = playbackRef.current;
      const startPos = getExpectedPosition();

      if (engine === 'youtube') {
        stopHtmlAudio();
        const yt = ensureYouTubeController();
        if (yt) {
          setIsBuffering(pb.status === 'playing');
          yt.loadVideo(targetVideoId, startPos, pb.status === 'playing');
        }
      } else {
        stopYouTubeEngine();
        const audio = audioRef.current;
        if (audio) {
          setIsBuffering(true);
          audio.playbackRate = 1.0;
          audio.src = `${BACKEND_URL}/api/stream/${targetVideoId}`;
          audio.load();
          if (pb.status === 'playing') {
            safePlayHtmlAudio(audio);
          }
        }
      }
    },
    [ensureYouTubeController, getExpectedPosition, safePlayHtmlAudio, stopHtmlAudio, stopYouTubeEngine]
  );

  /**
   * Align active engine to canonical room playback state (respecting scheduled lead time).
   */
  const alignPlaybackToState = useCallback(
    (forceSeek = false) => {
      const pb = playbackRef.current;
      if (!pb.currentVideoId) return;

      if (startTimerRef.current) {
        clearTimeout(startTimerRef.current);
        startTimerRef.current = null;
      }

      const engine = activeEngineRef.current;

      if (engine === 'youtube') {
        const yt = ensureYouTubeController();
        if (!yt) return;

        if (pb.status === 'paused') {
          keepaliveRef.current?.release();
          yt.pause();
          const target = Math.max(0, pb.anchorPosition);
          if (forceSeek || Math.abs(yt.getCurrentTime() - target) > 0.5) {
            yt.seekTo(target);
          }
          setProgress(target);
          setIsBuffering(false);
          setIsPlaying(false);
          return;
        }

        const delayMs = pb.anchorServerTime - getServerTime();
        const executeStart = () => {
          const currentPb = playbackRef.current;
          if (currentPb.status !== 'playing' || !currentPb.currentVideoId) return;
          const target = getExpectedPosition();
          const cur = yt.getCurrentTime();
          if (forceSeek || Math.abs(cur - target) > 0.75) {
            yt.seekTo(target);
          }
          setProgress(target);
          yt.play();
        };

        if (delayMs > 50 && !document.hidden) {
          yt.seekTo(Math.max(0, pb.anchorPosition));
          yt.pause();
          startTimerRef.current = setTimeout(executeStart, delayMs);
        } else {
          executeStart();
        }
        return;
      }

      // HTML5 <audio> engine
      const audio = audioRef.current;
      if (!audio) return;

      if (pb.status === 'paused') {
        keepaliveRef.current?.release();
        audio.playbackRate = 1.0;
        if (!audio.paused) audio.pause();
        if (audio.readyState >= 1) {
          const target = Math.max(0, pb.anchorPosition);
          if (forceSeek || Math.abs(audio.currentTime - target) > 0.2) {
            try {
              audio.currentTime = target;
            } catch {
              // ignore
            }
          }
        }
        setProgress(pb.anchorPosition);
        setIsBuffering(false);
        return;
      }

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

          if (forceSeek || Math.abs(audio.currentTime - clampedTarget) > 0.35) {
            try {
              audio.currentTime = clampedTarget;
            } catch {
              // ignore
            }
          }
          setProgress(clampedTarget);
        }
        audio.playbackRate = 1.0;
        safePlayHtmlAudio(audio);
      };

      if (delayMs > 45 && !document.hidden) {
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
    [ensureYouTubeController, getExpectedPosition, safePlayHtmlAudio]
  );

  /**
   * Apply incoming canonical sync payload from server.
   */
  const applySyncState = useCallback(
    (sync: SyncStatePayload, isInitialHydration = false) => {
      const prevPb = playbackRef.current;
      if (!isInitialHydration && sync.playbackVersion < prevPb.playbackVersion) {
        return;
      }

      const prevVideoId = loadedVideoIdRef.current;
      const isSameVersionAndTrack =
        sync.currentVideoId === prevVideoId &&
        sync.playbackVersion === prevPb.playbackVersion &&
        sync.status === prevPb.status;

      // Guard: never re-seek or stutter if we're already playing this exact playbackVersion!
      if (isSameVersionAndTrack && prevVideoId) {
        setCurrentTrack(sync.currentTrack);
        return;
      }

      playbackRef.current = sync;
      setRoomStatus(sync.status);
      setVideoId(sync.currentVideoId);
      setCurrentTrack(sync.currentTrack);

      if (!sync.currentVideoId) {
        if (startTimerRef.current) clearTimeout(startTimerRef.current);
        keepaliveRef.current?.release();
        loadedVideoIdRef.current = null;
        optimisticNextVideoIdRef.current = null;
        failedEnginesRef.current.clear();
        stopHtmlAudio();
        stopYouTubeEngine();
        setIsPlaying(false);
        setIsBuffering(false);
        setAutoplayBlocked(false);
        setAudioError(null);
        setProgress(0);
        setDuration(0);
        setBufferedEnd(0);
        return;
      }

      // If our synchronous zero-gap onended handoff ALREADY started this exact next track,
      // simply confirm it without reloading or interrupting playback!
      if (optimisticNextVideoIdRef.current && sync.currentVideoId === optimisticNextVideoIdRef.current) {
        optimisticNextVideoIdRef.current = null;
        if (sync.currentTrack?.duration) setDuration(sync.currentTrack.duration);
        return;
      }
      optimisticNextVideoIdRef.current = null;

      if (sync.currentVideoId !== prevVideoId) {
        if (startTimerRef.current) clearTimeout(startTimerRef.current);
        // Keep native <audio> session alive during track switch (avoid competing with YouTube iframe focus)
        if (prevVideoId && sync.status === 'playing' && directStreamAvailableRef.current) {
          keepaliveRef.current?.hold(4000);
        }
        loadedVideoIdRef.current = sync.currentVideoId;
        reportedDurationForRef.current = null;
        failedEnginesRef.current.clear();
        setAudioError(null);
        setAutoplayBlocked(false);
        setBufferedEnd(0);
        setDuration(sync.currentTrack?.duration || 0);
        setProgress(getExpectedPosition());

        const preferredEngine: AudioEngine = directStreamAvailableRef.current ? 'audio' : 'youtube';
        loadTrackInEngine(sync.currentVideoId, preferredEngine);
      } else {
        // Explicit play / pause / seek on the same track
        alignPlaybackToState(true);
      }
    },
    [alignPlaybackToState, getExpectedPosition, loadTrackInEngine, stopHtmlAudio, stopYouTubeEngine]
  );

  // HTML5 <audio> lifecycle listeners
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onLoadedMetadata = () => {
      if (activeEngineRef.current !== 'audio') return;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
        reportDurationIfNeeded(loadedVideoIdRef.current, audio.duration);
      }
      alignPlaybackToState(true);
    };

    const onCanPlay = () => {
      if (activeEngineRef.current !== 'audio') return;
      setIsBuffering(false);
      if (playbackRef.current.status === 'playing' && audio.paused && !autoplayBlocked) {
        alignPlaybackToState(false);
      }
    };

    const onWaiting = () => {
      if (activeEngineRef.current !== 'audio') return;
      if (playbackRef.current.currentVideoId) setIsBuffering(true);
    };

    const onPlaying = () => {
      if (activeEngineRef.current !== 'audio') return;
      keepaliveRef.current?.release();
      setIsPlaying(true);
      setIsBuffering(false);
      setAutoplayBlocked(false);
      setAudioError(null);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
    };

    const onPause = () => {
      if (activeEngineRef.current !== 'audio') return;
      setIsPlaying(false);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
    };

    const onProgress = () => {
      if (activeEngineRef.current !== 'audio') return;
      if (audio.buffered.length > 0) {
        setBufferedEnd(audio.buffered.end(audio.buffered.length - 1));
      }
    };

    const onEnded = () => {
      if (activeEngineRef.current !== 'audio') return;
      setIsPlaying(false);
      handleTrackNaturallyEnded();
    };

    const onError = () => {
      if (activeEngineRef.current !== 'audio') return;
      const activeId = loadedVideoIdRef.current;
      if (!activeId) return;

      failedEnginesRef.current.add('audio');

      if (!failedEnginesRef.current.has('youtube')) {
        console.warn(`[Sync] Direct stream failed for ${activeId} — switching to instant YouTube engine`);
        loadTrackInEngine(activeId, 'youtube');
        return;
      }

      keepaliveRef.current?.release();
      setIsBuffering(false);
      setAudioError('Could not load audio stream');
      onToastRef.current('Audio failed to load, skipping to next track', 'error', 3500);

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
  }, [
    roomId,
    alignPlaybackToState,
    autoplayBlocked,
    handleTrackNaturallyEnded,
    loadTrackInEngine,
    reportDurationIfNeeded,
  ]);

  // Smooth UI progress ticker (250ms) + jitter-free bounded drift protection (every 2s)
  useEffect(() => {
    let tickCount = 0;

    const timer = setInterval(() => {
      const pb = playbackRef.current;
      if (!pb.currentVideoId) return;

      const engine = activeEngineRef.current;

      if (engine === 'youtube') {
        const yt = ytControllerRef.current;
        if (!yt) return;

        const currentTime = yt.getCurrentTime();
        const dur = yt.getDuration();
        const bufEnd = yt.getBufferedEnd();
        const state = yt.getPlayerState();

        if (!isUserSeekingRef.current) {
          setProgress(currentTime);
          if (dur > 0) {
            setDuration(dur);
            reportDurationIfNeeded(pb.currentVideoId, dur);
          }
          if (bufEnd > 0) setBufferedEnd(bufEnd);
        }

        tickCount += 1;
        // Update lock-screen position bar every ~2s
        if (tickCount % 8 === 0 && dur > 0 && 'mediaSession' in navigator && 'setPositionState' in navigator.mediaSession) {
          try {
            navigator.mediaSession.setPositionState({
              duration: dur,
              playbackRate: 1,
              position: Math.min(dur, Math.max(0, currentTime)),
            });
          } catch {
            // ignore
          }
        }

        // Jitter-free drift cap: only hard-seek YouTube if drift exceeds 2.5s
        // (hard sync always runs cleanly on track start/end and explicit seeks)
        if (tickCount % 8 === 0 && pb.status === 'playing' && state === 1 && !isUserSeekingRef.current) {
          const expected = getExpectedPosition();
          const absDrift = Math.abs(currentTime - expected);
          setDriftMs(Math.round(absDrift * 1000));

          if (absDrift > 2.5) {
            const clamped = dur > 0 ? Math.min(expected, Math.max(0, dur - 0.5)) : expected;
            yt.seekTo(clamped);
          }
        }
        return;
      }

      // HTML5 <audio> ticker
      const audio = audioRef.current;
      if (!audio) return;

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
      if (
        tickCount % 8 === 0 &&
        Number.isFinite(audio.duration) &&
        audio.duration > 0 &&
        'mediaSession' in navigator &&
        'setPositionState' in navigator.mediaSession
      ) {
        try {
          navigator.mediaSession.setPositionState({
            duration: audio.duration,
            playbackRate: audio.playbackRate || 1,
            position: Math.min(audio.duration, Math.max(0, audio.currentTime || 0)),
          });
        } catch {
          // ignore
        }
      }

      // Jitter-free drift cap on native <audio>:
      // < 350ms -> untouched (0 jitter)
      // 350ms - 2.5s -> imperceptible 1.5% speed glide
      // > 2.5s -> clean snap (e.g. phone woke from sleep)
      if (
        tickCount % 8 === 0 &&
        pb.status === 'playing' &&
        !audio.paused &&
        !audio.seeking &&
        audio.readyState >= 3 &&
        !isUserSeekingRef.current
      ) {
        const expected = getExpectedPosition();
        const drift = audio.currentTime - expected;
        const absDrift = Math.abs(drift);
        setDriftMs(Math.round(absDrift * 1000));

        if (absDrift < 0.35) {
          if (audio.playbackRate !== 1.0) audio.playbackRate = 1.0;
        } else if (absDrift <= 2.5) {
          audio.playbackRate = drift > 0 ? 0.985 : 1.015;
        } else {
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
  }, [getExpectedPosition, reportDurationIfNeeded]);

  // Catch up cleanly when returning from phone lock screen / background tab
  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) {
        runClockBurst(3);
        // Ask server for canonical room state in case server auto-advanced tracks while tab slept
        socket.emit('request_sync', { roomId });
        // If mobile browser suspended playback on the SAME track while backgrounded, resume & re-align cleanly
        if (playbackRef.current.status === 'playing' && playbackRef.current.currentVideoId) {
          setTimeout(() => {
            if (!document.hidden && playbackRef.current.status === 'playing') {
              alignPlaybackToState(false);
            }
          }, 260);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [roomId, alignPlaybackToState]);

  // Socket room lifecycle (granular listeners prevent join/leave/settings from jittering audio!)
  useEffect(() => {
    if (!roomId || !identity) return;

    const emitJoin = () => {
      socket.emit('join_room', {
        roomId,
        guestId: identity.isGuest ? identity.id : undefined,
        username: identity.username,
        avatarColor: identity.avatarColor,
      });
    };

    const handleConnect = () => {
      emitJoin();
    };

    const handleRoleAssigned = (data: { isHost: boolean }) => {
      setIsHost(Boolean(data.isHost));
    };

    const handleRoomState = (room: ClientRoomState) => {
      const userList = room.users || [];
      setUsers(userList);
      setQueue(room.queue || []);
      setHistory(room.history || []);
      setSuggestions(room.suggestions || []);
      setMessages(room.messages || []);
      setVoteThreshold(room.voteThreshold || Math.max(2, Math.ceil(userList.length / 2)));
      setAllowGuestControl(room.allowGuestControl !== false);
      setLoopMode(room.loopMode || 'off');
      setIsShuffle(Boolean(room.isShuffle));

      const me = userList.find((u) => u.id === identity.id || u.socketId === socket.id);
      if (me) setIsHost(Boolean(me.isHost));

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

    const handleUsersUpdated = (updatedUsers: RoomUser[]) => {
      const list = updatedUsers || [];
      setUsers(list);
      setVoteThreshold(Math.max(2, Math.ceil(list.length / 2)));
      const me = list.find((u) => u.id === identity.id || u.socketId === socket.id);
      if (me) setIsHost(Boolean(me.isHost));
    };

    const handleSettingsUpdated = (settings: {
      allowGuestControl?: boolean;
      loopMode?: LoopMode;
      isShuffle?: boolean;
    }) => {
      if (typeof settings.allowGuestControl === 'boolean') {
        setAllowGuestControl(settings.allowGuestControl);
      }
      if (settings.loopMode) setLoopMode(settings.loopMode);
      if (typeof settings.isShuffle === 'boolean') setIsShuffle(settings.isShuffle);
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

    const handleSuggestionsUpdated = (data: {
      suggestions: TrackSuggestion[];
      voteThreshold?: number;
    }) => {
      setSuggestions(data?.suggestions || []);
      if (typeof data?.voteThreshold === 'number' && data.voteThreshold >= 1) {
        setVoteThreshold(data.voteThreshold);
      }
    };

    const handleSuggestionCreated = (data: {
      title: string;
      kind: 'track' | 'playlist';
      count: number;
      username: string;
    }) => {
      const label =
        data.kind === 'playlist'
          ? `${data.username} suggested playlist "${data.title}" (${data.count} tracks)`
          : `${data.username} suggested "${data.title}"`;
      onToastRef.current(label, 'info', 3400);
    };

    const handleSuggestionApproved = (data: {
      title: string;
      kind: 'track' | 'playlist';
      count: number;
      by: 'host' | 'vote';
    }) => {
      const itemLabel =
        data.kind === 'playlist'
          ? `${data.count} tracks from "${data.title}"`
          : `"${data.title}"`;
      const msg =
        data.by === 'vote'
          ? `Voted into queue: ${itemLabel}`
          : `Host approved ${itemLabel}`;
      onToastRef.current(msg, 'success', 3200);
    };

    const handleChatMessage = (msg: ChatMessage) => {
      if (!msg?.id) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        const next = [...prev, msg];
        return next.length > 80 ? next.slice(-80) : next;
      });
    };

    const handleChatReactionUpdated = (data: {
      messageId: string;
      reactions: Record<string, string[]>;
    }) => {
      if (!data?.messageId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === data.messageId ? { ...m, reactions: data.reactions || {} } : m
        )
      );
    };

    const handleHostTransferred = (data: { fromUsername: string; toUsername: string }) => {
      onToastRef.current(`${data.toUsername} is now the room host`, 'info', 3400);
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
    socket.on('users_updated', handleUsersUpdated);
    socket.on('room_settings_updated', handleSettingsUpdated);
    socket.on('sync:state', handleSyncState);
    socket.on('queue_updated', handleQueueUpdated);
    socket.on('history_updated', handleHistoryUpdated);
    socket.on('suggestions_updated', handleSuggestionsUpdated);
    socket.on('suggestion:created', handleSuggestionCreated);
    socket.on('suggestion:approved', handleSuggestionApproved);
    socket.on('chat:message', handleChatMessage);
    socket.on('chat:reaction_updated', handleChatReactionUpdated);
    socket.on('host:transferred', handleHostTransferred);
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
      socket.off('users_updated', handleUsersUpdated);
      socket.off('room_settings_updated', handleSettingsUpdated);
      socket.off('sync:state', handleSyncState);
      socket.off('queue_updated', handleQueueUpdated);
      socket.off('history_updated', handleHistoryUpdated);
      socket.off('suggestions_updated', handleSuggestionsUpdated);
      socket.off('suggestion:created', handleSuggestionCreated);
      socket.off('suggestion:approved', handleSuggestionApproved);
      socket.off('chat:message', handleChatMessage);
      socket.off('chat:reaction_updated', handleChatReactionUpdated);
      socket.off('host:transferred', handleHostTransferred);
      socket.off('user:joined', handleUserJoined);
      socket.off('user:left', handleUserLeft);
      socket.off('force_disconnect', handleForceDisconnect);
      if (startTimerRef.current) clearTimeout(startTimerRef.current);
    };
  }, [roomId, identity, applySyncState]);

  const getCurrentPlaybackTime = useCallback((): number => {
    if (activeEngineRef.current === 'youtube') {
      return ytControllerRef.current?.getCurrentTime() || 0;
    }
    return audioRef.current?.currentTime || 0;
  }, []);

  // --- Room Control Actions ---
  const togglePlay = useCallback(() => {
    // Prime silent transition keepalive inside user gesture for iOS Safari background transitions
    keepaliveRef.current?.prime();

    if (!playbackRef.current.currentVideoId) return;

    if (autoplayBlocked && playbackRef.current.status === 'playing') {
      const target = getExpectedPosition();
      setAutoplayBlocked(false);
      if (activeEngineRef.current === 'youtube') {
        const yt = ensureYouTubeController();
        if (yt) {
          yt.seekTo(target);
          yt.play();
        }
      } else if (audioRef.current) {
        if (audioRef.current.readyState >= 1) {
          try {
            audioRef.current.currentTime = target;
          } catch {
            // ignore
          }
        }
        safePlayHtmlAudio(audioRef.current);
      }
      return;
    }

    if (!canControlRef.current) return;
    const timestamp = getCurrentPlaybackTime();
    if (playbackRef.current.status === 'playing') {
      socket.emit('host:pause', { roomId, timestamp });
    } else {
      socket.emit('host:play', {
        roomId,
        videoId: playbackRef.current.currentVideoId,
        timestamp,
      });
    }
  }, [roomId, autoplayBlocked, ensureYouTubeController, getCurrentPlaybackTime, getExpectedPosition, safePlayHtmlAudio]);

  const unlockAudio = useCallback(() => {
    keepaliveRef.current?.prime();
    const target = getExpectedPosition();
    setAutoplayBlocked(false);
    if (activeEngineRef.current === 'youtube') {
      const yt = ensureYouTubeController();
      if (yt) {
        yt.seekTo(target);
        yt.play();
      }
    } else if (audioRef.current) {
      if (audioRef.current.readyState >= 1) {
        try {
          audioRef.current.currentTime = target;
        } catch {
          // ignore
        }
      }
      safePlayHtmlAudio(audioRef.current);
    }
    socket.emit('request_sync', { roomId });
  }, [roomId, ensureYouTubeController, getExpectedPosition, safePlayHtmlAudio]);

  const forceResync = useCallback(() => {
    runClockBurst(5);
    // Force explicit re-alignment on manual resync click
    alignPlaybackToState(true);
    socket.emit('request_sync', { roomId });
    onToastRef.current('Resynced with room clock', 'info', 2000);
  }, [roomId, alignPlaybackToState]);

  const seekTo = useCallback(
    (seconds: number) => {
      if (!canControlRef.current) return;
      const clamped = Math.max(0, seconds);
      setProgress(clamped);
      if (activeEngineRef.current === 'youtube') {
        ytControllerRef.current?.seekTo(clamped);
      } else if (audioRef.current && audioRef.current.readyState >= 1) {
        try {
          audioRef.current.currentTime = clamped;
        } catch {
          // ignore
        }
      }
      socket.emit('host:seek', { roomId, timestamp: clamped });
    },
    [roomId]
  );

  const playNext = useCallback(() => {
    if (!canControlRef.current) return;
    keepaliveRef.current?.prime();
    socket.emit('host:play_next', { roomId });
  }, [roomId]);

  const playPrevious = useCallback(() => {
    if (!canControlRef.current || historyRef.current.length === 0) return;
    keepaliveRef.current?.prime();
    socket.emit('host:play_previous', { roomId });
  }, [roomId]);

  const playTrack = useCallback(
    (track: Track) => {
      if (!canControlRef.current) return;
      keepaliveRef.current?.prime();
      socket.emit('host:play_track', { roomId, track, timestamp: 0 });
    },
    [roomId]
  );

  const addToQueue = useCallback(
    (item: Track, playNextFlag = false) => {
      if (!canControlRef.current) return;
      keepaliveRef.current?.prime();
      socket.emit('host:queue_add', { roomId, item, playNext: playNextFlag });
    },
    [roomId]
  );

  const addBulkToQueue = useCallback(
    (items: Track[]) => {
      if (!canControlRef.current || items.length === 0) return;
      keepaliveRef.current?.prime();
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
    keepaliveRef.current?.release();
    stopHtmlAudio();
    stopYouTubeEngine();
    socket.emit('leave_room', { roomId });
  }, [roomId, stopHtmlAudio, stopYouTubeEngine]);

  const deleteRoom = useCallback(() => {
    if (!isHostRef.current) return;
    keepaliveRef.current?.release();
    stopHtmlAudio();
    stopYouTubeEngine();
    socket.emit('host:delete_room', { roomId });
  }, [roomId, stopHtmlAudio, stopYouTubeEngine]);

  const updateRoomProfile = useCallback(
    (username: string, avatarColor?: string) => {
      socket.emit('user:update_profile', { roomId, username, avatarColor });
    },
    [roomId]
  );

  // --- Participant Suggestions & Voting ---
  const suggestTrack = useCallback(
    (item: Track) => {
      socket.emit('suggestion:add', { roomId, kind: 'track', item });
    },
    [roomId]
  );

  const suggestPlaylist = useCallback(
    (title: string, tracks: Track[]) => {
      if (tracks.length === 0) return;
      socket.emit('suggestion:add', { roomId, kind: 'playlist', title, tracks });
    },
    [roomId]
  );

  const voteSuggestion = useCallback(
    (suggestionId: string) => {
      socket.emit('suggestion:vote', { roomId, suggestionId });
    },
    [roomId]
  );

  const approveSuggestion = useCallback(
    (suggestionId: string, playNextFlag = false) => {
      if (!canControlRef.current) return;
      keepaliveRef.current?.prime();
      socket.emit('suggestion:approve', { roomId, suggestionId, playNext: playNextFlag });
    },
    [roomId]
  );

  const rejectSuggestion = useCallback(
    (suggestionId: string) => {
      socket.emit('suggestion:reject', { roomId, suggestionId });
    },
    [roomId]
  );

  const sendChatMessage = useCallback(
    (text: string, replyToId?: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      socket.emit('chat:send', { roomId, text: trimmed.slice(0, 400), replyToId });
    },
    [roomId]
  );

  const reactToChatMessage = useCallback(
    (messageId: string, emoji: string) => {
      if (!messageId || !emoji) return;
      socket.emit('chat:react', { roomId, messageId, emoji });
    },
    [roomId]
  );

  const transferHost = useCallback(
    (targetSocketId: string) => {
      if (!isHostRef.current || !targetSocketId) return;
      socket.emit('host:transfer_host', { roomId, targetSocketId });
    },
    [roomId]
  );

  // Sync OS lock-screen / MediaSession metadata & hardware keys (play/pause/prev/next/seekto)
  useEffect(() => {
    if (maskMediaMetadata) {
      document.title = 'Guess the Song · Sangeetkar';
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.metadata = null;
          navigator.mediaSession.playbackState = 'none';
        } catch {
          // ignore
        }
      }
      return;
    }

    if (currentTrack) {
      document.title = `${currentTrack.title} · Sangeetkar`;
      if ('mediaSession' in navigator) {
        const vid = currentTrack.videoId;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: currentTrack.title,
          artist: currentTrack.author || 'Sangeetkar',
          album: `Room ${roomId.toUpperCase()}`,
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
        try {
          navigator.mediaSession.setActionHandler('seekto', (details) => {
            if (typeof details.seekTime === 'number') {
              seekTo(details.seekTime);
            }
          });
        } catch {
          // Older browsers may not support seekto
        }
      }
    } else {
      document.title = `Room ${roomId.toUpperCase()} · Sangeetkar`;
    }
  }, [maskMediaMetadata, currentTrack, roomId, togglePlay, playPrevious, playNext, seekTo]);

  return {
    audioRef,
    ytContainerRef,
    isHost,
    canControl,
    allowGuestControl,
    loopMode,
    isShuffle,
    users,
    queue,
    history,
    suggestions,
    messages,
    voteThreshold,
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
    transferHost,
    leaveRoom,
    deleteRoom,
    updateRoomProfile,
    suggestTrack,
    suggestPlaylist,
    voteSuggestion,
    approveSuggestion,
    rejectSuggestion,
    sendChatMessage,
    reactToChatMessage,
  };
}
