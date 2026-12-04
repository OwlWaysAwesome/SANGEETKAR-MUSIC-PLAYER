import React, { useEffect, useRef, useState } from 'react';
import {
  geoContains,
  geoDistance,
  geoGraticule10,
  geoInterpolate,
  geoOrthographic,
  geoPath,
  type GeoPermissibleObjects,
} from 'd3-geo';
import { feature } from 'topojson-client';
import worldAtlas from 'world-atlas/countries-110m.json';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import type { GlobleGuess } from '../../types/room';

interface GlobleGlobeCanvasProps {
  guesses: GlobleGuess[];
  focusTarget: { lat: number; lng: number; nonce: number; pulse?: boolean } | null;
  solvedCode?: string | null;
}

interface CountryFeature {
  code: string;
  name: string;
  geometry: GeoPermissibleObjects;
}

// Parse local vector geography once per bundle load (zero network calls, zero API keys)
const PARSED_WORLD = (() => {
  const atlas = worldAtlas as any;
  const fc = feature(atlas, atlas.objects.countries) as any;
  const features: CountryFeature[] = [];
  const polygonCodes = new Set<string>();

  for (const f of fc.features || []) {
    let code = '';
    if (f.id !== undefined && f.id !== null) {
      code = String(f.id).padStart(3, '0');
    } else if (f.properties?.name === 'Kosovo') {
      code = 'XKX';
    }
    if (code) polygonCodes.add(code);
    features.push({
      code,
      name: String(f.properties?.name || ''),
      geometry: f,
    });
  }

  return {
    features,
    polygonCodes,
    graticule: geoGraticule10(),
  };
})();

const MIN_ZOOM = 0.85;
const MAX_ZOOM = 3.2;

