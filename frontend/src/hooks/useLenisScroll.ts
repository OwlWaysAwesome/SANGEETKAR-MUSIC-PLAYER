import { useEffect, type RefObject } from 'react';
import Lenis from 'lenis';

/**
 * Attaches Lenis buttery momentum scrolling to any scrollable element container
 * (such as the Room Sidebar or Landing Page) while respecting `prefers-reduced-motion`.
 */
export function useLenisScroll(
  wrapperRef: RefObject<HTMLElement | null>,
  enabled = true
) {
  useEffect(() => {
    if (!enabled) return;
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const lenis = new Lenis({
      wrapper,
      content: (wrapper.firstElementChild as HTMLElement) || wrapper,
      lerp: 0.12,
      smoothWheel: true,
      wheelMultiplier: 0.92,
      touchMultiplier: 1.15,
    });

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => lenis.resize())
        : null;
    resizeObserver?.observe(wrapper);
    if (wrapper.firstElementChild) {
      resizeObserver?.observe(wrapper.firstElementChild);
    }

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      lenis.destroy();
    };
  }, [wrapperRef, enabled]);
}
