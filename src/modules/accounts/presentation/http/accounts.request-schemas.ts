import * as v from 'valibot';
import { ACCOUNT_TYPES } from '../../domain/entities/account.js';

const optionalBooleanQuery = v.optional(
  v.pipe(
    v.picklist(['true', 'false'], 'Debe ser true o false.'),
    v.transform((value) => value === 'true'),
  ),
);

function intQuery(fallback: number, min: number, max: number) {
  return v.optional(
    v.pipe(
      v.string(),
      v.transform((value) => Number(value)),
      v.check((value) => Number.isInteger(value), 'Debe ser un número entero.'),
      v.check((value) => value >= min && value <= max, `Debe estar entre ${min} y ${max}.`),
    ),
    String(fallback),
  );
}

export const listAccountsQuerySchema = v.object({
  type: v.optional(v.picklist(ACCOUNT_TYPES, 'Tipo de cuenta inválido.')),
  includeInactive: optionalBooleanQuery,
  limit: intQuery(20, 1, 100),
  offset: intQuery(0, 0, 100_000),
});

export type ListAccountsQuery = v.InferOutput<typeof listAccountsQuerySchema>;

const safeInt = v.pipe(
  v.number('Debe ser un número entero en unidades menores.'),
  v.integer('No se permiten decimales; usa unidades menores enteras.'),
  v.safeInteger('El monto excede el rango seguro.'),
);

const optionalDateString = v.optional(
  v.pipe(
    v.string('La fecha debe estar en formato ISO 8601.'),
    v.isoTimestamp('La fecha debe ser un timestamp ISO 8601 válido.'),
    v.transform((value) => new Date(value)),
  ),
);

const accountName = v.pipe(
  v.string('El nombre de la cuenta es obligatorio.'),
  v.trim(),
  v.minLength(2, 'El nombre de la cuenta debe tener al menos 2 caracteres.'),
  v.maxLength(80, 'El nombre de la cuenta no puede superar los 80 caracteres.'),
);

const dayOfMonth = v.pipe(
  v.number('Debe ser un día del mes.'),
  v.integer('El día debe ser entero.'),
  v.minValue(1, 'El día debe estar entre 1 y 31.'),
  v.maxValue(31, 'El día debe estar entre 1 y 31.'),
);

export const createAccountSchema = v.object({
  name: accountName,
  institution: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(80)))),
  type: v.picklist(ACCOUNT_TYPES, 'Tipo de cuenta no soportado.'),
  currency: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.toUpperCase(),
      v.regex(/^[A-Z]{3}$/, 'La moneda debe tener 3 letras ISO.'),
    ),
  ),
  initialBalance: v.optional(safeInt),
  openedAt: optionalDateString,
  creditLimit: v.optional(
    v.nullable(v.pipe(safeInt, v.minValue(1, 'El cupo debe ser mayor a 0.'))),
  ),
  billingDay: v.optional(v.nullable(dayOfMonth)),
  paymentDueDay: v.optional(v.nullable(dayOfMonth)),
});

export type CreateAccountRequest = v.InferOutput<typeof createAccountSchema>;

export const updateAccountSchema = v.pipe(
  v.object({
    name: v.optional(accountName),
    institution: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(80)))),
    isActive: v.optional(v.boolean('isActive debe ser booleano.')),
    creditLimit: v.optional(v.pipe(safeInt, v.minValue(1, 'El cupo debe ser mayor a 0.'))),
    billingDay: v.optional(v.nullable(dayOfMonth)),
    paymentDueDay: v.optional(v.nullable(dayOfMonth)),
  }),
  v.check(
    (input) =>
      input.name !== undefined ||
      input.institution !== undefined ||
      input.isActive !== undefined ||
      input.creditLimit !== undefined ||
      input.billingDay !== undefined ||
      input.paymentDueDay !== undefined,
    'Debes enviar al menos un campo para actualizar la cuenta.',
  ),
);

export type UpdateAccountRequest = v.InferOutput<typeof updateAccountSchema>;
