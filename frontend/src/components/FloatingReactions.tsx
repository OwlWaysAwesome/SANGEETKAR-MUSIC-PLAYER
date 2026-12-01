import React, { useState, useEffect, useCallback, useRef } from 'react';
import { socket } from '../lib/socket';
import { Smile } from 'lucide-react';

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
    const x = 15 + Math.random() * 70;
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
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen]);

  const sendReaction = useCallback(
    (emoji: string) => {
      const now = Date.now();
      if (now - lastSentRef.current < 280) return;
      lastSentRef.current = now;
      socket.emit('reaction:send', { roomId, emoji, username });
      addReaction(emoji);
    },
    [roomId, username, addReaction]
  );

  return { reactions, isOpen, setIsOpen, sendReaction, popoverRef, REACTION_EMOJIS };
};

export const ReactionOverlay: React.FC<{ reactions: FloatingReaction[] }> = ({ reactions }) => (
  <div className="absolute inset-0 pointer-events-none overflow-hidden z-30">
    {reactions.map((r) => (
      <div key={r.id} className="reaction-float absolute bottom-0" style={{ left: `${r.x}%` }}>
        <span className="text-3xl md:text-4xl drop-shadow-lg">{r.emoji}</span>
      </div>
    ))}
  </div>
);

export const ReactionButton: React.FC<{
  isOpen: boolean;
  setIsOpen: (v: boolean) => void;
  sendReaction: (emoji: string) => void;
  popoverRef: React.RefObject<HTMLDivElement | null>;
}> = ({ isOpen, setIsOpen, sendReaction, popoverRef }) => (
  <div className="relative flex items-center justify-center" ref={popoverRef}>
    <button
      type="button"
      onClick={() => setIsOpen(!isOpen)}
      className={`p-1.5 rounded-lg transition-colors flex items-center justify-center ${
        isOpen ? 'text-[#e5a94c] bg-white/[0.08]' : 'text-white/50 hover:text-white'
      }`}
      title="Send Reaction"
    >
      <Smile className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
    </button>

    {isOpen && (
      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 flex items-center gap-1 p-1.5 rounded-full studio-panel shadow-2xl">
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => sendReaction(emoji)}
            className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/10 active:scale-90 transition-all text-lg hover:scale-120"
            title={emoji}
          >
            {emoji}
          </button>
        ))}
      </div>
    )}
  </div>
);

export { REACTION_EMOJIS };
export type { FloatingReaction };
