import { DomainError } from './domain-error.js';
import {
  addCalendarDays,
  daysInMonth,
  diffLocalCalendarDays,
  endOfLocalDay,
  formatLocalDate,
  getZonedParts,
  isoDayOfWeek,
  isValidTimeZone,
  startOfLocalDay,
} from './zoned-date.js';

export const PERIOD_PRESETS = [
  'TODAY',
  'THIS_WEEK',
  'THIS_MONTH',
  'LAST_MONTH',
  'CURRENT_QUARTER',
  'CURRENT_YEAR',
  'CUSTOM',
] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export interface LocalCalendarDate {
  year: number;
  month: number;
  day: number;
}

export interface ResolvedPeriod {
  preset: PeriodPreset;
  timezone: string;
  from: Date;
  to: Date;
  fromLocalDate: string;
  toLocalDate: string;
  startLocal: LocalCalendarDate;
  endLocal: LocalCalendarDate;
  daysCount: number;
}

export interface ResolvedPeriodView {
  preset: PeriodPreset;
  timezone: string;
  from: string;
  to: string;
  fromLocalDate: string;
  toLocalDate: string;
  daysCount: number;
}

export interface ResolvePeriodInput {
  preset?: PeriodPreset;
  from?: Date | string;
  to?: Date | string;
  timezone: string;
  now: Date;
}

export class InvalidPeriodRangeError extends DomainError {
  readonly code = 'INVALID_PERIOD_RANGE';

  constructor(message = 'El periodo o rango de fechas indicado no es válido.') {
    super(message);
  }
}

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_CUSTOM_RANGE_DAYS = 3665;

function parseDateOnly(raw: string): LocalCalendarDate | null {
  const match = DATE_ONLY_REGEX.exec(raw.trim());
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12) {
    throw new InvalidPeriodRangeError(`La fecha '${raw}' tiene un mes inválido.`);
  }

  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    throw new InvalidPeriodRangeError(`La fecha '${raw}' no existe en el calendario.`);
  }

  return { year, month, day };
}

function parseBound(
  value: Date | string,
  edge: 'start' | 'end',
  timezone: string,
): { instant: Date; local: LocalCalendarDate } {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new InvalidPeriodRangeError('La fecha proporcionada no es válida.');
    }
    const parts = getZonedParts(value, timezone);
    return {
      instant: value,
      local: { year: parts.year, month: parts.month, day: parts.day },
    };
  }

  const trimmed = value.trim();
  const dateOnly = parseDateOnly(trimmed);
  if (dateOnly) {
    const instant =
      edge === 'start'
        ? startOfLocalDay(dateOnly.year, dateOnly.month, dateOnly.day, timezone)
        : endOfLocalDay(dateOnly.year, dateOnly.month, dateOnly.day, timezone);
    return { instant, local: dateOnly };
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new InvalidPeriodRangeError(`La fecha '${value}' no tiene un formato ISO 8601 válido.`);
  }

  const parts = getZonedParts(parsed, timezone);
  return {
    instant: parsed,
    local: { year: parts.year, month: parts.month, day: parts.day },
  };
}

function buildFromLocalDates(
  preset: PeriodPreset,
  timezone: string,
  startLocal: LocalCalendarDate,
  endLocal: LocalCalendarDate,
): ResolvedPeriod {
  const from = startOfLocalDay(startLocal.year, startLocal.month, startLocal.day, timezone);
  const to = endOfLocalDay(endLocal.year, endLocal.month, endLocal.day, timezone);
  return {
    preset,
    timezone,
    from,
    to,
    fromLocalDate: formatLocalDate(startLocal.year, startLocal.month, startLocal.day),
    toLocalDate: formatLocalDate(endLocal.year, endLocal.month, endLocal.day),
    startLocal,
    endLocal,
    daysCount: diffLocalCalendarDays(startLocal, endLocal),
  };
}

/**
 * Punto único de verdad para resolver periodos analíticos en la zona horaria del workspace.
 */
