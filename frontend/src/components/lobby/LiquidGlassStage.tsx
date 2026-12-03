import React, { useEffect, useRef } from 'react';
import { CURATED_ARTWORKS } from '../../data/curatedArtworks';

export type GlassSlabStyle = 'crystal' | 'smoked' | 'recessed' | 'token' | 'profile';

export interface GlassSlabRegistration {
  id: string;
  element: HTMLElement;
  style: GlassSlabStyle;
  radius: number;
  order: number;
  hoverRef?: { current: number };
  opacityRef?: { current: number };
}

export interface LiquidGlassController {
  registerSlab: (reg: GlassSlabRegistration) => () => void;
  triggerRipple: (clientX?: number, clientY?: number, strength?: number) => void;
}

interface LiquidGlassStageProps {
  activeIndex: number;
  controllerRef: React.MutableRefObject<LiquidGlassController | null>;
  onWebGLStatus?: (supported: boolean) => void;
}

const MAX_SLABS = 8;

const STYLE_TO_FLOAT: Record<GlassSlabStyle, number> = {
  crystal: 0.0,
  smoked: 1.0,
  recessed: 2.0,
  token: 3.0,
  profile: 4.0,
};

const FULLSCREEN_VERT = `#version 300 es
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = pos;
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`;

/**
 * Pass 0: Tileable 256x256 procedural layered Perlin/Simplex + Worley liquid
 * wave normal map & caustic crest field for locked 60fps optical glass ripples.
 */
const WAVE_NORMAL_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;

vec2 hash2Periodic(vec2 p, float period) {
  p = mod(p, period);
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453123);
}

vec2 hash2sPeriodic(vec2 p, float period) {
  return hash2Periodic(p, period) * 2.0 - 1.0;
}

float pnoisePeriodic(vec2 p, float period) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash2sPeriodic(i + vec2(0.0, 0.0), period), f - vec2(0.0, 0.0));
  float b = dot(hash2sPeriodic(i + vec2(1.0, 0.0), period), f - vec2(1.0, 0.0));
  float c = dot(hash2sPeriodic(i + vec2(0.0, 1.0), period), f - vec2(0.0, 1.0));
  float d = dot(hash2sPeriodic(i + vec2(1.0, 1.0), period), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float smoothWorleyPeriodic(vec2 p, float period, float t) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float res = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash2Periodic(n + g, period);
      o = 0.5 + 0.42 * sin(t * 0.52 + 6.2831853 * o);
      vec2 r = g + o - f;
      res += exp(-4.8 * length(r));
    }
  }
  return -(1.0 / 4.8) * log(max(res, 1e-5));
}

float liquidHeight(vec2 uv, float t) {
  float w1 = pnoisePeriodic(uv * 4.0 + vec2(t * 0.14, -t * 0.10), 4.0);
  float w2 = pnoisePeriodic(uv * 8.0 + vec2(-t * 0.11, t * 0.16) + w1 * 0.34, 8.0);
  float cell = smoothWorleyPeriodic(uv * 5.0 + vec2(t * 0.07, t * 0.05), 5.0, t);
  return w1 * 0.42 + w2 * 0.24 + (0.65 - cell) * 0.48;
}

void main() {
  float e = 0.008;
  float hL = liquidHeight(vUv - vec2(e, 0.0), uTime);
  float hR = liquidHeight(vUv + vec2(e, 0.0), uTime);
  float hD = liquidHeight(vUv - vec2(0.0, e), uTime);
  float hU = liquidHeight(vUv + vec2(0.0, e), uTime);

  vec2 grad = vec2(hR - hL, hU - hD) / (2.0 * e) * 0.28;
  vec2 enc = clamp(grad * 0.5 + 0.5, 0.0, 1.0);
  float caustic = clamp(length(grad) * 0.65, 0.0, 1.0);

  fragColor = vec4(enc.x, enc.y, caustic, 1.0);
}
`;

/**
 * Pass 1a: Persistent Zero-Jerk Dual-Slot Artwork Animation with Continuous
 * Silky Liquid Curl-Noise UV Advection & >= 17% Overscale Breathing Drift.
 */
const VEIL_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform vec2 uImgSizeA;
uniform vec2 uImgSizeB;
uniform vec2 uViewport;
uniform float uTimeA;
uniform float uTimeB;
uniform float uMix;
uniform float uHasTexA;
uniform float uHasTexB;
uniform float uExposureA;
uniform float uExposureB;
uniform float uSaturationA;
uniform float uSaturationB;
uniform vec3 uRimTint;

vec2 hash22(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float gnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash22(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float b = dot(hash22(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(hash22(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(hash22(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p) {
  float v = 0.56 * gnoise(p);
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  v += 0.34 * gnoise(rot * p * 2.03 + vec2(11.4, 7.3));
  return v;
}

// Smooth divergence-free curl advection for continuous liquid painterly motion
vec2 curlAdvect(vec2 p) {
  float e = 0.022;
  float n1 = fbm2(p + vec2(0.0, e));
  float n2 = fbm2(p - vec2(0.0, e));
  float n3 = fbm2(p + vec2(e, 0.0));
  float n4 = fbm2(p - vec2(e, 0.0));
  return vec2(n1 - n2, -(n3 - n4)) / (2.0 * e);
}

vec2 coverUv(vec2 uv, vec2 imgSize, vec2 viewSize, float t, float seed, vec2 panDir) {
  float viewAspect = viewSize.x / max(viewSize.y, 1.0);
  float imgAspect = imgSize.x / max(imgSize.y, 1.0);
  vec2 centered = uv - 0.5;

  if (viewAspect > imgAspect) {
    centered.y *= imgAspect / viewAspect;
  } else {
    centered.x *= viewAspect / imgAspect;
  }

  // Permanent >= 17% overscale during organic breathing zoom & drift so edges never show
  float zoom = 1.185 + 0.024 * sin(t * 0.075 + seed);
  centered /= zoom;

  vec2 pan = vec2(
    sin(t * 0.048 + seed) * 0.028 * panDir.x,
    cos(t * 0.040 + seed * 1.37) * 0.024 * panDir.y
  );

  return clamp(centered + 0.5 + pan, 0.025, 0.975);
}

vec3 gradeSlot(vec3 col, float exposure, float saturation) {
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 vib = mix(vec3(luma), col, saturation);
  vib *= exposure;
  // Smooth highlight shoulder keeps bright pastel scenes cohesive and cinematic
  return vib / (1.0 + vib * 0.22);
}

vec3 fallbackField(vec2 uv, vec3 tint) {
  float r = length(uv - 0.5);
  return mix(tint * 0.45, vec3(0.05, 0.055, 0.09), smoothstep(0.0, 0.9, r));
}

void main() {
  float aspect = uViewport.x / max(uViewport.y, 1.0);
  vec2 flowCoord = vec2((vUv.x - 0.5) * aspect, vUv.y - 0.5);

  // Continuous silky liquid curl-noise flow across the entire background
  vec2 curlA = curlAdvect(flowCoord * 1.25 + vec2(uTimeA * 0.055, -uTimeA * 0.042));
  vec2 curlB = curlAdvect(flowCoord * 1.25 + vec2(-uTimeB * 0.048, uTimeB * 0.052) + vec2(4.2, 2.7));

  vec2 uvA = coverUv(vUv + curlA * 0.026, uImgSizeA, uViewport, uTimeA, 0.4, vec2(1.0, 0.84));
  vec2 uvB = coverUv(vUv + curlB * 0.026, uImgSizeB, uViewport, uTimeB, 3.7, vec2(-0.88, 1.0));

  vec3 colA = uHasTexA > 0.5 ? gradeSlot(texture(uTexA, uvA).rgb, uExposureA, uSaturationA) : fallbackField(vUv, uRimTint);
  vec3 colB = uHasTexB > 0.5 ? gradeSlot(texture(uTexB, uvB).rgb, uExposureB, uSaturationB) : colA;

  // Zero-jerk 4.0s cubic smoothstep luminance-weighted blending with exact 0.0 / 1.0 endpoints
  float m = smoothstep(0.0, 1.0, clamp(uMix, 0.0, 1.0));
  float lumaA = dot(colA, vec3(0.2126, 0.7152, 0.0722));
  float lumaB = dot(colB, vec3(0.2126, 0.7152, 0.0722));
  float midArch = sin(m * 3.14159265);
  float blend = clamp(m + (lumaB - lumaA) * 0.32 * midArch, 0.0, 1.0);
  if (uMix <= 0.0005) blend = 0.0;
  if (uMix >= 0.9995) blend = 1.0;

  vec3 col = mix(colA, colB, blend);
  fragColor = vec4(max(col, 0.0), 1.0);
}
`;

