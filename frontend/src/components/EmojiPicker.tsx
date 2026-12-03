import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Coffee,
  Compass,
  Flag,
  Hand,
  Lightbulb,
  Loader2,
  PawPrint,
  Search,
  Smile,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';

export interface EmojiEntry {
  emoji: string;
  name: string;
  slug: string;
  skin_tone_support?: boolean;
}

export interface EmojiGroup {
  name: string;
  slug: string;
  emojis: EmojiEntry[];
}

const RECENT_EMOJIS_KEY = 'sangeetkar_recent_emojis';
const SKIN_TONE_KEY = 'sangeetkar_emoji_skin_tone';
const MAX_RECENT = 24;

const SKIN_TONES = [
  { id: '', label: 'Default', swatch: '#f6c744' },
  { id: '\u{1F3FB}', label: 'Light', swatch: '#f7d7c4' },
  { id: '\u{1F3FC}', label: 'Medium-Light', swatch: '#d8b094' },
  { id: '\u{1F3FD}', label: 'Medium', swatch: '#bb9167' },
  { id: '\u{1F3FE}', label: 'Medium-Dark', swatch: '#8e562e' },
  { id: '\u{1F3FF}', label: 'Dark', swatch: '#613d30' },
];

const GROUP_ICON_MAP: Record<string, React.FC<{ className?: string }>> = {
  smileys_emotion: Smile,
  people_body: Hand,
  animals_nature: PawPrint,
  food_drink: Coffee,
  travel_places: Compass,
  activities: Trophy,
  objects: Lightbulb,
  symbols: Sparkles,
  flags: Flag,
};

let cachedGroups: EmojiGroup[] | null = null;
let loadPromise: Promise<EmojiGroup[]> | null = null;

async function loadEmojiGroups(): Promise<EmojiGroup[]> {
  if (cachedGroups) return cachedGroups;
  if (!loadPromise) {
    loadPromise = import('unicode-emoji-json/data-by-group.json').then((mod) => {
      const data = (mod.default ?? mod) as EmojiGroup[];
      cachedGroups = data;
      return data;
    });
  }
  return loadPromise;
}

function applySkinTone(entry: EmojiEntry, tone: string): string {
  if (!tone || !entry.skin_tone_support) return entry.emoji;
  // Remove trailing variation selector-16 before inserting FitzPatrick modifier when needed
  const base = entry.emoji;
  const zwjIdx = base.indexOf('\u200D');
  if (zwjIdx !== -1) {
    const head = base.slice(0, zwjIdx).replace(/\uFE0F$/, '');
    return `${head}${tone}${base.slice(zwjIdx)}`;
  }
  return `${base.replace(/\uFE0F$/, '')}${tone}`;
}

