import {
  DEFAULT_USER_PREFERENCES,
  type UserPreferences,
} from '../../domain/entities/user-preferences.js';
import type { UserPreferencesRepository } from '../../domain/ports/user-preferences.repository.js';

export class GetUserPreferencesUseCase {
  constructor(private readonly preferences: UserPreferencesRepository) {}

  async execute(input: { userId: string }): Promise<UserPreferences> {
    const existing = await this.preferences.findByUserId(input.userId);

    return existing ?? { ...DEFAULT_USER_PREFERENCES };
  }
}
