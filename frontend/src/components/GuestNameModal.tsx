import React, { useState } from 'react';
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
  title = 'What should friends call you?',
  subtitle = 'Saved on this device so you never have to type it again.',
  submitLabel = 'Continue',
  discordAuthEnabled = false,
  allowClose = false,
  onClose,
  onSubmit,
  onDiscordLogin,
}) => {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(initialColor);

  const initials = (name.trim() || 'S').slice(0, 2).toUpperCase();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSubmit(name.trim(), color);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
      <div className="relative w-full max-w-[400px] studio-panel rounded-2xl p-6 sm:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
        {allowClose && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5 transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="flex items-center gap-4 mb-5">
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-semibold text-white shrink-0 shadow-inner border border-white/15 transition-colors duration-200"
            style={{ backgroundColor: color }}
          >
            {initials}
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[#f4f1ea] leading-snug">{title}</h2>
            <p className="text-xs text-[#9a9790] mt-0.5 leading-relaxed">{subtitle}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
              placeholder="e.g. Aarav, Maya, DJ LateNight"
              className="w-full bg-white/[0.04] border border-white/10 rounded-xl px-4 py-3 text-sm text-[#f4f1ea] placeholder:text-white/30 focus:outline-none focus:border-[#e5a94c]/60 focus:bg-white/[0.06] transition-all"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#9a9790]">Avatar tint</span>
            <div className="flex items-center gap-1.5">
              {AVATAR_PALETTE.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Select color ${swatch}`}
                  className={`w-5 h-5 rounded-full transition-transform ${
                    color === swatch ? 'scale-115 ring-2 ring-white/80 ring-offset-2 ring-offset-[#131317]' : 'opacity-70 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={!name.trim()}
            className="w-full mt-1 py-3 px-4 rounded-xl bg-[#f4f1ea] text-[#0a0a0c] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-white active:scale-[0.99] transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span>{submitLabel}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {discordAuthEnabled && onDiscordLogin && (
          <>
            <div className="flex items-center gap-3 my-4">
              <div className="h-px bg-white/8 flex-1" />
              <span className="text-[11px] text-white/35">optional</span>
              <div className="h-px bg-white/8 flex-1" />
            </div>
            <button
              type="button"
              onClick={onDiscordLogin}
              className="w-full py-2.5 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-medium text-white/80 hover:text-white flex items-center justify-center gap-2 transition-colors"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" className="text-[#7984f5]">
                <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
              </svg>
              Sign in with Discord (saves playlists)
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default GuestNameModal;
