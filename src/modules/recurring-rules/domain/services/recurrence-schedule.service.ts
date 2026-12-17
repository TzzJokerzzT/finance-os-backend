import {
  addCalendarDays,
  addCalendarMonths,
  getZonedParts,
  type ZonedDateParts,
  zonedPartsToUtc,
} from '../../../../shared/domain/zoned-date.js';
import type { RecurringFrequency } from '../entities/recurring-rule.js';

export const RecurrenceScheduleService = {
  nextOccurrence(
    current: Date,
    frequency: RecurringFrequency,
    intervalDays: number | null,
    timeZone: string,
  ): Date {
    const local = getZonedParts(current, timeZone);
    let nextLocal: ZonedDateParts;

    switch (frequency) {
      case 'DAILY':
        nextLocal = addCalendarDays(local, 1);
        break;
      case 'WEEKLY':
        nextLocal = addCalendarDays(local, 7);
        break;
      case 'BIWEEKLY':
        nextLocal = addCalendarDays(local, 14);
        break;
      case 'MONTHLY':
        nextLocal = addCalendarMonths(local, 1);
        break;
      case 'QUARTERLY':
        nextLocal = addCalendarMonths(local, 3);
        break;
      case 'YEARLY':
        nextLocal = addCalendarMonths(local, 12);
        break;
      case 'CUSTOM':
        nextLocal = addCalendarDays(local, intervalDays ?? 1);
        break;
    }

    return zonedPartsToUtc(nextLocal, timeZone);
  },
};
