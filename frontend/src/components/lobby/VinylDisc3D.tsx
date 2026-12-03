import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import SculpturalVinylHero from './SculpturalVinylHero';

interface VinylDisc3DProps {
  className?: string;
  interactive?: boolean;
  bokeh?: boolean;
}

/**
 * Generates a crisp high-resolution brushed-pearl center label texture
 * with subtle concentric press rings, paper grain, and the Sangeetkar waveform mark.
 */
function createVinylLabelTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2;

    // Soft satin alabaster / muted-pearl radial base
    const baseGrad = ctx.createRadialGradient(cx * 0.78, cy * 0.74, r * 0.06, cx, cy, r);
    baseGrad.addColorStop(0, '#EDF2F7');
    baseGrad.addColorStop(0.45, '#D7E0E9');
    baseGrad.addColorStop(0.82, '#BAC6D2');
    baseGrad.addColorStop(1, '#9BA9B8');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    // Ultra-fine brushed radial sheen bands
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      ctx.strokeStyle =
        i % 2 === 0 ? 'rgba(255, 255, 255, 0.045)' : 'rgba(12, 16, 22, 0.025)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.stroke();
    }
    ctx.restore();

    // Subtle concentric LP label press rings
    const rings = [
      { radius: r * 0.94, color: 'rgba(255, 255, 255, 0.45)', width: 3 },
      { radius: r * 0.84, color: 'rgba(12, 16, 22, 0.14)', width: 2.2 },
      { radius: r * 0.825, color: 'rgba(255, 255, 255, 0.3)', width: 1.5 },
      { radius: r * 0.42, color: 'rgba(12, 16, 22, 0.12)', width: 2 },
      { radius: r * 0.405, color: 'rgba(255, 255, 255, 0.35)', width: 1.4 },
    ];
    for (const ring of rings) {
      ctx.beginPath();
      ctx.arc(cx, cy, ring.radius, 0, Math.PI * 2);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.width;
      ctx.stroke();
    }

    // Minimalist 4-bar Sangeetkar waveform mark etched on upper arc
    const barW = 14;
    const gap = 14;
    const bars = [
      { h: 42, alpha: 0.48 },
      { h: 80, alpha: 0.78 },
      { h: 60, alpha: 0.66 },
      { h: 30, alpha: 0.44 },
    ];
    const totalW = bars.length * barW + (bars.length - 1) * gap;
    const startX = cx - totalW / 2;
    const markCenterY = cy - r * 0.59;

    bars.forEach((b, idx) => {
      const bx = startX + idx * (barW + gap);
      const by = markCenterY - b.h / 2;
      ctx.fillStyle = `rgba(12, 17, 24, ${b.alpha})`;
      ctx.beginPath();
      ctx.roundRect(bx, by, barW, b.h, barW / 2);
      ctx.fill();
    });

    // Subtle micro-typography along lower label arc
    ctx.save();
    ctx.fillStyle = 'rgba(12, 17, 24, 0.46)';
    ctx.font = '600 22px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SIDE A  ·  33⅓ RPM', cx, cy + r * 0.61);
    ctx.restore();

    // Fine organic matte paper grain
    const imgData = ctx.getImageData(0, 0, size, size);
    const data = imgData.data;
    let seed = 1337;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const n = ((seed / 2147483647) - 0.5) * 9;
      data[i] = Math.min(255, Math.max(0, data[i] + n));
      data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + n));
      data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + n));
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

