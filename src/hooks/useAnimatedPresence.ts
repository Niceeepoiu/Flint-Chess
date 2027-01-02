import { useEffect, useState } from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Delays unmounting a boolean-controlled modal/overlay so its exit animation
 * completes smoothly before the DOM node is removed.
 */
export function useAnimatedPresence(
  open: boolean,
  exitDurationMs = 140
): { rendered: boolean; isExiting: boolean } {
  const [rendered, setRendered] = useState(open);
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setIsExiting(false);
      return;
    }

    if (!rendered) {
      setIsExiting(false);
      return;
    }

    if (prefersReducedMotion() || exitDurationMs <= 0) {
      setIsExiting(false);
      setRendered(false);
      return;
    }

    setIsExiting(true);
    const timer = window.setTimeout(() => {
      setRendered(false);
      setIsExiting(false);
    }, exitDurationMs);

    return () => window.clearTimeout(timer);
  }, [open, rendered, exitDurationMs]);

  return { rendered, isExiting };
}

/**
 * Retains the last non-null value while a nullable-controlled modal/overlay
 * plays its exit animation so content never flashes empty during fade-out.
 */
export function useAnimatedValue<T>(
  value: T | null,
  exitDurationMs = 140
): { value: T | null; isExiting: boolean } {
  const [retained, setRetained] = useState<T | null>(value);
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    if (value !== null) {
      setRetained(value);
      setIsExiting(false);
      return;
    }

    if (retained === null) {
      setIsExiting(false);
      return;
    }

    if (prefersReducedMotion() || exitDurationMs <= 0) {
      setIsExiting(false);
      setRetained(null);
      return;
    }

    setIsExiting(true);
    const timer = window.setTimeout(() => {
      setRetained(null);
      setIsExiting(false);
    }, exitDurationMs);

    return () => window.clearTimeout(timer);
  }, [value, retained, exitDurationMs]);

  return { value: value !== null ? value : retained, isExiting };
}
