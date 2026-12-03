import React, { useEffect, useRef } from 'react';
import { CURATED_ARTWORKS } from '../../data/curatedArtworks';

export type GlassSlabStyle = 'monolith' | 'capsule' | 'indigo' | 'recessed';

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

const MAX_SLABS = 12;

const STYLE_TO_FLOAT: Record<GlassSlabStyle, number> = {
  monolith: 0.0,
  capsule: 1.0,
  indigo: 2.0,
  recessed: 3.0,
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
 * wave normal map & caustic crest field. Pre-baking into a compact FBO keeps
 * full-viewport glass refraction locked at 60fps across all desktop & laptop GPUs.
 */
const WAVE_NORMAL_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;

vec2 wrapMod(vec2 p, float period) {
  return mod(p, period);
}

vec2 hash2Periodic(vec2 p, float period) {
  p = wrapMod(p, period);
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
      o = 0.5 + 0.42 * sin(t * 0.55 + 6.2831853 * o);
      vec2 r = g + o - f;
      float d = length(r);
      res += exp(-4.8 * d);
    }
  }
  return -(1.0 / 4.8) * log(max(res, 1e-5));
}

float liquidHeight(vec2 uv, float t) {
  float w1 = pnoisePeriodic(uv * 4.0 + vec2(t * 0.14, -t * 0.1), 4.0);
  float w2 = pnoisePeriodic(uv * 8.0 + vec2(-t * 0.11, t * 0.16) + w1 * 0.35, 8.0);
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
  float caustic = clamp(length(grad) * 0.62, 0.0, 1.0);

  fragColor = vec4(enc.x, enc.y, caustic, 1.0);
}
`;

/**
 * Pass 1: Aspect-correct cover sampling, 16% overscale Ken Burns drift,
 * continuous curl-noise UV warping, organic fluid displacement cross-dissolve,
 * and adaptive exposure/saturation balancing.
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
uniform float uTime;
uniform float uMix;
uniform float uHasTexA;
uniform float uHasTexB;
uniform float uExposure;
uniform float uSaturation;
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

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += amp * gnoise(p);
    p = rot * p * 2.02 + vec2(13.7, 9.2);
    amp *= 0.5;
  }
  return v;
}

vec2 curlNoise(vec2 p) {
  float eps = 0.015;
  float n1 = fbm(p + vec2(0.0, eps));
  float n2 = fbm(p - vec2(0.0, eps));
  float n3 = fbm(p + vec2(eps, 0.0));
  float n4 = fbm(p - vec2(eps, 0.0));
  return vec2(n1 - n2, -(n3 - n4)) / (2.0 * eps);
}

vec2 coverUv(vec2 uv, vec2 imgSize, vec2 viewSize, float phaseOffset) {
  float viewAspect = viewSize.x / max(viewSize.y, 1.0);
  float imgAspect = imgSize.x / max(imgSize.y, 1.0);
  vec2 centered = uv - 0.5;

  if (viewAspect > imgAspect) {
    centered.y *= imgAspect / viewAspect;
  } else {
    centered.x *= viewAspect / imgAspect;
  }

  // Overscale by 15% to 18% during slow Ken Burns pan & zoom so outer edges stay cropped
  float zoom = 1.165 + 0.018 * sin(uTime * 0.065 + phaseOffset);
  centered /= zoom;

  vec2 pan = vec2(
    sin(uTime * 0.042 + phaseOffset) * 0.024,
    cos(uTime * 0.034 + phaseOffset * 1.4) * 0.020
  );

  return clamp(centered + 0.5 + pan, 0.02, 0.98);
}

vec3 fallbackField(vec2 uv, vec3 tint) {
  vec2 p = uv - 0.5;
  float r = length(p);
  vec3 c1 = tint * 0.55;
  vec3 c2 = vec3(0.08, 0.07, 0.14);
  return mix(c1, c2, smoothstep(0.0, 0.85, r));
}

void main() {
  float aspect = uViewport.x / max(uViewport.y, 1.0);
  vec2 flowCoord = vec2((vUv.x - 0.5) * aspect, vUv.y - 0.5);

  // Continuous slow curl-noise UV advection
  vec2 curl = curlNoise(flowCoord * 1.35 + vec2(uTime * 0.028, -uTime * 0.022));
  vec2 driftUv = vUv + curl * 0.018;

  // Fluid displacement cross-dissolve wave
  float transWave = sin(clamp(uMix, 0.0, 1.0) * 3.14159265);
  vec2 dissolveFlow = curlNoise(flowCoord * 2.15 + vec2(-uTime * 0.07, uTime * 0.055));
  vec2 uvA = coverUv(driftUv + dissolveFlow * transWave * 0.048, uImgSizeA, uViewport, 0.0);
  vec2 uvB = coverUv(driftUv - dissolveFlow * transWave * 0.048, uImgSizeB, uViewport, 2.3);

  vec3 colA = uHasTexA > 0.5 ? texture(uTexA, uvA).rgb : fallbackField(vUv, uRimTint);
  vec3 colB = uHasTexB > 0.5 ? texture(uTexB, uvB).rgb : colA;

  // Organic FBM liquid dissolve mask
  float maskNoise = fbm(flowCoord * 2.4 + vec2(uTime * 0.05, -uTime * 0.04)) * 0.5 + 0.5;
  float edge = mix(-0.28, 1.28, uMix);
  float dissolveMask = smoothstep(edge - 0.34, edge + 0.34, maskNoise + (uMix - 0.5) * 0.35);
  float blendFactor = clamp(mix(uMix, 1.0 - dissolveMask, transWave * 0.85), 0.0, 1.0);
  if (uMix <= 0.001) blendFactor = 0.0;
  if (uMix >= 0.999) blendFactor = 1.0;

  vec3 col = mix(colA, colB, blendFactor);

  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSaturation);
  col *= uExposure;

  fragColor = vec4(max(col, 0.0), 1.0);
}
`;