const VINYL_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldRadial;
  varying vec3 vWorldTangent;

  void main() {
    vLocalPos = position;
    vLocalNormal = normalize(normal);

    float r = length(position.xz);
    vec3 localRadial = r > 0.0001 ? normalize(vec3(position.x, 0.0, position.z)) : vec3(1.0, 0.0, 0.0);
    vec3 localTangent = normalize(vec3(-localRadial.z, 0.0, localRadial.x));

    mat3 worldRot = mat3(modelMatrix);
    vWorldNormal = normalize(worldRot * normal);
    vWorldRadial = normalize(worldRot * localRadial);
    vWorldTangent = normalize(worldRot * localTangent);

    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const VINYL_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uKeyLightPos;
  uniform vec3 uCursorLightPos;
  uniform float uSpinAngle;
  uniform float uBokehFade;

  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldRadial;
  varying vec3 vWorldTangent;

  // Deterministic subtle 1D hash for organic groove micro-variation
  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }

  void main() {
    // Disc lies in XZ plane of local space (LatheGeometry revolves around local Y axis)
    float r = length(vLocalPos.xz);
    float angle = atan(vLocalPos.z, vLocalPos.x);

    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 R_w = normalize(vWorldRadial);
    vec3 T_w = normalize(vWorldTangent);

    // Determine zones on the 180g LP surface using local-space normal
    float isTopFace = smoothstep(0.35, 0.82, abs(vLocalNormal.y));
    float grooveZone = smoothstep(0.365, 0.382, r) * (1.0 - smoothstep(0.950, 0.966, r));
    float deadwaxZone = smoothstep(0.320, 0.334, r) * (1.0 - smoothstep(0.360, 0.376, r));
    float outerRim = smoothstep(0.952, 0.992, r);
    float innerStep = smoothstep(0.316, 0.328, r) * (1.0 - smoothstep(0.336, 0.348, r));

    // Realistic LP track-band gaps (glossy dark mirror rings between tracks)
    float gap1 = exp(-pow((r - 0.515) / 0.009, 2.0));
    float gap2 = exp(-pow((r - 0.665) / 0.0085, 2.0));
    float gap3 = exp(-pow((r - 0.818) / 0.009, 2.0));
    float trackGap = clamp(gap1 + gap2 + gap3, 0.0, 1.0);
    float activeGroove = grooveZone * (1.0 - trackGap * 0.86);

    // Multi-frequency procedural micro-grooves catching cool-silver grazing light
    float g1 = sin(r * 310.0 + sin(angle * 2.0) * 0.14);
    float g2 = sin(r * 640.0 + 1.4);
    float gBand = hash11(floor(r * 130.0));
    float grooveSlope = (g1 * 0.62 + g2 * 0.28 + (gBand - 0.5) * 0.48) * activeGroove * isTopFace;

    // Perturb surface normal along radial axis to model physical V-cut vinyl grooves
    vec3 N_grooved = normalize(N + R_w * grooveSlope * 0.28);

    // Rich deep smoked-obsidian 180g vinyl base (strictly neutral charcoal-obsidian, zero purple)
    vec3 baseColor = mix(vec3(0.006, 0.008, 0.011), vec3(0.014, 0.018, 0.024), gBand * activeGroove);
    // Jet-dark mirror gloss on deadwax & LP track gaps
    baseColor = mix(baseColor, vec3(0.003, 0.004, 0.006), clamp(deadwaxZone + trackGap * 0.8, 0.0, 1.0));
    // Subtle dark-graphite bevel outer lip
    baseColor = mix(baseColor, vec3(0.024, 0.030, 0.039), outerRim * 0.68);

    // Restrained studio dome ambient so shadow zones stay deep obsidian
    float hemi = clamp(N_grooved.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 ambient = baseColor * mix(vec3(0.55, 0.62, 0.70), vec3(1.15, 1.24, 1.34), hemi);

    // Light 1: Cool-silver studio softbox key light (top-left)
    vec3 L1 = normalize(uKeyLightPos - vWorldPos);
    vec3 H1 = normalize(L1 + V);
    float diff1 = max(dot(N_grooved, L1), 0.0);

    // True Ward / Kajiya-Kay Anisotropic specular across circular vinyl grooves!
    // Tight tangent lobe produces the iconic crisp dual-fan "bow-tie" vinyl reflection
    float HdotT1 = dot(H1, T_w);
    float HdotN1 = max(dot(N_grooved, H1), 0.001);
    float anisoTight1 = exp(-pow(HdotT1 * 9.5, 2.0)) * pow(HdotN1, 5.2);
    float anisoBroad1 = exp(-pow(HdotT1 * 3.8, 2.0)) * pow(HdotN1, 2.6);
    float isoSpec1 = pow(HdotN1, 68.0);

    // Light 2: Dynamic cursor-reactive studio catchlight sweeping across the grooves
    vec3 L2 = normalize(uCursorLightPos - vWorldPos);
    vec3 H2 = normalize(L2 + V);
    float diff2 = max(dot(N_grooved, L2), 0.0);
    float HdotT2 = dot(H2, T_w);
    float HdotN2 = max(dot(N_grooved, H2), 0.001);
    float anisoTight2 = exp(-pow(HdotT2 * 8.4, 2.0)) * pow(HdotN2, 5.8);
    float anisoBroad2 = exp(-pow(HdotT2 * 3.4, 2.0)) * pow(HdotN2, 2.8);
    float isoSpec2 = pow(HdotN2, 58.0);

    // Light 3: Soft opposing back-rim bounce (lower-right) for sculptural 3D balance
    vec3 L3 = normalize(vec3(2.4, -1.6, 2.0) - vWorldPos);
    vec3 H3 = normalize(L3 + V);
    float anisoRim = exp(-pow(dot(H3, T_w) * 6.5, 2.0)) * pow(max(dot(N_grooved, H3), 0.0), 4.5);

    vec3 keyTint = vec3(0.86, 0.92, 0.99);
    vec3 cursorTint = vec3(0.92, 0.96, 1.0);
    vec3 rimTint = vec3(0.66, 0.76, 0.88);

    float grooveShimmer = 0.62 + 0.56 * (0.5 + 0.5 * g1) + 0.24 * gBand;
    vec3 anisoColor =
      keyTint * (anisoTight1 * 0.28 + anisoBroad1 * 0.055) * activeGroove * grooveShimmer +
      cursorTint * (anisoTight2 * 0.22 + anisoBroad2 * 0.045) * activeGroove * grooveShimmer +
      rimTint * anisoRim * 0.11 * activeGroove;

    // Glossy isotropic specular on deadwax, track gaps, and outer rounded bevel
    float glossMask = clamp(deadwaxZone + trackGap * 0.78 + outerRim * 0.95 + (1.0 - isTopFace), 0.0, 1.0);
    vec3 glossColor =
      keyTint * isoSpec1 * (0.08 + 0.28 * glossMask) +
      cursorTint * isoSpec2 * (0.06 + 0.22 * glossMask);

    // Crisp grazing Fresnel silver rim light tracing the 3D beveled edge
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
    float edgeHighlight = outerRim * (0.28 + 0.72 * max(dot(N, L1), 0.0));
    vec3 fresnelColor = vec3(0.76, 0.85, 0.94) * (fresnel * (0.10 + 0.34 * outerRim + 0.28 * (1.0 - isTopFace)) + edgeHighlight * 0.16 + innerStep * 0.12);

    // Whisper-fine silver-catching concentric micro-rings inside the specular fan
    float fineRing = smoothstep(0.95, 1.0, sin(r * 165.0)) * activeGroove * isTopFace;
    vec3 fineRingHighlight = vec3(0.82, 0.90, 0.98) * fineRing * (0.018 + anisoBroad1 * 0.12 + anisoBroad2 * 0.10);

    vec3 color =
      ambient +
      baseColor * (diff1 * 0.65 + diff2 * 0.38) +
      anisoColor +
      glossColor +
      fresnelColor +
      fineRingHighlight;

    // Subtle lower-edge optical depth-of-field atmospheric veil (only when bokeh mode is enabled)
    float lowerVeil = uBokehFade * smoothstep(-0.36, -0.98, vWorldPos.y);
    color = mix(color, vec3(0.018, 0.024, 0.032), lowerVeil * 0.52);
    float alpha = 1.0 - lowerVeil * 0.36;

    // Filmic tone-mapping & sRGB encode
    color = color / (color + vec3(0.92));
    color = pow(max(color, 0.0), vec3(1.0 / 2.2));

    gl_FragColor = vec4(color, alpha);
  }
`;

/**
 * Interactive 3D Three.js + GLSL Anisotropic Vinyl Turntable Disc.
 * - Real 3D beveled 180g vinyl profile with machined aluminum spindle collar & satin-pearl label
 * - Custom GLSL anisotropic micro-groove shader reacting smoothly to cursor position & 3D tilt
 * - Pointer drag directly on the disc imparts smooth inertial spin momentum
 * - Automatic fallback to SculpturalVinylHero SVG if WebGL is unavailable
 */
const VinylDisc3D: React.FC<VinylDisc3DProps> = ({
  className = '',
  interactive = true,
  bokeh = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Camera positioned facing the front of the tilted 3D vinyl record
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
    camera.position.set(0, 0, 3.85);

    // Root tilt rig (tracks cursor smoothly in 3D pitch & yaw)
    const tiltRig = new THREE.Group();
    // Subtle resting studio angle so the 3D thickness and bevel gleam immediately on load
    tiltRig.rotation.x = 0.16;
    tiltRig.rotation.y = -0.12;
    scene.add(tiltRig);

    // Spinning platter group (oriented so local +Y faces +Z toward the camera)
    const platterGroup = new THREE.Group();
    platterGroup.rotation.x = Math.PI / 2;
    tiltRig.add(platterGroup);

    // 1. Real 3D 180g Beveled Vinyl Disc Profile (bottom-to-top winding -> outward +Y top normals!)
    const profilePoints: THREE.Vector2[] = [
      new THREE.Vector2(0.056, -0.025), // inner spindle hole bottom
      new THREE.Vector2(0.325, -0.025), // back label edge
      new THREE.Vector2(0.96, -0.025),  // back outer edge
      new THREE.Vector2(0.992, -0.018), // bottom bevel
      new THREE.Vector2(1.0, 0.0),      // rounded rim apex
      new THREE.Vector2(0.992, 0.020),  // top outer bevel
      new THREE.Vector2(0.974, 0.029),  // raised outer lead-in guard lip
      new THREE.Vector2(0.952, 0.022),  // groove zone outer boundary
      new THREE.Vector2(0.37, 0.022),   // groove zone inner boundary
      new THREE.Vector2(0.325, 0.018),  // recessed deadwax step
      new THREE.Vector2(0.32, 0.013),   // label dish rim
      new THREE.Vector2(0.056, 0.013),  // inner spindle hole top
    ];
    const vinylGeo = new THREE.LatheGeometry(profilePoints, 128);
    vinylGeo.computeVertexNormals();

    const vinylMat = new THREE.ShaderMaterial({
      vertexShader: VINYL_VERTEX_SHADER,
      fragmentShader: VINYL_FRAGMENT_SHADER,
      transparent: true,
      side: THREE.FrontSide,
      uniforms: {
        uKeyLightPos: { value: new THREE.Vector3(-2.6, 2.8, 3.6) },
        uCursorLightPos: { value: new THREE.Vector3(1.4, 1.6, 3.6) },
        uSpinAngle: { value: 0 },
        uBokehFade: { value: bokeh ? 1.0 : 0.0 },
      },
    });

    const vinylMesh = new THREE.Mesh(vinylGeo, vinylMat);
    platterGroup.add(vinylMesh);

    // 2. Brushed-Pearl Center Label Disc (with custom canvas texture)
    const labelTex = createVinylLabelTexture();
    const labelGeo = new THREE.CircleGeometry(0.322, 96);
    labelGeo.rotateX(-Math.PI / 2);
    const labelMat = new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.42,
      metalness: 0.08,
    });
    const labelMesh = new THREE.Mesh(labelGeo, labelMat);
    labelMesh.position.y = 0.0165;
    platterGroup.add(labelMesh);

    // 3. Machined Silver Spindle Collar Ring + Recessed Dark Spindle Center
    const collarGeo = new THREE.TorusGeometry(0.056, 0.0085, 20, 64);
    collarGeo.rotateX(Math.PI / 2);
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0xd9e3ee,
      roughness: 0.24,
      metalness: 0.85,
    });
    const collarMesh = new THREE.Mesh(collarGeo, collarMat);
    collarMesh.position.y = 0.018;
    platterGroup.add(collarMesh);

    const holeGeo = new THREE.CylinderGeometry(0.054, 0.054, 0.048, 48);
    const holeMat = new THREE.MeshStandardMaterial({
      color: 0x090c11,
      roughness: 0.75,
      metalness: 0.1,
    });
    const holeMesh = new THREE.Mesh(holeGeo, holeMat);
    holeMesh.position.y = -0.004;
    platterGroup.add(holeMesh);

    const pinGeo = new THREE.CylinderGeometry(0.016, 0.018, 0.052, 32);
    const pinMat = new THREE.MeshStandardMaterial({
      color: 0xc8d5e2,
      roughness: 0.2,
      metalness: 0.9,
    });
    const pinMesh = new THREE.Mesh(pinGeo, pinMat);
    pinMesh.position.y = 0.009;
    platterGroup.add(pinMesh);

    // Studio lights for the PBR label & machined spindle collar
    const ambientLight = new THREE.AmbientLight(0xd6e2ee, 1.05);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xf2f7fc, 1.55);
    keyLight.position.set(-2.6, 2.8, 3.8);
    scene.add(keyLight);

    const cursorLight = new THREE.PointLight(0xe4effa, 1.35, 14);
    cursorLight.position.set(1.4, 1.6, 3.6);
    scene.add(cursorLight);

    const rimLight = new THREE.DirectionalLight(0x9fb5cb, 0.55);
    rimLight.position.set(2.4, -1.8, 1.8);
    scene.add(rimLight);

    // Responsive sizing via ResizeObserver
    const updateSize = () => {
      const w = container.clientWidth || 400;
      const h = container.clientHeight || 400;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    updateSize();
    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(container);

    // Interactive cursor tilt + direct disc spin momentum state
    const targetTilt = { x: 0.16, y: -0.12 };
    const currentTilt = { x: 0.16, y: -0.12 };
    const targetCursorLight = { x: 1.4, y: 1.6 };
    const currentCursorLight = { x: 1.4, y: 1.6 };

    const BASE_SPIN_SPEED = prefersReduced ? 0 : 0.24; // calm editorial ~2.3 RPM (serene, never dizzying)
    let spinVelocity = BASE_SPIN_SPEED;
    let spinAngle = 0.45;
    let isDragging = false;
    let lastDragAngle = 0;

    const handleGlobalPointerMove = (e: PointerEvent) => {
      if (!interactive) return;
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;

      // Smooth 3D tilt following cursor across viewport (±19° yaw/pitch)
      targetTilt.y = nx * 0.34;
      targetTilt.x = ny * 0.28 + 0.1;

      // Sweep dynamic studio reflection light with cursor
      targetCursorLight.x = nx * 3.6;
      targetCursorLight.y = -ny * 3.2 + 0.8;
    };

    const handleWindowMouseLeave = () => {
      targetTilt.x = 0.16;
      targetTilt.y = -0.12;
      targetCursorLight.x = 1.4;
      targetCursorLight.y = 1.6;
    };

    const getPointerAngleOnDisc = (clientX: number, clientY: number) => {
      const rect = container.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      return Math.atan2(clientY - cy, clientX - cx);
    };

    const handleDiscPointerDown = (e: PointerEvent) => {
      if (!interactive) return;
      // Only capture clicks inside the circular disc silhouette
      const rect = container.getBoundingClientRect();
      const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width * 0.5);
      const dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height * 0.5);
      if (dx * dx + dy * dy > 0.78) return;

      isDragging = true;
      lastDragAngle = getPointerAngleOnDisc(e.clientX, e.clientY);
      container.setPointerCapture?.(e.pointerId);
    };

    const handleDiscPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const a = getPointerAngleOnDisc(e.clientX, e.clientY);
      let delta = a - lastDragAngle;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      lastDragAngle = a;

      spinAngle -= delta;
      spinVelocity = Math.max(-7.5, Math.min(7.5, -delta * 48));
    };

    const handleDiscPointerUp = () => {
      isDragging = false;
    };

    if (interactive) {
      window.addEventListener('pointermove', handleGlobalPointerMove, { passive: true });
      document.addEventListener('mouseleave', handleWindowMouseLeave);
      container.addEventListener('pointerdown', handleDiscPointerDown);
      container.addEventListener('pointermove', handleDiscPointerMove);
      container.addEventListener('pointerup', handleDiscPointerUp);
      container.addEventListener('pointercancel', handleDiscPointerUp);
    }

    let rafId = 0;
    let lastTime = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Frame-rate-independent exponential spring damping
      const tiltEase = 1 - Math.exp(-5.4 * dt);
      currentTilt.x += (targetTilt.x - currentTilt.x) * tiltEase;
      currentTilt.y += (targetTilt.y - currentTilt.y) * tiltEase;

      const lightEase = 1 - Math.exp(-6.2 * dt);
      currentCursorLight.x += (targetCursorLight.x - currentCursorLight.x) * lightEase;
      currentCursorLight.y += (targetCursorLight.y - currentCursorLight.y) * lightEase;

      // Subtle floating levitation breath
      const floatY = prefersReduced ? 0 : Math.sin(now * 0.00085) * 0.032;
      const breathRoll = prefersReduced ? 0 : Math.cos(now * 0.00062) * 0.018;

      tiltRig.position.y = floatY;
      tiltRig.rotation.x = currentTilt.x;
      tiltRig.rotation.y = currentTilt.y;
      tiltRig.rotation.z = breathRoll;

      // Smooth inertial spin decay back to calm base RPM
      if (!isDragging) {
        const velEase = 1 - Math.exp(-2.8 * dt);
        spinVelocity += (BASE_SPIN_SPEED - spinVelocity) * velEase;
        spinAngle += spinVelocity * dt;
      }
      platterGroup.rotation.y = -spinAngle;

      // Update dynamic studio light uniforms
      vinylMat.uniforms.uSpinAngle.value = spinAngle;
      vinylMat.uniforms.uCursorLightPos.value.set(
        currentCursorLight.x,
        currentCursorLight.y,
        3.55
      );
      cursorLight.position.set(currentCursorLight.x, currentCursorLight.y, 3.55);

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      if (interactive) {
        window.removeEventListener('pointermove', handleGlobalPointerMove);
        document.removeEventListener('mouseleave', handleWindowMouseLeave);
        container.removeEventListener('pointerdown', handleDiscPointerDown);
        container.removeEventListener('pointermove', handleDiscPointerMove);
        container.removeEventListener('pointerup', handleDiscPointerUp);
        container.removeEventListener('pointercancel', handleDiscPointerUp);
      }
      vinylGeo.dispose();
      vinylMat.dispose();
      labelGeo.dispose();
      labelMat.dispose();
      labelTex.dispose();
      collarGeo.dispose();
      collarMat.dispose();
      holeGeo.dispose();
      holeMat.dispose();
      pinGeo.dispose();
      pinMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [interactive, bokeh]);

  if (webglFailed) {
    return <SculpturalVinylHero className={className} bokeh={bokeh} />;
  }

  return (
    <div
      className={`relative select-none ${interactive ? 'pointer-events-auto cursor-grab active:cursor-grabbing' : 'pointer-events-none'} ${className}`}
      aria-hidden="true"
    >
      {/* Restrained misty studio backlight directly behind the 3D vinyl */}
      <div
        className="pointer-events-none absolute -inset-[16%] rounded-full opacity-95"
        style={{
          background:
            'radial-gradient(circle at 50% 46%, rgba(192, 210, 228, 0.22) 0%, rgba(126, 148, 170, 0.08) 46%, transparent 72%)',
          filter: 'blur(36px)',
        }}
      />

      {/* Soft obsidian studio contact shadow beneath the floating 3D platter */}
      {bokeh && (
        <div
          className="pointer-events-none absolute inset-x-[14%] bottom-[-4%] h-[28%] rounded-full opacity-65"
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, rgba(3, 6, 10, 0.78) 0%, transparent 72%)',
            filter: 'blur(26px)',
          }}
        />
      )}

      {/* Real-time 3D WebGL canvas */}
      <div
        ref={containerRef}
        className="relative w-full h-full touch-none"
      />
    </div>
  );
};

export default VinylDisc3D;
