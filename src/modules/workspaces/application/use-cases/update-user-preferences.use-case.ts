import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import {
  DEFAULT_USER_PREFERENCES,
  type UserPreferences,
} from '../../domain/entities/user-preferences.js';
import type {
  UpdateUserPreferencesInput,
  UserPreferencesRepository,
} from '../../domain/ports/user-preferences.repository.js';

export class UpdateUserPreferencesUseCase {
  constructor(
    private readonly preferences: UserPreferencesRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: UpdateUserPreferencesInput): Promise<UserPreferences> {
    const current = (await this.preferences.findByUserId(input.userId)) ?? DEFAULT_USER_PREFERENCES;

    const merged: UserPreferences = {
      defaultCurrency: input.defaultCurrency ?? current.defaultCurrency,
      timezone: input.timezone ?? current.timezone,
      theme: input.theme ?? current.theme,
    };

    return this.preferences.upsertForUser(input.userId, merged, this.clock.now());
  }
}
