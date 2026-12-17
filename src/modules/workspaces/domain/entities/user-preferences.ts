export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export interface UserPreferences {
  defaultCurrency: string;
  timezone: string;
  theme: ThemePreference;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  defaultCurrency: 'COP',
  timezone: 'America/Bogota',
  theme: 'system',
};
