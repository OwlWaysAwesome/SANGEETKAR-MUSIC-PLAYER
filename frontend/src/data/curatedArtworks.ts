export interface CuratedArtwork {
  id: string;
  title: string;
  src: string;
  /** Subtle normalized RGB rim tint for the liquid glass Fresnel bevel */
  rimTint: [number, number, number];
  /** Ambient palette hex values harmonized to CSS custom properties */
  glowHex: string;
  accentHex: string;
  /** Calibrated adaptive exposure for cohesive gallery luminosity */
  exposure: number;
  /** Vibrancy multiplier after optical bokeh veiling */
  saturation: number;
  /** Extra adaptive legibility veil bias for bright pastel scenes (0..0.35) */
  scrimBias: number;
  /** Subtle fallback gradient while texture loads */
  fallbackGradient: string;
}

export const CURATED_ARTWORKS: readonly CuratedArtwork[] = [
  {
    id: 'pastel-starry',
    title: 'Pastel Starry Horizon',
    src: '/artworks/pastel-starry.jpg',
    rimTint: [1.0, 0.86, 0.82],
    glowHex: '#f1a3b7',
    accentHex: '#f5cc82',
    exposure: 0.72,
    saturation: 1.24,
    scrimBias: 0.24,
    fallbackGradient:
      'radial-gradient(ellipse 80% 70% at 62% 28%, #c98699 0%, #6f4d6e 48%, #262231 100%)',
  },
  {
    id: 'cosmic-rose',
    title: 'Cosmic Rose Quartz',
    src: '/artworks/cosmic-rose.jpg',
    rimTint: [1.0, 0.76, 0.9],
    glowHex: '#e46ba2',
    accentHex: '#a55bd6',
    exposure: 0.88,
    saturation: 1.2,
    scrimBias: 0.13,
    fallbackGradient:
      'radial-gradient(ellipse 80% 70% at 55% 40%, #a93c6d 0%, #48183b 52%, #130b1c 100%)',
  },
  {
    id: 'blush-blossoms',
    title: 'Blush Pearl Acrylic',
    src: '/artworks/blush-blossoms.jpg',
    rimTint: [1.0, 0.83, 0.88],
    glowHex: '#e787a1',
    accentHex: '#c43b63',
    exposure: 0.7,
    saturation: 1.22,
    scrimBias: 0.25,
    fallbackGradient:
      'radial-gradient(ellipse 80% 70% at 44% 38%, #c96f88 0%, #7d2542 54%, #2c0f1b 100%)',
  },
  {
    id: 'cobalt-jellyfish',
    title: 'Bioluminescent Cobalt',
    src: '/artworks/cobalt-jellyfish.jpg',
    rimTint: [0.78, 0.9, 1.0],
    glowHex: '#6498ff',
    accentHex: '#a472ff',
    exposure: 0.84,
    saturation: 1.25,
    scrimBias: 0.15,
    fallbackGradient:
      'radial-gradient(ellipse 80% 70% at 65% 32%, #4a78d6 0%, #2b3582 54%, #111638 100%)',
  },
  {
    id: 'turquoise-pond',
    title: 'Sunlit Turquoise Pond',
    src: '/artworks/turquoise-pond.jpg',
    rimTint: [0.78, 0.97, 0.95],
    glowHex: '#46c1ca',
    accentHex: '#f1a463',
    exposure: 0.72,
    saturation: 1.24,
    scrimBias: 0.25,
    fallbackGradient:
      'radial-gradient(ellipse 80% 70% at 54% 42%, #338da6 0%, #1d576e 56%, #0f2836 100%)',
  },
] as const;

const LAST_ARTWORK_KEY = 'sangeetkar_last_artwork_index';

/**
 * Produces a clean Fisher-Yates shuffled order of artwork indices,
 * avoiding repeating the opening artwork from the previous visit.
 */
export function createShuffledArtworkOrder(excludeFirst?: number): number[] {
  const indices = CURATED_ARTWORKS.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  let avoid = excludeFirst;
  if (avoid === undefined) {
    try {
      const saved = sessionStorage.getItem(LAST_ARTWORK_KEY) ?? localStorage.getItem(LAST_ARTWORK_KEY);
      if (saved !== null) {
        const parsed = Number.parseInt(saved, 10);
        if (!Number.isNaN(parsed)) avoid = parsed;
      }
    } catch {
      // Ignore storage access restrictions
    }
  }

  if (avoid !== undefined && indices.length > 1 && indices[0] === avoid) {
    const swapIdx = 1 + Math.floor(Math.random() * (indices.length - 1));
    [indices[0], indices[swapIdx]] = [indices[swapIdx], indices[0]];
  }

  return indices;
}

export function rememberArtworkIndex(index: number): void {
  try {
    sessionStorage.setItem(LAST_ARTWORK_KEY, String(index));
    localStorage.setItem(LAST_ARTWORK_KEY, String(index));
  } catch {
    // Ignore storage access restrictions
  }
}