/**
 * Pass 1b: Anamorphic Dual Kawase optical bokeh downsample
 */
const KAWASE_DOWN_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform vec2 uSpread;

void main() {
  vec2 d = uTexelSize * uSpread;

  vec3 c  = texture(uTex, vUv).rgb * 0.125;
  vec3 a1 = texture(uTex, vUv + vec2(-d.x, -d.y)).rgb;
  vec3 a2 = texture(uTex, vUv + vec2( d.x, -d.y)).rgb;
  vec3 a3 = texture(uTex, vUv + vec2(-d.x,  d.y)).rgb;
  vec3 a4 = texture(uTex, vUv + vec2( d.x,  d.y)).rgb;

  vec3 b1 = texture(uTex, vUv + vec2(-2.0 * d.x, 0.0)).rgb;
  vec3 b2 = texture(uTex, vUv + vec2( 2.0 * d.x, 0.0)).rgb;
  vec3 b3 = texture(uTex, vUv + vec2(0.0, -2.0 * d.y)).rgb;
  vec3 b4 = texture(uTex, vUv + vec2(0.0,  2.0 * d.y)).rgb;

  vec3 d1 = texture(uTex, vUv + vec2(-2.0 * d.x, -2.0 * d.y)).rgb;
  vec3 d2 = texture(uTex, vUv + vec2( 2.0 * d.x, -2.0 * d.y)).rgb;
  vec3 d3 = texture(uTex, vUv + vec2(-2.0 * d.x,  2.0 * d.y)).rgb;
  vec3 d4 = texture(uTex, vUv + vec2( 2.0 * d.x,  2.0 * d.y)).rgb;

  vec3 sum =
    c +
    (a1 + a2 + a3 + a4) * 0.125 +
    (b1 + b2 + b3 + b4) * 0.0625 +
    (d1 + d2 + d3 + d4) * 0.03125;

  fragColor = vec4(sum, 1.0);
}
`;

/**
 * Pass 1c: Anamorphic Dual Kawase tent-filter upsample
 */
const KAWASE_UP_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform vec2 uSpread;

void main() {
  vec2 d = uTexelSize * uSpread;

  vec3 sum = vec3(0.0);
  sum += texture(uTex, vUv + vec2(-d.x * 2.0, 0.0)).rgb;
  sum += texture(uTex, vUv + vec2(-d.x,  d.y)).rgb * 2.0;
  sum += texture(uTex, vUv + vec2(0.0,  d.y * 2.0)).rgb;
  sum += texture(uTex, vUv + vec2( d.x,  d.y)).rgb * 2.0;
  sum += texture(uTex, vUv + vec2( d.x * 2.0, 0.0)).rgb;
  sum += texture(uTex, vUv + vec2( d.x, -d.y)).rgb * 2.0;
  sum += texture(uTex, vUv + vec2(0.0, -d.y * 2.0)).rgb;
  sum += texture(uTex, vUv + vec2(-d.x, -d.y)).rgb * 2.0;

  fragColor = vec4(sum / 12.0, 1.0);
}
`;

/**
 * Pass 1d: Unified Living Background FBO Compose.
 * Produces the single source-of-truth veiled, curl-advected background with a
 * smooth, symmetrical four-sided elliptical vignette so both the outer viewport
 * and every refracting liquid glass slab share identical synced imagery.
 */
const LIVE_BG_STAGE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uMidTex;
uniform sampler2D uDeepTex;

