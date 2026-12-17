import * as v from 'valibot';
import { BUDGET_PERIOD_TYPES, BUDGET_STATUSES } from '../../domain/entities/budget.js';

const uuidString = v.pipe(v.string('Debe ser texto.'), v.uuid('Debe ser un UUID válido.'));

const safePositiveInt = v.pipe(
  v.number('El monto debe ser un entero en unidades menores.'),
  v.integer('No se permiten decimales; usa unidades menores enteras.'),
  v.safeInteger('El monto excede el rango seguro.'),
  v.minValue(1, 'El monto debe ser mayor a cero.'),
);

const isoDate = v.pipe(
  v.string('La fecha debe estar en formato ISO 8601.'),
  v.isoTimestamp('La fecha debe ser un timestamp ISO 8601 válido.'),
  v.transform((value) => new Date(value)),
);

const optionalBooleanQuery = v.optional(
  v.pipe(
    v.picklist(['true', 'false'], 'Debe ser true o false.'),
    v.transform((value) => value === 'true'),
  ),
);

const budgetName = v.pipe(
  v.string('El nombre es obligatorio.'),
  v.trim(),
  v.minLength(2, 'El nombre debe tener al menos 2 caracteres.'),
  v.maxLength(80, 'El nombre no puede superar los 80 caracteres.'),
);

const thresholdArray = v.array(
  v.pipe(
    v.number('Cada umbral debe ser un número entero.'),
    v.integer('Cada umbral debe ser un entero.'),
    v.minValue(1, 'El umbral mínimo es 1.'),
    v.maxValue(500, 'El umbral máximo es 500.'),
  ),
);

export const listBudgetsQuerySchema = v.object({
  status: v.optional(v.picklist(BUDGET_STATUSES, 'Estado inválido.')),
  categoryId: v.optional(uuidString),
});
export type ListBudgetsQuery = v.InferOutput<typeof listBudgetsQuerySchema>;

export const budgetProgressQuerySchema = v.object({
  status: v.optional(v.picklist(BUDGET_STATUSES, 'Estado inválido.')),
  categoryId: v.optional(uuidString),
  from: v.optional(isoDate),
  to: v.optional(isoDate),
});
export type BudgetProgressQuery = v.InferOutput<typeof budgetProgressQuerySchema>;

export const createBudgetSchema = v.object({
  categoryId: uuidString,
  name: budgetName,
  periodType: v.picklist(BUDGET_PERIOD_TYPES, 'El tipo de periodo debe ser MONTHLY o CUSTOM.'),
  startDate: isoDate,
  endDate: isoDate,
  limitAmount: safePositiveInt,
  currency: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.transform((value) => value.toUpperCase()),
      v.regex(/^[A-Z]{3}$/, 'La moneda debe tener 3 letras ISO.'),
    ),
  ),
  rolloverEnabled: v.optional(v.boolean('rolloverEnabled debe ser booleano.')),
  allowNegativeRollover: v.optional(v.boolean('allowNegativeRollover debe ser booleano.')),
  alertThresholds: v.optional(thresholdArray),
});
export type CreateBudgetRequest = v.InferOutput<typeof createBudgetSchema>;

export const updateBudgetSchema = v.pipe(
  v.object({
    name: v.optional(budgetName),
    limitAmount: v.optional(safePositiveInt),
    rolloverEnabled: v.optional(v.boolean('rolloverEnabled debe ser booleano.')),
    allowNegativeRollover: v.optional(v.boolean('allowNegativeRollover debe ser booleano.')),
    alertThresholds: v.optional(thresholdArray),
    status: v.optional(v.picklist(BUDGET_STATUSES, 'Estado inválido.')),
  }),
  v.check(
    (input) =>
      input.name !== undefined ||
      input.limitAmount !== undefined ||
      input.rolloverEnabled !== undefined ||
      input.allowNegativeRollover !== undefined ||
      input.alertThresholds !== undefined ||
      input.status !== undefined,
    'Debes enviar al menos un campo para actualizar el presupuesto.',
  ),
);
export type UpdateBudgetRequest = v.InferOutput<typeof updateBudgetSchema>;

export const listNotificationsQuerySchema = v.object({
  unreadOnly: optionalBooleanQuery,
});
export type ListNotificationsQuery = v.InferOutput<typeof listNotificationsQuerySchema>;