function loadRecentEmojis(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_EMOJIS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function recordRecentEmoji(emoji: string): string[] {
  const prev = loadRecentEmojis();
  const next = [emoji, ...prev.filter((e) => e !== emoji)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

function loadSavedSkinTone(): string {
  try {
    return localStorage.getItem(SKIN_TONE_KEY) || '';
  } catch {
    return '';
  }
}

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose?: () => void;
  title?: string;
  headerExtra?: React.ReactNode;
  maxHeightClass?: string;
  className?: string;
  autoFocusSearch?: boolean;
}

const EmojiPicker: React.FC<EmojiPickerProps> = ({
  onSelect,
  onClose,
  title,
  headerExtra,
  maxHeightClass = 'h-[210px]',
  className = '',
  autoFocusSearch = false,
}) => {
  const [groups, setGroups] = useState<EmojiGroup[]>(() => cachedGroups || []);
  const [isLoading, setIsLoading] = useState(!cachedGroups);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>(() =>
    loadRecentEmojis().length > 0 ? 'recent' : 'smileys_emotion'
  );
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => loadRecentEmojis());
  const [skinTone, setSkinTone] = useState<string>(() => loadSavedSkinTone());
  const [showTones, setShowTones] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const gridScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (cachedGroups) {
      setGroups(cachedGroups);
      setIsLoading(false);
      return;
    }
    let mounted = true;
    loadEmojiGroups()
      .then((data) => {
        if (mounted) {
          setGroups(data);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (autoFocusSearch) {
      const id = requestAnimationFrame(() => searchInputRef.current?.focus());
      return () => cancelAnimationFrame(id);
    }
  }, [autoFocusSearch]);

  const allEmojis = useMemo(() => {
    const flat: EmojiEntry[] = [];
    for (const g of groups) {
      for (const e of g.emojis) flat.push(e);
    }
    return flat;
  }, [groups]);

  const trimmedSearch = search.trim().toLowerCase();

  const searchResults = useMemo(() => {
    if (!trimmedSearch) return [];
    const tokens = trimmedSearch.split(/\s+/).filter(Boolean);
    return allEmojis.filter((entry) => {
      const hay = `${entry.name} ${entry.slug.replace(/_/g, ' ')}`;
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [allEmojis, trimmedSearch]);

  const activeGroup = useMemo(() => {
    if (activeCategory === 'recent') return null;
    return groups.find((g) => g.slug === activeCategory) || groups[0] || null;
  }, [groups, activeCategory]);

  const handlePick = (emojiStr: string) => {
    const updated = recordRecentEmoji(emojiStr);
    setRecentEmojis(updated);
    onSelect(emojiStr);
  };

  const handleSelectTone = (tone: string) => {
    setSkinTone(tone);
    setShowTones(false);
    try {
      localStorage.setItem(SKIN_TONE_KEY, tone);
    } catch {
      // ignore
    }
  };

  const currentToneObj = SKIN_TONES.find((t) => t.id === skinTone) || SKIN_TONES[0];

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && onClose) {
          e.stopPropagation();
          onClose();
        }
      }}
      className={`rounded-[20px] glass-popover p-2.5 flex flex-col gap-2 select-none ${className}`}
    >
      {/* Optional header row (for Customize mode or reaction title) */}
      {(title || headerExtra || onClose) && (
        <div className="flex items-center justify-between gap-2 px-0.5">
          {title ? (
            <span className="text-[11px] font-semibold text-[#16222E] truncate">{title}</span>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-1.5 shrink-0">
            {headerExtra}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="w-5 h-5 rounded-full flex items-center justify-center text-[#526577] hover:text-[#16222E] hover:bg-[#16222E]/[0.07] cursor-pointer"
                aria-label="Close emoji picker"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Search + Skin Tone Bar */}
      <div className="relative flex items-center gap-1.5">
        <div className="glass-input flex-1 min-w-0 rounded-full pl-2.5 pr-2 py-1 flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5 text-[#6B7F92] shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search all emojis…"
            aria-label="Search all emojis"
            className="flex-1 min-w-0 bg-transparent text-xs text-[#16222E] placeholder:text-[#6B7F92] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="text-[#6B7F92] hover:text-[#16222E] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Skin Tone Swatch Selector */}
        <button
          type="button"
          onClick={() => setShowTones((v) => !v)}
          className="w-7 h-7 rounded-full glass-pill flex items-center justify-center shrink-0 cursor-pointer"
          title={`Skin tone: ${currentToneObj.label}`}
          aria-label="Select emoji skin tone"
        >
          <span
            className="w-3.5 h-3.5 rounded-full ring-1 ring-[#16222E]/20"
            style={{ backgroundColor: currentToneObj.swatch }}
          />
        </button>

        {showTones && (
          <div className="popover-enter absolute right-0 top-full mt-1.5 z-30 flex items-center gap-1 p-1.5 rounded-full glass-popover">
            {SKIN_TONES.map((tone) => (
              <button
                key={tone.label}
                type="button"
                onClick={() => handleSelectTone(tone.id)}
                title={tone.label}
                aria-label={`${tone.label} skin tone`}
                className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-115 ${
                  skinTone === tone.id ? 'ring-2 ring-[#16222E]' : ''
                }`}
              >
                <span
                  className="w-4 h-4 rounded-full"
                  style={{ backgroundColor: tone.swatch }}
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Category Tabs (hidden while searching) */}
      {!trimmedSearch && (
        <div className="flex items-center justify-between gap-0.5 px-0.5 pb-1 border-b border-[#16222E]/[0.08]">
          <button
            type="button"
            onClick={() => {
              setActiveCategory('recent');
              gridScrollRef.current?.scrollTo({ top: 0 });
            }}
            className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              activeCategory === 'recent'
                ? 'bg-[#16222E]/[0.1] text-[#16222E]'
                : 'text-[#6B7F92] hover:text-[#16222E] hover:bg-[#16222E]/[0.06]'
            }`}
            title="Recently used"
            aria-label="Recently used emojis"
          >
            <Clock className="w-3.5 h-3.5" />
          </button>

          {groups.map((group) => {
            const Icon = GROUP_ICON_MAP[group.slug] || Smile;
            const isActive = activeCategory === group.slug;
            return (
              <button
                key={group.slug}
                type="button"
                onClick={() => {
                  setActiveCategory(group.slug);
                  gridScrollRef.current?.scrollTo({ top: 0 });
                }}
                className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#16222E]/[0.1] text-[#16222E]'
                    : 'text-[#6B7F92] hover:text-[#16222E] hover:bg-[#16222E]/[0.06]'
                }`}
                title={group.name}
                aria-label={group.name}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}
        </div>
      )}

      {/* Scrollable Emoji Grid */}
      <div
        ref={gridScrollRef}
        className={`${maxHeightClass} overflow-y-auto thin-scroll pr-0.5 overscroll-contain`}
      >
        {isLoading ? (
          <div className="h-full flex items-center justify-center gap-2 text-xs text-[#526577]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading emojis…</span>
          </div>
        ) : trimmedSearch ? (
          searchResults.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#6B7F92]">
              No emojis match &ldquo;{search.trim()}&rdquo;
            </div>
          ) : (
            <div className="grid grid-cols-8 gap-0.5">
              {searchResults.map((entry) => {
                const glyph = applySkinTone(entry, skinTone);
                return (
                  <button
                    key={entry.slug}
                    type="button"
                    onClick={() => handlePick(glyph)}
                    title={entry.name}
                    aria-label={entry.name}
                    className="h-8 rounded-lg flex items-center justify-center text-[18px] leading-none hover:bg-[#16222E]/[0.08] active:scale-90 transition-transform cursor-pointer"
                  >
                    {glyph}
                  </button>
                );
              })}
            </div>
          )
        ) : activeCategory === 'recent' ? (
          recentEmojis.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 gap-1">
              <p className="text-xs text-[#526577]">No recent emojis yet</p>
              <button
                type="button"
                onClick={() => setActiveCategory('smileys_emotion')}
                className="text-[11px] font-medium text-[#16222E] underline cursor-pointer"
              >
                Browse all emojis
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#6B7F92] px-1">
                Recently Used
              </span>
              <div className="grid grid-cols-8 gap-0.5">
                {recentEmojis.map((glyph) => (
                  <button
                    key={glyph}
                    type="button"
                    onClick={() => handlePick(glyph)}
                    className="h-8 rounded-lg flex items-center justify-center text-[18px] leading-none hover:bg-[#16222E]/[0.08] active:scale-90 transition-transform cursor-pointer"
                  >
                    {glyph}
                  </button>
                ))}
              </div>
            </div>
          )
        ) : activeGroup ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#6B7F92] px-1">
              {activeGroup.name}
            </span>
            <div className="grid grid-cols-8 gap-0.5">
              {activeGroup.emojis.map((entry) => {
                const glyph = applySkinTone(entry, skinTone);
                return (
                  <button
                    key={entry.slug}
                    type="button"
                    onClick={() => handlePick(glyph)}
                    title={entry.name}
                    aria-label={entry.name}
                    className="h-8 rounded-lg flex items-center justify-center text-[18px] leading-none hover:bg-[#16222E]/[0.08] active:scale-90 transition-transform cursor-pointer"
                  >
                    {glyph}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default EmojiPicker;
