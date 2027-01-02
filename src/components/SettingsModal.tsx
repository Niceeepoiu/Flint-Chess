import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cpu,
  Eye,
  EyeOff,
  Loader2,
  Moon,
  Palette,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Sun,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AccentColorId,
  BoardThemeId,
  BrilliantSensitivity,
  MoveInputMode,
  PieceStyleId,
  UserSettings,
} from '../types/chess';
import {
  ACCENT_COLORS,
  BOARD_THEMES,
  BRILLIANT_SENSITIVITY_OPTIONS,
  DEFAULT_SETTINGS,
  MOVE_INPUT_MODES,
  PIECE_STYLES,
  REVIEW_DEPTH_OPTIONS,
} from '../utils/settings';
import {
  AI_PROVIDER_PRESETS,
  AiModelFetchError,
  type AiModelFetchErrorInfo,
  fetchAvailableAiModels,
  getCachedAiModels,
  isGeminiEndpoint,
  isLocalEndpoint,
  testAiConnection,
} from '../utils/aiCommentary';
import { ChessPieceSvg } from './ChessPieces';
import { SettingsModelListbox } from './SettingsModelListbox';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';

type SettingsCategoryId = 'appearance' | 'engine' | 'ai';

interface SettingsModalProps {
  open: boolean;
  settings: UserSettings;
  soundEnabled: boolean;
  onSaveSettings: (nextSettings: UserSettings, nextSoundEnabled: boolean) => void;
  onClose: () => void;
}

function cloneSettings(s: UserSettings): UserSettings {
  return {
    ...s,
    aiReview: { ...s.aiReview },
  };
}

function areSettingsEqual(
  a: UserSettings,
  aSound: boolean,
  b: UserSettings,
  bSound: boolean
): boolean {
  if (aSound !== bSound) return false;
  return (
    a.theme === b.theme &&
    a.boardTheme === b.boardTheme &&
    a.pieceStyle === b.pieceStyle &&
    a.accentColor === b.accentColor &&
    a.showEngineArrows === b.showEngineArrows &&
    a.showOpponentTheme === b.showOpponentTheme &&
    a.moveInputMode === b.moveInputMode &&
    a.enablePremove === b.enablePremove &&
    a.reviewDepth === b.reviewDepth &&
    a.brilliantSensitivity === b.brilliantSensitivity &&
    a.aiReview.enabled === b.aiReview.enabled &&
    a.aiReview.endpoint === b.aiReview.endpoint &&
    a.aiReview.apiKey === b.aiReview.apiKey &&
    a.aiReview.model === b.aiReview.model
  );
}

