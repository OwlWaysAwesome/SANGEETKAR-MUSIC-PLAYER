---
name: Sangeetkar
description: Nocturne Liquid Glass — moody, album-art-driven optical glass listening rooms for real-time shared audio.
colors:
  obsidian-ground: "#07070b"
  surface-deep: "#0e1018"
  surface-elevated: "#151824"
  ambient-primary: "#7c6bf0"
  ambient-secondary: "#3b6ef5"
  ink-primary: "#f5f6fa"
  ink-secondary: "rgba(226, 231, 245, 0.72)"
  ink-tertiary: "rgba(208, 215, 236, 0.56)"
  border-specular: "rgba(255, 255, 255, 0.2)"
  border-hairline: "rgba(255, 255, 255, 0.085)"
  status-synced: "#34d399"
  status-buffering: "#fbbf24"
  status-error: "#fb7185"
typography:
  display:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "3.375rem"
    fontWeight: 600
    lineHeight: 1.04
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Figtree, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  mono-telemetry:
    fontFamily: "Red Hat Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.6875rem"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "0.02em"
rounded:
  track-thumb: "12px"
  control: "16px"
  dock: "22px"
  panel: "24px"
  artwork: "28px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  cta-primary:
    backgroundColor: "{colors.ink-primary}"
    textColor: "#090a10"
    rounded: "{rounded.control}"
    padding: "14px 20px"
  glass-pill:
    backgroundColor: "rgba(255, 255, 255, 0.065)"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
  glass-panel:
    backgroundColor: "{colors.surface-deep}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.panel}"
    padding: "24px"
  glass-dock:
    backgroundColor: "{colors.surface-elevated}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.dock}"
    padding: "12px 20px"
---

# Design System: Sangeetkar

## Overview

**Creative North Star: "Nocturne Liquid Glass"**

Sangeetkar is built like a private late-night listening lounge wrapped in smoked optical glass. Rather than trapping music inside opaque grey boxes or relying on flat decorative accents, the active track's artwork drives a two-stop chromatic atmosphere across a deep obsidian canvas. Every structural surface—the floating side rail, the unified bottom transport dock, the centered command search bar, and mobile sheets—is crafted as refractive dark glass that absorbs subtle chromatic warmth from the room while maintaining crisp typographic legibility.

We explicitly reject flat dark-gold-editorial templates, procedural SVG noise-grain overlays, gradient text fills, left-side accent stripes on notifications, and disconnected timeline scrubbers. Controls earn trust through tactile responsiveness, restrained exponential motion, and familiar music-player ergonomics.

**Key Characteristics:**
- Album-art-driven two-stop chromatic atmosphere layered beneath an ultra-blurred artwork veil and deep edge vignette.
- Multi-layered optical liquid glass with directional top-edge specular highlights and grounded offset shadows.
- Single architectural humanist sans (`Figtree`) paired with tabular `Red Hat Mono` exclusively for live timers, RTT telemetry, and room codes.
- Unified transport ergonomics on desktop (bottom dock combining playback, elastic scrubber, and volume) and full-screen immersion on mobile (artwork stage + floating bottom glass dock).

## Colors

The palette anchors on abyssal obsidian (`#07070b`) and shifts dynamically with each track's dominant artwork color, normalized in HSL (`46–76%` saturation, `46–60%` lightness) so dark or desaturated covers still produce a luminous nocturnal mood.

### Primary
- **Ambient Primary** (`--ambient-primary`, default `#7c6bf0`): Extracted dynamically from the active track's album art (resting on moody nocturnal indigo-violet in Lobby and empty rooms). Tints glass surfaces at 10–12%, washes the upper-left atmospheric field, illuminates active progress bars, and rims the sculpted Play/Pause glass ring.

### Secondary
- **Ambient Secondary** (`--ambient-secondary`, default `#3b6ef5`): Shifted `+34°` in hue from the active primary color. Drives the lower-right chromatic wash for depth and atmospheric movement.

### Neutral
- **Obsidian Ground** (`#07070b`): Full-viewport base behind the ambient chromatic mesh.
- **Luminous Ink** (`#f5f6fa`): Primary titles, track names, active lyrics, and high-contrast icons.
- **Cool Mist** (`rgba(226, 231, 245, 0.72)`): Secondary metadata such as artist names, listener roles, and supporting descriptions—tinted cool-white rather than flat gray.
- **Dimmed Haze** (`rgba(208, 215, 236, 0.56)`): Timestamps, inactive tab labels, keyboard hints, and quiet footer notes (maintains ≥4.5:1 legibility on dark glass).
- **Specular Rim** (`rgba(255, 255, 255, 0.2)`): Top-edge `1px` inset highlight giving glass surfaces optical thickness.

