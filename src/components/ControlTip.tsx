import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ControlTipProps {
  label: string;
  shortcut?: string;
  side?: 'top' | 'bottom' | 'right';
  align?: 'center' | 'left' | 'right';
  disabled?: boolean;
  className?: string;
  children: React.ReactElement;
}

const EDGE_PAD_PX = 8;
const RIGHT_GAP_PX = 8;
const SHOW_DELAY_MS = 150;

/**
 * Pure arrowless flat tooltip (Linear / Vercel style).
 * - For `top` / `bottom`: driven purely by CSS group-hover (opacity + translateY, 150ms delay, 100ms duration, pointer-events-none).
 * - For `right`: portaled to `document.body` so it is never clipped by ancestor `overflow: hidden` / scroll containers (e.g. collapsed sidebar).
 */
export const ControlTip: React.FC<ControlTipProps> = ({
  label,
  shortcut,
  side = 'top',
  align = 'center',
  disabled = false,
  className = '',
  children,
}) => {
  const wrapperRef = useRef<HTMLSpanElement | null>(null);
  const tipRef = useRef<HTMLSpanElement | null>(null);
  const adjustedRef = useRef(false);
  const delayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [portalState, setPortalState] = useState<{
    open: boolean;
    x: number;
    y: number;
  }>({ open: false, x: 0, y: 0 });

  const clearTimer = useCallback(() => {
    if (delayTimerRef.current !== null) {
      clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  useEffect(() => {
    if (disabled) {
      clearTimer();
      setPortalState((prev) => (prev.open ? { ...prev, open: false } : prev));
    }
  }, [disabled, clearTimer]);

  const positionAndOpenRight = useCallback(() => {
    const el = wrapperRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const sidebar = el.closest('[data-testid="app-sidebar"]') as HTMLElement | null;
    const anchorRight = sidebar ? Math.max(rect.right, sidebar.getBoundingClientRect().right) : rect.right;
    const x = Math.round(anchorRight + RIGHT_GAP_PX);
    const y = Math.round(rect.top + rect.height / 2);
    setPortalState({ open: true, x, y });
  }, []);

  const handleEnter = useCallback(() => {
    if (disabled) return;

    if (side === 'right') {
      clearTimer();
      delayTimerRef.current = setTimeout(() => {
        positionAndOpenRight();
      }, SHOW_DELAY_MS);
      return;
    }

    const tip = tipRef.current;
    if (!tip || typeof window === 'undefined') return;

    // Reset prior inline offset only if previously shifted
    if (adjustedRef.current) {
      tip.style.marginLeft = '';
      adjustedRef.current = false;
    }

    const r = tip.getBoundingClientRect();
    const vw = window.innerWidth;
    let dx = 0;

    if (r.right > vw - EDGE_PAD_PX) {
      dx = vw - EDGE_PAD_PX - r.right;
    } else if (r.left < EDGE_PAD_PX) {
      dx = EDGE_PAD_PX - r.left;
    }

    if (dx !== 0) {
      tip.style.marginLeft = `${Math.round(dx)}px`;
      adjustedRef.current = true;
    }
  }, [disabled, side, clearTimer, positionAndOpenRight]);

  const handleLeave = useCallback(() => {
    if (side !== 'right') return;
    clearTimer();
    setPortalState((prev) => (prev.open ? { ...prev, open: false } : prev));
  }, [side, clearTimer]);

  const handleFocus = useCallback(
    (e: React.FocusEvent<HTMLSpanElement>) => {
      if (disabled) return;
      if (side === 'right') {
        const target = e.target as HTMLElement | null;
        if (target && target.matches(':focus-visible')) {
          clearTimer();
          positionAndOpenRight();
        }
        return;
      }
      handleEnter();
    },
    [disabled, side, clearTimer, positionAndOpenRight, handleEnter]
  );

  const handleBlur = useCallback(() => {
    if (side !== 'right') return;
    clearTimer();
    setPortalState((prev) => (prev.open ? { ...prev, open: false } : prev));
  }, [side, clearTimer]);

  if (side === 'right') {
    const tipPortal =
      typeof document !== 'undefined' && !disabled
        ? createPortal(
            <span
              role="tooltip"
              data-testid="control-tip"
              data-side="right"
              className={`control-tip-portal ${portalState.open ? 'is-open' : ''}`}
              style={{
                left: `${portalState.x}px`,
                top: `${portalState.y}px`,
              }}
            >
              <span>{label}</span>
              {shortcut && <kbd className="control-tip-kbd">{shortcut}</kbd>}
            </span>,
            document.body
          )
        : null;

    return (
      <span
        ref={wrapperRef}
        className={`relative inline-flex shrink-0 ${className}`.trim()}
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
      >
        {children}
        {tipPortal}
      </span>
    );
  }

  const posY = side === 'top' ? 'bottom-full mb-[7px]' : 'top-full mt-[7px]';
  const posX =
    align === 'right'
      ? 'right-0'
      : align === 'left'
        ? 'left-0'
        : 'left-1/2 -translate-x-1/2';
  const drift =
    side === 'top'
      ? 'translate-y-[2px] group-hover:translate-y-0 group-has-[:focus-visible]:translate-y-0'
      : '-translate-y-[2px] group-hover:translate-y-0 group-has-[:focus-visible]:translate-y-0';

  return (
    <span
      ref={wrapperRef}
      className={`relative inline-flex shrink-0 group ${className}`.trim()}
      onMouseEnter={handleEnter}
      onFocus={handleEnter}
    >
      {children}
      {!disabled && (
        <span
          ref={tipRef}
          role="tooltip"
          data-testid="control-tip"
          className={`absolute ${posY} ${posX} ${drift} z-[1000] pointer-events-none select-none inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11.5px] font-medium leading-none whitespace-nowrap shadow-md opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 transition-[opacity,translate,transform] duration-100 ease-out delay-0 group-hover:delay-[150ms] group-has-[:focus-visible]:delay-[150ms] bg-[#2b2926] text-[#f7f5f2] dark:bg-[#ece8e1] dark:text-[#1e1c19]`}
        >
          <span>{label}</span>
          {shortcut && (
            <kbd className="font-mono-tabular text-[10px] font-semibold px-1 py-0.5 rounded-[4px] bg-white/15 text-[#f7f5f2] dark:bg-black/10 dark:text-[#1e1c19] leading-none">
              {shortcut}
            </kbd>
          )}
        </span>
      )}
    </span>
  );
};