void main() {
  // Symmetrical elliptical distance from viewport center across all 4 edges
  vec2 sym = (vUv - 0.5) * 2.0;
  float ellipDist = length(sym * vec2(0.90, 0.96));

  // Gentle radial depth falloff: painterly luminous currents near center, softer bokeh toward edges
  float depthMix = smoothstep(0.18, 1.05, ellipDist);
  vec3 midCol = texture(uMidTex, vUv).rgb;
  vec3 deepCol = texture(uDeepTex, vUv).rgb;
  vec3 col = mix(midCol, deepCol, mix(0.42, 0.86, depthMix));

  // Balanced four-sided symmetrical vignette (wide, gentle, cinematic — zero lopsided dark blotches)
  float fourSideVignette = mix(1.0, 0.44, smoothstep(0.28, 1.28, ellipDist));
  col *= fourSideVignette;

  // Soft adaptive tonal guard for bright pastel scenes so white sans typography reads effortlessly
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float calm = mix(0.08, 0.28, smoothstep(0.32, 0.78, luma));
  col = mix(col, col * 0.54 + vec3(0.020, 0.022, 0.036), calm);

  // Subtle rich obsidian floor
  col = max(col, vec3(0.022, 0.024, 0.038));

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/**
 * Pass 2: Display the unified Living Background FBO + Synchronized Optical Liquid Glass.
 * Every glass slab samples directly from uLiveBgTex at matching screen-space UVs
 * so moving painterly currents physically flow into, refract across, and exit every slab.
 * Zero heavy dark drop shadows — pure optical light transmission & crisp 1px Fresnel rims.
 */
const COMPOSITE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uLiveBgTex;  // Unified Living Background FBO (single source of truth!)
uniform sampler2D uWaveTex;    // 256x256 pre-baked Perlin + Worley wave normal & caustics
uniform vec2 uResolution;      // Framebuffer pixels
uniform vec2 uCssSize;         // CSS viewport pixels
uniform float uDpr;
uniform float uTime;
uniform float uIntroCanvas;    // 0 -> 1 soft bloom from obsidian
uniform vec3 uRimTint;

uniform vec2 uPointer;         // Damped pointer in CSS pixels
uniform vec2 uPointerVel;      // Pointer velocity in CSS pixels/frame
uniform float uPointerActive;

uniform vec2 uRippleOrigin;    // CSS pixels
uniform float uRippleAge;      // Seconds since ripple start
uniform float uRippleStrength;

uniform int uSlabCount;
uniform vec4 uSlabRect[${MAX_SLABS}];   // cx, cy, halfW, halfH (CSS px)
uniform vec4 uSlabStyle[${MAX_SLABS}];  // radius, styleType, hoverEnergy, opacity

float sdRoundedBox(vec2 p, vec2 b, float r) {
  float rr = min(r, min(b.x, b.y));
  vec2 q = abs(p) - b + rr;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - rr;
}

vec2 sdRoundedBoxNormal(vec2 p, vec2 b, float r) {
  float e = 0.75;
  float dx = sdRoundedBox(p + vec2(e, 0.0), b, r) - sdRoundedBox(p - vec2(e, 0.0), b, r);
  float dy = sdRoundedBox(p + vec2(0.0, e), b, r) - sdRoundedBox(p - vec2(0.0, e), b, r);
  vec2 n = vec2(dx, dy);
  float len = length(n);
  return len > 1e-4 ? n / len : vec2(0.0, -1.0);
}

vec3 filmicToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float filmGrain(vec2 fragCoord, float t) {
  float frame = floor(t * 24.0);
  vec2 p = fragCoord + vec2(frame * 17.3, frame * 31.7);
  float n1 = fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  float n2 = fract(sin(dot(p + 1.37, vec2(39.346, 11.135))) * 24634.6345);
  return (n1 + n2) - 1.0;
}

vec3 sampleLiveBg(vec2 uv) {
  return texture(uLiveBgTex, clamp(uv, 0.002, 0.998)).rgb;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 cssPos = vec2(gl_FragCoord.x / uDpr, uCssSize.y - gl_FragCoord.y / uDpr);

  // Sample exact unified Living Background FBO
  vec3 liveBg = sampleLiveBg(uv);
  vec3 color = mix(vec3(0.014, 0.016, 0.026), liveBg, uIntroCanvas);

  // Evaluate synchronized Optical Liquid Glass slabs against the EXACT same liveBg FBO
  for (int i = 0; i < ${MAX_SLABS}; i++) {
    if (i >= uSlabCount) break;

    vec4 rect = uSlabRect[i];
    vec4 style = uSlabStyle[i];
    float opacity = style.w;
    if (opacity <= 0.005 || rect.z <= 1.0 || rect.w <= 1.0) continue;

    vec2 p = cssPos - rect.xy;
    vec2 halfSize = rect.zw;
    float radius = style.x;
    float styleType = style.y;
    float hoverEnergy = style.z;

    // Fast AABB reject including soft light-transmission halo margin
    if (abs(p.x) > halfSize.x + 48.0 || abs(p.y) > halfSize.y + 48.0) continue;

    float d = sdRoundedBox(p, halfSize, radius);

    bool isCrystal = styleType < 0.5;
    bool isSmoked = styleType > 0.5 && styleType < 1.5;
    bool isRecessed = styleType > 1.5 && styleType < 2.5;
    bool isToken = styleType > 2.5 && styleType < 3.5;
    bool isProfile = styleType > 3.5;

    // 1. True Optical Light Transmission outside the slab (ZERO heavy dark drop shadows!)
    if (d > -0.5) {
      float haloMask = exp(-max(d, 0.0) / (isCrystal ? 26.0 : 20.0)) * opacity * smoothstep(-0.5, 2.0, d);
      // Barely-there wide ambient edge depth (max ~0.12 — never an opaque black sticker)
      float whisperDepth = isCrystal ? 0.08 : (isSmoked ? 0.12 : (isProfile ? 0.06 : 0.04));
      color *= 1.0 - haloMask * whisperDepth;
      // Subtle luminous colored light-bleed where bright artwork tones pass through thick crystal
      if (isCrystal || isProfile) {
        float bgBrightness = dot(liveBg, vec3(0.2126, 0.7152, 0.0722));
        vec3 causticBleed = liveBg * mix(vec3(1.0), uRimTint, 0.45) * smoothstep(0.14, 0.65, bgBrightness);
        color += causticBleed * haloMask * (isCrystal ? 0.24 : 0.14);
      }
    }

    if (d > 1.5) continue;

    // 2. Interior & curved perimeter bevel refraction physics
    float insideMask = smoothstep(0.95, -0.85, d) * opacity;
    vec2 edgeNormal = sdRoundedBoxNormal(p, halfSize, radius);

    float bevelWidth = isCrystal ? 40.0 : (isSmoked ? 18.0 : (isProfile ? 13.0 : (isRecessed ? 10.0 : 12.0)));
    float edgeBand = smoothstep(-bevelWidth, 0.0, d);
    float meniscusPower = isCrystal ? 1.5 : 1.7;
    float meniscusSign = isRecessed ? -0.55 : 1.0;
    vec2 meniscusNormal = edgeNormal * pow(edgeBand, meniscusPower) * meniscusSign * (isCrystal ? 1.35 : (isSmoked ? 0.85 : 0.78));

    // 3. O(1) tiled viscous wave normal lookup (only executed inside glass slabs)
    float waveScale = isCrystal ? 0.0019 : 0.0028;
    vec3 wSample = texture(uWaveTex, cssPos * waveScale).rgb;
    vec2 wNormal = (wSample.xy * 2.0 - 1.0) * 1.4;
    float waveAmp = isCrystal ? 0.30 : (isSmoked ? 0.14 : (isProfile ? 0.16 : 0.10));
    vec2 viscousNormal = wNormal * waveAmp * (1.0 - edgeBand * 0.22);

    // 4. Cursor-reactive optical ripples & shifting specular rim
    vec2 toPtr = cssPos - uPointer;
    float ptrDist = length(toPtr);
    vec2 ptrDir = ptrDist > 0.5 ? toPtr / ptrDist : vec2(0.0);
    float ptrRadius = isCrystal ? 165.0 : 110.0;
    float ptrFalloff = exp(-(ptrDist * ptrDist) / (ptrRadius * ptrRadius)) * uPointerActive;
    float ptrWave = sin(ptrDist * 0.055 - uTime * 3.8) * exp(-ptrDist * 0.012);
    float ptrSpeed = clamp(length(uPointerVel) * 0.07, 0.0, 1.35);
    vec2 pointerNormal =
      ptrDir * (ptrFalloff * (isCrystal ? 0.40 : 0.20) + ptrWave * ptrSpeed * (isCrystal ? 0.22 : 0.10) * uPointerActive) +
      uPointerVel * 0.014 * ptrFalloff;

    // 5. Entrance / interaction expanding optical ripple
    vec2 rippleNormal = vec2(0.0);
    if (uRippleStrength > 0.005 && uRippleAge < 2.8) {
      vec2 toRip = cssPos - uRippleOrigin;
      float rDist = length(toRip);
      vec2 rDir = rDist > 0.5 ? toRip / rDist : vec2(0.0);
      float waveFront = uRippleAge * 340.0;
      float ring = exp(-pow((rDist - waveFront) / 78.0, 2.0));
      float osc = sin((rDist - waveFront) * 0.058);
      float decay = exp(-uRippleAge * 1.55);
      rippleNormal = rDir * osc * ring * decay * uRippleStrength * (isCrystal ? 0.82 : 0.30);
    }

    vec2 totalNormal = meniscusNormal + viscousNormal + pointerNormal + rippleNormal;
    float curvature = length(totalNormal);

    // Snell-inspired refraction sampling directly from the unified Live Background FBO
    float refractPx = isCrystal ? 54.0 : (isSmoked ? 26.0 : (isProfile ? 22.0 : (isRecessed ? 13.0 : 18.0)));
    vec2 baseShift = vec2(totalNormal.x / uCssSize.x, -totalNormal.y / uCssSize.y) * refractPx;

    // Delicate RGB chromatic dispersion strictly along curved bevels & specular crests
    float dispZone = pow(edgeBand, 2.0) * 1.15 + smoothstep(0.30, 1.12, curvature) * 0.62;
    float dispAmt = (isCrystal ? 0.21 : (isSmoked ? 0.14 : (isProfile ? 0.16 : 0.09))) * dispZone;

    vec3 refracted;
    refracted.r = sampleLiveBg(uv + baseShift * (1.0 + dispAmt)).r;
    refracted.g = sampleLiveBg(uv + baseShift).g;
    refracted.b = sampleLiveBg(uv + baseShift * (1.0 - dispAmt)).b;

    // Luminous optical clarity boost inside refracting glass
    float refLuma = dot(refracted, vec3(0.2126, 0.7152, 0.0722));
    refracted = mix(vec3(refLuma), refracted, isCrystal ? 1.24 : 1.14);

    // Subtle caustic shimmer catching moving artwork highlights
    float causticCrest = pow(wSample.z, 2.0);
    refracted += refracted * causticCrest * (isCrystal ? 0.28 : 0.14) * mix(vec3(1.0), uRimTint, 0.5);

    vec2 normLocal = p / max(halfSize, vec2(1.0));
    float topSheen = smoothstep(0.28, -1.0, normLocal.y) * smoothstep(0.85, -0.85, normLocal.x);

    // TWO-TIER OPTICAL MATERIAL CALIBRATION
    if (isCrystal) {
      // Tier 1: Pure Optical Crystal — luminous, weightless, zero heavy tint
      refracted *= mix(1.08, 1.22, pow(edgeBand, 1.5));
      refracted += vec3(1.0, 0.995, 1.0) * topSheen * 0.09;
      refracted += mix(vec3(1.0), uRimTint, 0.45) * ptrFalloff * 0.085;
    } else if (isProfile) {
      // Jewel-like crisp smoked optical glass for top-right owlie profile pill
      float alpha = mix(0.42, 0.54, smoothstep(0.16, 0.68, refLuma)) - hoverEnergy * 0.08;
      refracted = mix(refracted, vec3(0.036, 0.042, 0.068), clamp(alpha, 0.34, 0.56));
      refracted += vec3(1.0) * topSheen * 0.075;
      refracted += mix(vec3(1.0), uRimTint, 0.35) * (ptrFalloff * 0.06 + hoverEnergy * 0.07);
    } else if (isSmoked) {
      // Tier 2: Refined translucent smoked obsidian deck catching moving background light
      float obsidianAlpha = mix(0.46, 0.60, smoothstep(0.16, 0.66, refLuma));
      obsidianAlpha *= mix(1.0, 0.74, pow(edgeBand, 2.2));
      refracted = mix(refracted, vec3(0.032, 0.036, 0.056), obsidianAlpha);
      refracted += vec3(1.0) * topSheen * 0.042;
      refracted += mix(vec3(1.0), uRimTint, 0.4) * ptrFalloff * 0.045;
    } else if (isRecessed) {
      // Tier 2 Recessed Dark-Crystal Join Input Capsule
      float obsidianAlpha = mix(0.58, 0.68, smoothstep(0.18, 0.68, refLuma)) - hoverEnergy * 0.06;
      refracted = mix(refracted, vec3(0.022, 0.026, 0.044), clamp(obsidianAlpha, 0.50, 0.70));
      refracted += mix(vec3(1.0), uRimTint, 0.35) * hoverEnergy * 0.05;
    } else if (isToken) {
      // Tier 2 Smoked-Glass Room Code Session Token
      float obsidianAlpha = mix(0.48, 0.60, smoothstep(0.18, 0.68, refLuma)) - hoverEnergy * 0.12;
      refracted = mix(refracted, vec3(0.036, 0.040, 0.062), clamp(obsidianAlpha, 0.36, 0.62));
      refracted += mix(vec3(1.0), uRimTint, 0.4) * (ptrFalloff * 0.06 + hoverEnergy * 0.07);
    }

    // 6. Sharp 1px directional Fresnel specular rim highlight (primary optical separation)
    float outerRim = smoothstep(-1.95, -0.45, d) * (1.0 - smoothstep(-0.30, 0.70, d));
    float innerBevelGlow = smoothstep(-7.5, -0.8, d) * (1.0 - smoothstep(-0.45, 0.55, d));

    vec2 keyLightDir = normalize(vec2(-0.55, -0.83));
    vec2 fillLightDir = normalize(vec2(0.60, 0.80));
    float keySpec = pow(max(dot(edgeNormal, keyLightDir), 0.0), 1.6);
    float fillSpec = pow(max(dot(edgeNormal, fillLightDir), 0.0), 2.2) * 0.42;
    float topLip = pow(max(dot(edgeNormal, vec2(0.0, -1.0)), 0.0), 2.8);

    float ptrRim = exp(-ptrDist / (isCrystal ? 165.0 : 96.0)) * uPointerActive * (0.60 + hoverEnergy * 0.45);

    // Subtle spectral prism tint along curved corners
    float cornerFactor = smoothstep(0.14, 0.85, abs(edgeNormal.x * edgeNormal.y) * 2.0);
    vec3 prismTint = vec3(
      1.0 + 0.17 * edgeNormal.x * cornerFactor,
      1.0 + 0.05 * edgeNormal.y * cornerFactor,
      1.0 - 0.17 * edgeNormal.x * cornerFactor
    );

    vec3 rimBase = mix(vec3(1.0), uRimTint, isCrystal ? 0.30 : (isProfile ? 0.16 : 0.24));
    float rimStrength = isCrystal
      ? (0.38 + keySpec * 0.68 + fillSpec * 0.36 + ptrRim * 0.62)
      : isProfile
        ? (0.42 + keySpec * 0.58 + topLip * 0.52 + ptrRim * 0.52 + hoverEnergy * 0.38)
        : isRecessed
          ? (0.24 + topLip * 0.26 + hoverEnergy * 0.56 + ptrRim * 0.28)
          : (0.28 + keySpec * 0.46 + topLip * 0.50 + fillSpec * 0.24 + ptrRim * 0.46 + hoverEnergy * 0.36);

    refracted += rimBase * prismTint * rimStrength * outerRim * (isCrystal ? 0.94 : (isProfile ? 0.88 : 0.76));
    refracted += rimBase * innerBevelGlow * (isCrystal ? (0.11 + keySpec * 0.14 + ptrRim * 0.10) : (0.055 + topLip * 0.08));

    color = mix(color, refracted, insideMask);
  }

  // Smooth filmic ACES tone-mapping
  color = filmicToneMap(color * 1.16);

  // Subtle 35mm organic film grain
  float finalLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float grainWeight = 1.0 - smoothstep(0.75, 1.0, finalLuma) * 0.45;
  color += filmGrain(gl_FragCoord.xy, uTime) * 0.015 * grainWeight;

  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create WebGL2 shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const program = gl.createProgram();
  if (!program) throw new Error('Failed to create WebGL2 program');
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || 'Unknown shader link error';
    gl.deleteProgram(program);
    throw new Error(info);
  }
  return program;
}

