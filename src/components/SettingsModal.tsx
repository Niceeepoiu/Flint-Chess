import React from 'react';
import { Check, X } from 'lucide-react';
import type { AccentColorId, BoardThemeId, UserSettings } from '../types/chess';
import { ACCENT_COLORS, BOARD_THEMES } from '../utils/settings';

interface SettingsModalProps {
  open: boolean;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onUpdateSettings,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="外观与棋盘设置"
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in w-full max-w-lg rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)]">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">界面与棋盘设置</h2>
          <button
            type="button"
            aria-label="关闭设置弹窗"
            onClick={onClose}
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* 1. Board Theme */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">棋盘样式</h3>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
                const theme = BOARD_THEMES[id];
                const active = settings.boardTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ boardTheme: id })}
                    className={`flex items-center gap-2.5 p-2 rounded border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[var(--accent-green)] bg-[var(--bg-elevated)] ring-1 ring-[var(--accent-green)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {/* Mini 2x2 board swatch */}
                    <div className="grid grid-cols-2 grid-rows-2 w-8 h-8 rounded-xs overflow-hidden shrink-0 border border-black/15">
                      <div style={{ backgroundColor: theme.light }} />
                      <div style={{ backgroundColor: theme.dark }} />
                      <div style={{ backgroundColor: theme.dark }} />
                      <div style={{ backgroundColor: theme.light }} />
                    </div>
                    <span className="text-xs font-medium text-[var(--text-primary)] flex-1 truncate">
                      {theme.name}
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Accent Color */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">主题强调色</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(Object.keys(ACCENT_COLORS) as AccentColorId[]).map((id) => {
                const opt = ACCENT_COLORS[id];
                const active = settings.accentColor === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ accentColor: id })}
                    className={`flex items-center gap-2 p-2 rounded border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[var(--accent-green)] bg-[var(--bg-elevated)] ring-1 ring-[var(--accent-green)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: opt.primary }}
                    />
                    <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {opt.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Engine Arrows Master Toggle */}
          <section className="pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5 min-w-0">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">显示引擎推荐箭头</h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  关闭后将隐藏所有 Stockfish 推荐箭头（不影响右键手绘箭头与高亮格）
                </p>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="settings-toggle-engine-arrows"
                aria-checked={settings.showEngineArrows}
                onClick={() => onUpdateSettings({ showEngineArrows: !settings.showEngineArrows })}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  settings.showEngineArrows ? 'bg-[var(--accent-green)]' : 'bg-[var(--border-subtle)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    settings.showEngineArrows ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
