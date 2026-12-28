import { createContext, useContext } from 'react';

export type PaletteId = 'forest' | 'ocean' | 'terracotta' | 'plum' | 'graphite';

export interface PaletteOption {
  id: PaletteId;
  label: string;
  swatch: string;
  light: {
    primary: string;
    primarySoft: string;
    onPrimary: string;
  };
  dark: {
    primary: string;
    primarySoft: string;
    onPrimary: string;
  };
}

export const PALETTE_OPTIONS: PaletteOption[] = [
  {
    id: 'forest',
    label: 'Hutan',
    swatch: '#0F5C4D',
    light: { primary: '#0F5C4D', primarySoft: '#E3F0EC', onPrimary: '#FFFFFF' },
    dark: { primary: '#31A88E', primarySoft: '#16352E', onPrimary: '#081713' },
  },
  {
    id: 'ocean',
    label: 'Laut',
    swatch: '#1B5E8A',
    light: { primary: '#1B5E8A', primarySoft: '#E4EFF6', onPrimary: '#FFFFFF' },
    dark: { primary: '#5AA4D6', primarySoft: '#162C3B', onPrimary: '#07141E' },
  },
  {
    id: 'terracotta',
    label: 'Bata',
    swatch: '#A84A2F',
    light: { primary: '#A84A2F', primarySoft: '#F8EAE5', onPrimary: '#FFFFFF' },
    dark: { primary: '#E07F63', primarySoft: '#382019', onPrimary: '#1A0B07' },
  },
  {
    id: 'plum',
    label: 'Senja',
    swatch: '#63408C',
    light: { primary: '#63408C', primarySoft: '#EFEAF5', onPrimary: '#FFFFFF' },
    dark: { primary: '#B18EE0', primarySoft: '#281F36', onPrimary: '#140C1F' },
  },
  {
    id: 'graphite',
    label: 'Grafit',
    swatch: '#2C3834',
    light: { primary: '#2C3834', primarySoft: '#E7EBE9', onPrimary: '#FFFFFF' },
    dark: { primary: '#CBD5D1', primarySoft: '#252E2B', onPrimary: '#111715' },
  },
];

export interface ThemePalette {
  mode: 'light' | 'dark';
  paletteId: PaletteId;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  income: string;
  incomeSoft: string;
  expense: string;
  expenseSoft: string;
  warning: string;
  warningSoft: string;
  transfer: string;
  transferSoft: string;
  scrim: string;
  tabBarBg: string;
}

export function buildTheme(mode: 'light' | 'dark', paletteId: PaletteId = 'forest'): ThemePalette {
  const opt = PALETTE_OPTIONS.find((p) => p.id === paletteId) ?? PALETTE_OPTIONS[0];
  const accent = mode === 'dark' ? opt.dark : opt.light;

  if (mode === 'dark') {
    return {
      mode: 'dark',
      paletteId: opt.id,
      bg: '#0E1211',
      surface: '#161C1A',
      surfaceAlt: '#1F2724',
      border: '#28322E',
      text: '#EDF1EF',
      textSecondary: '#B1BCB7',
      textMuted: '#86948E',
      primary: accent.primary,
      primarySoft: accent.primarySoft,
      onPrimary: accent.onPrimary,
      income: '#3CB89B',
      incomeSoft: '#15342C',
      expense: '#E37467',
      expenseSoft: '#3A1E1B',
      warning: '#E5A64B',
      warningSoft: '#352713',
      transfer: '#67A8DC',
      transferSoft: '#172C3D',
      scrim: 'rgba(0, 0, 0, 0.68)',
      tabBarBg: '#131817',
    };
  }

  return {
    mode: 'light',
    paletteId: opt.id,
    bg: '#F5F6F3',
    surface: '#FFFFFF',
    surfaceAlt: '#ECEEE9',
    border: '#E2E5DF',
    text: '#131A17',
    textSecondary: '#4B5752',
    textMuted: '#65726D',
    primary: accent.primary,
    primarySoft: accent.primarySoft,
    onPrimary: accent.onPrimary,
    income: '#0F5C4D',
    incomeSoft: '#E3F0EC',
    expense: '#B43B2E',
    expenseSoft: '#FAEAE8',
    warning: '#9A5B0F',
    warningSoft: '#FCF2E2',
    transfer: '#1D5683',
    transferSoft: '#E6F0F7',
    scrim: 'rgba(13, 18, 16, 0.5)',
    tabBarBg: '#FFFFFF',
  };
}

export const LIGHT_THEME: ThemePalette = buildTheme('light', 'forest');
export const DARK_THEME: ThemePalette = buildTheme('dark', 'forest');

export type ThemeMode = 'light' | 'dark';
export const THEME_HINT_KEY = 'moneyflow-theme';

/** Syncs the splash with the last saved mode before app_meta loads from IndexedDB. */
export function readThemeModeHint(): ThemeMode {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(THEME_HINT_KEY) === 'dark'
      ? 'dark'
      : 'light';
  } catch {
    return 'light';
  }
}

export function rememberThemeMode(mode: ThemeMode): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_HINT_KEY, mode);
  } catch {
    // Storage can be unavailable (private mode/quota); app_meta stays authoritative.
  }
}

export function isPaletteId(value: string | undefined | null): value is PaletteId {
  return Boolean(value) && PALETTE_OPTIONS.some((opt) => opt.id === value);
}

export function applyThemeToDocument(theme: ThemePalette): void {
  const root = document.documentElement;
  const vars: Record<string, string> = {
    '--bg': theme.bg,
    '--surface': theme.surface,
    '--surface-alt': theme.surfaceAlt,
    '--border': theme.border,
    '--text': theme.text,
    '--text-secondary': theme.textSecondary,
    '--text-muted': theme.textMuted,
    '--primary': theme.primary,
    '--primary-soft': theme.primarySoft,
    '--on-primary': theme.onPrimary,
    '--income': theme.income,
    '--income-soft': theme.incomeSoft,
    '--expense': theme.expense,
    '--expense-soft': theme.expenseSoft,
    '--warning': theme.warning,
    '--warning-soft': theme.warningSoft,
    '--transfer': theme.transfer,
    '--transfer-soft': theme.transferSoft,
    '--scrim': theme.scrim,
    '--tabbar-bg': theme.tabBarBg,
  };
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
  root.dataset.theme = theme.mode;
  root.dataset.palette = theme.paletteId;
  root.style.colorScheme = theme.mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.mode === 'dark' ? theme.bg : theme.primary);
}

export interface ThemeContextValue {
  theme: ThemePalette;
  paletteId: PaletteId;
  reducedMotion: boolean;
  hideAmounts: boolean;
  toggleTheme: () => void;
  setPaletteId: (id: PaletteId) => void;
  openSettings: () => void;
  toggleHideAmounts: () => void;
}

export const ThemeContext = createContext<ThemeContextValue>({
  theme: LIGHT_THEME,
  paletteId: 'forest',
  reducedMotion: false,
  hideAmounts: false,
  toggleTheme: () => undefined,
  setPaletteId: () => undefined,
  openSettings: () => undefined,
  toggleHideAmounts: () => undefined,
});

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
