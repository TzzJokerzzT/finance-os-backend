import type { RecurringFrequency } from '../entities/recurring-rule.js';

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const lookup = (type: string): number => {
    const raw = parts.find((p) => p.type === type)?.value ?? '0';
    return Number(raw);
  };

  const hour = lookup('hour');
  return {
    year: lookup('year'),
    month: lookup('month'),
    day: lookup('day'),
    hour: hour === 24 ? 0 : hour,
    minute: lookup('minute'),
    second: lookup('second'),
  };
}

function getTimezoneOffsetMs(date: Date, timeZone: string): number {
  const zoned = getZonedParts(date, timeZone);
  const asUtc = Date.UTC(
    zoned.year,
    zoned.month - 1,
    zoned.day,
    zoned.hour,
    zoned.minute,
    zoned.second,
  );
  const truncatedUtc = Math.floor(date.getTime() / 1000) * 1000;
  return asUtc - truncatedUtc;
}

function zonedPartsToUtc(parts: ZonedParts, timeZone: string): Date {
  const wallUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  let guess = new Date(wallUtcMs);
  const offset1 = getTimezoneOffsetMs(guess, timeZone);
  guess = new Date(wallUtcMs - offset1);
  const offset2 = getTimezoneOffsetMs(guess, timeZone);
  if (offset2 !== offset1) {
    guess = new Date(wallUtcMs - offset2);
  }

  return guess;
}

function addCalendarDays(parts: ZonedParts, days: number): ZonedParts {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

function addCalendarMonths(parts: ZonedParts, months: number): ZonedParts {
  const totalMonths = parts.year * 12 + (parts.month - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthZero = ((totalMonths % 12) + 12) % 12;
  const lastDayOfMonth = new Date(Date.UTC(targetYear, targetMonthZero + 1, 0)).getUTCDate();

  return {
    year: targetYear,
    month: targetMonthZero + 1,
    day: Math.min(parts.day, lastDayOfMonth),
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

export const RecurrenceScheduleService = {
  nextOccurrence(
    current: Date,
    frequency: RecurringFrequency,
    intervalDays: number | null,
    timeZone: string,
  ): Date {
    const local = getZonedParts(current, timeZone);
    let nextLocal: ZonedParts;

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
