/** Código de error de PostgreSQL para violación de restricción única. */
const UNIQUE_VIOLATION = '23505';

export function isUniqueViolation(error: unknown, depth = 0): boolean {
  if (typeof error !== 'object' || error === null || depth > 4) {
    return false;
  }

  const record = error as { code?: unknown; cause?: unknown };

  if (record.code === UNIQUE_VIOLATION) {
    return true;
  }

  return record.cause !== undefined && isUniqueViolation(record.cause, depth + 1);
}