export const PeriodResolverService = {
  resolve(input: ResolvePeriodInput): ResolvedPeriod {
    const timezone = input.timezone.trim();
    if (!isValidTimeZone(timezone)) {
      throw new InvalidPeriodRangeError(`La zona horaria '${input.timezone}' no es válida.`);
    }

    const hasFrom = input.from !== undefined;
    const hasTo = input.to !== undefined;
    const preset: PeriodPreset = input.preset ?? (hasFrom || hasTo ? 'CUSTOM' : 'THIS_MONTH');

    if (preset === 'CUSTOM') {
      if (!hasFrom || !hasTo || input.from === undefined || input.to === undefined) {
        throw new InvalidPeriodRangeError('El periodo CUSTOM requiere ambos parámetros from y to.');
      }

      const start = parseBound(input.from, 'start', timezone);
      const end = parseBound(input.to, 'end', timezone);

      if (start.instant.getTime() > end.instant.getTime()) {
        throw new InvalidPeriodRangeError(
          'El rango de fechas está invertido: from debe ser menor o igual a to.',
        );
      }

      const daysCount = Math.max(1, diffLocalCalendarDays(start.local, end.local));
      if (daysCount > MAX_CUSTOM_RANGE_DAYS) {
        throw new InvalidPeriodRangeError(
          `El rango personalizado no puede exceder ${MAX_CUSTOM_RANGE_DAYS} días.`,
        );
      }

      return {
        preset: 'CUSTOM',
        timezone,
        from: start.instant,
        to: end.instant,
        fromLocalDate: formatLocalDate(start.local.year, start.local.month, start.local.day),
        toLocalDate: formatLocalDate(end.local.year, end.local.month, end.local.day),
        startLocal: start.local,
        endLocal: end.local,
        daysCount,
      };
    }

    if (hasFrom || hasTo) {
      throw new InvalidPeriodRangeError(
        'Los parámetros from y to solo aplican cuando preset es CUSTOM o se omite.',
      );
    }

    const today = getZonedParts(input.now, timezone);
    const todayLocal: LocalCalendarDate = {
      year: today.year,
      month: today.month,
      day: today.day,
    };

    switch (preset) {
      case 'TODAY':
        return buildFromLocalDates('TODAY', timezone, todayLocal, todayLocal);

      case 'THIS_WEEK': {
        const dow = isoDayOfWeek(today.year, today.month, today.day);
        const monday = addCalendarDays(today, -(dow - 1));
        const sunday = addCalendarDays(monday, 6);
        return buildFromLocalDates(
          'THIS_WEEK',
          timezone,
          { year: monday.year, month: monday.month, day: monday.day },
          { year: sunday.year, month: sunday.month, day: sunday.day },
        );
      }

      case 'THIS_MONTH': {
        const lastDay = daysInMonth(today.year, today.month);
        return buildFromLocalDates(
          'THIS_MONTH',
          timezone,
          { year: today.year, month: today.month, day: 1 },
          { year: today.year, month: today.month, day: lastDay },
        );
      }

      case 'LAST_MONTH': {
        const prevMonth = today.month === 1 ? 12 : today.month - 1;
        const prevYear = today.month === 1 ? today.year - 1 : today.year;
        const lastDay = daysInMonth(prevYear, prevMonth);
        return buildFromLocalDates(
          'LAST_MONTH',
          timezone,
          { year: prevYear, month: prevMonth, day: 1 },
          { year: prevYear, month: prevMonth, day: lastDay },
        );
      }

      case 'CURRENT_QUARTER': {
        const qStartMonth = Math.floor((today.month - 1) / 3) * 3 + 1;
        const qEndMonth = qStartMonth + 2;
        const lastDay = daysInMonth(today.year, qEndMonth);
        return buildFromLocalDates(
          'CURRENT_QUARTER',
          timezone,
          { year: today.year, month: qStartMonth, day: 1 },
          { year: today.year, month: qEndMonth, day: lastDay },
        );
      }

      case 'CURRENT_YEAR':
        return buildFromLocalDates(
          'CURRENT_YEAR',
          timezone,
          { year: today.year, month: 1, day: 1 },
          { year: today.year, month: 12, day: 31 },
        );
    }
  },

  toView(period: ResolvedPeriod): ResolvedPeriodView {
    return {
      preset: period.preset,
      timezone: period.timezone,
      from: period.from.toISOString(),
      to: period.to.toISOString(),
      fromLocalDate: period.fromLocalDate,
      toLocalDate: period.toLocalDate,
      daysCount: period.daysCount,
    };
  },
} as const;
