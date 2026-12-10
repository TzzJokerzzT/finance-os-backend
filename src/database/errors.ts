/** Código de error de PostgreSQL para violación de restricción única. */
const UNIQUE_VIOLATION = '23505';

export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  return (error as { code?: unknown }).code === UNIQUE_VIOLATION;
}
