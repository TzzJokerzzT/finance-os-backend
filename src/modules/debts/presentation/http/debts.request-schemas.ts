import * as v from 'valibot';
import {
  DEBT_FREQUENCIES,
  DEBT_STATUSES,
  DEBT_TYPES,
  INTEREST_METHODS,
} from '../../domain/entities/debt.js';

const uuidString = v.pipe(v.string('Debe ser texto.'), v.uuid('Debe ser un UUID válido.'));

const safePositiveInt = v.pipe(
  v.number('El monto debe ser un entero en unidades menores.'),
  v.integer('No se permiten decimales; usa unidades menores enteras.'),
  v.safeInteger('El monto excede el rango seguro.'),
  v.minValue(1, 'El monto debe ser mayor a cero.'),
);

const safeNonNegativeInt = v.pipe(
  v.number('El monto debe ser un entero en unidades menores.'),
  v.integer('No se permiten decimales; usa unidades menores enteras.'),
  v.safeInteger('El monto excede el rango seguro.'),
  v.minValue(0, 'El monto no puede ser negativo.'),
);

const isoDate = v.pipe(
  v.string('La fecha debe estar en formato ISO 8601.'),
  v.isoTimestamp('La fecha debe ser un timestamp ISO 8601 válido.'),
  v.transform((value) => new Date(value)),
);

const shortLabel = v.pipe(
  v.string('El valor debe ser texto.'),
  v.trim(),
  v.minLength(2, 'Debe tener al menos 2 caracteres.'),
  v.maxLength(80, 'No puede superar los 80 caracteres.'),
);

const optionalNotes = v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(1000))));

export const listDebtsQuerySchema = v.object({
  status: v.optional(v.picklist(DEBT_STATUSES, 'Estado de deuda inválido.')),
});
export type ListDebtsQuery = v.InferOutput<typeof listDebtsQuerySchema>;

export const createDebtSchema = v.object({
  name: shortLabel,
  creditor: shortLabel,
  type: v.picklist(DEBT_TYPES, 'Tipo de deuda inválido.'),
  currency: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.transform((value) => value.toUpperCase()),
      v.regex(/^[A-Z]{3}$/, 'La moneda debe tener 3 letras ISO.'),
    ),
  ),
  initialPrincipal: safePositiveInt,
  annualRateBps: v.pipe(
    v.number('La tasa anual en puntos básicos debe ser entera.'),
    v.integer('La tasa anual en puntos básicos debe ser entera.'),
    v.minValue(0, 'La tasa no puede ser negativa.'),
    v.maxValue(50_000, 'La tasa no puede superar 50000 bps (500%).'),
  ),
  interestMethod: v.picklist(INTEREST_METHODS, 'Método de interés inválido.'),
  installmentAmount: v.optional(v.nullable(safePositiveInt)),
  frequency: v.optional(v.picklist(DEBT_FREQUENCIES, 'Frecuencia de pago inválida.'), 'MONTHLY'),
  totalInstallments: v.pipe(
    v.number('El número de cuotas debe ser entero.'),
    v.integer('El número de cuotas debe ser entero.'),
    v.minValue(1, 'Mínimo 1 cuota.'),
    v.maxValue(600, 'Máximo 600 cuotas.'),
  ),
  startDate: isoDate,
  nextDueDate: v.optional(isoDate),
  notes: optionalNotes,
});
export type CreateDebtRequest = v.InferOutput<typeof createDebtSchema>;

export const updateDebtSchema = v.pipe(
  v.object({
    name: v.optional(shortLabel),
    creditor: v.optional(shortLabel),
    status: v.optional(v.picklist(['ACTIVE', 'CANCELLED'], 'Solo se permite ACTIVE o CANCELLED.')),
    notes: optionalNotes,
  }),
  v.check(
    (input) =>
      input.name !== undefined ||
      input.creditor !== undefined ||
      input.status !== undefined ||
      input.notes !== undefined,
    'Debes enviar al menos un campo para actualizar la deuda.',
  ),
);
export type UpdateDebtRequest = v.InferOutput<typeof updateDebtSchema>;

export const registerDebtPaymentSchema = v.object({
  sourceAccountId: uuidString,
  principalAmount: safeNonNegativeInt,
  interestAmount: v.optional(safeNonNegativeInt, 0),
  insuranceAmount: v.optional(safeNonNegativeInt, 0),
  feesAmount: v.optional(safeNonNegativeInt, 0),
  occurredAt: isoDate,
  notes: optionalNotes,
  idempotencyKey: v.optional(
    v.nullable(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(128))),
  ),
});
export type RegisterDebtPaymentRequest = v.InferOutput<typeof registerDebtPaymentSchema>;

export const simulateDebtSchema = v.object({
  strategy: v.optional(
    v.picklist(['REDUCE_TERM', 'REDUCE_PAYMENT'], 'Estrategia inválida.'),
    'REDUCE_TERM',
  ),
  oneTimeExtraAmount: v.optional(safeNonNegativeInt, 0),
  recurringExtraAmount: v.optional(safeNonNegativeInt, 0),
  applyAtInstallment: v.optional(
    v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(600)),
    1,
  ),
});
export type SimulateDebtRequest = v.InferOutput<typeof simulateDebtSchema>;
