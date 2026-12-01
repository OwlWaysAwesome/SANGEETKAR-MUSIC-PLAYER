import React, { useState, useEffect, useCallback, useRef } from 'react';
import { socket } from '../lib/socket';
import { Sparkles } from 'lucide-react';

interface FloatingReaction {
  id: string;
  emoji: string;
  x: number;
}

const REACTION_EMOJIS = ['🔥', '❤️', '✨', '💃', '🎧', '🙌'];

export const useFloatingReactions = (roomId: string, username?: string) => {
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const lastSentRef = useRef<number>(0);
  const cleanupTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const popoverRef = useRef<HTMLDivElement>(null);

  const addReaction = useCallback((emoji: string) => {
    const id = `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const x = 14 + Math.random() * 72;
    setReactions((prev) => [...prev, { id, emoji, x }]);

    const timer = setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
      cleanupTimers.current.delete(id);
    }, 2500);
    cleanupTimers.current.set(id, timer);
  }, []);

  useEffect(() => {
    const handleReaction = (data: { emoji: string }) => {
      addReaction(data.emoji);
    };
    socket.on('reaction:broadcast', handleReaction);
    const timers = cleanupTimers.current;
    return () => {
      socket.off('reaction:broadcast', handleReaction);
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, [addReaction]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const sendReaction = useCallback(
    (emoji: string) => {
      const now = Date.now();
      if (now - lastSentRef.current < 260) return;
      lastSentRef.current = now;
      socket.emit('reaction:send', { roomId, emoji, username });
      addReaction(emoji);
    },
    [roomId, username, addReaction]
  );

  return { reactions, isOpen, setIsOpen, sendReaction, popoverRef, REACTION_EMOJIS };
};

export const ReactionOverlay: React.FC<{ reactions: FloatingReaction[] }> = ({ reactions }) => (
  <div className="absolute inset-0 pointer-events-none overflow-hidden z-30" aria-hidden="true">
    {reactions.map((r) => (
      <div key={r.id} className="reaction-float absolute bottom-2" style={{ left: `${r.x}%` }}>
        <span className="text-3xl md:text-4xl drop-shadow-[0_10px_22px_rgba(0,0,0,0.65)]">
          {r.emoji}
        </span>
      </div>
    ))}
  </div>
);

export const ReactionButton: React.FC<{
  isOpen: boolean;
  setIsOpen: (v: boolean) => void;
  sendReaction: (emoji: string) => void;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  align?: 'center' | 'right';
}> = ({ isOpen, setIsOpen, sendReaction, popoverRef, align = 'center' }) => (
  <div className="relative flex items-center justify-center" ref={popoverRef}>
    <button
      type="button"
      onClick={() => setIsOpen(!isOpen)}
      className={`tactile-icon w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
        isOpen
          ? 'bg-white/14 text-white ring-1 ring-white/20'
          : 'text-[var(--ink-secondary)] hover:text-white hover:bg-white/[0.08]'
      }`}
      title="Send live reaction"
      aria-label="Send live reaction"
      aria-expanded={isOpen}
    >
      <Sparkles className="w-[17px] h-[17px]" strokeWidth={1.85} />
    </button>

    {isOpen && (
      <div
        className={`popover-enter absolute bottom-full mb-3 flex items-center gap-1 p-1.5 rounded-full glass-popover z-50 ${
          align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2'
        }`}
      >
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => sendReaction(emoji)}
            className="group w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/12 cursor-pointer transition-colors"
            title={`React with ${emoji}`}
            aria-label={`React with ${emoji}`}
          >
            <span className="text-lg transition-transform duration-150 group-hover:scale-125 group-active:scale-90">
              {emoji}
            </span>
          </button>
        ))}
      </div>
    )}
  </div>
);

export { REACTION_EMOJIS };
export type { FloatingReaction };