interface FboTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

function createFbo(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  repeat = false
): FboTarget {
  const w = Math.max(2, Math.floor(width));
  const h = Math.max(2, Math.floor(height));
  const tex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  if (!tex || !fbo) throw new Error('Failed to create FBO');

  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);

  return { fbo, tex, width: w, height: h };
}

function destroyFbo(gl: WebGL2RenderingContext, target: FboTarget | null) {
  if (!target) return;
  gl.deleteFramebuffer(target.fbo);
  gl.deleteTexture(target.tex);
}

interface LoadedArtTexture {
  tex: WebGLTexture;
  width: number;
  height: number;
  ready: boolean;
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

const LiquidGlassStage: React.FC<LiquidGlassStageProps> = ({
  activeIndex,
  controllerRef,
  onWebGLStatus,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const slabsMapRef = useRef<Map<string, GlassSlabRegistration>>(new Map());
  const targetIndexRef = useRef<number>(activeIndex);
  const onWebGLStatusRef = useRef(onWebGLStatus);

  const rippleStateRef = useRef({
    originX: typeof window !== 'undefined' ? window.innerWidth * 0.68 : 820,
    originY: typeof window !== 'undefined' ? window.innerHeight * 0.44 : 360,
    startTime: -10,
    strength: 0,
    pendingInitial: true,
  });

  useEffect(() => {
    onWebGLStatusRef.current = onWebGLStatus;
  }, [onWebGLStatus]);

  useEffect(() => {
    targetIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const slabsMap = slabsMapRef.current;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });

    if (!gl) {
      onWebGLStatusRef.current?.(false);
      return;
    }

    let waveProg: WebGLProgram;
    let veilProg: WebGLProgram;
    let downProg: WebGLProgram;
    let upProg: WebGLProgram;
    let liveBgProg: WebGLProgram;
    let compProg: WebGLProgram;

    try {
      waveProg = createProgram(gl, FULLSCREEN_VERT, WAVE_NORMAL_FRAG);
      veilProg = createProgram(gl, FULLSCREEN_VERT, VEIL_FRAG);
      downProg = createProgram(gl, FULLSCREEN_VERT, KAWASE_DOWN_FRAG);
      upProg = createProgram(gl, FULLSCREEN_VERT, KAWASE_UP_FRAG);
      liveBgProg = createProgram(gl, FULLSCREEN_VERT, LIVE_BG_STAGE_FRAG);
      compProg = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG);
    } catch (err) {
      console.error('LiquidGlassStage shader initialization failed:', err);
      onWebGLStatusRef.current?.(false);
      return;
    }

    onWebGLStatusRef.current?.(true);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const dummyTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, dummyTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([14, 15, 24, 255])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);