const GlobleGlobeCanvas: React.FC<GlobleGlobeCanvasProps> = ({
  guesses,
  focusTarget,
  solvedCode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [hoverTip, setHoverTip] = useState<{
    x: number;
    y: number;
    guess: GlobleGuess;
  } | null>(null);

  // Mutable animation state for locked 60fps Canvas rendering without React re-renders
  const stateRef = useRef({
    rotLng: -15,
    rotLat: -22,
    velLng: 0,
    velLat: 0,
    zoom: 1,
    targetZoom: 1,
    width: 420,
    height: 420,
    dragging: false,
    lastX: 0,
    lastY: 0,
    lastMoveAt: 0,
    // Smooth spherical auto-rotation animation
    animatingTo: false,
    animStartAt: 0,
    animDuration: 680,
    animInterp: null as null | ((t: number) => [number, number]),
    // Solve emerald focus pulse
    pulseStartAt: 0,
    pulseCoord: null as null | [number, number],
    // Pinch zoom tracking
    pointers: new Map<number, { x: number; y: number }>(),
    pinchStartDist: 0,
    pinchStartZoom: 1,
    needsDraw: true,
    rafId: null as number | null,
  });

  const guessesMapRef = useRef<Map<string, GlobleGuess>>(new Map());
  const guessesListRef = useRef<GlobleGuess[]>(guesses);
  const kickLoopRef = useRef<() => void>(() => {});
  const lastHoverCheckRef = useRef<number>(0);

  useEffect(() => {
    const map = new Map<string, GlobleGuess>();
    for (const g of guesses) {
      map.set(g.countryCode, g);
    }
    guessesMapRef.current = map;
    guessesListRef.current = guesses;
    stateRef.current.needsDraw = true;
    kickLoopRef.current();
  }, [guesses]);

  // Trigger smooth spherical rotation toward newly guessed or duplicate country
  useEffect(() => {
    if (!focusTarget) return;
    const st = stateRef.current;
    const startCenter: [number, number] = [-st.rotLng, -st.rotLat];
    const endCenter: [number, number] = [focusTarget.lng, focusTarget.lat];

    st.velLng = 0;
    st.velLat = 0;
    st.animInterp = geoInterpolate(startCenter, endCenter);
    st.animStartAt = performance.now();
    st.animDuration = 700;
    st.animatingTo = true;

    if (focusTarget.pulse) {
      st.pulseStartAt = performance.now();
      st.pulseCoord = [focusTarget.lng, focusTarget.lat];
      st.targetZoom = Math.max(st.targetZoom, 1.48);
    } else if (st.targetZoom < 1.05) {
      st.targetZoom = 1.08;
    }

    st.needsDraw = true;
    kickLoopRef.current();
  }, [focusTarget]);

  // Also trigger emerald pulse if solvedCode changes without explicit focusTarget
  useEffect(() => {
    if (!solvedCode) {
      stateRef.current.pulseCoord = null;
      stateRef.current.needsDraw = true;
      kickLoopRef.current();
    }
  }, [solvedCode]);

  // Resize observer + locked 60fps demand-driven render loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const size = Math.max(220, Math.floor(Math.min(rect.width, rect.height)));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
      stateRef.current.width = size;
      stateRef.current.height = size;
      stateRef.current.needsDraw = true;
      kickLoopRef.current();
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    const drawFrame = (now: number) => {
      const st = stateRef.current;
      let keepAlive = false;

      // 1. Spherical auto-rotation ease (cubic-bezier feel via quintic ease-out)
      if (st.animatingTo && st.animInterp) {
        const rawT = Math.min(1, (now - st.animStartAt) / st.animDuration);
        const eased = 1 - Math.pow(1 - rawT, 3);
        const [lng, lat] = st.animInterp(eased);
        st.rotLng = -lng;
        st.rotLat = Math.max(-78, Math.min(78, -lat));
        if (rawT >= 1) {
          st.animatingTo = false;
          st.animInterp = null;
        } else {
          keepAlive = true;
        }
        st.needsDraw = true;
      } else if (!st.dragging) {
        // 2. Inertia momentum decay
        if (Math.abs(st.velLng) > 0.015 || Math.abs(st.velLat) > 0.015) {
          st.rotLng += st.velLng;
          st.rotLat = Math.max(-78, Math.min(78, st.rotLat + st.velLat));
          st.velLng *= 0.92;
          st.velLat *= 0.92;
          st.needsDraw = true;
          keepAlive = true;
        } else {
          st.velLng = 0;
          st.velLat = 0;
        }
      }

      // 3. Smooth zoom interpolation
      if (Math.abs(st.targetZoom - st.zoom) > 0.002) {
        st.zoom += (st.targetZoom - st.zoom) * 0.14;
        st.needsDraw = true;
        keepAlive = true;
      } else {
        st.zoom = st.targetZoom;
      }

      // 4. Emerald pulse animation on solve (lasts ~2.4s)
      let pulseProgress = -1;
      if (st.pulseCoord && st.pulseStartAt > 0) {
        const elapsed = now - st.pulseStartAt;
        if (elapsed < 2400) {
          pulseProgress = (elapsed % 1200) / 1200;
          st.needsDraw = true;
          keepAlive = true;
        }
      }

      if (st.needsDraw) {
        st.needsDraw = false;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = st.width;
        const h = st.height;
        const radius = (Math.min(w, h) * 0.445) * st.zoom;
        const visibleRadius = Math.min(radius, Math.min(w, h) * 0.475);
        const cx = w / 2;
        const cy = h / 2;

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, w, h);

        const projection = geoOrthographic()
          .scale(radius)
          .translate([cx, cy])
          .rotate([st.rotLng, st.rotLat, 0])
          .clipAngle(90);

        const path = geoPath(projection, ctx);

        // Soft mineral outer atmosphere shadow
        const halo = ctx.createRadialGradient(
          cx,
          cy,
          visibleRadius * 0.88,
          cx,
          cy,
          visibleRadius * 1.05
        );
        halo.addColorStop(0, 'rgba(143, 163, 184, 0.11)');
        halo.addColorStop(0.65, 'rgba(143, 163, 184, 0.03)');
        halo.addColorStop(1, 'rgba(11, 14, 18, 0)');
        ctx.beginPath();
        ctx.arc(cx, cy, visibleRadius * 1.05, 0, Math.PI * 2);
        ctx.fillStyle = halo;
        ctx.fill();

        // Clip inside circular lens for crisp unclipped edges at any zoom level
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, visibleRadius, 0, Math.PI * 2);
        ctx.clip();

        // Deep Obsidian Ocean Sphere (top-left subtle mineral light)
        const oceanGrad = ctx.createRadialGradient(
          cx - radius * 0.34,
          cy - radius * 0.34,
          radius * 0.08,
          cx,
          cy,
          radius * 1.04
        );
        oceanGrad.addColorStop(0, '#18202A');
        oceanGrad.addColorStop(0.55, '#0E1319');
        oceanGrad.addColorStop(1, '#080B0E');
        ctx.fillStyle = oceanGrad;
        ctx.fillRect(0, 0, w, h);

        // Whisper-thin graticule lines
        ctx.beginPath();
        path(PARSED_WORLD.graticule);
        ctx.strokeStyle = 'rgba(245, 247, 250, 0.045)';
        ctx.lineWidth = 0.65;
        ctx.stroke();

        // Draw all land polygons
        const guessMap = guessesMapRef.current;
        for (const feat of PARSED_WORLD.features) {
          const guessed = feat.code ? guessMap.get(feat.code) : undefined;
          ctx.beginPath();
          path(feat.geometry);
          if (guessed) {
            ctx.fillStyle = guessed.colorHex;
            ctx.fill();
            ctx.strokeStyle =
              guessed.tier === 'correct'
                ? 'rgba(255, 255, 255, 0.72)'
                : 'rgba(11, 14, 18, 0.68)';
            ctx.lineWidth = guessed.tier === 'correct' ? 1.25 : 0.75;
            ctx.stroke();
          } else {
            ctx.fillStyle = '#1C242E';
            ctx.fill();
            ctx.strokeStyle = 'rgba(154, 168, 184, 0.22)';
            ctx.lineWidth = 0.55;
            ctx.stroke();
          }
        }

        // Draw precision glowing markers for guessed microstates not in 110m polygons
        const centerGeo: [number, number] = [-st.rotLng, -st.rotLat];
        for (const g of guessesListRef.current) {
          if (PARSED_WORLD.polygonCodes.has(g.countryCode)) continue;
          const dist = geoDistance(centerGeo, [g.lng, g.lat]);
          if (dist > Math.PI / 2 - 0.02) continue; // on far hemisphere
          const projected = projection([g.lng, g.lat]);
          if (!projected) continue;

          ctx.beginPath();
          ctx.arc(projected[0], projected[1], Math.max(4.5, 5.2 * Math.sqrt(st.zoom)), 0, Math.PI * 2);
          ctx.fillStyle = g.colorHex;
          ctx.fill();
          ctx.strokeStyle = 'rgba(245, 247, 250, 0.8)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        // Emerald focus zoom pulse ring on solved country
        if (st.pulseCoord && pulseProgress >= 0) {
          const dist = geoDistance(centerGeo, st.pulseCoord);
          if (dist < Math.PI / 2 - 0.02) {
            const pt = projection(st.pulseCoord);
            if (pt) {
              const rRing = 8 + pulseProgress * 28;
              ctx.beginPath();
              ctx.arc(pt[0], pt[1], rRing, 0, Math.PI * 2);
              ctx.strokeStyle = `rgba(52, 211, 153, ${(1 - pulseProgress) * 0.75})`;
              ctx.lineWidth = 2;
              ctx.stroke();
            }
          }
        }

        // Subtle inner edge vignette for 3D spherical depth
        const innerShade = ctx.createRadialGradient(
          cx - visibleRadius * 0.16,
          cy - visibleRadius * 0.16,
          visibleRadius * 0.62,
          cx,
          cy,
          visibleRadius
        );
        innerShade.addColorStop(0, 'rgba(0, 0, 0, 0)');
        innerShade.addColorStop(0.84, 'rgba(6, 9, 13, 0.24)');
        innerShade.addColorStop(1, 'rgba(6, 9, 13, 0.56)');
        ctx.fillStyle = innerShade;
        ctx.fillRect(0, 0, w, h);

        ctx.restore();

        // Crisp top-lit satin glass rim around the sphere lens
        ctx.beginPath();
        ctx.arc(cx, cy, visibleRadius, 0, Math.PI * 2);
        const rimGrad = ctx.createLinearGradient(
          cx - visibleRadius,
          cy - visibleRadius,
          cx + visibleRadius,
          cy + visibleRadius
        );
        rimGrad.addColorStop(0, 'rgba(245, 247, 250, 0.24)');
        rimGrad.addColorStop(0.45, 'rgba(245, 247, 250, 0.08)');
        rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0.03)');
        ctx.strokeStyle = rimGrad;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.restore();
      }

      if (keepAlive) {
        st.rafId = requestAnimationFrame(drawFrame);
      } else {
        st.rafId = null;
      }
    };

    const kickLoop = () => {
      if (stateRef.current.rafId === null) {
        stateRef.current.rafId = requestAnimationFrame(drawFrame);
      }
    };

    const stSnapshot = stateRef.current;
    kickLoopRef.current = kickLoop;
    kickLoop();

    return () => {
      kickLoopRef.current = () => {};
      ro.disconnect();
      if (stSnapshot.rafId !== null) {
        cancelAnimationFrame(stSnapshot.rafId);
        stSnapshot.rafId = null;
      }
    };
  }, []);

  const wakeDraw = () => {
    stateRef.current.needsDraw = true;
    kickLoopRef.current();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const st = stateRef.current;
    st.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    st.animatingTo = false;
    st.animInterp = null;

    if (st.pointers.size === 2) {
      const pts = Array.from(st.pointers.values());
      st.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      st.pinchStartZoom = st.targetZoom;
      st.dragging = false;
    } else if (st.pointers.size === 1) {
      st.dragging = true;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.lastMoveAt = performance.now();
      st.velLng = 0;
      st.velLat = 0;
      setHoverTip(null);
    }
    wakeDraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current;
    if (st.pointers.has(e.pointerId)) {
      st.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Two-finger pinch zoom
    if (st.pointers.size === 2 && st.pinchStartDist > 0) {
      const pts = Array.from(st.pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const scaleFactor = dist / st.pinchStartDist;
      st.targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, st.pinchStartZoom * scaleFactor));
      wakeDraw();
      return;
    }

    // Single-pointer drag rotate
    if (st.dragging) {
      const dx = e.clientX - st.lastX;
      const dy = e.clientY - st.lastY;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.lastMoveAt = performance.now();

      const sensitivity = 0.34 / Math.sqrt(st.zoom);
      st.rotLng += dx * sensitivity;
      st.rotLat = Math.max(-78, Math.min(78, st.rotLat - dy * sensitivity));
      st.velLng = dx * sensitivity * 0.82;
      st.velLat = -dy * sensitivity * 0.82;
      wakeDraw();
      return;
    }

    // Desktop hover inspection over guessed countries (throttled to ~18Hz to keep pointer movement silky)
    if (e.pointerType === 'mouse' && guessesListRef.current.length > 0) {
      const now = performance.now();
      if (now - lastHoverCheckRef.current < 55) return;
      lastHoverCheckRef.current = now;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const radius = Math.min(st.width, st.height) * 0.455 * st.zoom;
      const cx = st.width / 2;
      const cy = st.height / 2;
      if (Math.hypot(x - cx, y - cy) > radius) {
        setHoverTip(null);
        return;
      }

      const projection = geoOrthographic()
        .scale(radius)
        .translate([cx, cy])
        .rotate([st.rotLng, st.rotLat, 0])
        .clipAngle(90);

      const inverted = projection.invert?.([x, y]);
      if (!inverted) {
        setHoverTip(null);
        return;
      }

      // Check guessed microstates first (proximity)
      const centerGeo: [number, number] = [-st.rotLng, -st.rotLat];
      for (const g of guessesListRef.current) {
        if (!PARSED_WORLD.polygonCodes.has(g.countryCode)) {
          if (geoDistance(centerGeo, [g.lng, g.lat]) < Math.PI / 2) {
            const pt = projection([g.lng, g.lat]);
            if (pt && Math.hypot(pt[0] - x, pt[1] - y) <= 10) {
              setHoverTip({ x, y, guess: g });
              return;
            }
          }
        }
      }

      // Check guessed polygons
      for (const feat of PARSED_WORLD.features) {
        if (!feat.code) continue;
        const g = guessesMapRef.current.get(feat.code);
        if (!g) continue;
        if (geoContains(feat.geometry, inverted)) {
          setHoverTip({ x, y, guess: g });
          return;
        }
      }
      setHoverTip(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current;
    st.pointers.delete(e.pointerId);
    if (st.pointers.size < 2) {
      st.pinchStartDist = 0;
    }
    if (st.pointers.size === 0) {
      st.dragging = false;
      // Clear velocity if user paused pointer before releasing
      if (performance.now() - st.lastMoveAt > 70) {
        st.velLng = 0;
        st.velLat = 0;
      }
      wakeDraw();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const st = stateRef.current;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    st.targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, st.targetZoom * factor));
    wakeDraw();
  };

  const adjustZoom = (deltaFactor: number) => {
    const st = stateRef.current;
    st.targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, st.targetZoom * deltaFactor));
    wakeDraw();
  };

  const resetView = () => {
    const st = stateRef.current;
    st.targetZoom = 1;
    st.velLng = 0;
    st.velLat = 0;
    st.animInterp = geoInterpolate([-st.rotLng, -st.rotLat], [15, 22]);
    st.animStartAt = performance.now();
    st.animDuration = 600;
    st.animatingTo = true;
    wakeDraw();
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full flex items-center justify-center select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => setHoverTip(null)}
        onWheel={handleWheel}
        className="touch-none cursor-grab active:cursor-grabbing block"
        aria-label="Interactive dark-mode world globe"
      />

      {/* Hover tooltip over guessed countries */}
      {hoverTip && (
        <div
          className="pointer-events-none absolute z-30 px-2.5 py-1.5 rounded-xl glass-popover flex items-center gap-2 text-[11px] font-medium text-[#F5F7FA] whitespace-nowrap"
          style={{
            left: `calc(50% - ${stateRef.current.width / 2}px + ${hoverTip.x}px)`,
            top: `calc(50% - ${stateRef.current.height / 2}px + ${Math.max(12, hoverTip.y - 38)}px)`,
            transform: 'translateX(-50%)',
          }}
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: hoverTip.guess.colorHex }}
          />
          <span>{hoverTip.guess.countryName}</span>
          <span className="font-mono-num text-[#F5F7FA]/65">
            {hoverTip.guess.tier === 'correct'
              ? 'Found'
              : hoverTip.guess.isAdjacent
              ? 'Adjacent'
              : `${hoverTip.guess.distanceKm.toLocaleString()} km`}
          </span>
        </div>
      )}

      {/* Quiet Zoom & Reset Controls */}
      <div className="absolute right-1 sm:right-2 bottom-1 sm:bottom-2 z-20 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => adjustZoom(1.25)}
          className="glass-pill w-7 h-7 rounded-full flex items-center justify-center text-[#F5F7FA]/70 hover:text-[#F5F7FA] cursor-pointer"
          title="Zoom in"
          aria-label="Zoom in"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => adjustZoom(0.8)}
          className="glass-pill w-7 h-7 rounded-full flex items-center justify-center text-[#F5F7FA]/70 hover:text-[#F5F7FA] cursor-pointer"
          title="Zoom out"
          aria-label="Zoom out"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={resetView}
          className="glass-pill w-7 h-7 rounded-full flex items-center justify-center text-[#F5F7FA]/70 hover:text-[#F5F7FA] cursor-pointer"
          title="Reset globe view"
          aria-label="Reset globe view"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};

export default React.memo(GlobleGlobeCanvas);
