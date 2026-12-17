import * as v from 'valibot';
import { THEME_PREFERENCES } from '../../domain/entities/user-preferences.js';

function isValidTimeZone(value: string): boolean {
  try {
    Intl.DateTimeFormat('es-CO', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const currencyCode = v.pipe(
  v.string('La moneda debe ser texto.'),
  v.trim(),
  v.toUpperCase(),
  v.regex(/^[A-Z]{3}$/, 'La moneda debe tener un código ISO de 3 letras (ej. COP, USD).'),
);

const timezone = v.pipe(
  v.string('La zona horaria debe ser texto.'),
  v.trim(),
  v.minLength(1, 'La zona horaria no puede estar vacía.'),
  v.maxLength(64, 'La zona horaria no puede superar los 64 caracteres.'),
  v.check(isValidTimeZone, 'La zona horaria IANA no es válida (ej. America/Bogota).'),
);

const workspaceName = v.pipe(
  v.string('El nombre debe ser texto.'),
  v.trim(),
  v.minLength(2, 'El nombre del espacio debe tener al menos 2 caracteres.'),
  v.maxLength(80, 'El nombre del espacio no puede superar los 80 caracteres.'),
);

export const updateWorkspaceSchema = v.pipe(
  v.object({
    name: v.optional(workspaceName),
    baseCurrency: v.optional(currencyCode),
    timezone: v.optional(timezone),
  }),
  v.check(
    (input) =>
      input.name !== undefined || input.baseCurrency !== undefined || input.timezone !== undefined,
    'Debes enviar al menos un campo para actualizar el espacio de trabajo.',
  ),
);

export type UpdateWorkspaceRequest = v.InferOutput<typeof updateWorkspaceSchema>;

export const updatePreferencesSchema = v.pipe(
  v.object({
    defaultCurrency: v.optional(currencyCode),
    timezone: v.optional(timezone),
    theme: v.optional(v.picklist(THEME_PREFERENCES, 'El tema debe ser light, dark o system.')),
  }),
  v.check(
    (input) =>
      input.defaultCurrency !== undefined ||
      input.timezone !== undefined ||
      input.theme !== undefined,
    'Debes enviar al menos un campo para actualizar las preferencias.',
  ),
);

export type UpdatePreferencesRequest = v.InferOutput<typeof updatePreferencesSchema>;