    const uWaveTime = gl.getUniformLocation(waveProg, 'uTime');

    const uVeil = {
      texA: gl.getUniformLocation(veilProg, 'uTexA'),
      texB: gl.getUniformLocation(veilProg, 'uTexB'),
      imgSizeA: gl.getUniformLocation(veilProg, 'uImgSizeA'),
      imgSizeB: gl.getUniformLocation(veilProg, 'uImgSizeB'),
      viewport: gl.getUniformLocation(veilProg, 'uViewport'),
      timeA: gl.getUniformLocation(veilProg, 'uTimeA'),
      timeB: gl.getUniformLocation(veilProg, 'uTimeB'),
      mix: gl.getUniformLocation(veilProg, 'uMix'),
      hasTexA: gl.getUniformLocation(veilProg, 'uHasTexA'),
      hasTexB: gl.getUniformLocation(veilProg, 'uHasTexB'),
      exposureA: gl.getUniformLocation(veilProg, 'uExposureA'),
      exposureB: gl.getUniformLocation(veilProg, 'uExposureB'),
      saturationA: gl.getUniformLocation(veilProg, 'uSaturationA'),
      saturationB: gl.getUniformLocation(veilProg, 'uSaturationB'),
      rimTint: gl.getUniformLocation(veilProg, 'uRimTint'),
    };

