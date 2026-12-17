import { describe, expect, it } from 'vitest';
import { RecurrenceScheduleService } from '../../src/modules/recurring-rules/domain/services/recurrence-schedule.service.js';

describe('RecurrenceScheduleService (dominio con zona horaria)', () => {
  it('calcula todas las frecuencias preservando hora local en zona horaria IANA', () => {
    const start = new Date('2026-01-15T15:00:00.000Z'); // 10:00 en America/Bogota

    expect(
      RecurrenceScheduleService.nextOccurrence(
        start,
        'DAILY',
        null,
        'America/Bogota',
      ).toISOString(),
    ).toBe('2026-01-16T15:00:00.000Z');
    expect(
      RecurrenceScheduleService.nextOccurrence(
        start,
        'WEEKLY',
        null,
        'America/Bogota',
      ).toISOString(),
    ).toBe('2026-01-22T15:00:00.000Z');
    expect(
      RecurrenceScheduleService.nextOccurrence(
        start,
        'BIWEEKLY',
        null,
        'America/Bogota',
      ).toISOString(),
    ).toBe('2026-01-29T15:00:00.000Z');
    expect(
      RecurrenceScheduleService.nextOccurrence(
        start,
        'MONTHLY',
        null,
        'America/Bogota',
      ).toISOString(),
    ).toBe('2026-02-15T15:00:00.000Z');
    expect(
      RecurrenceScheduleService.nextOccurrence(
        start,
        'QUARTERLY',
        null,
        'America/Bogota',
      ).toISOString(),
    ).toBe('2026-04-15T15:00:00.000Z');
    expect(
      RecurrenceScheduleService.nextOccurrence(
        start,
        'YEARLY',
        null,
        'America/Bogota',
      ).toISOString(),
    ).toBe('2027-01-15T15:00:00.000Z');
    expect(
      RecurrenceScheduleService.nextOccurrence(start, 'CUSTOM', 10, 'America/Bogota').toISOString(),
    ).toBe('2026-01-25T15:00:00.000Z');
  });

  it('ajusta fin de mes (31 -> 28/29) y preserva hora local ante cambios DST', () => {
    const jan31 = new Date('2026-01-31T15:00:00.000Z');
    expect(
      RecurrenceScheduleService.nextOccurrence(
        jan31,
        'MONTHLY',
        null,
        'America/Bogota',
      ).toISOString(),
    ).toBe('2026-02-28T15:00:00.000Z');

    // En New York (EST -> EDT el 2026-03-08), 09:00 local pasa de 14:00Z a 13:00Z
    const nyWinter = new Date('2026-03-07T14:00:00.000Z');
    const nyNextDay = RecurrenceScheduleService.nextOccurrence(
      nyWinter,
      'DAILY',
      null,
      'America/New_York',
    );
    expect(nyNextDay.toISOString()).toBe('2026-03-08T13:00:00.000Z');
  });
});