/**
 * Pass 2..4: Dual Kawase optical bokeh downsample (13-tap smooth optical kernel)
 */
const KAWASE_DOWN_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform float uSpread;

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
 * Pass 5..6: Dual Kawase tent-filter upsample for creamy bokeh veil
 */
const KAWASE_UP_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform float uSpread;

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
 * Final Pass: Veiled artwork + radial depth falloff + ACES filmic tone-mapping
 * + 35mm organic grain + physically inspired synchronized WebGL liquid glass slabs.
 */
const COMPOSITE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uBgTex;      // Deep dreamy optical Kawase bokeh veil
uniform sampler2D uMidTex;     // Richer mid-bokeh source for molten lens clarity
uniform sampler2D uWaveTex;    // 256x256 pre-baked Perlin + Worley wave normal & caustics
uniform vec2 uResolution;      // Framebuffer pixels
uniform vec2 uCssSize;         // CSS viewport pixels
uniform float uDpr;
uniform float uTime;
uniform float uIntroCanvas;    // 0 -> 1 soft canvas entrance bloom
uniform float uScrimBias;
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

// Exact rounded rectangle SDF in CSS pixel space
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

// Smooth ACES-inspired filmic tone mapping
vec3 filmicToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

// Subtle animated 35mm organic film grain
float filmGrain(vec2 fragCoord, float t) {
  float frame = floor(t * 24.0);
  vec2 p = fragCoord + vec2(frame * 17.3, frame * 31.7);
  float n1 = fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  float n2 = fract(sin(dot(p + 1.37, vec2(39.346, 11.135))) * 24634.6345);
  return (n1 + n2) - 1.0;
}

