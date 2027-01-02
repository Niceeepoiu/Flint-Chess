import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

interface SettingsModelListboxProps {
  id: string;
  testId?: string;
  options: string[];
  value: string;
  placeholder: string;
  disabled: boolean;
  onChange: (nextValue: string) => void;
  portalContainerRef?: React.RefObject<HTMLElement | null>;
}

interface FloatingPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

const MENU_GAP_PX = 6;
const VIEWPORT_MARGIN_PX = 12;
const PREFERRED_MAX_HEIGHT_PX = 252;
const MIN_FLIP_SPACE_PX = 160;

export const SettingsModelListbox: React.FC<SettingsModelListboxProps> = ({
  id,
  testId,
  options,
  value,
  placeholder,
  disabled,
  onChange,
  portalContainerRef,
}) => {
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [pos, setPos] = useState<FloatingPosition | null>(null);

  const isDisabled = disabled || options.length === 0;
  const selectedIndex = value ? options.indexOf(value) : -1;

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    setActiveIndex(-1);
    if (returnFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const vh = window.innerHeight;
    const vw = window.innerWidth;

    const spaceBelow = vh - rect.bottom - MENU_GAP_PX - VIEWPORT_MARGIN_PX;
    const spaceAbove = rect.top - MENU_GAP_PX - VIEWPORT_MARGIN_PX;
    const placement: 'bottom' | 'top' =
      spaceBelow < MIN_FLIP_SPACE_PX && spaceAbove > spaceBelow ? 'top' : 'bottom';

    const available = placement === 'bottom' ? spaceBelow : spaceAbove;
    const maxHeight = Math.max(120, Math.min(PREFERRED_MAX_HEIGHT_PX, Math.floor(available)));

    // Keep menu width aligned to trigger (minimum comfortable width, clamped within viewport)
    const width = Math.min(Math.max(rect.width, 200), vw - VIEWPORT_MARGIN_PX * 2);
    const left = Math.max(
      VIEWPORT_MARGIN_PX,
      Math.min(rect.left, vw - width - VIEWPORT_MARGIN_PX)
    );

    const top =
      placement === 'bottom'
        ? Math.min(rect.bottom + MENU_GAP_PX, vh - maxHeight - VIEWPORT_MARGIN_PX)
        : Math.max(VIEWPORT_MARGIN_PX, rect.top - MENU_GAP_PX);

    setPos({ top, left, width, maxHeight, placement });
  }, []);

  const openMenu = useCallback(
    (initialHighlight: 'selected' | 'first' | 'last' = 'selected') => {
      if (isDisabled) return;
      updatePosition();
      setOpen(true);
      if (initialHighlight === 'first') {
        setActiveIndex(0);
      } else if (initialHighlight === 'last') {
        setActiveIndex(options.length - 1);
      } else {
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
      }
    },
    [isDisabled, options.length, selectedIndex, updatePosition]
  );

  // Automatically close when becoming disabled or options disappear
  useEffect(() => {
    if (isDisabled && open) {
      setOpen(false);
      setActiveIndex(-1);
    }
  }, [isDisabled, open]);

  // Reposition on open, resize, or ancestor scroll
  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();

    let rafId = 0;
    const handleSync = (event?: Event) => {
      // Ignore scrolling inside the listbox itself
      if (
        event?.type === 'scroll' &&
        event.target instanceof Node &&
        listboxRef.current?.contains(event.target)
      ) {
        return;
      }
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const trigger = triggerRef.current;
        if (!trigger) return;
        const rect = trigger.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > window.innerHeight) {
          closeMenu(false);
          return;
        }
        updatePosition();
      });
    };

    window.addEventListener('resize', handleSync);
    window.addEventListener('scroll', handleSync, true);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleSync);
      window.removeEventListener('scroll', handleSync, true);
    };
  }, [open, updatePosition, closeMenu]);

  // Keep keyboard-active option visible inside the scrollable menu
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = optionRefs.current[activeIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || listboxRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [open, closeMenu]);

  // Intercept keyboard navigation in capture phase so Escape closes only the dropdown
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        closeMenu(true);
        return;
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        event.stopPropagation();
        setActiveIndex((prev) => (options.length === 0 ? -1 : (prev + 1) % options.length));
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        setActiveIndex((prev) =>
          options.length === 0 ? -1 : prev <= 0 ? options.length - 1 : prev - 1
        );
        return;
      }

      if (event.key === 'Home') {
        event.preventDefault();
        event.stopPropagation();
        setActiveIndex(options.length > 0 ? 0 : -1);
        return;
      }

      if (event.key === 'End') {
        event.preventDefault();
        event.stopPropagation();
        setActiveIndex(options.length > 0 ? options.length - 1 : -1);
        return;
      }

      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        if (activeIndex >= 0 && activeIndex < options.length) {
          onChange(options[activeIndex]);
        }
        closeMenu(true);
        return;
      }

      if (event.key === 'Tab') {
        closeMenu(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, activeIndex, options, onChange, closeMenu]);

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (isDisabled || open) return;
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openMenu(event.key === 'ArrowDown' ? 'selected' : 'selected');
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu(selectedIndex >= 0 ? 'selected' : 'last');
    }
  };

  const activeOptionId =
    open && activeIndex >= 0 && activeIndex < options.length
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  const displayLabel = !isDisabled && value ? value : placeholder;
  const showingPlaceholder = isDisabled || !value;

  const portalTarget = portalContainerRef?.current ?? (typeof document !== 'undefined' ? document.body : null);

  const menuNode =
    open && pos && portalTarget
      ? createPortal(
          <div
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            data-testid="settings-ai-model-listbox"
            aria-label="选择可用模型"
            tabIndex={-1}
            className={`settings-listbox custom-scrollbar ${pos.placement === 'top' ? 'is-top' : 'is-bottom'}`}
            style={{
              top: pos.top,
              left: pos.left,
              width: pos.width,
              maxHeight: pos.maxHeight,
              transform: pos.placement === 'top' ? 'translateY(-100%)' : undefined,
            }}
          >
            {options.map((modelId, index) => {
              const isSelected = modelId === value;
              const isActive = index === activeIndex;
              return (
                <button
                  key={modelId}
                  ref={(el) => {
                    optionRefs.current[index] = el;
                  }}
                  id={`${listboxId}-opt-${index}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-testid={`settings-ai-model-option-${index}`}
                  title={modelId}
                  className={`settings-listbox-option ${isSelected ? 'is-selected' : ''} ${
                    isActive ? 'is-active' : ''
                  }`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => {
                    onChange(modelId);
                    closeMenu(true);
                  }}
                >
                  <span className="settings-listbox-option-label">{modelId}</span>
                  {isSelected && (
                    <Check className="settings-listbox-option-check" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>,
          portalTarget
        )
      : null;

  return (
    <div
      className={`settings-select-wrap ${isDisabled ? 'is-disabled' : ''} ${open ? 'is-open' : ''}`}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        data-testid={testId}
        disabled={isDisabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        onClick={() => {
          if (isDisabled) return;
          if (open) closeMenu(false);
          else openMenu('selected');
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`settings-select settings-select-trigger ${
          showingPlaceholder ? 'is-placeholder' : ''
        }`}
      >
        <span className="settings-select-trigger-text" title={!showingPlaceholder ? displayLabel : undefined}>
          {displayLabel}
        </span>
      </button>
      <ChevronDown className="settings-select-chevron" aria-hidden="true" />
      {menuNode}
    </div>
  );
};
