export interface CuratedArtwork {
  id: string;
  title: string;
  src: string;
  /** Normalized RGB rim tint for the liquid glass Fresnel bevel */
  rimTint: [number, number, number];
  /** Ambient palette hex values harmonized to CSS custom properties */
  glowHex: string;
  accentHex: string;
  /** Darkroom calibrated exposure keeping focal color veins luminous */
  exposure: number;
  /** Vibrancy multiplier after depth-graded anamorphic veiling */
  saturation: number;
  /** Focal center bias (normalized 0..1 UV) where painterly light blooms behind the crystal lens */
  focalBias: [number, number];
  /** Fallback darkroom gradient before texture decode */
  fallbackGradient: string;
}

export const CURATED_ARTWORKS: readonly CuratedArtwork[] = [
  {
    id: 'pastel-starry',
    title: 'Pastel Starry Horizon',
    src: '/artworks/pastel-starry.jpg',
    rimTint: [1.0, 0.87, 0.8],
    glowHex: '#f2a7b8',
    accentHex: '#f6d08a',
    exposure: 0.82,
    saturation: 1.28,
    focalBias: [0.68, 0.56],
    fallbackGradient:
      'radial-gradient(ellipse 64% 58% at 68% 46%, #8f5c70 0%, #2a1d2c 52%, #06070c 100%)',
  },
  {
    id: 'cosmic-rose',
    title: 'Cosmic Rose Quartz',
    src: '/artworks/cosmic-rose.jpg',
    rimTint: [1.0, 0.74, 0.9],
    glowHex: '#e86ea5',
    accentHex: '#a55bd6',
    exposure: 0.96,
    saturation: 1.24,
    focalBias: [0.66, 0.54],
    fallbackGradient:
      'radial-gradient(ellipse 64% 58% at 68% 46%, #8c2e5c 0%, #271028 52%, #06060b 100%)',
  },
  {
    id: 'blush-blossoms',
    title: 'Blush Pearl Acrylic',
    src: '/artworks/blush-blossoms.jpg',
    rimTint: [1.0, 0.82, 0.88],
    glowHex: '#e887a2',
    accentHex: '#c83c67',
    exposure: 0.78,
    saturation: 1.26,
    focalBias: [0.66, 0.52],
    fallbackGradient:
      'radial-gradient(ellipse 64% 58% at 68% 46%, #993f5a 0%, #2d111d 52%, #06060a 100%)',
  },
  {
    id: 'cobalt-jellyfish',
    title: 'Bioluminescent Cobalt',
    src: '/artworks/cobalt-jellyfish.jpg',
    rimTint: [0.76, 0.9, 1.0],
    glowHex: '#649bff',
    accentHex: '#a472ff',
    exposure: 0.94,
    saturation: 1.3,
    focalBias: [0.66, 0.55],
    fallbackGradient:
      'radial-gradient(ellipse 64% 58% at 68% 46%, #345cb8 0%, #141c47 52%, #050712 100%)',
  },
  {
    id: 'turquoise-pond',
    title: 'Sunlit Turquoise Pond',
    src: '/artworks/turquoise-pond.jpg',
    rimTint: [0.76, 0.97, 0.94],
    glowHex: '#46c4cc',
    accentHex: '#f1a463',
    exposure: 0.82,
    saturation: 1.28,
    focalBias: [0.67, 0.54],
    fallbackGradient:
      'radial-gradient(ellipse 64% 58% at 68% 46%, #24788c 0%, #0d2b38 52%, #05090e 100%)',
  },
] as const;

const LAST_ARTWORK_KEY = 'sangeetkar_last_artwork_index';

/**
 * Picks a truly random artwork index, avoiding repeating the specified index
 * (or the last artwork shown on the previous visit).
 */
export function pickRandomArtworkIndex(exclude?: number): number {
  const count = CURATED_ARTWORKS.length;
  if (count <= 1) return 0;

  let avoid = exclude;
  if (avoid === undefined) {
    try {
      const saved = sessionStorage.getItem(LAST_ARTWORK_KEY) ?? localStorage.getItem(LAST_ARTWORK_KEY);
      if (saved !== null) {
        const parsed = Number.parseInt(saved, 10);
        if (!Number.isNaN(parsed) && parsed >= 0 && parsed < count) {
          avoid = parsed;
        }
      }
    } catch {
      // Ignore storage access restrictions
    }
  }

  const candidates: number[] = [];
  for (let i = 0; i < count; i += 1) {
    if (i !== avoid) candidates.push(i);
  }
  return candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
}

export function rememberArtworkIndex(index: number): void {
  try {
    sessionStorage.setItem(LAST_ARTWORK_KEY, String(index));
    localStorage.setItem(LAST_ARTWORK_KEY, String(index));
  } catch {
    // Ignore storage access restrictions
  }
}
