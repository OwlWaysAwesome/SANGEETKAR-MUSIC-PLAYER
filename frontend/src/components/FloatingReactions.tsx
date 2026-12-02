import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Check, Pencil, Plus, RotateCcw, Sparkles } from 'lucide-react';
import { socket } from '../lib/socket';
import EmojiPicker from './EmojiPicker';

interface FloatingReaction {
  id: string;
  emoji: string;
  x: number;
}

const DEFAULT_REACTION_EMOJIS = ['🔥', '❤️', '✨', '💃', '🎧', '🙌'];
const STORAGE_KEY = 'sangeetkar_custom_reactions';

function extractFirstEmoji(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const first = seg.segment(trimmed)[Symbol.iterator]().next().value;
    if (first?.segment) return first.segment.slice(0, 32);
  }
  return trimmed.slice(0, 32);
}

function loadCustomReactions(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_REACTION_EMOJIS;
    const parsed = JSON.parse(raw);
    if (
      Array.isArray(parsed) &&
      parsed.length === 6 &&
      parsed.every((e) => typeof e === 'string' && e.trim())
    ) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return DEFAULT_REACTION_EMOJIS;
}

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

  return { reactions, isOpen, setIsOpen, sendReaction, popoverRef };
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
}> = ({ isOpen, setIsOpen, sendReaction, popoverRef, align = 'center' }) => {
  const [emojis, setEmojis] = useState<string[]>(() => loadCustomReactions());
  const [drawerMode, setDrawerMode] = useState<'none' | 'send' | 'edit'>('none');
  const [activeSlot, setActiveSlot] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) {
      setDrawerMode('none');
    }
  }, [isOpen]);

  const persistEmojis = (next: string[]) => {
    setEmojis(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const replaceSlot = (newEmoji: string) => {
    const glyph = extractFirstEmoji(newEmoji);
    if (!glyph) return;
    const next = [...emojis];
    next[activeSlot] = glyph;
    persistEmojis(next);
  };

  const handleReset = () => {
    persistEmojis(DEFAULT_REACTION_EMOJIS);
  };

  const isEditing = drawerMode === 'edit';
  const isPickingAny = drawerMode === 'send';

  return (
    <div className="relative flex items-center justify-center" ref={popoverRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`tactile-icon w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
          isOpen
            ? 'bg-white/14 text-white ring-1 ring-white/20'
            : 'text-[var(--ink-secondary)] hover:text-white hover:bg-white/[0.08]'
        }`}
        title="Send live song reaction"
        aria-label="Send live song reaction"
        aria-expanded={isOpen}
      >
        <Sparkles className="w-[17px] h-[17px]" strokeWidth={1.85} />
      </button>

      {isOpen && (
        <div
          className={`popover-enter absolute bottom-full mb-3 z-50 flex flex-col items-center ${
            align === 'right' ? 'right-0 items-end' : 'left-1/2 -translate-x-1/2'
          }`}
        >
          {/* Full-Unicode Emoji Picker Drawer (Send any floating emoji OR Customize slots) */}
          {drawerMode !== 'none' && (
            <EmojiPicker
              className="mb-2 w-[292px]"
              maxHeightClass="h-[200px]"
              autoFocusSearch
              title={
                isEditing
                  ? `Slot ${activeSlot + 1} — pick any emoji`
                  : 'Send any floating reaction'
              }
              headerExtra={
                isEditing ? (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="text-[10.5px] text-white/55 hover:text-white flex items-center gap-1 cursor-pointer"
                    title="Reset to default emojis"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                ) : undefined
              }
              onClose={() => setDrawerMode('none')}
              onSelect={(emoji) => {
                if (isEditing) {
                  replaceSlot(emoji);
                } else {
                  sendReaction(emoji);
                }
              }}
            />
          )}

          {/* Main Floating Reaction Bar */}
          <div className="flex items-center gap-1 p-1.5 rounded-full glass-popover">
            {emojis.map((emoji, idx) => (
              <button
                key={`${idx}-${emoji}`}
                type="button"
                onClick={() => {
                  if (isEditing) {
                    setActiveSlot(idx);
                  } else {
                    sendReaction(emoji);
                  }
                }}
                className={`group w-9 h-9 flex items-center justify-center rounded-full cursor-pointer transition-all ${
                  isEditing && activeSlot === idx
                    ? 'bg-white/20 ring-1 ring-white/45 scale-105'
                    : 'hover:bg-white/12'
                }`}
                title={isEditing ? `Edit slot ${idx + 1}` : `React with ${emoji}`}
                aria-label={isEditing ? `Edit reaction slot ${idx + 1}` : `React with ${emoji}`}
              >
                <span className="text-lg transition-transform duration-150 group-hover:scale-125 group-active:scale-90">
                  {emoji}
                </span>
              </button>
            ))}

            <div className="w-px h-5 bg-white/12 mx-0.5" aria-hidden="true" />

            {/* Open Full Emoji Picker to fire ANY floating reaction */}
            <button
              type="button"
              onClick={() => setDrawerMode((m) => (m === 'send' ? 'none' : 'send'))}
              className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                isPickingAny
                  ? 'bg-white/18 text-white'
                  : 'text-white/55 hover:text-white hover:bg-white/10'
              }`}
              title="All emojis"
              aria-label="Browse all floating reaction emojis"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>

            {/* Customize the 6 quick slots with ANY emoji */}
            <button
              type="button"
              onClick={() => setDrawerMode((m) => (m === 'edit' ? 'none' : 'edit'))}
              className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                isEditing
                  ? 'bg-white/18 text-white'
                  : 'text-white/55 hover:text-white hover:bg-white/10'
              }`}
              title={isEditing ? 'Done customizing' : 'Customize quick emojis'}
              aria-label={isEditing ? 'Done customizing reactions' : 'Customize quick reaction emojis'}
            >
              {isEditing ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export type { FloatingReaction };
