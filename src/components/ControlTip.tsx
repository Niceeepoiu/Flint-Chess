import React, { useCallback, useRef } from 'react';

export interface ControlTipProps {
  label: string;
  shortcut?: string;
  side?: 'top' | 'bottom';
  align?: 'center' | 'left' | 'right';
  children: React.ReactElement;
}

const EDGE_PAD_PX = 8;

/**
 * Pure arrowless flat control bar tooltip (Linear / Vercel style).
 * Driven purely by CSS group-hover (opacity + translateY, 150ms delay, 100ms duration, pointer-events-none).
 * Performs at most one lightweight edge-clip check directly on the DOM node on pointer enter (zero React state).
 */
export const ControlTip: React.FC<ControlTipProps> = ({
  label,
  shortcut,
  side = 'top',
  align = 'center',
  children,
}) => {
  const tipRef = useRef<HTMLSpanElement | null>(null);
  const adjustedRef = useRef(false);

  const handleEnter = useCallback(() => {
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
  }, []);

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
      className="relative inline-flex shrink-0 group"
      onMouseEnter={handleEnter}
      onFocus={handleEnter}
    >
      {children}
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
    </span>
  );
};
