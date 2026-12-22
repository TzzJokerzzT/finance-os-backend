import { formatLocalDate, getZonedParts } from '../../../../shared/domain/zoned-date.js';

const CURRENCY_FORMATTER_CACHE = new Map<string, Intl.NumberFormat>();
const INTEGER_FORMATTER = new Intl.NumberFormat('es-CO', {
  maximumFractionDigits: 0,
});
const PERCENT_FORMATTER = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function getCurrencyFormatter(currency: string): Intl.NumberFormat | null {
  const normalized = currency.trim().toUpperCase();
  const cached = CURRENCY_FORMATTER_CACHE.get(normalized);
  if (cached) {
    return cached;
  }

  try {
    const formatter = new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: normalized,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    CURRENCY_FORMATTER_CACHE.set(normalized, formatter);
    return formatter;
  } catch {
    return null;
  }
}

/**
 * Convierte unidades menores enteras (centavos) a unidades principales decimales para
 * visualización en Excel/PDF.
 */
export function minorUnitsToMajor(amountMinor: number | bigint): number {
  return Number(amountMinor) / 100;
}

/**
 * Formatea un monto en unidades menores respetando moneda y configuración regional `es-CO`.
 */
export function formatCurrencyEsCo(amountMinor: number | bigint, currency: string): string {
  const major = minorUnitsToMajor(amountMinor);
  const formatter = getCurrencyFormatter(currency);
  if (!formatter) {
    return `${currency.toUpperCase()} ${PERCENT_FORMATTER.format(major)}`;
  }

  // Normaliza NBSP (\u00a0 / \u202f) a espacio regular para legibilidad uniforme en PDF/XLSX.
  return formatter.format(major).replace(/[\u00a0\u202f]/g, ' ');
}

export function formatIntegerEsCo(value: number): string {
  return INTEGER_FORMATTER.format(Math.trunc(value));
}

export function formatPercentEsCo(value: number): string {
  return `${PERCENT_FORMATTER.format(value)}%`;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatDateInTimezone(value: Date | string, timezone: string): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  const parts = getZonedParts(date, timezone);
  return formatLocalDate(parts.year, parts.month, parts.day);
}

export function formatDateTimeInTimezone(value: Date | string, timezone: string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  const parts = getZonedParts(date, timezone);
  return `${formatLocalDate(parts.year, parts.month, parts.day)} ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

const EXCEL_FORBIDDEN_SHEET_CHARS = /[\\/?*[\]:]/g;

/**
 * Sanitiza nombres de hojas Excel (máximo 31 caracteres, sin caracteres prohibidos y únicos).
 */
export function sanitizeWorksheetName(rawName: string, usedNames: Set<string>): string {
  const cleaned = rawName.replace(EXCEL_FORBIDDEN_SHEET_CHARS, ' ').replace(/\s+/g, ' ').trim();
  const base = (cleaned.length > 0 ? cleaned : 'Hoja').slice(0, 31);

  if (!usedNames.has(base.toLowerCase())) {
    usedNames.add(base.toLowerCase());
    return base;
  }

  for (let suffix = 2; suffix < 100; suffix += 1) {
    const tag = ` (${suffix})`;
    const candidate = `${base.slice(0, 31 - tag.length)}${tag}`;
    if (!usedNames.has(candidate.toLowerCase())) {
      usedNames.add(candidate.toLowerCase());
      return candidate;
    }
  }

  const fallback = `Hoja_${usedNames.size + 1}`.slice(0, 31);
  usedNames.add(fallback.toLowerCase());
  return fallback;
}
