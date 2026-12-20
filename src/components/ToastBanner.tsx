import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastType = 'info' | 'success' | 'warning' | 'error';

export interface ToastMessage {
  id: number;
  type: ToastType;
  text: string;
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

const AUTO_DISMISS_MS = 4500;
const EXIT_ANIM_MS = 220;

const TOAST_ICON_MAP: Record<ToastType, React.FC<{ className?: string; 'aria-hidden'?: boolean }>> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

export const ToastBanner: React.FC<ToastBannerProps> = ({ toast, onDismiss }) => {
  const [renderedToast, setRenderedToast] = useState<ToastMessage | null>(toast);
  const [isLeaving, setIsLeaving] = useState(false);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (autoTimerRef.current !== null) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    if (exitTimerRef.current !== null) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  const triggerDismiss = useCallback(() => {
    clearTimers();
    setIsLeaving(true);
    exitTimerRef.current = setTimeout(() => {
      exitTimerRef.current = null;
      setRenderedToast(null);
      setIsLeaving(false);
      onDismiss();
    }, EXIT_ANIM_MS);
  }, [clearTimers, onDismiss]);

  useEffect(() => {
    clearTimers();
    if (toast) {
      setRenderedToast(toast);
      setIsLeaving(false);
      autoTimerRef.current = setTimeout(() => {
        autoTimerRef.current = null;
        triggerDismiss();
      }, AUTO_DISMISS_MS);
    } else if (renderedToast) {
      setIsLeaving(true);
      exitTimerRef.current = setTimeout(() => {
        exitTimerRef.current = null;
        setRenderedToast(null);
        setIsLeaving(false);
      }, EXIT_ANIM_MS);
    }
    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast?.id, toast?.text, toast?.type]);

  if (!renderedToast) return null;

  const Icon = TOAST_ICON_MAP[renderedToast.type] ?? Info;

  return (
    <div
      role={renderedToast.type === 'error' ? 'alert' : 'status'}
      aria-live={renderedToast.type === 'error' ? 'assertive' : 'polite'}
      data-testid="toast-banner"
      data-toast-type={renderedToast.type}
      className={`flint-toast is-${renderedToast.type} ${isLeaving ? 'is-leaving' : 'is-entering'}`}
    >
      <span className="flint-toast-icon" aria-hidden="true">
        <Icon className="w-3.5 h-3.5" aria-hidden={true} />
      </span>
      <span className="flint-toast-text">{renderedToast.text}</span>
      <button
        type="button"
        aria-label="关闭提示"
        onClick={triggerDismiss}
        className="flint-toast-close"
      >
        <X className="w-3.5 h-3.5" aria-hidden={true} />
      </button>
    </div>
  );
};
