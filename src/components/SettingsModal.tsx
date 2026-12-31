import React, { useState } from 'react';
import { Check, ChevronDown, Moon, Sparkles, Sun, Volume2, VolumeX, X } from 'lucide-react';
import type {
  AccentColorId,
  BoardThemeId,
  MoveInputMode,
  PieceStyleId,
  UserSettings,
} from '../types/chess';
import { ACCENT_COLORS, BOARD_THEMES, MOVE_INPUT_MODES, PIECE_STYLES } from '../utils/settings';
import { ChessPieceSvg } from './ChessPieces';

interface SettingsModalProps {
  open: boolean;
  settings: UserSettings;
  soundEnabled: boolean;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onToggleTheme: () => void;
  onToggleSound: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  soundEnabled,
  onUpdateSettings,
  onToggleTheme,
  onToggleSound,
  onClose,
}) => {
  const [aiSectionOpen, setAiSectionOpen] = useState(false);

  if (!open) return null;

  const isDark = settings.theme === 'dark';
  const aiReview = settings.aiReview;
  const updateAiReview = (patch: Partial<UserSettings['aiReview']>) => {
    onUpdateSettings({
      aiReview: {
        ...aiReview,
        ...patch,
      },
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="外观与棋盘设置"
      data-testid="settings-modal"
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
          {/* 1. Appearance Mode & Sound */}
          <section className="space-y-3 pb-4 border-b border-[var(--border-subtle)]">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">外观与声音</h3>

            {/* Theme Toggle with Dual-SVG Stacked Morph */}
            <div className="flex items-center justify-between gap-4">
              <div className="text-xs font-semibold text-[var(--text-primary)]">外观模式</div>
              <button
                type="button"
                data-testid="settings-toggle-theme-btn"
                aria-label={isDark ? '切换浅色模式' : '切换深色模式'}
                onClick={onToggleTheme}
                className="settings-theme-btn shrink-0"
              >
                <span className="theme-icon-wrap" aria-hidden="true">
                  <Sun className="theme-icon theme-icon-sun" data-testid="theme-icon-sun" />
                  <Moon className="theme-icon theme-icon-moon" data-testid="theme-icon-moon" />
                </span>
                <span>{isDark ? '深色模式' : '浅色模式'}</span>
              </button>
            </div>

            {/* Sound Toggle */}
            <div className="flex items-center justify-between gap-4 pt-1">
              <div className="flex items-center gap-2 min-w-0">
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-[var(--accent-green)] shrink-0" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                )}
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">走子音效</div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    落子、吃子与将杀音效
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="settings-toggle-sound"
                aria-label="开关走子音效"
                aria-checked={soundEnabled}
                onClick={onToggleSound}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  soundEnabled ? 'bg-[var(--accent-green)]' : 'bg-[var(--border-subtle)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    soundEnabled ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* 1.5 Move Input Mode & Premove */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">走子操作方式</h3>
            <div className="settings-seg-grid" role="group" aria-label="走子操作方式">
              {(Object.keys(MOVE_INPUT_MODES) as MoveInputMode[]).map((mode) => {
                const active = settings.moveInputMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`move-input-option-${mode}`}
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ moveInputMode: mode })}
                    className={`settings-seg-btn ${active ? 'is-active' : ''}`}
                  >
                    {MOVE_INPUT_MODES[mode].name}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-4 pt-1">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">预走</div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  轮到对手时可提前指定下一步走法
                </p>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="settings-toggle-premove"
                aria-label="开关预走"
                aria-checked={settings.enablePremove}
                onClick={() => onUpdateSettings({ enablePremove: !settings.enablePremove })}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  settings.enablePremove ? 'bg-[var(--accent-green)]' : 'bg-[var(--border-subtle)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    settings.enablePremove ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* 2. Piece Style (Cburnett / Merida / Alpha) */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">棋子样式</h3>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(PIECE_STYLES) as PieceStyleId[]).map((id) => {
                const styleOpt = PIECE_STYLES[id];
                const active = settings.pieceStyle === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`piece-style-option-${id}`}
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ pieceStyle: id })}
                    className={`settings-piece-btn ${active ? 'is-active' : ''}`}
                  >
                    <span className="settings-piece-preview" aria-hidden="true">
                      <ChessPieceSvg color="w" type="n" styleOverride={id} className="w-6 h-6" />
                      <ChessPieceSvg color="b" type="k" styleOverride={id} className="w-6 h-6" />
                    </span>
                    <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {styleOpt.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Board Theme */}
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
                    className={`flex items-center gap-2.5 p-2 rounded border text-left transition-colors duration-150 cursor-pointer ${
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
            <div className="flex items-center justify-between gap-4 pt-2">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">展示对手主题</div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  在开局动画及其他棋盘预览图中展示对手的棋盘主题。
                </p>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="settings-toggle-opponent-theme"
                aria-label="开关展示对手主题"
                aria-checked={settings.showOpponentTheme}
                onClick={() =>
                  onUpdateSettings({ showOpponentTheme: !settings.showOpponentTheme })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  settings.showOpponentTheme ? 'bg-[var(--accent-green)]' : 'bg-[var(--border-subtle)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    settings.showOpponentTheme ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* 4. Theme Color */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">主题色</h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(Object.keys(ACCENT_COLORS) as AccentColorId[]).map((id) => {
                const opt = ACCENT_COLORS[id];
                const active = settings.accentColor === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`accent-color-option-${id}`}
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ accentColor: id })}
                    className={`flex items-center justify-center gap-1.5 p-2 rounded border text-left transition-colors duration-150 cursor-pointer ${
                      active
                        ? 'border-[var(--accent-green)] bg-[var(--bg-elevated)] ring-1 ring-[var(--accent-green)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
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

          {/* 5. Optional BYO-Key AI Review Commentary (Collapsible) */}
          <section className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
            <button
              type="button"
              data-testid="settings-ai-accordion-btn"
              aria-expanded={aiSectionOpen}
              onClick={() => {
                setAiSectionOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    requestAnimationFrame(() => {
                      document
                        .querySelector('[data-testid="settings-ai-panel"]')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'end' });
                    });
                  }
                  return next;
                });
              }}
              className="w-full flex items-center justify-between gap-2 py-1 text-left cursor-pointer group"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent-green)]" aria-hidden="true" />
                <span>AI 复盘点评（可选）</span>
              </span>
              <span className="inline-flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <span>{aiReview.enabled ? '已开启' : '未开启'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    aiSectionOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </span>
            </button>

            {aiSectionOpen && (
              <div
                data-testid="settings-ai-panel"
                className="space-y-3 p-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)]"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      启用 AI 深度点评
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      仅在复盘页手动点击「AI 深度点评」时按需调用
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    data-testid="settings-toggle-ai-review"
                    aria-label="开关 AI 深度点评"
                    aria-checked={aiReview.enabled}
                    onClick={() => updateAiReview({ enabled: !aiReview.enabled })}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      aiReview.enabled ? 'bg-[var(--accent-green)]' : 'bg-[var(--border-subtle)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        aiReview.enabled ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="ai-review-endpoint"
                    className="block text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    接口地址（兼容 OpenAI 格式）
                  </label>
                  <input
                    id="ai-review-endpoint"
                    data-testid="settings-ai-endpoint-input"
                    type="url"
                    value={aiReview.endpoint}
                    onChange={(e) => updateAiReview({ endpoint: e.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className="lan-input w-full text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="ai-review-apikey"
                    className="block text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    API 密钥（API Key）
                  </label>
                  <input
                    id="ai-review-apikey"
                    data-testid="settings-ai-key-input"
                    type="password"
                    autoComplete="off"
                    value={aiReview.apiKey}
                    onChange={(e) => updateAiReview({ apiKey: e.target.value })}
                    placeholder="sk-..."
                    className="lan-input w-full text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="ai-review-model"
                    className="block text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    模型名称
                  </label>
                  <input
                    id="ai-review-model"
                    data-testid="settings-ai-model-input"
                    type="text"
                    value={aiReview.model}
                    onChange={(e) => updateAiReview({ model: e.target.value })}
                    placeholder="gpt-4o-mini"
                    className="lan-input w-full text-xs"
                  />
                </div>

                <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                  密钥仅保存在当前浏览器的本地存储中，不会上传至任何第三方服务器。
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