    const uDown = {
      tex: gl.getUniformLocation(downProg, 'uTex'),
      texelSize: gl.getUniformLocation(downProg, 'uTexelSize'),
      spread: gl.getUniformLocation(downProg, 'uSpread'),
    };

    const uUp = {
      tex: gl.getUniformLocation(upProg, 'uTex'),
      texelSize: gl.getUniformLocation(upProg, 'uTexelSize'),
      spread: gl.getUniformLocation(upProg, 'uSpread'),
    };

    const uLiveBg = {
      midTex: gl.getUniformLocation(liveBgProg, 'uMidTex'),
      deepTex: gl.getUniformLocation(liveBgProg, 'uDeepTex'),
    };

    const uComp = {
      liveBgTex: gl.getUniformLocation(compProg, 'uLiveBgTex'),
      waveTex: gl.getUniformLocation(compProg, 'uWaveTex'),
      resolution: gl.getUniformLocation(compProg, 'uResolution'),
      cssSize: gl.getUniformLocation(compProg, 'uCssSize'),
      dpr: gl.getUniformLocation(compProg, 'uDpr'),
      time: gl.getUniformLocation(compProg, 'uTime'),
      introCanvas: gl.getUniformLocation(compProg, 'uIntroCanvas'),
      rimTint: gl.getUniformLocation(compProg, 'uRimTint'),
      pointer: gl.getUniformLocation(compProg, 'uPointer'),
      pointerVel: gl.getUniformLocation(compProg, 'uPointerVel'),
      pointerActive: gl.getUniformLocation(compProg, 'uPointerActive'),
      rippleOrigin: gl.getUniformLocation(compProg, 'uRippleOrigin'),
      rippleAge: gl.getUniformLocation(compProg, 'uRippleAge'),
      rippleStrength: gl.getUniformLocation(compProg, 'uRippleStrength'),
      slabCount: gl.getUniformLocation(compProg, 'uSlabCount'),
      slabRect: gl.getUniformLocation(compProg, 'uSlabRect'),
      slabStyle: gl.getUniformLocation(compProg, 'uSlabStyle'),
    };

    // Preload all 5 curated artwork textures
    const artTextures: (LoadedArtTexture | null)[] = CURATED_ARTWORKS.map(() => null);
    let disposed = false;

