import { useCallback, useEffect, useRef, useState } from 'react';
import { BACKEND_URL } from '../config';
import { getServerTime, socket } from '../lib/socket';
import {
  getGlobleHistorySeed,
  getGtsHistorySeed,
  recordGameHistoryKey,
} from '../lib/gameHistory';
import type {
  ClientGameState,
  ClientRoomState,
  GameLeaderboardEntry,
  GtsAnswerMode,
  GtsDifficulty,
  GtsGuessTarget,
  GtsPoolId,
} from '../types/room';

export interface StartGtsOptions {
  poolId: GtsPoolId;
  rounds: number;
  difficulty: GtsDifficulty;
  answerMode: GtsAnswerMode;
  guessTarget: GtsGuessTarget;
  customPlaylistUrl?: string;
}

export interface GtsChoiceFeedback {
  accepted: boolean;
  correct: boolean;
  pointsEarned: number;
  nonce: number;
}

export interface GlobleDuplicateNotice {
  code: string;
  name: string;
  lat: number;
  lng: number;
  nonce: number;
}

export interface GtsGuessFeedback {
  accepted: boolean;
  matchedArtist: boolean;
  matchedTitle: boolean;
  solvedNow: boolean;
  pointsEarned: number;
  nonce: number;
}

interface UseGameSyncOptions {
  roomId: string;
  volume: number;
  isMuted: boolean;
  onToast: (
    message: string,
    type?: 'success' | 'error' | 'info' | 'warning',
    duration?: number
  ) => void;
}

