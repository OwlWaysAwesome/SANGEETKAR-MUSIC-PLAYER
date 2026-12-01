---
version: 1
slug: "frontend-src-components-room-tsx"
primary_target: "frontend/src/components/Room.tsx"
related_targets: ["frontend/src/components/Lobby.tsx","frontend/src/index.css"]
---

# Surface Brief — Sangeetkar Web App (Lobby & Synchronized Listening Room)

- **Scope:** Full frontend UI revamp (`frontend/index.html`, `frontend/src/index.css`, `Lobby.tsx`, `Room.tsx`, `TopBar.tsx`, `PlayerStage.tsx`, `PlaybackBar.tsx`, `Sidebar.tsx`, `LyricsPanel.tsx`, `FloatingReactions.tsx`, `GuestNameModal.tsx`, `Toast.tsx`).
- **Visitor Mode:** Operate (real-time synchronized music listening app for desktop and mobile web).
- **Audience & Job:** Friends listening together remotely; starting/joining a room in seconds, searching/importing tracks, scrubbing/playing in sync, reading live lyrics, managing queue/people, and reacting live.
- **Constraints:** Preserve 100% of Socket.IO, audio sync (`useRoomSync.ts`), auth, and backend API integrations. Desktop seeker must live inside the unified bottom transport dock (never orphaned under the artwork).

## Direction contract

- **THESIS:** Sangeetkar is an atmospheric nocturnal listening lounge built from true optical liquid glass over a live album-art chromatic field—refusing the flat dark-gold-serif AI-editorial cliché and disconnected floating cards.
- **OWN-WORLD:** Deep obsidian ground (`#07070b`) washed by two-stop album-art-extracted chromatic layers and a blurred artwork veil; multi-layered specular liquid glass (`blur(36px) saturate(165%)`, top-edge hairline light refraction, offset ambient shadows); single architectural sans (`Geist`) with tight display tracking (`-0.03em`) and `Geist Mono` exclusively for tabular timers, RTT telemetry, and room codes; zero noise-filter grain, zero gradient text, zero side-stripe borders.
- **STORY:** Listeners arrive in a calm nocturnal Lobby to launch or join a room instantly, enter a deeply atmospheric Room where the track's artwork sets the mood, share live playback from one cohesive transport dock, search/import from the top glass command bar, and coordinate queue, lyrics, people, and reactions without friction.
- **FIRST VIEWPORT:** Desktop Room shows a full-viewport (`100dvh`) studio shell: floating TopBar with brand, room invite pill, centered liquid-glass `⌘K` search/URL bar, sync telemetry, and profile; asymmetric Hero Stage with pointer-tilted artwork, live metadata, listener avatar stack, and toggleable cinema lyrics; floating right glass panel with sliding-pill tabs (`Queue`, `Lyrics`, `People`, `Library`); and a full-width anchored liquid-glass Bottom Dock uniting mini-track info, sculpted luminous play/pause ring + elastic hover-expanding scrubber, and volume/reactions/lyrics controls. Mobile Room presents an uncluttered full-screen Now Playing player with integrated scrubber, sculpted play ring, and a floating glass bottom dock launching glass sheets.
- **FORM:** Nocturne Liquid Glass (user-pinned ambient liquid-glass direction fused with Operate studio-shell discipline; grounded candidate #3). SEED REFERENCE: seed:575748682b5020b7.
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