    CURATED_ARTWORKS.forEach((art, idx) => {
      const img = new Image();
      img.decoding = 'async';
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (disposed) return;
        const tex = gl.createTexture();
        if (!tex) return;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, null);
        artTextures[idx] = {
          tex,
          width: img.naturalWidth || 736,
          height: img.naturalHeight || 414,
          ready: true,
        };
      };
      img.src = art.src;
    });

    const waveFbo = createFbo(gl, 256, 256, true);

    let rawFbo: FboTarget | null = null;
    let down1Fbo: FboTarget | null = null;
    let down2Fbo: FboTarget | null = null;
    let down3Fbo: FboTarget | null = null;
    let up2Fbo: FboTarget | null = null;
    let up1Fbo: FboTarget | null = null;
    let liveBgFbo: FboTarget | null = null;

    let cssW = window.innerWidth;
    let cssH = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const rebuildFbos = () => {
      cssW = Math.max(1, window.innerWidth);
      cssH = Math.max(1, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);

      const fbW = Math.max(2, Math.round(cssW * dpr));
      const fbH = Math.max(2, Math.round(cssH * dpr));
      canvas.width = fbW;
      canvas.height = fbH;

      destroyFbo(gl, rawFbo);
      destroyFbo(gl, down1Fbo);
      destroyFbo(gl, down2Fbo);
      destroyFbo(gl, down3Fbo);
      destroyFbo(gl, up2Fbo);
      destroyFbo(gl, up1Fbo);
      destroyFbo(gl, liveBgFbo);

      const baseW = Math.min(fbW * 0.5, 840);
      const baseH = Math.min(fbH * 0.5, 520);
      rawFbo = createFbo(gl, baseW, baseH);
      down1Fbo = createFbo(gl, baseW * 0.5, baseH * 0.5);
      down2Fbo = createFbo(gl, baseW * 0.25, baseH * 0.25);
      down3Fbo = createFbo(gl, baseW * 0.125, baseH * 0.125);
      up2Fbo = createFbo(gl, baseW * 0.25, baseH * 0.25);
      up1Fbo = createFbo(gl, baseW * 0.5, baseH * 0.5);
      // Unified Living Background FBO shared identically by viewport + every glass slab
      liveBgFbo = createFbo(gl, baseW, baseH);
    };

    rebuildFbos();

    const reducedMotionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = reducedMotionMql.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
    };
    reducedMotionMql.addEventListener('change', onMotionChange);

    const pointer = {
      targetX: cssW * 0.65,
      targetY: cssH * 0.45,
      x: cssW * 0.65,
      y: cssH * 0.45,
      vx: 0,
      vy: 0,
      activeTarget: 0,
      active: 0,
    };

    const onPointerMove = (e: PointerEvent) => {
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.activeTarget = 1;
    };

    const onPointerLeave = () => {
      pointer.activeTarget = 0;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);
    window.addEventListener('resize', rebuildFbos, { passive: true });

    /**
     * Persistent Zero-Jerk Dual-Slot State:
     * Slot A (mix = 0.0) and Slot B (mix = 1.0) maintain independent continuous
     * clocks and never swap textures across active layers.
     */
    const TRANSITION_DURATION = 4.0;
    let slotAArtIdx = targetIndexRef.current;
    let slotBArtIdx = targetIndexRef.current;
    let activeSlot: 0 | 1 = 0;
    let mixValue = 0.0;
    let transActive = false;
    let transFromMix = 0.0;
    let transToMix = 0.0;
    let transStartSec = 0.0;
    let lastRequestedArtIdx = targetIndexRef.current;

    let clockA = 0.0;
    let clockB = 11.4;
    let waveClock = 0.0;
    let lastFrameMs = performance.now();
    const mountSec = lastFrameMs * 0.001;

    const smoothHoverMap = new Map<string, number>();

    controllerRef.current = {
      registerSlab: (reg: GlassSlabRegistration) => {
        slabsMap.set(reg.id, reg);
        return () => {
          slabsMap.delete(reg.id);
          smoothHoverMap.delete(reg.id);
        };
      },
      triggerRipple: (clientX?: number, clientY?: number, strength = 1.0) => {
        rippleStateRef.current = {
          originX: clientX ?? cssW * 0.68,
          originY: clientY ?? cssH * 0.44,
          startTime: performance.now() * 0.001 - mountSec,
          strength,
          pendingInitial: false,
        };
      },
    };

    const slabRectBuf = new Float32Array(MAX_SLABS * 4);
    const slabStyleBuf = new Float32Array(MAX_SLABS * 4);

    let rafId = 0;

    const renderFrame = (nowMs: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(renderFrame);

      if (
        document.hidden ||
        !rawFbo ||
        !down1Fbo ||
        !down2Fbo ||
        !down3Fbo ||
        !up2Fbo ||
        !up1Fbo ||
        !liveBgFbo
      ) {
        lastFrameMs = nowMs;
        return;
      }

      const dt = Math.min((nowMs - lastFrameMs) * 0.001, 0.05);
      lastFrameMs = nowMs;
      const elapsedSec = nowMs * 0.001 - mountSec;
      const motionScale = prefersReducedMotion ? 0.14 : 1.0;

      clockA += dt * motionScale;
      clockB += dt * motionScale * 0.94;
      waveClock += dt * motionScale;

      if (rippleStateRef.current.pendingInitial && elapsedSec > 0.34) {
        const prism = slabsMap.get('acoustic-crystal-lens');
        const pRect = prism?.element.getBoundingClientRect();
        rippleStateRef.current = {
          originX: pRect ? pRect.left + pRect.width * 0.5 : cssW * 0.68,
          originY: pRect ? pRect.top + pRect.height * 0.5 : cssH * 0.44,
          startTime: elapsedSec,
          strength: prefersReducedMotion ? 0.2 : 0.78,
          pendingInitial: false,
        };
      }

      const requestedIdx = targetIndexRef.current;
      if (requestedIdx !== lastRequestedArtIdx) {
        lastRequestedArtIdx = requestedIdx;
        if (activeSlot === 0) {
          slotBArtIdx = requestedIdx;
          activeSlot = 1;
          transFromMix = mixValue;
          transToMix = 1.0;
          transStartSec = elapsedSec;
          transActive = true;
        } else {
          slotAArtIdx = requestedIdx;
          activeSlot = 0;
          transFromMix = mixValue;
          transToMix = 0.0;
          transStartSec = elapsedSec;
          transActive = true;
        }
      }

      if (transActive) {
        const rawT = Math.min(1, (elapsedSec - transStartSec) / TRANSITION_DURATION);
        const eased = smoothstep01(rawT);
        mixValue = transFromMix + (transToMix - transFromMix) * eased;
        if (rawT >= 1) {
          mixValue = transToMix;
          transActive = false;
        }
      }

      const artA = CURATED_ARTWORKS[slotAArtIdx];
      const artB = CURATED_ARTWORKS[slotBArtIdx];
      const texA = artTextures[slotAArtIdx];
      const texB = artTextures[slotBArtIdx];

      const rimR = artA.rimTint[0] + (artB.rimTint[0] - artA.rimTint[0]) * mixValue;
      const rimG = artA.rimTint[1] + (artB.rimTint[1] - artA.rimTint[1]) * mixValue;
      const rimB = artA.rimTint[2] + (artB.rimTint[2] - artA.rimTint[2]) * mixValue;

      const ptrEase = 1 - Math.exp(-dt * 11.5);
      const prevX = pointer.x;
      const prevY = pointer.y;
      pointer.x += (pointer.targetX - pointer.x) * ptrEase;
      pointer.y += (pointer.targetY - pointer.y) * ptrEase;
      const instVx = pointer.x - prevX;
      const instVy = pointer.y - prevY;
      pointer.vx += (instVx - pointer.vx) * 0.24;
      pointer.vy += (instVy - pointer.vy) * 0.24;
      pointer.active += (pointer.activeTarget - pointer.active) * (1 - Math.exp(-dt * 6.5));

      // -------- PASS 0: 256x256 Procedural Perlin + Worley Wave Normal Map --------
      gl.bindFramebuffer(gl.FRAMEBUFFER, waveFbo.fbo);
      gl.viewport(0, 0, waveFbo.width, waveFbo.height);
      gl.useProgram(waveProg);
      gl.uniform1f(uWaveTime, waveClock);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // -------- PASS 1a: Live Animated Curl-Noise Dual-Slot Artwork --------
      gl.bindFramebuffer(gl.FRAMEBUFFER, rawFbo.fbo);
      gl.viewport(0, 0, rawFbo.width, rawFbo.height);
      gl.useProgram(veilProg);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texA ? texA.tex : dummyTex);
      gl.uniform1i(uVeil.texA, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texB ? texB.tex : texA ? texA.tex : dummyTex);
      gl.uniform1i(uVeil.texB, 1);

      gl.uniform2f(uVeil.imgSizeA, texA ? texA.width : 736, texA ? texA.height : 414);
      gl.uniform2f(uVeil.imgSizeB, texB ? texB.width : 736, texB ? texB.height : 414);
      gl.uniform2f(uVeil.viewport, cssW, cssH);
      gl.uniform1f(uVeil.timeA, clockA);
      gl.uniform1f(uVeil.timeB, clockB);
      gl.uniform1f(uVeil.mix, mixValue);
      gl.uniform1f(uVeil.hasTexA, texA?.ready ? 1.0 : 0.0);
      gl.uniform1f(uVeil.hasTexB, texB?.ready ? 1.0 : 0.0);
      gl.uniform1f(uVeil.exposureA, artA.exposure);
      gl.uniform1f(uVeil.exposureB, artB.exposure);
      gl.uniform1f(uVeil.saturationA, artA.saturation);
      gl.uniform1f(uVeil.saturationB, artB.saturation);
      gl.uniform3f(uVeil.rimTint, rimR, rimG, rimB);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // -------- PASS 1b: Anamorphic Dual Kawase Downsample Pyramid --------
      gl.useProgram(downProg);
      gl.uniform1i(uDown.tex, 0);

      const runDown = (src: FboTarget, dst: FboTarget, sx: number, sy: number) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, dst.width, dst.height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform2f(uDown.texelSize, 1.0 / src.width, 1.0 / src.height);
        gl.uniform2f(uDown.spread, sx, sy);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };

      runDown(rawFbo, down1Fbo, 1.38, 0.94);
      runDown(down1Fbo, down2Fbo, 1.85, 1.28);
      runDown(down2Fbo, down3Fbo, 2.25, 1.58);

      // -------- PASS 1c: Anamorphic Dual Kawase Tent-Filter Upsample --------
      gl.useProgram(upProg);
      gl.uniform1i(uUp.tex, 0);

      const runUp = (src: FboTarget, dst: FboTarget, sx: number, sy: number) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, dst.width, dst.height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform2f(uUp.texelSize, 1.0 / src.width, 1.0 / src.height);
        gl.uniform2f(uUp.spread, sx, sy);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };

      runUp(down3Fbo, up2Fbo, 1.65, 1.20);
      runUp(up2Fbo, up1Fbo, 1.80, 1.32);

      // -------- PASS 1d: Unified Living Background FBO (Symmetrical 4-Side Vignette) --------
      gl.bindFramebuffer(gl.FRAMEBUFFER, liveBgFbo.fbo);
      gl.viewport(0, 0, liveBgFbo.width, liveBgFbo.height);
      gl.useProgram(liveBgProg);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, down1Fbo.tex);
      gl.uniform1i(uLiveBg.midTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, up1Fbo.tex);
      gl.uniform1i(uLiveBg.deepTex, 1);

      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // -------- PASS 2: Display Live Background FBO + Synchronized Optical Glass --------
      const sortedSlabs = Array.from(slabsMap.values())
        .sort((a, b) => a.order - b.order)
        .slice(0, MAX_SLABS);

      const hoverEase = 1 - Math.exp(-dt * 9.5);
      const prismIntroAlpha = prefersReducedMotion
        ? 1.0
        : easeOutExpo(Math.max(0, Math.min(1, (elapsedSec - 0.16) / 0.82)));
      const dockIntroAlpha = prefersReducedMotion
        ? 1.0
        : easeOutExpo(Math.max(0, Math.min(1, (elapsedSec - 0.34) / 0.76)));

      let activeSlabCount = 0;
      for (let i = 0; i < sortedSlabs.length; i += 1) {
        const reg = sortedSlabs[i];
        const rect = reg.element.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) continue;

        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;

        const targetHover = reg.hoverRef ? reg.hoverRef.current : 0.0;
        const prevHover = smoothHoverMap.get(reg.id) ?? targetHover;
        const nextHover = prevHover + (targetHover - prevHover) * hoverEase;
        smoothHoverMap.set(reg.id, nextHover);

        const defaultAlpha = reg.style === 'crystal' ? prismIntroAlpha : dockIntroAlpha;
        const slabAlpha = reg.opacityRef ? reg.opacityRef.current * defaultAlpha : defaultAlpha;

        const base = activeSlabCount * 4;
        slabRectBuf[base] = cx;
        slabRectBuf[base + 1] = cy;
        slabRectBuf[base + 2] = rect.width * 0.5;
        slabRectBuf[base + 3] = rect.height * 0.5;

        const radius =
          reg.radius > 900 ? Math.min(rect.width, rect.height) * 0.5 : Math.min(reg.radius, rect.height * 0.5);
        slabStyleBuf[base] = radius;
        slabStyleBuf[base + 1] = STYLE_TO_FLOAT[reg.style];
        slabStyleBuf[base + 2] = nextHover;
        slabStyleBuf[base + 3] = slabAlpha;

        activeSlabCount += 1;
      }

      const introProgress = prefersReducedMotion
        ? 1.0
        : easeOutExpo(Math.min(1, elapsedSec / 1.15));

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(compProg);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, liveBgFbo.tex);
      gl.uniform1i(uComp.liveBgTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, waveFbo.tex);
      gl.uniform1i(uComp.waveTex, 1);

      gl.uniform2f(uComp.resolution, canvas.width, canvas.height);
      gl.uniform2f(uComp.cssSize, cssW, cssH);
      gl.uniform1f(uComp.dpr, dpr);
      gl.uniform1f(uComp.time, elapsedSec);
      gl.uniform1f(uComp.introCanvas, introProgress);
      gl.uniform3f(uComp.rimTint, rimR, rimG, rimB);

      gl.uniform2f(uComp.pointer, pointer.x, pointer.y);
      gl.uniform2f(uComp.pointerVel, pointer.vx, pointer.vy);
      gl.uniform1f(uComp.pointerActive, pointer.active);

      const rip = rippleStateRef.current;
      gl.uniform2f(uComp.rippleOrigin, rip.originX, rip.originY);
      gl.uniform1f(uComp.rippleAge, Math.max(0, elapsedSec - rip.startTime));
      gl.uniform1f(uComp.rippleStrength, rip.strength);

      gl.uniform1i(uComp.slabCount, activeSlabCount);
      gl.uniform4fv(uComp.slabRect, slabRectBuf);
      gl.uniform4fv(uComp.slabStyle, slabStyleBuf);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      reducedMotionMql.removeEventListener('change', onMotionChange);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      window.removeEventListener('resize', rebuildFbos);
      controllerRef.current = null;

      destroyFbo(gl, waveFbo);
      destroyFbo(gl, rawFbo);
      destroyFbo(gl, down1Fbo);
      destroyFbo(gl, down2Fbo);
      destroyFbo(gl, down3Fbo);
      destroyFbo(gl, up2Fbo);
      destroyFbo(gl, up1Fbo);
      destroyFbo(gl, liveBgFbo);

      artTextures.forEach((item) => {
        if (item) gl.deleteTexture(item.tex);
      });

      if (dummyTex) gl.deleteTexture(dummyTex);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(waveProg);
      gl.deleteProgram(veilProg);
      gl.deleteProgram(downProg);
      gl.deleteProgram(upProg);
      gl.deleteProgram(liveBgProg);
      gl.deleteProgram(compProg);
    };
  }, [controllerRef]);

  const activeArt = CURATED_ARTWORKS[activeIndex];

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none select-none z-0"
      style={{
        background: activeArt?.fallbackGradient ?? '#08090f',
      }}
    />
  );
};

export default LiquidGlassStage;