export function useGameSync({
  roomId,
  volume,
  isMuted,
  onToast,
}: UseGameSyncOptions) {
  const [gameState, setGameState] = useState<ClientGameState | null>(null);
  const [leaderboard, setLeaderboard] = useState<GameLeaderboardEntry[]>([]);
  const [duplicateNotice, setDuplicateNotice] = useState<GlobleDuplicateNotice | null>(null);
  const [lastGtsGuessFeedback, setLastGtsGuessFeedback] = useState<GtsGuessFeedback | null>(null);
  const [lastGtsChoiceFeedback, setLastGtsChoiceFeedback] = useState<GtsChoiceFeedback | null>(null);
  const [gtsAudioPlaying, setGtsAudioPlaying] = useState(false);
  const [gtsAudioAutoplayBlocked, setGtsAudioAutoplayBlocked] = useState(false);

  const gameAudioRef = useRef<HTMLAudioElement | null>(null);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const loadedRoundKeyRef = useRef<string | null>(null);
  const preloadedUrlRef = useRef<string | null>(null);
  const scheduledPlayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roundCleanupRef = useRef<(() => void) | null>(null);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  const onToastRef = useRef(onToast);
  useEffect(() => {
    onToastRef.current = onToast;
  }, [onToast]);
  useEffect(() => {
    volumeRef.current = volume;
    isMutedRef.current = isMuted;
  }, [volume, isMuted]);

  // Apply room volume & mute to the Guess the Song audio element
  useEffect(() => {
    const audio = gameAudioRef.current;
    if (audio) {
      audio.volume = isMuted ? 0 : Math.min(1, Math.max(0, volume / 100));
    }
  }, [volume, isMuted]);

  const clearRoundHandlers = useCallback(() => {
    if (scheduledPlayTimerRef.current) {
      clearTimeout(scheduledPlayTimerRef.current);
      scheduledPlayTimerRef.current = null;
    }
    if (roundCleanupRef.current) {
      roundCleanupRef.current();
      roundCleanupRef.current = null;
    }
  }, []);

  const stopGameAudio = useCallback(() => {
    clearRoundHandlers();
    const audio = gameAudioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    loadedRoundKeyRef.current = null;
    setGtsAudioPlaying(false);
    setGtsAudioAutoplayBlocked(false);
  }, [clearRoundHandlers]);

  // Cleanup audio on unmount
  useEffect(() => {
    const preloadEl = preloadAudioRef.current;
    return () => {
      stopGameAudio();
      if (preloadEl) {
        preloadEl.removeAttribute('src');
        preloadEl.load();
      }
    };
  }, [stopGameAudio]);

  // Socket subscriptions for real-time game state, leaderboard, and anti-repeat history
  useEffect(() => {
    if (!roomId) return;

    const sendHistorySeed = () => {
      const globleKeys = getGlobleHistorySeed();
      const gtsKeys = getGtsHistorySeed();
      if (globleKeys.length > 0 || gtsKeys.length > 0) {
        socket.emit('game:seed_history', { roomId, globleKeys, gtsKeys });
      }
    };

    const handleRoomState = (room: ClientRoomState) => {
      setGameState(room.gameState ?? null);
      setLeaderboard(room.gameLeaderboard ?? []);
      sendHistorySeed();
    };

    const handleGameState = (state: ClientGameState | null) => {
      setGameState(state);
    };

    const handleLeaderboard = (board: GameLeaderboardEntry[]) => {
      setLeaderboard(Array.isArray(board) ? board : []);
    };

    const handleGlobleDuplicate = (data: {
      code: string;
      name: string;
      lat: number;
      lng: number;
    }) => {
      setDuplicateNotice({ ...data, nonce: Date.now() });
    };

    const handleHistoryRecord = (data: {
      gameType: 'globle' | 'guess_the_song';
      key: string;
    }) => {
      if (data?.gameType && data?.key) {
        recordGameHistoryKey(data.gameType, data.key);
      }
    };

    const handleGtsGuessResult = (res: {
      accepted: boolean;
      matchedArtist: boolean;
      matchedTitle: boolean;
      solvedNow: boolean;
      pointsEarned: number;
    }) => {
      setLastGtsGuessFeedback({ ...res, nonce: Date.now() });
    };

    const handleGtsChoiceResult = (res: {
      accepted: boolean;
      correct: boolean;
      pointsEarned: number;
    }) => {
      setLastGtsChoiceFeedback({ ...res, nonce: Date.now() });
    };

    const handleGameError = (data: { message?: string }) => {
      if (data?.message) {
        onToastRef.current(data.message, 'warning', 3200);
      }
    };

    socket.on('room_state', handleRoomState);
    socket.on('game:state', handleGameState);
    socket.on('game:leaderboard', handleLeaderboard);
    socket.on('game:globle_duplicate', handleGlobleDuplicate);
    socket.on('game:history_record', handleHistoryRecord);
    socket.on('game:gts_guess_result', handleGtsGuessResult);
    socket.on('game:gts_choice_result', handleGtsChoiceResult);
    socket.on('game:error', handleGameError);

    return () => {
      socket.off('room_state', handleRoomState);
      socket.off('game:state', handleGameState);
      socket.off('game:leaderboard', handleLeaderboard);
      socket.off('game:globle_duplicate', handleGlobleDuplicate);
      socket.off('game:history_record', handleHistoryRecord);
      socket.off('game:gts_guess_result', handleGtsGuessResult);
      socket.off('game:gts_choice_result', handleGtsChoiceResult);
      socket.off('game:error', handleGameError);
    };
  }, [roomId]);

  // Synchronized Guess the Song audio playback & zero-dead-air preloading
  useEffect(() => {
    if (!gameState || gameState.type !== 'guess_the_song') {
      stopGameAudio();
      return;
    }

    // Preload next round's verified opaque audio buffer during countdown (Round 1) & reveal phases
    if (
      (gameState.phase === 'countdown' || gameState.phase === 'reveal') &&
      gameState.nextPreloadAudioUrl
    ) {
      const fullPreloadUrl = `${BACKEND_URL}${gameState.nextPreloadAudioUrl}`;
      if (preloadedUrlRef.current !== fullPreloadUrl && preloadAudioRef.current) {
        preloadedUrlRef.current = fullPreloadUrl;
        preloadAudioRef.current.src = fullPreloadUrl;
        preloadAudioRef.current.load();
      }
    }

    if (
      gameState.phase === 'loading' ||
      gameState.phase === 'countdown' ||
      gameState.phase === 'finished'
    ) {
      stopGameAudio();
      return;
    }

    if (!gameState.roundToken || !gameState.audioUrl) {
      return;
    }

    const audio = gameAudioRef.current;
    if (!audio) return;

    const roundKey = `${gameState.startedAt}:${gameState.roundIndex}:${gameState.roundToken}`;
    if (loadedRoundKeyRef.current === roundKey) {
      return;
    }

    // Tear down any lingering handlers from the previous round BEFORE starting this round
    clearRoundHandlers();
    loadedRoundKeyRef.current = roundKey;
    setGtsAudioAutoplayBlocked(false);

    const baseAudioUrl = `${BACKEND_URL}${gameState.audioUrl}`;
    const roundStartServerTime = gameState.roundStartServerTime;
    const clipStartOffsetSec = gameState.clipStartOffsetSec || 0;
    let cancelled = false;
    let retryCount = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let activeMetaHandler: (() => void) | null = null;

    const detachMeta = () => {
      if (activeMetaHandler) {
        audio.removeEventListener('loadedmetadata', activeMetaHandler);
        audio.removeEventListener('canplay', activeMetaHandler);
        activeMetaHandler = null;
      }
    };

    const seekAndPlay = () => {
      if (cancelled || loadedRoundKeyRef.current !== roundKey) return;
      detachMeta();

      const elapsedSec = Math.max(0, (getServerTime() - roundStartServerTime) / 1000);
      const targetPos = Math.max(0, clipStartOffsetSec + elapsedSec);

      try {
        if (audio.readyState >= 1 && targetPos > 0.35) {
          const clamped =
            Number.isFinite(audio.duration) && audio.duration > 1
              ? Math.min(targetPos, Math.max(0, audio.duration - 0.5))
              : targetPos;
          if (Math.abs(audio.currentTime - clamped) > 0.35) {
            audio.currentTime = clamped;
          }
        }
      } catch {
        // ignore seek edge case
      }

      audio.volume = isMutedRef.current ? 0 : Math.min(1, Math.max(0, volumeRef.current / 100));
      audio
        .play()
        .then(() => {
          if (cancelled) return;
          setGtsAudioPlaying(true);
          setGtsAudioAutoplayBlocked(false);
        })
        .catch((err) => {
          if (cancelled) return;
          if (err?.name === 'NotAllowedError') {
            setGtsAudioAutoplayBlocked(true);
            setGtsAudioPlaying(false);
          } else if (err?.name !== 'AbortError') {
            scheduleRetry();
          }
        });
    };

    const startPlaybackAligned = () => {
      if (cancelled || loadedRoundKeyRef.current !== roundKey) return;
      if (audio.readyState >= 1) {
        seekAndPlay();
      } else {
        detachMeta();
        activeMetaHandler = () => {
          seekAndPlay();
        };
        audio.addEventListener('loadedmetadata', activeMetaHandler, { once: true });
        audio.addEventListener('canplay', activeMetaHandler, { once: true });
      }
    };

    const scheduleRetry = () => {
      if (cancelled || loadedRoundKeyRef.current !== roundKey) return;
      if (retryCount >= 2) return;
      retryCount += 1;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        if (cancelled || loadedRoundKeyRef.current !== roundKey) return;
        audio.pause();
        audio.src = `${baseAudioUrl}?r=${retryCount}`;
        audio.load();
        startPlaybackAligned();
      }, 450 * retryCount);
    };

    const onAudioError = () => {
      if (cancelled || loadedRoundKeyRef.current !== roundKey) return;
      scheduleRetry();
    };

    const onAudioStalled = () => {
      if (cancelled || loadedRoundKeyRef.current !== roundKey) return;
      if (audio.paused && audio.readyState < 3) {
        scheduleRetry();
      }
    };

    audio.addEventListener('error', onAudioError);
    audio.addEventListener('stalled', onAudioStalled);

    roundCleanupRef.current = () => {
      cancelled = true;
      detachMeta();
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      audio.removeEventListener('error', onAudioError);
      audio.removeEventListener('stalled', onAudioStalled);
    };

    audio.pause();
    audio.volume = isMutedRef.current ? 0 : Math.min(1, Math.max(0, volumeRef.current / 100));
    audio.src = baseAudioUrl;
    audio.load();

    const delayMs = roundStartServerTime - getServerTime();
    if (delayMs > 45 && gameState.phase === 'playing') {
      scheduledPlayTimerRef.current = setTimeout(() => {
        scheduledPlayTimerRef.current = null;
        startPlaybackAligned();
      }, delayMs);
    } else {
      startPlaybackAligned();
    }
  }, [gameState, clearRoundHandlers, stopGameAudio]);

  // Listen to native play/pause events on game audio
  useEffect(() => {
    const audio = gameAudioRef.current;
    if (!audio) return;
    const onPlay = () => {
      setGtsAudioPlaying(true);
      setGtsAudioAutoplayBlocked(false);
    };
    const onPause = () => setGtsAudioPlaying(false);
    audio.addEventListener('playing', onPlay);
    audio.addEventListener('pause', onPause);
    return () => {
      audio.removeEventListener('playing', onPlay);
      audio.removeEventListener('pause', onPause);
    };
  }, []);

  // Strict Anti-Cheat Masking: lock document.title and clear navigator.mediaSession during active GTS rounds
  const isGtsMasked = Boolean(
    gameState &&
      gameState.type === 'guess_the_song' &&
      (gameState.phase === 'loading' ||
        gameState.phase === 'countdown' ||
        gameState.phase === 'playing')
  );

  useEffect(() => {
    if (!isGtsMasked) return;

    document.title = 'Guess the Song · Sangeetkar';
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // ignore
      }
    }
  }, [isGtsMasked]);

  const unlockGameAudio = useCallback(() => {
    const audio = gameAudioRef.current;
    if (!audio || !gameState || gameState.type !== 'guess_the_song') return;
    const elapsedSec = Math.max(
      0,
      (getServerTime() - gameState.roundStartServerTime) / 1000
    );
    const targetPos = Math.max(0, (gameState.clipStartOffsetSec || 0) + elapsedSec);
    try {
      if (audio.readyState >= 1 && targetPos > 0.2) {
        const clamped =
          Number.isFinite(audio.duration) && audio.duration > 1
            ? Math.min(targetPos, Math.max(0, audio.duration - 0.5))
            : targetPos;
        audio.currentTime = clamped;
      }
    } catch {
      // ignore
    }
    audio
      .play()
      .then(() => {
        setGtsAudioPlaying(true);
        setGtsAudioAutoplayBlocked(false);
      })
      .catch(() => {});
  }, [gameState]);

  // --- Game Actions ---
  const startGloble = useCallback(() => {
    socket.emit('game:start_globle', {
      roomId,
      excludeSeedKeys: getGlobleHistorySeed(),
    });
  }, [roomId]);

  const submitGlobleGuess = useCallback(
    (country: string) => {
      const cleaned = country.trim();
      if (!cleaned) return;
      socket.emit('game:globle_guess', { roomId, country: cleaned });
    },
    [roomId]
  );

  const revealGloble = useCallback(() => {
    socket.emit('game:globle_reveal', { roomId });
  }, [roomId]);

  const nextGlobleCountry = useCallback(() => {
    socket.emit('game:globle_next', { roomId });
  }, [roomId]);

  const startGuessTheSong = useCallback(
    (opts: StartGtsOptions) => {
      socket.emit('game:start_gts', {
        roomId,
        poolId: opts.poolId,
        rounds: opts.rounds,
        difficulty: opts.difficulty,
        answerMode: opts.answerMode,
        guessTarget: opts.guessTarget,
        customPlaylistUrl: opts.customPlaylistUrl?.trim() || undefined,
        excludeSeedKeys: getGtsHistorySeed(),
      });
    },
    [roomId]
  );

  const submitGtsGuess = useCallback(
    (guess: string) => {
      const cleaned = guess.trim();
      if (!cleaned) return;
      socket.emit('game:gts_guess', { roomId, guess: cleaned });
    },
    [roomId]
  );

  const submitGtsChoice = useCallback(
    (choiceId: string) => {
      const cleaned = choiceId.trim();
      if (!cleaned) return;
      socket.emit('game:gts_choice', { roomId, choiceId: cleaned });
    },
    [roomId]
  );

  const skipGtsRound = useCallback(() => {
    socket.emit('game:gts_skip_round', { roomId });
  }, [roomId]);

  const endGame = useCallback(() => {
    socket.emit('game:end', { roomId });
  }, [roomId]);

  return {
    gameAudioRef,
    preloadAudioRef,
    gameState,
    leaderboard,
    duplicateNotice,
    lastGtsGuessFeedback,
    lastGtsChoiceFeedback,
    isGtsMasked,
    gtsAudioPlaying,
    gtsAudioAutoplayBlocked,
    unlockGameAudio,
    startGloble,
    submitGlobleGuess,
    revealGloble,
    nextGlobleCountry,
    startGuessTheSong,
    submitGtsGuess,
    submitGtsChoice,
    skipGtsRound,
    endGame,
  };
}
