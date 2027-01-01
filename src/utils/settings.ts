import type {
  AccentColorId,
  BoardThemeId,
  BrilliantSensitivity,
  MoveInputMode,
  PieceStyleId,
  UserSettings,
} from '../types/chess';

const STORAGE_KEY = 'flint_chess_settings_v1';

export const DEFAULT_AI_REVIEW_SETTINGS = {
  enabled: false,
  endpoint: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
};

export const REVIEW_DEPTH_OPTIONS = [10, 15, 20] as const;

export const BRILLIANT_SENSITIVITY_OPTIONS: Record<
  BrilliantSensitivity,
  { id: BrilliantSensitivity; label: string; desc: string }
> = {
  strict: {
    id: 'strict',
    label: '严格',
    desc: '只标记零误差的关键弃子',
  },
  balanced: {
    id: 'balanced',
    label: '均衡',
    desc: '稳定性与识别度均衡',
  },
  generous: {
    id: 'generous',
    label: '宽松',
    desc: '放宽门槛，捕捉更多战术弃子',
  },
};

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'light',
  boardTheme: 'lichess-brown',
  pieceStyle: 'cburnett',
  accentColor: 'green',
  showEngineArrows: true,
  showOpponentTheme: true,
  moveInputMode: 'both',
  enablePremove: true,
  reviewDepth: 15,
  brilliantSensitivity: 'balanced',
  aiReview: { ...DEFAULT_AI_REVIEW_SETTINGS },
};

export interface MoveInputModeOption {
  id: MoveInputMode;
  name: string;
}

export const MOVE_INPUT_MODES: Record<MoveInputMode, MoveInputModeOption> = {
  click: { id: 'click', name: '点击走子' },
  drag: { id: 'drag', name: '拖动走子' },
  both: { id: 'both', name: '拖动或点击' },
};

export interface PieceStyleOption {
  id: PieceStyleId;
  name: string;
}

export const PIECE_STYLES: Record<PieceStyleId, PieceStyleOption> = {
  cburnett: {
    id: 'cburnett',
    name: 'Cburnett',
  },
  merida: {
    id: 'merida',
    name: 'Merida',
  },
  alpha: {
    id: 'alpha',
    name: 'Alpha',
  },
};