### Semantic
- **Synced Emerald** (`#34d399`): Connected NTP room clock dot and invite-copy confirmation.
- **Buffering Amber** (`#fbbf24`): Server cold-start wake pill, buffering indicator, and drift alerts.
- **Destructive Rose** (`#fb7185`): Connection loss, remove/ban actions, and error notifications.

**The Chromatic Glass Rule.** Accent color never sits as raw neon fills across inactive chrome; it enters through translucent 10–12% glass tinting, active playback indicators, and ambient light cast from the artwork.

## Typography

**Primary Font:** `Figtree` (fallback: `-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`)
**Telemetry / Numeric Font:** `Red Hat Mono` (fallback: `ui-monospace, SFMono-Regular, Menlo, monospace`)

**Character:** `Figtree` delivers calm, contemporary humanist proportions that feel authoritative at 54px display headlines without requiring a competing serif voice, while staying razor-sharp at 11.5px tab labels. `Red Hat Mono` is reserved strictly for tabular numeric data (`font-variant-numeric: tabular-nums`) so scrubbing timers and millisecond clock telemetry never jitter.

### Hierarchy
- **Display** (`600`, `42px` mobile / `54px` desktop, `1.04` line-height, `-0.035em` tracking): Lobby hero headline.
- **Headline** (`600`, `24px–36px`, `1.12` line-height, `-0.03em` tracking): Active track title on desktop hero stage and empty-room title.
- **Title** (`600`, `18px–20px`, `1.25` line-height, `-0.025em` tracking): Mobile track title and modal headers.
- **Body** (`400–500`, `13px–14px`, `1.45` line-height): Queue track rows, search inputs, descriptions, and notifications.
- **Mono Telemetry** (`400–500`, `11px`, tabular numerals): Elapsed/remaining track timestamps, track durations, sync RTT (`24ms`), room invite codes, and `⌘K` keycaps.

**The Single-Voice UI Rule.** Display styling comes from scale, weight contrast, and tight tracking (`-0.03em` to `-0.035em`), never gradient text fills or decorative eyebrows above headings.

## Layout

Sangeetkar occupies a locked `100dvh` application frame with zero page-level scrollbars.

- **Desktop Room (`≥768px`):** Three-zone studio shell with `24px` outer horizontal padding:
  1. **Floating Top Bar** (`grid-cols-[1fr_minmax(280px,460px)_1fr]`): Brand + room invite pill on the left, centered liquid-glass command search/URL bar, and telemetry/host/profile/panel controls on the right.
  2. **Middle Workspace** (`flex-1 min-h-0`, `20px` gap): Asymmetric Hero Stage on the left/center (large pointer-tilted artwork paired with track metadata, listener avatar stack, and toggleable full-stage cinema lyrics) alongside a floating right glass panel (`356px` at `md`, `388px` at `xl`).
  3. **Unified Bottom Transport Dock**: Full-width anchored liquid-glass dock uniting track mini-info (left), transport controls + elastic timeline scrubber directly underneath (center), and reactions/lyrics/volume/panel controls (right).
- **Mobile Room (`<768px`):** Full-screen Now Playing stack—minimal top bar (`Back`, room code pill, `More` popover), centered `min(80vw, 332px)` artwork (or full-area synced lyrics), title + reactions row, full-width scrubber with elapsed/remaining times, generous 5-button transport cluster, and a floating bottom glass dock pill that opens Search, Lyrics, People, and Queue as a `93dvh` slide-up liquid-glass sheet.
- **Lobby (`/`):** Full-viewport nocturnal canvas with minimal top bar, centered editorial headline + `460px` liquid-glass room console, and quiet single-line capability footer (vertically stacked without dots on mobile).

## Elevation & Depth

Depth is built through **optical glass layering + directional offset shadows**, never flat grey borders or zero-offset neon halos.

### Shadow & Glass Vocabulary
- **Glass Panel** (`backdrop-filter: blur(42px) saturate(185%)`, `inset 0 1px 0 rgba(255,255,255,0.2)`, `0 28px 72px -20px rgba(0,0,0,0.75)`): Floating right sidebar, Lobby room console, and full-stage cinema lyrics frame.
- **Glass Dock** (`backdrop-filter: blur(48px) saturate(195%)`, `inset 0 1px 0 rgba(255,255,255,0.24)`, `0 24px 64px -16px rgba(0,0,0,0.8)`): Desktop bottom transport bar, mobile floating dock pill, and mobile slide-up sheet.
- **Glass Popover** (`backdrop-filter: blur(44px) saturate(190%)`, `0 26px 68px -12px rgba(0,0,0,0.84)`): Search results dropdown, reaction picker, mobile room menu, GuestNameModal, and Toasts.
- **Artwork Chromatic Shadow** (`0 34px 86px -22px color-mix(in srgb, var(--ambient-primary) 36%, rgba(0,0,0,0.9))`): Grounded offset shadow cast downward beneath the active album cover.

