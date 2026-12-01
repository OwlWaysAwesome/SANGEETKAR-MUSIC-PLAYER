# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Friends and small groups listening to music together remotely across desktop and mobile browsers — late-night hangs, study sessions, long-distance listening, and casual group jams.

## Product Purpose

Sangeetkar lets anyone start or join an ad-free, synchronized music listening room with a single link and zero required accounts. Everyone in the room hears the same moment in real time, shares control of the queue, imports tracks or playlists from YouTube, Spotify, or Apple Music, follows synced lyrics, and reacts live.

## Positioning

Zero-friction, zero-subscription synchronized listening rooms with real-time NTP-style clock sync, multi-platform URL import (YouTube, Spotify, Apple Music), live synced LRC lyrics, and shared playback control that works identically across desktop and mobile web.

## Operating Context

- Desktop and mobile web browsers (`100dvh` full-viewport app, frequently used in dimly lit or late-night environments alongside chat or study).
- Real-time Socket.IO room state with HTML5 `<audio>`, clock-offset / RTT telemetry, drift resync, and browser autoplay-unlock handling.
- Optional Discord OAuth for saving playlists across sessions; default flow is instant local guest identity (nickname + avatar color stored in `localStorage`).

## Capabilities and Constraints

- Routes: `/` (Lobby — create room, join by room code or link, quick-rejoin recent rooms, optional nickname & Discord auth), `/room/:id` (Synchronized Listening Room), `/login` (redirects to `/`).
- Room capabilities: synchronized play/pause/seek, buffered progress scrubbing with hover timestamp preview, previous/next/shuffle/loop (off/queue/track), volume & mute, keyboard shortcuts (`Space`, `←/→`, `↑/↓`, `M`, `L`, `/`, `Cmd/Ctrl+K`), dynamic album-art color extraction, live synced LRC & plain lyrics, floating emoji reactions, unified search & Spotify/YouTube/Apple Music URL import, drag-and-drop sortable queue (`@dnd-kit`), room listener roster with Host `Open Jam` / `Host Only` toggle and Kick/Ban moderation, play history, and saved Discord playlists.
- Technical constraints: React 19 + TypeScript + Vite + Tailwind CSS v4 (`frontend/`); all Socket.IO events, audio sync logic (`useRoomSync.ts`), and backend API integrations must remain intact and functional.
- Layout commitments:
  - Desktop Room: unified bottom transport dock with integrated seeker & volume, top liquid-glass search/command bar, hero Now Playing stage (artwork + metadata + expandable lyrics mode), and right glass panel for Queue / Lyrics / People / Library.
  - Mobile Room: full-screen Now Playing experience with integrated seeker, transport controls, and a floating bottom glass dock to open Search, Lyrics, Queue, and People sheets.

## Brand Commitments

- Brand name: **Sangeetkar**
- Pinned visual direction from user brief: **ambient and liquid glass, extremely moody and premium**, with tactile, satisfying micro-interactions across all surfaces (`Lobby`, `Room`, `Sidebar`, `Lyrics`, `Modals`, `Toasts`).

## Evidence on Hand

- Live frontend codebase in `frontend/src/` and backend in `backend/src/` (SQLite/Prisma + Express + Socket.IO).
- Two user-supplied inspiration references (mobile full-bleed ambient player & desktop glass studio layout; desktop seeker placement in the reference is explicitly rejected in favor of a unified bottom dock seeker).

## Product Principles

1. **Audio and atmosphere lead**: The active track's artwork and ambient chromatic field anchor the entire room without distracting from playback controls.
2. **Unified, honest controls**: Timeline scrubbing, transport controls, and volume live together where listeners expect them — never split across disconnected surfaces.
3. **Zero-friction social presence**: Inviting friends, seeing who is listening, reacting live, and checking sync health stay effortless and unobtrusive.
4. **Desktop precision, mobile immersion**: Desktop maximizes multi-panel control (Stage + Queue/Lyrics/People + Top Search + Bottom Dock); mobile delivers an uncluttered full-screen listening player with instant glass sheets.
5. **Tactile craft on every interaction**: Every scrub, toggle, drag-reorder, lyric highlight, reaction burst, and panel transition responds with physical, quiet precision.

## Accessibility & Inclusion

- WCAG AA contrast (≥4.5:1 body/secondary text, ≥3:1 large text and UI indicators) over ambient dark glass surfaces.
- Full keyboard navigation, visible focus rings, ARIA labels/roles on sliders and controls, and `prefers-reduced-motion` support preserving state clarity while taming spatial motion.