const CATEGORIES: Array<{
  id: SettingsCategoryId;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'appearance', label: '界面与外观', desc: '主题、棋盘与棋子外观', icon: Palette },
  { id: 'engine', label: '复盘与引擎', desc: '分析深度与走子操作', icon: Cpu },
  { id: 'ai', label: 'AI 复盘点评', desc: '接口预设与密钥', icon: Sparkles },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  soundEnabled,
  onSaveSettings,
  onClose,
}) => {
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>('appearance');
  const [draftSettings, setDraftSettings] = useState<UserSettings>(() => cloneSettings(settings));
  const [draftSound, setDraftSound] = useState<boolean>(soundEnabled);
  const [baselineSettings, setBaselineSettings] = useState<UserSettings>(() =>
    cloneSettings(settings)
  );
  const [baselineSound, setBaselineSound] = useState<boolean>(soundEnabled);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [fetchedModels, setFetchedModels] = useState<string[]>(
    () => getCachedAiModels(settings.aiReview.endpoint) ?? []
  );
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelFetchError, setModelFetchError] = useState<AiModelFetchErrorInfo | null>(null);
  const [staleModelWarning, setStaleModelWarning] = useState<string | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const modelFetchAbortRef = useRef<AbortController | null>(null);
  const modalContainerRef = useRef<HTMLDivElement | null>(null);

  const modalPresence = useAnimatedPresence(open, 140);
  const resetConfirmPresence = useAnimatedPresence(open && confirmResetOpen, 140);
  const closeConfirmPresence = useAnimatedPresence(open && confirmCloseOpen, 140);

  // Snapshot settings cleanly whenever modal opens so edits stay isolated in draft
  useEffect(() => {
    if (open) {
      modelFetchAbortRef.current?.abort();
      modelFetchAbortRef.current = null;
      const snap = cloneSettings(settings);
      setDraftSettings(snap);
      setBaselineSettings(cloneSettings(settings));
      setDraftSound(soundEnabled);
      setBaselineSound(soundEnabled);
      setConfirmCloseOpen(false);
      setConfirmResetOpen(false);
      setTestingConnection(false);
      setTestResult(null);
      setFetchingModels(false);
      setModelFetchError(null);
      setStaleModelWarning(null);
      setShowApiKey(false);
      setFetchedModels(getCachedAiModels(snap.aiReview.endpoint) ?? []);
    } else {
      modelFetchAbortRef.current?.abort();
      modelFetchAbortRef.current = null;
      setShowApiKey(false);
    }
    // Intentionally snapshot only when modal opens (not on every unrelated parent render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => {
      modelFetchAbortRef.current?.abort();
      modelFetchAbortRef.current = null;
    };
  }, []);

  const isDirty = useMemo(
    () => !areSettingsEqual(draftSettings, draftSound, baselineSettings, baselineSound),
    [draftSettings, draftSound, baselineSettings, baselineSound]
  );

  const handleRequestClose = () => {
    if (isDirty) {
      setConfirmCloseOpen(true);
    } else {
      onClose();
    }
  };

  // Intercept Escape key when modal is open
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmResetOpen) {
          setConfirmResetOpen(false);
        } else if (confirmCloseOpen) {
          setConfirmCloseOpen(false);
        } else if (isDirty) {
          setConfirmCloseOpen(true);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isDirty, confirmCloseOpen, confirmResetOpen, onClose]);

  if (!modalPresence.rendered) return null;

  const isDraftDark = draftSettings.theme === 'dark';

  const updateDraft = (patch: Partial<UserSettings>) => {
    setDraftSettings((prev) => ({ ...prev, ...patch }));
  };

  const updateDraftAi = (patch: Partial<UserSettings['aiReview']>) => {
    setDraftSettings((prev) => ({
      ...prev,
      aiReview: {
        ...prev.aiReview,
        ...patch,
      },
    }));
    if ('endpoint' in patch) {
      modelFetchAbortRef.current?.abort();
      modelFetchAbortRef.current = null;
      setFetchingModels(false);
      setModelFetchError(null);
      setStaleModelWarning(null);
      setFetchedModels(getCachedAiModels(patch.endpoint ?? '') ?? []);
    } else if ('apiKey' in patch) {
      setModelFetchError(null);
    }
    if ('model' in patch) {
      setStaleModelWarning(null);
    }
    if ('endpoint' in patch || 'apiKey' in patch || 'model' in patch) {
      setTestResult(null);
    }
  };

  const handleRefreshModels = async () => {
    if (fetchingModels) return;
    modelFetchAbortRef.current?.abort();
    const controller = new AbortController();
    modelFetchAbortRef.current = controller;

    setFetchingModels(true);
    setModelFetchError(null);
    setStaleModelWarning(null);
    setTestResult(null);

    try {
      const models = await fetchAvailableAiModels(
        {
          endpoint: draftSettings.aiReview.endpoint,
          apiKey: draftSettings.aiReview.apiKey,
        },
        { forceRefresh: true, signal: controller.signal }
      );
      if (modelFetchAbortRef.current !== controller) return;

      setFetchedModels(models);
      const currentModel = draftSettings.aiReview.model.trim();
      if (currentModel && !models.includes(currentModel)) {
        setDraftSettings((prev) => ({
          ...prev,
          aiReview: {
            ...prev.aiReview,
            model: '',
          },
        }));
        setStaleModelWarning(`已选模型「${currentModel}」不在当前可用列表中，请重新选择。`);
      }
    } catch (err) {
      if (modelFetchAbortRef.current !== controller) return;
      setFetchedModels([]);
      if (err instanceof AiModelFetchError) {
        setModelFetchError(err.info);
      } else {
        setModelFetchError({
          detail: err instanceof Error ? err.message : '获取模型列表失败',
          hint: '请检查接口地址、API Key 与网络状态后重试。',
        });
      }
    } finally {
      if (modelFetchAbortRef.current === controller) {
        modelFetchAbortRef.current = null;
        setFetchingModels(false);
      }
    }
  };

  const handleTestConnection = async () => {
    if (testingConnection) return;
    if (!draftSettings.aiReview.model.trim()) {
      setTestResult({ ok: false, message: '请先刷新并选择可用模型' });
      return;
    }
    setTestingConnection(true);
    setTestResult(null);
    try {
      await testAiConnection(draftSettings.aiReview);
      setTestResult({ ok: true, message: '连接成功' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '连接失败，请检查配置';
      setTestResult({ ok: false, message: msg });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSave = () => {
    const saved = cloneSettings(draftSettings);
    onSaveSettings(saved, draftSound);
    setBaselineSettings(cloneSettings(saved));
    setBaselineSound(draftSound);
  };

  const handleSaveAndClose = () => {
    handleSave();
    setConfirmCloseOpen(false);
    onClose();
  };

  const handleDiscardAndClose = () => {
    setConfirmCloseOpen(false);
    onClose();
  };

  const handleUndo = () => {
    modelFetchAbortRef.current?.abort();
    modelFetchAbortRef.current = null;
    const restored = cloneSettings(baselineSettings);
    setDraftSettings(restored);
    setDraftSound(baselineSound);
    setFetchingModels(false);
    setModelFetchError(null);
    setStaleModelWarning(null);
    setTestResult(null);
    setFetchedModels(getCachedAiModels(restored.aiReview.endpoint) ?? []);
  };

  const handleConfirmReset = () => {
    modelFetchAbortRef.current?.abort();
    modelFetchAbortRef.current = null;
    const defaults = cloneSettings(DEFAULT_SETTINGS);
    setDraftSettings(defaults);
    setDraftSound(true);
    setConfirmResetOpen(false);
    setFetchingModels(false);
    setModelFetchError(null);
    setStaleModelWarning(null);
    setTestResult(null);
    setFetchedModels(getCachedAiModels(defaults.aiReview.endpoint) ?? []);
  };

  const renderToggle = (
    checked: boolean,
    onToggle: () => void,
    testId: string,
    ariaLabel: string
  ) => (
    <button
      type="button"
      role="switch"
      data-testid={testId}
      aria-label={ariaLabel}
      aria-checked={checked}
      onClick={onToggle}
      className={`relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer ${
        checked ? 'bg-[var(--accent-green)]' : 'bg-[var(--border-subtle)]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-[#faf9f7] dark:bg-[#f0ede8] shadow transition-transform duration-200 ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  );

  return (
    <div
      ref={modalContainerRef}
      role="dialog"
      aria-modal="true"
      aria-label="系统设置"
      data-testid="settings-modal"
      className={`fixed inset-0 z-50 bg-black/28 dark:bg-black/48 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 ${
        modalPresence.isExiting ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'
      }`}
      onClick={(e) => {
        if (!modalPresence.isExiting && e.target === e.currentTarget) handleRequestClose();
      }}
    >
      <div
        className={`relative w-[92vw] h-[88vh] max-w-6xl rounded-xl bg-[var(--bg-panel)] border border-black/10 dark:border-white/10 shadow-lg flex flex-col overflow-hidden ${
          modalPresence.isExiting ? 'animate-modal-out' : 'animate-modal-in'
        }`}
      >
        {/* Top Header */}
        <header className="flex items-center justify-between gap-4 px-5 py-3 border-b border-[var(--border-subtle)]/75 bg-[var(--bg-elevated)]/80 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[var(--text-primary)]">系统设置</h2>
            <p className="text-xs text-[var(--text-muted)] truncate">
              修改后需点击保存生效
            </p>
          </div>
          <button
            type="button"
            data-testid="settings-close-btn"
            aria-label="关闭设置弹窗"
            onClick={handleRequestClose}
            className="p-1.5 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-150 shrink-0"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </header>

        {/* Body: Left Category Nav + Right Content Area */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Navigation Rail */}
          <nav
            aria-label="设置分类"
            className="custom-scrollbar flex md:flex-col gap-1 p-2.5 md:p-3 md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-[var(--border-subtle)]/75 bg-[var(--bg-app)] overflow-x-auto md:overflow-y-auto"
          >
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`settings-tab-${cat.id}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-left transition-colors duration-150 cursor-pointer shrink-0 md:w-full border ${
                    active
                      ? 'bg-[var(--accent-green)]/8 border-[var(--accent-green)]/35 text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[var(--accent-green)]' : 'text-[var(--text-muted)]'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-[13px] font-semibold whitespace-nowrap">
                      {cat.label}
                    </div>
                    <div className="hidden md:block text-[11px] text-[var(--text-muted)] truncate">
                      {cat.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Main Scrollable Settings Content */}
          <div className="custom-scrollbar flex-1 min-h-0 overflow-y-auto p-5 sm:p-6">
            {activeCategory === 'appearance' && (
              <div data-testid="settings-panel-appearance" className="max-w-3xl space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">界面与外观</h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    主题、棋盘与棋子外观
                  </p>
                </div>

                {/* Theme & Sound Card */}
                <section className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] divide-y divide-[var(--border-subtle)]">
                  <div className="flex items-center justify-between gap-4 p-4">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">外观模式</div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        切换浅色或深色主题
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-toggle-theme-btn"
                      aria-label={isDraftDark ? '切换浅色模式草稿' : '切换深色模式草稿'}
                      onClick={() => updateDraft({ theme: isDraftDark ? 'light' : 'dark' })}
                      className="settings-theme-btn shrink-0"
                    >
                      <span className="theme-icon-wrap" aria-hidden="true">
                        <Sun className={`theme-icon ${isDraftDark ? 'opacity-0 scale-75' : 'opacity-100 scale-100'}`} />
                        <Moon className={`theme-icon ${isDraftDark ? 'opacity-100 scale-100' : 'opacity-0 scale-75'}`} />
                      </span>
                      <span>{isDraftDark ? '深色模式' : '浅色模式'}</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4 p-4">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {draftSound ? (
                        <Volume2 className="w-4 h-4 text-[var(--accent-green)] shrink-0" />
                      ) : (
                        <VolumeX className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                      )}
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)]">走子音效</div>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          落子、吃子与终局音效
                        </p>
                      </div>
                    </div>
                    {renderToggle(
                      draftSound,
                      () => setDraftSound((prev) => !prev),
                      'settings-toggle-sound',
                      '开关走子音效'
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-4 p-4">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        显示引擎推荐箭头
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        在棋盘上显示推荐走法箭头
                      </p>
                    </div>
                    {renderToggle(
                      draftSettings.showEngineArrows,
                      () => updateDraft({ showEngineArrows: !draftSettings.showEngineArrows }),
                      'settings-toggle-engine-arrows',
                      '开关引擎推荐箭头'
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-4 p-4">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        展示对手主题
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        开局与预览时显示对手棋盘主题
                      </p>
                    </div>
                    {renderToggle(
                      draftSettings.showOpponentTheme,
                      () => updateDraft({ showOpponentTheme: !draftSettings.showOpponentTheme }),
                      'settings-toggle-opponent-theme',
                      '开关展示对手主题'
                    )}
                  </div>
                </section>

                {/* Piece Style */}
                <section className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-[var(--text-secondary)]">棋子样式</h4>
                  <div className="grid grid-cols-3 gap-3">
                    {(Object.keys(PIECE_STYLES) as PieceStyleId[]).map((id) => {
                      const styleOpt = PIECE_STYLES[id];
                      const active = draftSettings.pieceStyle === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          data-testid={`piece-style-option-${id}`}
                          aria-pressed={active}
                          onClick={() => updateDraft({ pieceStyle: id })}
                          className={`settings-piece-btn py-3 ${active ? 'is-active' : ''}`}
                        >
                          <span className="settings-piece-preview" aria-hidden="true">
                            <ChessPieceSvg color="w" type="n" styleOverride={id} className="w-7 h-7" />
                            <ChessPieceSvg color="b" type="k" styleOverride={id} className="w-7 h-7" />
                          </span>
                          <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                            {styleOpt.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Board Theme */}
                <section className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-[var(--text-secondary)]">棋盘样式</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
                      const theme = BOARD_THEMES[id];
                      const active = draftSettings.boardTheme === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updateDraft({ boardTheme: id })}
                          className={`flex items-center gap-2.5 p-2.5 rounded-md border text-left transition-colors duration-150 cursor-pointer ${
                            active
                              ? 'border-[var(--accent-green)]/40 bg-[var(--accent-green)]/8'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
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

                {/* Accent Color */}
                <section className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-[var(--text-secondary)]">主题色</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {(Object.keys(ACCENT_COLORS) as AccentColorId[]).map((id) => {
                      const opt = ACCENT_COLORS[id];
                      const active = draftSettings.accentColor === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          data-testid={`accent-color-option-${id}`}
                          aria-pressed={active}
                          onClick={() => updateDraft({ accentColor: id })}
                          className={`flex items-center justify-center gap-2 p-2.5 rounded-md border text-left transition-colors duration-150 cursor-pointer ${
                            active
                              ? 'border-[var(--accent-green)]/40 bg-[var(--accent-green)]/8'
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
              </div>
            )}

            {activeCategory === 'engine' && (
              <div data-testid="settings-panel-engine" className="max-w-3xl space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">复盘与引擎</h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    配置复盘深度、判定标准与操作方式
                  </p>
                </div>

                {/* Review Depth */}
                <section className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      复盘固定深度
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      固定搜索层数并缓存结果
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="复盘固定深度">
                    {REVIEW_DEPTH_OPTIONS.map((depth) => {
                      const active = draftSettings.reviewDepth === depth;
                      const label =
                        depth === 10 ? '10 层 · 快速' : depth === 15 ? '15 层 · 标准' : '20 层 · 精细';
                      return (
                        <button
                          key={depth}
                          type="button"
                          data-testid={`review-depth-option-${depth}`}
                          aria-pressed={active}
                          onClick={() => updateDraft({ reviewDepth: depth })}
                          className={`px-3 py-2.5 rounded-md border text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                            active
                              ? 'border-[var(--accent-green)]/40 bg-[var(--accent-green)]/8 text-[var(--text-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Brilliant Sensitivity */}
                <section className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      妙着判定
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      只标记关键弃子或唯一强手
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" role="group" aria-label="妙着判定敏感度">
                    {(Object.keys(BRILLIANT_SENSITIVITY_OPTIONS) as BrilliantSensitivity[]).map(
                      (key) => {
                        const opt = BRILLIANT_SENSITIVITY_OPTIONS[key];
                        const active = draftSettings.brilliantSensitivity === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            data-testid={`brilliant-sensitivity-option-${key}`}
                            aria-pressed={active}
                            onClick={() => updateDraft({ brilliantSensitivity: key })}
                            className={`p-3 rounded-md border text-left space-y-1 transition-colors duration-150 cursor-pointer ${
                              active
                                ? 'border-[var(--accent-green)]/40 bg-[var(--accent-green)]/8'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-hover)]'
                            }`}
                          >
                            <div className="text-xs font-semibold text-[var(--text-primary)]">
                              {opt.label}
                            </div>
                            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                              {opt.desc}
                            </p>
                          </button>
                        );
                      }
                    )}
                  </div>
                </section>

                {/* Move Input & Premove */}
                <section className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] divide-y divide-[var(--border-subtle)]">
                  <div className="p-4 space-y-3">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">走子操作方式</div>
                    <div className="settings-seg-grid" role="group" aria-label="走子操作方式">
                      {(Object.keys(MOVE_INPUT_MODES) as MoveInputMode[]).map((mode) => {
                        const active = draftSettings.moveInputMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            data-testid={`move-input-option-${mode}`}
                            aria-pressed={active}
                            onClick={() => updateDraft({ moveInputMode: mode })}
                            className={`settings-seg-btn ${active ? 'is-active' : ''}`}
                          >
                            {MOVE_INPUT_MODES[mode].name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 p-4">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">预走</div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        对手回合提前落子，回合开始后执行
                      </p>
                    </div>
                    {renderToggle(
                      draftSettings.enablePremove,
                      () => updateDraft({ enablePremove: !draftSettings.enablePremove }),
                      'settings-toggle-premove',
                      '开关预走'
                    )}
                  </div>
                </section>
              </div>
            )}

            {activeCategory === 'ai' && (
              <div data-testid="settings-panel-ai" className="max-w-3xl space-y-5">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">AI 复盘点评</h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    配置自定义模型接口与密钥
                  </p>
                </div>

                <section className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-4">
                  <div className="flex items-center justify-between gap-4 pb-3 border-b border-[var(--border-subtle)]">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        启用 AI 复盘点评
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        开启后可手动调用 AI 点评某一步
                      </p>
                    </div>
                    {renderToggle(
                      draftSettings.aiReview.enabled,
                      () => updateDraftAi({ enabled: !draftSettings.aiReview.enabled }),
                      'settings-toggle-ai-review',
                      '开关 AI 复盘点评'
                    )}
                  </div>

                  {/* Quick Provider Presets */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[var(--text-secondary)]">
                      接口预设
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {AI_PROVIDER_PRESETS.map((preset) => {
                        const isSelected =
                          draftSettings.aiReview.endpoint.replace(/\/+$/, '') === preset.endpoint;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-testid={`ai-preset-${preset.id}`}
                            onClick={() => {
                              const cached = getCachedAiModels(preset.endpoint) ?? [];
                              const currentModel = draftSettings.aiReview.model.trim();
                              const nextModel =
                                currentModel && cached.includes(currentModel) ? currentModel : '';
                              updateDraftAi({
                                endpoint: preset.endpoint,
                                model: nextModel,
                              });
                            }}
                            className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                              isSelected
                                ? 'border-[var(--accent-green)]/40 bg-[var(--accent-green)]/8 text-[var(--text-primary)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Form Inputs */}
                  {(() => {
                    const isGemini = isGeminiEndpoint(draftSettings.aiReview.endpoint);
                    const isLocal = isLocalEndpoint(draftSettings.aiReview.endpoint);
                    const missingKey =
                      !isGemini && !isLocal && !draftSettings.aiReview.apiKey.trim();
                    const selectDisabled =
                      fetchingModels || missingKey || !!modelFetchError || fetchedModels.length === 0;
                    const placeholderText = fetchingModels
                      ? '正在获取模型列表…'
                      : missingKey
                        ? '请先填写 API Key'
                        : modelFetchError
                          ? '获取模型失败，请查看下方提示'
                          : fetchedModels.length === 0
                            ? '点击右侧「刷新模型」获取列表'
                            : '请选择可用模型';
                    const selectValue =
                      !selectDisabled && fetchedModels.includes(draftSettings.aiReview.model)
                        ? draftSettings.aiReview.model
                        : '';

                    return (
                      <div className="space-y-3 pt-1">
                        <div className="space-y-1">
                          <label
                            htmlFor="ai-review-endpoint"
                            className="block text-xs font-medium text-[var(--text-secondary)]"
                          >
                            接口地址
                          </label>
                          <input
                            id="ai-review-endpoint"
                            data-testid="settings-ai-endpoint-input"
                            type="url"
                            value={draftSettings.aiReview.endpoint}
                            onChange={(e) => updateDraftAi({ endpoint: e.target.value })}
                            placeholder="https://api.openai.com/v1"
                            className="lan-input w-full text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="ai-review-apikey"
                            className="block text-xs font-medium text-[var(--text-secondary)]"
                          >
                            API 密钥
                          </label>
                          <div className="settings-key-wrap">
                            <input
                              id="ai-review-apikey"
                              data-testid="settings-ai-key-input"
                              type={showApiKey ? 'text' : 'password'}
                              autoComplete="off"
                              spellCheck={false}
                              value={draftSettings.aiReview.apiKey}
                              onChange={(e) => updateDraftAi({ apiKey: e.target.value })}
                              placeholder="输入 API 密钥"
                              className="lan-input settings-key-input text-xs"
                            />
                            <button
                              type="button"
                              data-testid="settings-ai-key-toggle-btn"
                              aria-label={showApiKey ? '隐藏 API 密钥' : '显示 API 密钥'}
                              aria-pressed={showApiKey}
                              onClick={() => setShowApiKey((prev) => !prev)}
                              className="settings-key-toggle-btn"
                            >
                              {showApiKey ? (
                                <EyeOff className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <Eye className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="ai-review-model"
                            className="block text-xs font-medium text-[var(--text-secondary)]"
                          >
                            模型名称
                          </label>
                          <div className="flex items-center gap-2">
                            <SettingsModelListbox
                              id="ai-review-model"
                              testId="settings-ai-model-select"
                              options={fetchedModels}
                              value={selectValue}
                              placeholder={placeholderText}
                              disabled={selectDisabled}
                              onChange={(nextModel) => updateDraftAi({ model: nextModel })}
                              portalContainerRef={modalContainerRef}
                            />
                            <button
                              type="button"
                              data-testid="settings-ai-refresh-models-btn"
                              disabled={fetchingModels}
                              onClick={handleRefreshModels}
                              className="inline-flex items-center justify-center gap-1.5 h-[36px] px-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] disabled:opacity-55 disabled:cursor-not-allowed text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                  fetchingModels ? 'animate-spin text-[var(--text-muted)]' : 'text-[var(--accent-green)]'
                                }`}
                                aria-hidden="true"
                              />
                              {fetchingModels ? '获取中...' : '刷新模型'}
                            </button>
                          </div>

                          {modelFetchError && (
                            <div
                              role="alert"
                              data-testid="settings-ai-model-error"
                              className="rounded-md border border-[#b84a45]/30 dark:border-[#e08a85]/30 bg-[#b84a45]/8 dark:bg-[#a64440]/16 px-3 py-2 text-[11.5px] leading-relaxed space-y-0.5"
                            >
                              <div className="text-[#9e3c37] dark:text-[#e8a39e] font-medium break-words">
                                报错信息：{modelFetchError.detail}
                              </div>
                              <div className="text-[var(--text-secondary)] break-words">
                                解决方法：{modelFetchError.hint}
                              </div>
                            </div>
                          )}

                          {!modelFetchError && staleModelWarning && (
                            <div
                              role="alert"
                              data-testid="settings-ai-model-stale-warning"
                              className="rounded-md border border-[#b57c3a]/35 dark:border-[#c89652]/35 bg-[#b57c3a]/10 dark:bg-[#c89652]/14 px-3 py-1.5 text-[11.5px] leading-relaxed text-[#8d5d24] dark:text-[#e0ba7d]"
                            >
                              {staleModelWarning}
                            </div>
                          )}

                          {!modelFetchError && !staleModelWarning && fetchedModels.length > 0 && (
                            <p
                              data-testid="settings-ai-model-count"
                              className="text-[11px] text-[var(--text-muted)]"
                            >
                              已获取 {fetchedModels.length} 个可用模型
                            </p>
                          )}
                        </div>

                        {/* Test Connection Action */}
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <button
                            type="button"
                            data-testid="settings-ai-test-btn"
                            disabled={testingConnection}
                            onClick={handleTestConnection}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] disabled:opacity-55 disabled:cursor-not-allowed text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 cursor-pointer whitespace-nowrap"
                          >
                            {testingConnection ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-muted)]" aria-hidden="true" />
                            ) : (
                              <PlugZap className="w-3.5 h-3.5 text-[var(--accent-green)]" aria-hidden="true" />
                            )}
                            {testingConnection ? '测试中...' : '测试连接'}
                          </button>

                          {testResult && (
                            <span
                              data-testid="settings-ai-test-result"
                              className={`text-xs leading-snug break-words ${
                                testResult.ok
                                  ? 'text-[var(--accent-green)] font-medium'
                                  : 'text-[#a64440] dark:text-[#e08a85]'
                              }`}
                            >
                              {testResult.message}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </section>

                {/* Privacy & Network Notice */}
                <section className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4 space-y-1 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                  <div className="font-semibold text-[var(--text-primary)]">隐私与网络说明</div>
                  <p>密钥仅保存在当前浏览器本地；直连遇跨域限制时将自动尝试同源代理转发，请求失败时仍保留本地评语。</p>
                </section>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer Toolbar: Dirty Status + Reset / Undo / Save */}
        <footer className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-[var(--border-subtle)]/75 bg-[var(--bg-elevated)]/80 shrink-0">
          <div className="flex items-center gap-2 text-xs">
            <span
              className={`inline-block w-2 h-2 rounded-full shrink-0 transition-colors duration-150 ${
                isDirty ? 'bg-[#b57c3a] dark:bg-[#c89652]' : 'bg-[var(--accent-green)]'
              }`}
              aria-hidden="true"
            />
            <span className={isDirty ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}>
              {isDirty ? '修改后需点击保存生效' : '已保存'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="settings-reset-btn"
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              重置
            </button>
            <button
              type="button"
              data-testid="settings-undo-btn"
              disabled={!isDirty}
              onClick={handleUndo}
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 cursor-pointer whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              撤销
            </button>
            <button
              type="button"
              data-testid="settings-save-btn"
              onClick={handleSave}
              className={`inline-flex items-center justify-center gap-1.5 h-8 px-3.5 rounded-md text-xs font-semibold text-[#faf9f7] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                isDirty
                  ? 'bg-[var(--accent-green)] hover:bg-[var(--accent-green-hover)]'
                  : 'bg-[var(--accent-green)]/85 hover:bg-[var(--accent-green)]'
              }`}
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              保存
            </button>
          </div>
        </footer>

      </div>

      {/* Confirm Reset Dialog Overlay */}
      {resetConfirmPresence.rendered && (
        <div
          data-testid="settings-confirm-reset-dialog"
          role="alertdialog"
          aria-modal="true"
          className={`fixed inset-0 z-[60] bg-black/28 dark:bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 ${
            resetConfirmPresence.isExiting ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'
          }`}
        >
          <div
            className={`w-full max-w-sm rounded-xl border border-black/10 dark:border-white/10 bg-[var(--bg-panel)] shadow-md p-5 flex items-start gap-4 ${
              resetConfirmPresence.isExiting ? 'animate-modal-out' : 'animate-modal-in'
            }`}
          >
            <div className="w-8 h-8 rounded-lg bg-[#b57c3a]/12 dark:bg-[#c89652]/16 text-[#9a672b] dark:text-[#d4a562] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="flex-1 min-w-0 flex flex-col">
              <h4 className="text-sm font-semibold leading-snug text-[var(--text-primary)]">重置设置</h4>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                将所有设置恢复为默认值？修改后需点击保存生效。
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="inline-flex items-center justify-center h-8 px-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 cursor-pointer whitespace-nowrap"
                >
                  取消
                </button>
                <button
                  type="button"
                  data-testid="settings-confirm-reset-yes"
                  onClick={handleConfirmReset}
                  className="inline-flex items-center justify-center h-8 px-3 rounded-md bg-[#b84a45] hover:bg-[#a23f3a] dark:bg-[#a64440] dark:hover:bg-[#b84e49] text-xs font-semibold text-[#faf9f7] transition-colors duration-150 cursor-pointer whitespace-nowrap"
                >
                  确认重置
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Changes Close Intercept Overlay */}
      {closeConfirmPresence.rendered && (
        <div
          data-testid="settings-confirm-close-dialog"
          role="alertdialog"
          aria-modal="true"
          className={`fixed inset-0 z-[60] bg-black/28 dark:bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 ${
            closeConfirmPresence.isExiting ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop-in'
          }`}
        >
          <div
            className={`w-full max-w-md rounded-xl border border-black/10 dark:border-white/10 bg-[var(--bg-panel)] shadow-md p-5 flex items-start gap-4 ${
              closeConfirmPresence.isExiting ? 'animate-modal-out' : 'animate-modal-in'
            }`}
          >
            <div className="w-8 h-8 rounded-lg bg-[#b57c3a]/12 dark:bg-[#c89652]/16 text-[#9a672b] dark:text-[#d4a562] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="flex-1 min-w-0 flex flex-col">
              <h4 className="text-sm font-semibold leading-snug text-[var(--text-primary)]">有未保存的更改</h4>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                当前有未保存的更改，是否保存后关闭？
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  data-testid="settings-close-cancel-btn"
                  onClick={() => setConfirmCloseOpen(false)}
                  className="inline-flex items-center justify-center h-8 px-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 cursor-pointer whitespace-nowrap"
                >
                  取消
                </button>
                <button
                  type="button"
                  data-testid="settings-close-discard-btn"
                  onClick={handleDiscardAndClose}
                  className="inline-flex items-center justify-center h-8 px-3 rounded-md border border-[#b84a45]/35 bg-[#b84a45]/10 hover:bg-[#b84a45]/18 text-xs font-semibold text-[#9e3c37] dark:text-[#e08a85] transition-colors duration-150 cursor-pointer whitespace-nowrap"
                >
                  放弃更改
                </button>
                <button
                  type="button"
                  data-testid="settings-close-save-btn"
                  onClick={handleSaveAndClose}
                  className="inline-flex items-center justify-center h-8 px-3 rounded-md bg-[var(--accent-green)] hover:bg-[var(--accent-green-hover)] text-xs font-semibold text-[#faf9f7] transition-colors duration-150 cursor-pointer whitespace-nowrap"
                >
                  保存并关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