**The Single-Elevation Rule.** Every glass surface declares depth once through its inset specular highlight + grounded offset shadow—never stacking hard borders over glowing outlines.

## Shapes

- **Artwork Frame:** Generous squircle feel (`24px` mobile, `28px` desktop) with subtle pointer-tracked specular sheen.
- **Structural Panels & Docks:** Smooth `22px–26px` rounded containers (`28px` top corners on mobile slide-up sheets).
- **Interactive Controls & Pills:** Full pills (`9999px`) for navigation chips, segmented tabs, play/pause ring, search bar, and floating mobile dock; `16px` rounded rectangles for primary modal/lobby CTAs and modal inputs; `12px` rounded thumbnails inside queue and search lists.

## Components

### Sculpted Play/Pause Ring
- **Character:** Optical liquid-glass focal control inspired by backlit glass hardware.
- **Shape & Size:** Full circle (`44px` in desktop dock, `64px` on mobile player, `60px` on paused artwork cue).
- **Material & Motion:** Radial top-left specular sheen, chromatic rim ring (`inset 0 0 0 1.5px`), scales to `1.055` on hover and compresses crisply to `0.93` on press (`200ms cubic-bezier(0.16, 1, 0.3, 1)`).

### Elastic Timeline Scrubber & Volume Bar
- **Character:** Tactile pointer-captured rails that respond immediately to proximity and drag.
- **Behavior:** Track rail expands smoothly from `4px` to `6px` on hover and `7px` while scrubbing; renders buffered range beneath a chromatic-to-white active fill; displays a floating glass hover-timestamp pill and scales the playhead thumb smoothly into view. Clicking the right timestamp toggles between total duration and remaining time (`-2:32`).

### Liquid-Glass Command Search (`SearchBar`)
- **Character:** Unified song search and Spotify/YouTube/Apple Music URL importer anchored in the desktop TopBar (and embedded in the mobile sheet).
- **Behavior:** Displays `⌘K` keycap when idle; smoothly morphs leading icon from `Search` to tinted `Link2` when a media URL is pasted; opens an elevated glass results popover with hover play-overlay thumbnails, `Next`, and `+` actions.

### Sliding Segmented Tabs (`Sidebar`)
- **Character:** Fluid 4-tab switcher (`Queue`, `Lyrics`, `People`, `Library`) with a hardware-accelerated translucent indicator pill sliding behind the active tab (`300ms cubic-bezier(0.16, 1, 0.3, 1)`).

### Live Synced Lyrics (`LyricsPanel`)
- **Character:** Depth-of-field edge-faded lyrics supporting both compact right-panel reading and full-stage cinema focus.
- **Behavior:** Uses animated skeleton shimmer bars while loading; active line lifts in luminous white while distant lines soften (`blur(0.45px)`); listeners with control can click any synced line to seek directly to that lyric's timestamp.

### Liquid-Glass Toasts (`Toast`)
- **Character:** Compact frosted glass pills positioned cleanly below the TopBar (`top: 74px`), featuring a circular semantic icon well (emerald/amber/sky/rose) and click-to-dismiss—zero vertical left-edge stripe bars.

## Do's and Don'ts

### Do:
- **Do** keep the timeline scrubber directly integrated with playback controls inside the unified bottom transport dock on desktop and above transport buttons on mobile.
- **Do** use exponential ease-out curves (`cubic-bezier(0.16, 1, 0.3, 1)`) for arrivals and honor `@media (prefers-reduced-motion: reduce)` by removing spatial travel while preserving opacity and state feedback.
- **Do** detect YouTube's HTTP-200 `120x90` placeholder thumbnails via `naturalWidth <= 120` and fall back to verified track artwork before running ambient color extraction.
- **Do** tint secondary text from cool foreground white (`rgba(226, 231, 245, 0.72)`) rather than flat gray over chromatic glass.

### Don't:
- **Don't** add `feTurbulence` SVG noise overlays, gradient text fills, eyebrow kicker pills above headings, or vertical side-stripe accent bars on cards or toasts.
- **Don't** use overused reflex fonts (`Inter`, `Geist`, `Plus Jakarta Sans`, `Space Grotesk`, `Instrument Serif`) or bounce/elastic easing curves.
- **Don't** place toasts over the TopBar's right-side controls or split desktop playback controls and the seeker onto separate disconnected panels.