export interface BoardThemePalette {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  coordOnLight: string;
  coordOnDark: string;
  lastMove: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardThemePalette> = {
  'lichess-brown': {
    id: 'lichess-brown',
    name: '棕色',
    light: '#f0d9b5',
    dark: '#b58863',
    coordOnLight: '#9e7552',
    coordOnDark: '#f0d9b5',
    lastMove: 'rgba(155, 199, 0, 0.41)',
  },
  'forest-green': {
    id: 'forest-green',
    name: '绿色',
    light: '#eeeed2',
    dark: '#769656',
    coordOnLight: '#5a773d',
    coordOnDark: '#eeeed2',
    lastMove: 'rgba(246, 246, 105, 0.52)',
  },
  'slate-blue': {
    id: 'slate-blue',
    name: '蓝色',
    light: '#dee3e6',
    dark: '#8ca2ad',
    coordOnLight: '#607784',
    coordOnDark: '#dee3e6',
    lastMove: 'rgba(155, 199, 0, 0.42)',
  },
  'soft-walnut': {
    id: 'soft-walnut',
    name: '灰色',
    light: '#e3dfd8',
    dark: '#9e9689',
    coordOnLight: '#6f685d',
    coordOnDark: '#f2efe9',
    lastMove: 'rgba(170, 195, 65, 0.45)',
  },
};

export interface AccentColorOption {
  id: AccentColorId;
  name: string;
  primary: string;
  hover: string;
}

export const ACCENT_COLORS: Record<AccentColorId, AccentColorOption> = {
  red: {
    id: 'red',
    name: '红色',
    primary: '#cf4a43',
    hover: '#b83d37',
  },
  yellow: {
    id: 'yellow',
    name: '黄色',
    primary: '#c99318',
    hover: '#b07f12',
  },
  green: {
    id: 'green',
    name: '绿色',
    primary: '#629924',
    hover: '#53841d',
  },
  blue: {
    id: 'blue',
    name: '蓝色',
    primary: '#4d8fd6',
    hover: '#3b7cc4',
  },
  pink: {
    id: 'pink',
    name: '粉色',
    primary: '#d66292',
    hover: '#bf4e7e',
  },
};

const LEGACY_ACCENT_MAP: Record<string, AccentColorId> = {
  olive: 'green',
  indigo: 'blue',
  amber: 'yellow',
  teal: 'blue',
};

export function loadUserSettings(): UserSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UserSettings> & { accentColor?: string };
    const rawAccent = parsed.accentColor;
    const resolvedAccent: AccentColorId =
      rawAccent && rawAccent in ACCENT_COLORS
        ? (rawAccent as AccentColorId)
        : rawAccent && rawAccent in LEGACY_ACCENT_MAP
          ? LEGACY_ACCENT_MAP[rawAccent]
          : DEFAULT_SETTINGS.accentColor;

    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      boardTheme:
        parsed.boardTheme && parsed.boardTheme in BOARD_THEMES
          ? parsed.boardTheme
          : DEFAULT_SETTINGS.boardTheme,
      pieceStyle:
        parsed.pieceStyle && parsed.pieceStyle in PIECE_STYLES
          ? parsed.pieceStyle
          : DEFAULT_SETTINGS.pieceStyle,
      accentColor: resolvedAccent,
      showEngineArrows:
        typeof parsed.showEngineArrows === 'boolean'
          ? parsed.showEngineArrows
          : DEFAULT_SETTINGS.showEngineArrows,
      showOpponentTheme:
        typeof parsed.showOpponentTheme === 'boolean'
          ? parsed.showOpponentTheme
          : DEFAULT_SETTINGS.showOpponentTheme,
      moveInputMode:
        parsed.moveInputMode && parsed.moveInputMode in MOVE_INPUT_MODES
          ? parsed.moveInputMode
          : DEFAULT_SETTINGS.moveInputMode,
      enablePremove:
        typeof parsed.enablePremove === 'boolean'
          ? parsed.enablePremove
          : DEFAULT_SETTINGS.enablePremove,
      reviewDepth:
        typeof parsed.reviewDepth === 'number' &&
        (REVIEW_DEPTH_OPTIONS as readonly number[]).includes(parsed.reviewDepth)
          ? (parsed.reviewDepth as (typeof REVIEW_DEPTH_OPTIONS)[number])
          : DEFAULT_SETTINGS.reviewDepth,
      brilliantSensitivity:
        parsed.brilliantSensitivity &&
        parsed.brilliantSensitivity in BRILLIANT_SENSITIVITY_OPTIONS
          ? parsed.brilliantSensitivity
          : DEFAULT_SETTINGS.brilliantSensitivity,
      aiReview: {
        enabled:
          typeof parsed.aiReview?.enabled === 'boolean'
            ? parsed.aiReview.enabled
            : DEFAULT_AI_REVIEW_SETTINGS.enabled,
        endpoint:
          typeof parsed.aiReview?.endpoint === 'string' && parsed.aiReview.endpoint.trim()
            ? parsed.aiReview.endpoint.trim()
            : DEFAULT_AI_REVIEW_SETTINGS.endpoint,
        apiKey:
          typeof parsed.aiReview?.apiKey === 'string' ? parsed.aiReview.apiKey : '',
        model:
          typeof parsed.aiReview?.model === 'string' && parsed.aiReview.model.trim()
            ? parsed.aiReview.model.trim()
            : DEFAULT_AI_REVIEW_SETTINGS.model,
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveUserSettings(settings: UserSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}
