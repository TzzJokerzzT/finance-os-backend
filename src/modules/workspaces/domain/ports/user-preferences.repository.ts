import type { ThemePreference, UserPreferences } from '../entities/user-preferences.js';

export interface UpdateUserPreferencesInput {
  userId: string;
  defaultCurrency?: string;
  timezone?: string;
  theme?: ThemePreference;
}

export interface UserPreferencesRepository {
  findByUserId(userId: string): Promise<UserPreferences | null>;
  upsertForUser(
    userId: string,
    preferences: UserPreferences,
    updatedAt: Date,
  ): Promise<UserPreferences>;
}

export const USER_PREFERENCES_REPOSITORY = Symbol('USER_PREFERENCES_REPOSITORY');
