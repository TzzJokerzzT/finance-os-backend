export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function getZonedParts(date: Date, timeZone: string): ZonedDateParts {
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

export function getTimezoneOffsetMs(date: Date, timeZone: string): number {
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

export function zonedPartsToUtc(parts: ZonedDateParts, timeZone: string, ms = 0): Date {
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

  return ms === 0 ? guess : new Date(guess.getTime() + ms);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addCalendarDays(parts: ZonedDateParts, days: number): ZonedDateParts {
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

export function addCalendarMonths(parts: ZonedDateParts, months: number): ZonedDateParts {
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

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoDayOfWeek(year: number, month: number, day: number): number {
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

export function startOfLocalDay(year: number, month: number, day: number, timeZone: string): Date {
  return zonedPartsToUtc({ year, month, day, hour: 0, minute: 0, second: 0 }, timeZone);
}

/**
 * End of local calendar day (`23:59:59.999` local) computed as 1 ms before the start of the
 * next local day so adjacent periods have zero gap and zero overlap across DST transitions.
 */
export function endOfLocalDay(year: number, month: number, day: number, timeZone: string): Date {
  const next = addCalendarDays({ year, month, day, hour: 0, minute: 0, second: 0 }, 1);
  return new Date(startOfLocalDay(next.year, next.month, next.day, timeZone).getTime() - 1);
}

export function formatLocalDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatYearMonth(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function diffLocalCalendarDays(
  start: { year: number; month: number; day: number },
  end: { year: number; month: number; day: number },
): number {
  const startUtc = Date.UTC(start.year, start.month - 1, start.day);
  const endUtc = Date.UTC(end.year, end.month - 1, end.day);
  return Math.round((endUtc - startUtc) / 86_400_000) + 1;
}
