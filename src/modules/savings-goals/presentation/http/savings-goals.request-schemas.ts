import * as v from 'valibot';
import {
  SAVINGS_GOAL_PRIORITIES,
  SAVINGS_GOAL_STATUSES,
} from '../../domain/entities/savings-goal.js';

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

const goalName = v.pipe(
  v.string('El nombre es obligatorio.'),
  v.trim(),
  v.minLength(2, 'El nombre debe tener al menos 2 caracteres.'),
  v.maxLength(80, 'El nombre no puede superar los 80 caracteres.'),
);

const optionalNotes = v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(1000))));

export const listGoalsQuerySchema = v.object({
  status: v.optional(v.picklist(SAVINGS_GOAL_STATUSES, 'Estado de meta inválido.')),
});
export type ListGoalsQuery = v.InferOutput<typeof listGoalsQuerySchema>;

export const createGoalSchema = v.object({
  accountId: uuidString,
  name: goalName,
  description: optionalNotes,
  targetAmount: safePositiveInt,
  targetDate: v.optional(v.nullable(isoDate)),
  priority: v.optional(v.picklist(SAVINGS_GOAL_PRIORITIES, 'Prioridad inválida.'), 'MEDIUM'),
});
export type CreateGoalRequest = v.InferOutput<typeof createGoalSchema>;

export const updateGoalSchema = v.pipe(
  v.object({
    name: v.optional(goalName),
    description: optionalNotes,
    targetAmount: v.optional(safePositiveInt),
    targetDate: v.optional(v.nullable(isoDate)),
    priority: v.optional(v.picklist(SAVINGS_GOAL_PRIORITIES, 'Prioridad inválida.')),
    status: v.optional(v.picklist(SAVINGS_GOAL_STATUSES, 'Estado inválido.')),
  }),
  v.check(
    (input) =>
      input.name !== undefined ||
      input.description !== undefined ||
      input.targetAmount !== undefined ||
      input.targetDate !== undefined ||
      input.priority !== undefined ||
      input.status !== undefined,
    'Debes enviar al menos un campo para actualizar la meta de ahorro.',
  ),
);
export type UpdateGoalRequest = v.InferOutput<typeof updateGoalSchema>;

export const contributeGoalSchema = v.object({
  amount: safePositiveInt,
  occurredAt: v.optional(isoDate),
  transactionId: v.optional(uuidString),
  sourceAccountId: v.optional(uuidString),
  notes: optionalNotes,
  idempotencyKey: v.optional(
    v.nullable(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(128))),
  ),
});
export type ContributeGoalRequest = v.InferOutput<typeof contributeGoalSchema>;

export const withdrawGoalSchema = v.object({
  amount: safePositiveInt,
  occurredAt: v.optional(isoDate),
  destinationAccountId: v.optional(uuidString),
  notes: optionalNotes,
  idempotencyKey: v.optional(
    v.nullable(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(128))),
  ),
});
export type WithdrawGoalRequest = v.InferOutput<typeof withdrawGoalSchema>;