vec3 sampleRefractedArt(vec2 uv, float clarityMix) {
  vec2 cUv = clamp(uv, 0.002, 0.998);
  vec3 deepCol = texture(uBgTex, cUv).rgb;
  vec3 midCol = texture(uMidTex, cUv).rgb;
  return mix(deepCol, midCol, clarityMix);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 cssPos = vec2(gl_FragCoord.x / uDpr, uCssSize.y - gl_FragCoord.y / uDpr);

  // Subtle radial depth falloff: creamy luminous heart, dreamy veiled periphery
  vec2 radial = (uv - 0.5) * vec2(uCssSize.x / max(uCssSize.y, 1.0), 1.0);
  float radDist = length(radial);
  float depthMix = smoothstep(0.08, 0.85, radDist);

  vec3 midSample = texture(uMidTex, uv).rgb;
  vec3 deepSample = texture(uBgTex, uv).rgb;
  vec3 bg = mix(midSample, deepSample, mix(0.58, 0.94, depthMix));

  // Gentle gallery framing falloff + top/bottom atmospheric balance (never muddy grey)
  float vignette = 1.0 - smoothstep(0.32, 1.22, radDist) * 0.28;
  float verticalBalance = mix(0.92, 1.0, smoothstep(0.0, 0.34, uv.y) * smoothstep(1.0, 0.72, uv.y));
  bg *= vignette * verticalBalance;

  // Soft adaptive luminance guard on full background so bright pastels stay poetic for white display type
  float bgLuma = dot(bg, vec3(0.2126, 0.7152, 0.0722));
  float bgCalm = mix(0.05, 0.24, smoothstep(0.34, 0.76, bgLuma)) + uScrimBias * 0.28;
  bg = mix(bg, bg * 0.50 + vec3(0.024, 0.027, 0.044), clamp(bgCalm, 0.0, 0.46));

  // Entrance bloom
  vec3 color = bg * mix(0.32, 1.0, uIntroCanvas);

  // Pre-sample O(1) tiled liquid wave normal & caustic crest once per fragment
  vec3 waveSampleLarge = texture(uWaveTex, cssPos * 0.00175).rgb;
  vec3 waveSampleFine = texture(uWaveTex, cssPos * 0.0031).rgb;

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

    // Quick AABB cull including shadow halo margin
    if (abs(p.x) > halfSize.x + 54.0 || abs(p.y) > halfSize.y + 54.0) continue;

    float d = sdRoundedBox(p, halfSize, radius);

    // 1. Soft optical ambient shadow outside the slab
    if (d > -1.0) {
      float shadowSpread = styleType < 0.5 ? 46.0 : (styleType > 2.5 ? 10.0 : 20.0);
      float shadowY = sdRoundedBox(p - vec2(0.0, styleType < 0.5 ? 14.0 : 5.0), halfSize, radius);
      float shadowAlpha = exp(-max(shadowY, 0.0) / max(shadowSpread * 0.34, 1.0));
      float shadowStrength = styleType < 0.5 ? 0.34 : (styleType > 2.5 ? 0.06 : 0.22);
      color *= 1.0 - shadowAlpha * shadowStrength * opacity * smoothstep(-1.0, 2.5, d);
    }

    if (d > 1.5) continue;

    // 2. Interior & curved edge optical glass physics
    float insideMask = smoothstep(0.95, -0.85, d) * opacity;
    vec2 edgeNormal = sdRoundedBoxNormal(p, halfSize, radius);

    bool isMonolith = styleType < 0.5;
    bool isIndigo = styleType > 1.5 && styleType < 2.5;
    bool isRecessed = styleType > 2.5;

    float bevelWidth = isMonolith ? 32.0 : (isRecessed ? 11.0 : 14.0);
    float edgeBand = smoothstep(-bevelWidth, 0.0, d);
    float meniscusPower = isMonolith ? 1.8 : 1.6;
    float meniscusSign = isRecessed ? -0.6 : 1.0;
    vec2 meniscusNormal = edgeNormal * pow(edgeBand, meniscusPower) * meniscusSign * (isMonolith ? 1.15 : 0.85);

    // 3. Slow viscous Perlin + Worley internal ripples (O(1) lookup from wave normal FBO)
    vec3 wSample = isMonolith ? waveSampleLarge : waveSampleFine;
    vec2 wNormal = (wSample.xy * 2.0 - 1.0) * 1.45;
    float waveAmp = isMonolith ? 0.44 : (isRecessed ? 0.16 : 0.25);
    vec2 viscousNormal = wNormal * waveAmp * (1.0 - edgeBand * 0.28);

    // 4. Cursor-reactive damped liquid wake & shifting specular attraction
    vec2 toPtr = cssPos - uPointer;
    float ptrDist = length(toPtr);
    vec2 ptrDir = ptrDist > 0.5 ? toPtr / ptrDist : vec2(0.0);
    float ptrRadius = isMonolith ? 165.0 : 96.0;
    float ptrFalloff = exp(-(ptrDist * ptrDist) / (ptrRadius * ptrRadius)) * uPointerActive;
    float ptrWave = sin(ptrDist * 0.055 - uTime * 3.8) * exp(-ptrDist * 0.012);
    float ptrSpeed = clamp(length(uPointerVel) * 0.065, 0.0, 1.35);
    vec2 pointerNormal =
      ptrDir * (ptrFalloff * 0.36 + ptrWave * ptrSpeed * 0.2 * uPointerActive) +
      uPointerVel * 0.014 * ptrFalloff;

    // 5. Entrance / atmosphere-shift expanding optical ripple
    vec2 rippleNormal = vec2(0.0);
    if (uRippleStrength > 0.005 && uRippleAge < 2.8) {
      vec2 toRip = cssPos - uRippleOrigin;
      float rDist = length(toRip);
      vec2 rDir = rDist > 0.5 ? toRip / rDist : vec2(0.0);
      float waveFront = uRippleAge * 360.0;
      float ring = exp(-pow((rDist - waveFront) / 84.0, 2.0));
      float osc = sin((rDist - waveFront) * 0.055);
      float decay = exp(-uRippleAge * 1.6);
      rippleNormal = rDir * osc * ring * decay * uRippleStrength * (isMonolith ? 0.68 : 0.38);
    }

    // Total surface refraction vector
    vec2 totalNormal = meniscusNormal + viscousNormal + pointerNormal + rippleNormal;
    float curvature = length(totalNormal);

    // Optical refraction displacement in UV coordinates (note CSS +y -> UV -y)
    float refractPx = isMonolith ? 38.0 : (isRecessed ? 15.0 : 22.0);
    vec2 baseShift = vec2(totalNormal.x / uCssSize.x, -totalNormal.y / uCssSize.y) * refractPx;

    // Delicate RGB prismatic chromatic dispersion strictly along curved rims & high-curvature crests
    float dispZone = smoothstep(0.22, 1.0, curvature) + pow(edgeBand, 2.3) * 0.9;
    float dispAmt = (isMonolith ? 0.19 : (isRecessed ? 0.085 : 0.16)) * dispZone;

    float clarityMix = isMonolith ? 0.68 : (isRecessed ? 0.45 : 0.74);
    vec3 refracted;
    refracted.r = sampleRefractedArt(uv + baseShift * (1.0 + dispAmt), clarityMix).r;
    refracted.g = sampleRefractedArt(uv + baseShift, clarityMix).g;
    refracted.b = sampleRefractedArt(uv + baseShift * (1.0 - dispAmt), clarityMix).b;

    // Gently elevate crystal clarity & vibrancy inside molten cast glass
    float refLuma = dot(refracted, vec3(0.2126, 0.7152, 0.0722));
    refracted = mix(vec3(refLuma), refracted, 1.2);

    // Subtle internal caustic ribbons catching bright artwork highlights
    float causticCrest = pow(wSample.z, 2.0);
    vec3 causticGlow = refracted * causticCrest * (isMonolith ? 0.28 : 0.18);
    refracted += causticGlow * mix(vec3(1.0), uRimTint, 0.55);

    // Adaptive luminosity legibility scrim (never opaque fills or grey fog)
    float scrim;
    if (isMonolith) {
      float localAdaptive = mix(0.16, 0.39, smoothstep(0.22, 0.72, refLuma));
      scrim = clamp(localAdaptive + uScrimBias * 0.34, 0.16, 0.46);
      scrim *= mix(1.0, 0.74, pow(edgeBand, 2.0));
      refracted = mix(refracted, vec3(0.030, 0.033, 0.054), scrim);
    } else if (isIndigo) {
      // Optical Beer-Lambert indigo cast glass that inherits moving artwork light
      vec3 indigoCore = vec3(0.345, 0.396, 0.949); // #5865F2
      vec3 indigoAbsorb = mix(vec3(0.16, 0.19, 0.54), indigoCore, 0.48 + hoverEnergy * 0.2);
      refracted = refracted * vec3(0.76, 0.80, 1.16) * 0.66 + indigoAbsorb * (0.44 + hoverEnergy * 0.12);
    } else if (isRecessed) {
      // Concave recessed glass channel inside monolith
      float localAdaptive = mix(0.24, 0.42, smoothstep(0.24, 0.72, refLuma));
      refracted = mix(refracted, vec3(0.024, 0.027, 0.046), clamp(localAdaptive + uScrimBias * 0.24 - hoverEnergy * 0.06, 0.20, 0.46));
    } else {
      // Sculpted top-bar / chip / orb glass droplet
      float localAdaptive = mix(0.16, 0.34, smoothstep(0.24, 0.74, refLuma));
      refracted = mix(refracted, vec3(0.034, 0.038, 0.062), clamp(localAdaptive + uScrimBias * 0.26 - hoverEnergy * 0.07, 0.12, 0.40));
    }

    // Soft internal top-left skylight sheen + cursor-reactive internal caustic highlight
    vec2 normLocal = p / max(halfSize, vec2(1.0));
    float topSheen = smoothstep(0.35, -1.0, normLocal.y) * smoothstep(0.8, -0.9, normLocal.x);
    refracted += vec3(1.0, 0.99, 1.0) * topSheen * (isMonolith ? 0.055 : 0.075);
    refracted += mix(vec3(1.0), uRimTint, 0.45) * ptrFalloff * (isMonolith ? 0.055 : 0.085);

    // 6. Razor-thin 1px Fresnel specular bevel border with directional + pointer sheen
    float outerRim = smoothstep(-2.1, -0.55, d) * (1.0 - smoothstep(-0.35, 0.75, d));
    float innerBevelGlow = smoothstep(-7.5, -0.8, d) * (1.0 - smoothstep(-0.5, 0.6, d));

    vec2 keyLightDir = normalize(vec2(-0.58, -0.81));
    vec2 fillLightDir = normalize(vec2(0.62, 0.78));
    float keySpec = pow(max(dot(edgeNormal, keyLightDir), 0.0), 1.7);
    float fillSpec = pow(max(dot(edgeNormal, fillLightDir), 0.0), 2.4) * 0.42;

    float ptrRim = exp(-ptrDist / (isMonolith ? 150.0 : 88.0)) * uPointerActive * (0.65 + hoverEnergy * 0.45);

    // Faint prismatic spectral rim shift along curved corners (cyan / rose / amber)
    float cornerFactor = smoothstep(0.15, 0.85, abs(edgeNormal.x * edgeNormal.y) * 2.0);
    vec3 prismTint = vec3(
      1.0 + 0.16 * edgeNormal.x * cornerFactor,
      1.0 + 0.05 * edgeNormal.y * cornerFactor,
      1.0 - 0.16 * edgeNormal.x * cornerFactor
    );

    vec3 rimBaseColor = isIndigo
      ? mix(vec3(0.76, 0.81, 1.0), uRimTint, 0.25)
      : mix(vec3(1.0), uRimTint, 0.36);

    float rimIntensity = isRecessed
      ? (0.24 + keySpec * 0.26 + hoverEnergy * 0.42 + ptrRim * 0.32)
      : (0.28 + keySpec * 0.56 + fillSpec * 0.32 + ptrRim * 0.58 + hoverEnergy * 0.28);

    vec3 rimLight = rimBaseColor * prismTint * rimIntensity;
    refracted += rimLight * outerRim * (isMonolith ? 0.82 : 0.76);
    refracted += rimBaseColor * innerBevelGlow * (0.065 + keySpec * 0.08 + ptrRim * 0.08);

    color = mix(color, refracted, insideMask);
  }

  // Smooth filmic ACES tone-mapping
  color = filmicToneMap(color * 1.16);

  // Subtle 35mm organic film grain
  float finalLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float grainWeight = 1.0 - smoothstep(0.75, 1.0, finalLuma) * 0.45;
  color += filmGrain(gl_FragCoord.xy, uTime) * 0.018 * grainWeight;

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

function cubicEaseInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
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
    originX: typeof window !== 'undefined' ? window.innerWidth * 0.5 : 640,
    originY: typeof window !== 'undefined' ? window.innerHeight * 0.56 : 420,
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
    let compProg: WebGLProgram;

    try {
      waveProg = createProgram(gl, FULLSCREEN_VERT, WAVE_NORMAL_FRAG);
      veilProg = createProgram(gl, FULLSCREEN_VERT, VEIL_FRAG);
      downProg = createProgram(gl, FULLSCREEN_VERT, KAWASE_DOWN_FRAG);
      upProg = createProgram(gl, FULLSCREEN_VERT, KAWASE_UP_FRAG);
      compProg = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG);
    } catch (err) {
      console.error('LiquidGlassStage shader initialization failed:', err);
      onWebGLStatusRef.current?.(false);
      return;
    }

    onWebGLStatusRef.current?.(true);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    // 1x1 dummy texture so no texture unit is ever unbound during initial image decode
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
      new Uint8Array([24, 20, 36, 255])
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
      time: gl.getUniformLocation(veilProg, 'uTime'),
      mix: gl.getUniformLocation(veilProg, 'uMix'),
      hasTexA: gl.getUniformLocation(veilProg, 'uHasTexA'),
      hasTexB: gl.getUniformLocation(veilProg, 'uHasTexB'),
      exposure: gl.getUniformLocation(veilProg, 'uExposure'),
      saturation: gl.getUniformLocation(veilProg, 'uSaturation'),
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

    const uComp = {
      bgTex: gl.getUniformLocation(compProg, 'uBgTex'),
      midTex: gl.getUniformLocation(compProg, 'uMidTex'),
      waveTex: gl.getUniformLocation(compProg, 'uWaveTex'),
      resolution: gl.getUniformLocation(compProg, 'uResolution'),
      cssSize: gl.getUniformLocation(compProg, 'uCssSize'),
      dpr: gl.getUniformLocation(compProg, 'uDpr'),
      time: gl.getUniformLocation(compProg, 'uTime'),
      introCanvas: gl.getUniformLocation(compProg, 'uIntroCanvas'),
      scrimBias: gl.getUniformLocation(compProg, 'uScrimBias'),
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

    // Load all 5 curated artwork textures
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

    // Dedicated tileable 256x256 wave normal map FBO
    const waveFbo = createFbo(gl, 256, 256, true);

    // Multi-pass Dual Kawase bokeh pyramid FBOs
    let rawFbo: FboTarget | null = null;
    let down1Fbo: FboTarget | null = null;
    let down2Fbo: FboTarget | null = null;
    let down3Fbo: FboTarget | null = null;
    let up2Fbo: FboTarget | null = null;
    let up1Fbo: FboTarget | null = null;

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

      const baseW = Math.min(fbW * 0.5, 840);
      const baseH = Math.min(fbH * 0.5, 520);
      rawFbo = createFbo(gl, baseW, baseH);
      down1Fbo = createFbo(gl, baseW * 0.5, baseH * 0.5);
      down2Fbo = createFbo(gl, baseW * 0.25, baseH * 0.25);
      down3Fbo = createFbo(gl, baseW * 0.125, baseH * 0.125);
      up2Fbo = createFbo(gl, baseW * 0.25, baseH * 0.25);
      up1Fbo = createFbo(gl, baseW * 0.5, baseH * 0.5);
    };

    rebuildFbos();

    const reducedMotionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = reducedMotionMql.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
    };
    reducedMotionMql.addEventListener('change', onMotionChange);

    const pointer = {
      targetX: cssW * 0.5,
      targetY: cssH * 0.5,
      x: cssW * 0.5,
      y: cssH * 0.5,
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

    let currentIdx = targetIndexRef.current;
    let nextIdx = currentIdx;
    let transitioning = false;
    let transStartSec = 0;
    const TRANSITION_DURATION = 2.45;

    let simTime = 0;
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
          originX: clientX ?? cssW * 0.5,
          originY: clientY ?? cssH * 0.56,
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

      if (document.hidden || !rawFbo || !down1Fbo || !down2Fbo || !down3Fbo || !up2Fbo || !up1Fbo) {
        lastFrameMs = nowMs;
        return;
      }

      const dt = Math.min((nowMs - lastFrameMs) * 0.001, 0.05);
      lastFrameMs = nowMs;
      const elapsedSec = nowMs * 0.001 - mountSec;
      const motionScale = prefersReducedMotion ? 0.14 : 1.0;
      simTime += dt * motionScale;

      if (rippleStateRef.current.pendingInitial && elapsedSec > 0.34) {
        const monolith = slabsMap.get('monolith');
        const mRect = monolith?.element.getBoundingClientRect();
        rippleStateRef.current = {
          originX: mRect ? mRect.left + mRect.width * 0.5 : cssW * 0.5,
          originY: mRect ? mRect.top + mRect.height * 0.5 : cssH * 0.58,
          startTime: elapsedSec,
          strength: prefersReducedMotion ? 0.22 : 0.78,
          pendingInitial: false,
        };
      }

      if (targetIndexRef.current !== nextIdx) {
        if (!transitioning) {
          nextIdx = targetIndexRef.current;
          transitioning = true;
          transStartSec = elapsedSec;
        } else {
          const rawProg = Math.min(1, (elapsedSec - transStartSec) / TRANSITION_DURATION);
          if (rawProg > 0.45) {
            currentIdx = nextIdx;
          }
          nextIdx = targetIndexRef.current;
          transStartSec = elapsedSec;
        }
      }

      let mixAmount = 0;
      if (transitioning) {
        const rawProg = Math.min(1, (elapsedSec - transStartSec) / TRANSITION_DURATION);
        mixAmount = cubicEaseInOut(rawProg);
        if (rawProg >= 1) {
          currentIdx = nextIdx;
          transitioning = false;
          mixAmount = 0;
        }
      }

      const artA = CURATED_ARTWORKS[currentIdx];
      const artB = CURATED_ARTWORKS[nextIdx];
      const texA = artTextures[currentIdx];
      const texB = artTextures[nextIdx];

      const exposure = artA.exposure + (artB.exposure - artA.exposure) * mixAmount;
      const saturation = artA.saturation + (artB.saturation - artA.saturation) * mixAmount;
      const scrimBias = artA.scrimBias + (artB.scrimBias - artA.scrimBias) * mixAmount;
      const rimR = artA.rimTint[0] + (artB.rimTint[0] - artA.rimTint[0]) * mixAmount;
      const rimG = artA.rimTint[1] + (artB.rimTint[1] - artA.rimTint[1]) * mixAmount;
      const rimB = artA.rimTint[2] + (artB.rimTint[2] - artA.rimTint[2]) * mixAmount;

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
      gl.uniform1f(uWaveTime, simTime);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // -------- PASS 1: Artwork Composition + Fluid Drift + Cross-Dissolve --------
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
      gl.uniform1f(uVeil.time, simTime);
      gl.uniform1f(uVeil.mix, mixAmount);
      gl.uniform1f(uVeil.hasTexA, texA?.ready ? 1.0 : 0.0);
      gl.uniform1f(uVeil.hasTexB, texB?.ready ? 1.0 : 0.0);
      gl.uniform1f(uVeil.exposure, exposure);
      gl.uniform1f(uVeil.saturation, saturation);
      gl.uniform3f(uVeil.rimTint, rimR, rimG, rimB);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // -------- PASSES 2–4: Dual Kawase Downsample Pyramid --------
      gl.useProgram(downProg);
      gl.uniform1i(uDown.tex, 0);

      const runDown = (src: FboTarget, dst: FboTarget, spread: number) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, dst.width, dst.height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform2f(uDown.texelSize, 1.0 / src.width, 1.0 / src.height);
        gl.uniform1f(uDown.spread, spread);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };

      runDown(rawFbo, down1Fbo, 1.35);
      runDown(down1Fbo, down2Fbo, 1.85);
      runDown(down2Fbo, down3Fbo, 2.35);

      // -------- PASSES 5–6: Dual Kawase Upsample Tent Filter --------
      gl.useProgram(upProg);
      gl.uniform1i(uUp.tex, 0);

      const runUp = (src: FboTarget, dst: FboTarget, spread: number) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, dst.width, dst.height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform2f(uUp.texelSize, 1.0 / src.width, 1.0 / src.height);
        gl.uniform1f(uUp.spread, spread);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };

      runUp(down3Fbo, up2Fbo, 1.65);
      runUp(up2Fbo, up1Fbo, 1.85);

      // -------- PASS 7: Final Composite + Synchronized Optical Liquid Glass --------
      const sortedSlabs = Array.from(slabsMap.values())
        .sort((a, b) => a.order - b.order)
        .slice(0, MAX_SLABS);

      const hoverEase = 1 - Math.exp(-dt * 9.5);
      const monolithIntroAlpha = prefersReducedMotion
        ? 1.0
        : easeOutExpo(Math.max(0, Math.min(1, (elapsedSec - 0.24) / 0.85)));
      const chromeIntroAlpha = prefersReducedMotion
        ? 1.0
        : easeOutExpo(Math.max(0, Math.min(1, (elapsedSec - 0.42) / 0.72)));

      let activeSlabCount = 0;
      for (let i = 0; i < sortedSlabs.length; i += 1) {
        const reg = sortedSlabs[i];
        const rect = reg.element.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) continue;

        const targetHover = reg.hoverRef ? reg.hoverRef.current : 0.0;
        const prevHover = smoothHoverMap.get(reg.id) ?? targetHover;
        const nextHover = prevHover + (targetHover - prevHover) * hoverEase;
        smoothHoverMap.set(reg.id, nextHover);

        const defaultAlpha =
          reg.order <= 20 && reg.style !== 'capsule' ? monolithIntroAlpha : chromeIntroAlpha;
        const slabAlpha = reg.opacityRef ? reg.opacityRef.current * defaultAlpha : defaultAlpha;

        const base = activeSlabCount * 4;
        slabRectBuf[base] = rect.left + rect.width * 0.5;
        slabRectBuf[base + 1] = rect.top + rect.height * 0.5;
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
      gl.bindTexture(gl.TEXTURE_2D, up1Fbo.tex);
      gl.uniform1i(uComp.bgTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, down1Fbo.tex);
      gl.uniform1i(uComp.midTex, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, waveFbo.tex);
      gl.uniform1i(uComp.waveTex, 2);

      gl.uniform2f(uComp.resolution, canvas.width, canvas.height);
      gl.uniform2f(uComp.cssSize, cssW, cssH);
      gl.uniform1f(uComp.dpr, dpr);
      gl.uniform1f(uComp.time, elapsedSec);
      gl.uniform1f(uComp.introCanvas, introProgress);
      gl.uniform1f(uComp.scrimBias, scrimBias);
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

      artTextures.forEach((item) => {
        if (item) gl.deleteTexture(item.tex);
      });

      if (dummyTex) gl.deleteTexture(dummyTex);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(waveProg);
      gl.deleteProgram(veilProg);
      gl.deleteProgram(downProg);
      gl.deleteProgram(upProg);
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
        background: activeArt?.fallbackGradient ?? '#12101a',
      }}
    />
  );
};

export default LiquidGlassStage;
