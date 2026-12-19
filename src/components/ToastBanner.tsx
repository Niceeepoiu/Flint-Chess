import React from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  type: 'error' | 'success' | 'info';
  text: string;
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  const isError = toast.type === 'error';

  return (
    <div
      role="alert"
      data-testid="toast-banner"
      className={`animate-modal-in fixed top-14 right-4 z-[60] max-w-sm flex items-center gap-2.5 px-3.5 py-2.5 rounded shadow-lg border text-xs font-medium transition-colors duration-150 ${
        isError
          ? 'bg-[#fdf2f2] dark:bg-[#361c1c] border-[#ca3431] text-[#8a1c19] dark:text-[#ffd6d6]'
          : 'bg-[var(--bg-panel)] border-[var(--accent-green)] text-[var(--text-primary)]'
      }`}
    >
      {isError ? (
        <AlertCircle className="w-4 h-4 text-[#ca3431] dark:text-[#ff6b6b] shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 text-[var(--accent-green)] shrink-0" />
      )}
      <span className="flex-1 leading-snug">{toast.text}</span>
      <button
        type="button"
        aria-label="关闭提示"
        onClick={onDismiss}
        className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
