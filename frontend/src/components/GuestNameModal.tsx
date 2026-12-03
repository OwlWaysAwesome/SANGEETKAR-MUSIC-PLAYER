import React, { useEffect, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { AVATAR_PALETTE } from '../context/AuthContext';

interface GuestNameModalProps {
  initialName?: string;
  initialColor?: string;
  title?: string;
  subtitle?: string;
  submitLabel?: string;
  discordAuthEnabled?: boolean;
  allowClose?: boolean;
  onClose?: () => void;
  onSubmit: (nickname: string, avatarColor: string) => void;
  onDiscordLogin?: () => void;
}

const GuestNameModal: React.FC<GuestNameModalProps> = ({
  initialName = '',
  initialColor = AVATAR_PALETTE[0],
  title = 'Update your nickname',
  subtitle = 'Saved locally so friends always recognize you.',
  submitLabel = 'Save',
  allowClose = false,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(initialColor);

  const initials = (name.trim() || 'S').slice(0, 2).toUpperCase();

  useEffect(() => {
    if (!allowClose || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [allowClose, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSubmit(name.trim(), color);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#142230]/[0.18] backdrop-blur-[12px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-modal-title"
      onClick={(e) => {
        if (allowClose && onClose && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-enter relative w-full max-w-[420px] rounded-[28px] p-6 sm:p-7"
        style={{
          background:
            'linear-gradient(166deg, rgba(255, 255, 255, 0.84) 0%, rgba(246, 250, 253, 0.76) 100%)',
          backdropFilter: 'blur(32px) saturate(140%)',
          WebkitBackdropFilter: 'blur(32px) saturate(140%)',
          border: '1px solid rgba(255, 255, 255, 0.86)',
          boxShadow:
            'inset 0 1px 0 rgba(255, 255, 255, 0.96), 0 24px 60px rgba(22, 34, 46, 0.14)',
        }}
      >
        {allowClose && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="tactile-icon absolute top-4 right-4 w-8 h-8 rounded-full bg-white/55 hover:bg-white/85 border border-white/75 flex items-center justify-center text-[#526577] hover:text-[#16222E] cursor-pointer shadow-[0_4px_12px_rgba(22,34,46,0.06)]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" strokeWidth={1.9} />
          </button>
        )}

        <div className="flex items-center gap-4 mb-6">
          <div
            className="w-13 h-13 rounded-full flex items-center justify-center text-sm font-semibold text-white shrink-0 ring-2 ring-white/85 transition-all duration-300"
            style={{
              background: `linear-gradient(135deg, color-mix(in srgb, ${color} 82%, #ffffff) 0%, ${color} 60%, color-mix(in srgb, ${color} 78%, #16222E) 100%)`,
              boxShadow: `0 10px 24px -6px color-mix(in srgb, ${color} 45%, transparent), inset 0 1px 1px rgba(255,255,255,0.45)`,
            }}
          >
            {initials}
          </div>
          <div className="min-w-0 pr-6">
            <h2
              id="guest-modal-title"
              className="text-[18px] font-semibold tracking-[-0.02em] text-[#16222E] leading-snug"
            >
              {title}
            </h2>
            <p className="text-[12.5px] text-[#526577] mt-1 leading-relaxed">{subtitle}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <div>
            <label htmlFor="guest-nickname-input" className="sr-only">
              Nickname
            </label>
            <input
              id="guest-nickname-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={28}
              autoFocus
              placeholder="e.g. Aarav, Maya, LateNight"
              className="glass-input w-full rounded-2xl px-4 py-3 text-[14px] font-medium text-[#16222E] placeholder:text-[#788B9D] focus:outline-none focus-visible:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[12.5px] font-medium text-[#526577]">Avatar tint</span>
            <div className="flex items-center gap-2">
              {AVATAR_PALETTE.map((swatch) => {
                const selected = color === swatch;
                return (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    aria-label={`Select avatar color ${swatch}`}
                    aria-pressed={selected}
                    className={`w-5 h-5 rounded-full transition-all duration-200 cursor-pointer ${
                      selected
                        ? 'scale-115 ring-2 ring-[#16222E] ring-offset-2 ring-offset-white/90 shadow-sm'
                        : 'opacity-78 hover:opacity-100 hover:scale-105'
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={!name.trim()}
            className="glass-cta w-full mt-1 py-3 px-5 rounded-full font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-35 disabled:shadow-none disabled:cursor-not-allowed"
          >
            <span>{submitLabel}</span>
            <ArrowRight className="w-4 h-4" strokeWidth={2} />
          </button>
        </form>
      </div>
    </div>
  );
};

export default GuestNameModal;
