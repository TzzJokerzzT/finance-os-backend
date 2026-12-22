import * as v from 'valibot';
import {
  RECURRING_EXECUTION_STATUSES,
  RECURRING_FREQUENCIES,
  RECURRING_RULE_STATUSES,
  RECURRING_TRANSACTION_TYPES,
} from '../../domain/entities/recurring-rule.js';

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

const description = v.pipe(
  v.string('La descripción es obligatoria.'),
  v.trim(),
  v.minLength(1, 'La descripción no puede estar vacía.'),
  v.maxLength(240, 'La descripción no puede superar los 240 caracteres.'),
);

const optionalNotes = v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(1000))));

export const listRulesQuerySchema = v.object({
  status: v.optional(v.picklist(RECURRING_RULE_STATUSES, 'Estado de regla inválido.')),
});
export type ListRulesQuery = v.InferOutput<typeof listRulesQuerySchema>;

export const createRecurringRuleSchema = v.object({
  type: v.picklist(RECURRING_TRANSACTION_TYPES, 'El tipo debe ser INCOME, EXPENSE o TRANSFER.'),
  accountId: uuidString,
  destinationAccountId: v.optional(v.nullable(uuidString)),
  categoryId: v.optional(v.nullable(uuidString)),
  amount: safePositiveInt,
  description,
  notes: optionalNotes,
  frequency: v.picklist(RECURRING_FREQUENCIES, 'Frecuencia inválida.'),
  intervalDays: v.optional(
    v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(3650))),
  ),
  timezone: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80))),
  startDate: isoDate,
  endDate: v.optional(v.nullable(isoDate)),
});
export type CreateRecurringRuleRequest = v.InferOutput<typeof createRecurringRuleSchema>;

export const updateRecurringRuleSchema = v.pipe(
  v.object({
    amount: v.optional(safePositiveInt),
    description: v.optional(description),
    notes: optionalNotes,
    status: v.optional(v.picklist(RECURRING_RULE_STATUSES, 'Estado inválido.')),
    endDate: v.optional(v.nullable(isoDate)),
  }),
  v.check(
    (input) =>
      input.amount !== undefined ||
      input.description !== undefined ||
      input.notes !== undefined ||
      input.status !== undefined ||
      input.endDate !== undefined,
    'Debes enviar al menos un campo para actualizar la regla recurrente.',
  ),
);
export type UpdateRecurringRuleRequest = v.InferOutput<typeof updateRecurringRuleSchema>;

export const generatePendingSchema = v.object({
  upTo: v.optional(isoDate),
});
export type GeneratePendingRequest = v.InferOutput<typeof generatePendingSchema>;

export const listExecutionsQuerySchema = v.object({
  status: v.optional(v.picklist(RECURRING_EXECUTION_STATUSES, 'Estado de ejecución inválido.')),
  ruleId: v.optional(uuidString),
});
export type ListExecutionsQuery = v.InferOutput<typeof listExecutionsQuerySchema>;
