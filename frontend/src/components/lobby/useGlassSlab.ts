import { useCallback, useEffect, useRef } from 'react';
import type { GlassSlabStyle, LiquidGlassController } from './LiquidGlassStage';

interface UseGlassSlabOptions {
  id: string;
  controllerRef: React.MutableRefObject<LiquidGlassController | null>;
  style: GlassSlabStyle;
  radius: number;
  order: number;
  active?: boolean;
  /** Optional externally driven energy (e.g. focused input or valid code) */
  elevated?: boolean;
}

/**
 * Binds an HTML element's live bounding box and interactive energy to the
 * WebGL2 optical liquid glass shader layer.
 */
export function useGlassSlab<T extends HTMLElement>({
  id,
  controllerRef,
  style,
  radius,
  order,
  active = true,
  elevated = false,
}: UseGlassSlabOptions) {
  const elRef = useRef<T | null>(null);
  const hoverRef = useRef<number>(elevated ? 1 : 0);
  const pointerHoverRef = useRef<boolean>(false);

  useEffect(() => {
    hoverRef.current = pointerHoverRef.current || elevated ? 1 : 0;
  }, [elevated]);

  useEffect(() => {
    if (!active) return;

    let unregister: (() => void) | null = null;
    let retryRaf = 0;

    const attach = () => {
      const el = elRef.current;
      const ctrl = controllerRef.current;
      if (el && ctrl) {
        unregister = ctrl.registerSlab({
          id,
          element: el,
          style,
          radius,
          order,
          hoverRef,
        });
      } else if (el) {
        retryRaf = window.requestAnimationFrame(attach);
      }
    };

    attach();

    return () => {
      if (retryRaf) window.cancelAnimationFrame(retryRaf);
      unregister?.();
    };
  }, [active, controllerRef, id, order, radius, style]);

  const onPointerEnter = useCallback(() => {
    pointerHoverRef.current = true;
    hoverRef.current = 1;
  }, []);

  const onPointerLeave = useCallback(() => {
    pointerHoverRef.current = false;
    hoverRef.current = elevated ? 1 : 0;
  }, [elevated]);

  return {
    ref: elRef,
    bindHover: {
      onPointerEnter,
      onPointerLeave,
    },
  };
}
