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
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#07090C]/64 backdrop-blur-[14px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-modal-title"
      onClick={(e) => {
        if (allowClose && onClose && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-enter relative w-full max-w-[420px] rounded-[30px] p-5 sm:p-6"
        style={{
          background:
            'linear-gradient(166deg, rgba(24, 30, 38, 0.84) 0%, rgba(18, 23, 30, 0.78) 100%)',
          backdropFilter: 'blur(32px) saturate(130%)',
          WebkitBackdropFilter: 'blur(32px) saturate(130%)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderTopColor: 'rgba(255, 255, 255, 0.18)',
          boxShadow:
            'inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 28px 68px rgba(3, 5, 8, 0.68)',
        }}
      >
        {allowClose && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="tactile-icon absolute top-4 right-4 w-8 h-8 rounded-[10px] bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] flex items-center justify-center text-[#F5F7FA]/60 hover:text-[#F5F7FA] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" strokeWidth={1.9} />
          </button>
        )}

        <div className="flex items-center gap-4 mb-6">
          <div
            className="w-13 h-13 rounded-full flex items-center justify-center text-sm font-semibold text-white shrink-0 ring-2 ring-white/18 transition-all duration-300"
            style={{
              background: `linear-gradient(135deg, color-mix(in srgb, ${color} 82%, #ffffff) 0%, ${color} 60%, color-mix(in srgb, ${color} 72%, #0B0E12) 100%)`,
              boxShadow: `0 10px 26px -6px color-mix(in srgb, ${color} 45%, transparent), inset 0 1px 1px rgba(255,255,255,0.38)`,
            }}
          >
            {initials}
          </div>
          <div className="min-w-0 pr-6">
            <h2
              id="guest-modal-title"
              className="text-[18px] font-semibold tracking-[-0.02em] text-[#F5F7FA] leading-snug"
            >
              {title}
            </h2>
            <p className="text-[12.5px] text-[#F5F7FA]/55 mt-1 leading-relaxed">{subtitle}</p>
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
              className="glass-input w-full rounded-[14px] px-4 py-3 text-[14px] font-medium text-[#F5F7FA] placeholder:text-[#F5F7FA]/35 focus:outline-none focus-visible:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[12.5px] font-medium text-[#F5F7FA]/56">Avatar tint</span>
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
                        ? 'scale-115 ring-2 ring-[#F2F5F8] ring-offset-2 ring-offset-[#151B22] shadow-sm'
                        : 'opacity-72 hover:opacity-100 hover:scale-105'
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
            className="glass-cta w-full mt-1 py-3 px-5 rounded-[14px] font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-35 disabled:shadow-none disabled:cursor-not-allowed"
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
