import type {
  AccentColorId,
  BoardThemeId,
  MoveInputMode,
  PieceStyleId,
  UserSettings,
} from '../types/chess';

const STORAGE_KEY = 'flint_chess_settings_v1';

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'light',
  boardTheme: 'lichess-brown',
  pieceStyle: 'cburnett',
  accentColor: 'olive',
  showEngineArrows: true,
  showOpponentTheme: true,
  moveInputMode: 'both',
};

export interface MoveInputModeOption {
  id: MoveInputMode;
  name: string;
}

export const MOVE_INPUT_MODES: Record<MoveInputMode, MoveInputModeOption> = {
  click: { id: 'click', name: '点击走子' },
  drag: { id: 'drag', name: '拖动走子' },
  both: { id: 'both', name: '两者均可' },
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
    name: '经典棕',
    light: '#f0d9b5',
    dark: '#b58863',
    coordOnLight: '#9e7552',
    coordOnDark: '#f0d9b5',
    lastMove: 'rgba(155, 199, 0, 0.41)',
  },
  'forest-green': {
    id: 'forest-green',
    name: '森林绿',
    light: '#eeeed2',
    dark: '#769656',
    coordOnLight: '#5a773d',
    coordOnDark: '#eeeed2',
    lastMove: 'rgba(246, 246, 105, 0.52)',
  },
  'slate-blue': {
    id: 'slate-blue',
    name: '石板蓝',
    light: '#dee3e6',
    dark: '#8ca2ad',
    coordOnLight: '#607784',
    coordOnDark: '#dee3e6',
    lastMove: 'rgba(155, 199, 0, 0.42)',
  },
  'soft-walnut': {
    id: 'soft-walnut',
    name: '柔和灰木纹',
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
  olive: {
    id: 'olive',
    name: '橄榄绿',
    primary: '#629924',
    hover: '#53841d',
  },
  indigo: {
    id: 'indigo',
    name: '深邃靛蓝',
    primary: '#4f5bd5',
    hover: '#3f4bc2',
  },
  amber: {
    id: 'amber',
    name: '琥珀棕',
    primary: '#b86f18',
    hover: '#9d5d12',
  },
  teal: {
    id: 'teal',
    name: '石板青',
    primary: '#1f7a8c',
    hover: '#186372',
  },
};

export function loadUserSettings(): UserSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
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
      accentColor:
        parsed.accentColor && parsed.accentColor in ACCENT_COLORS
          ? parsed.accentColor
          : DEFAULT_SETTINGS.accentColor,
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
