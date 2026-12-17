import * as v from 'valibot';
import { TRANSACTION_STATUSES, TRANSACTION_TYPES } from '../../domain/entities/transaction.js';

const uuidString = v.pipe(v.string('Debe ser texto.'), v.uuid('Debe ser un UUID válido.'));

const safePositiveInt = v.pipe(
  v.number('El monto debe ser un número entero en unidades menores.'),
  v.integer('El monto no admite decimales; usa unidades menores enteras.'),
  v.safeInteger('El monto excede el rango seguro.'),
  v.minValue(1, 'El monto debe ser mayor que cero.'),
);

const safeInt = v.pipe(
  v.number('El monto debe ser un número entero en unidades menores.'),
  v.integer('El monto no admite decimales; usa unidades menores enteras.'),
  v.safeInteger('El monto excede el rango seguro.'),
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

const optionalNotes = v.optional(
  v.nullable(v.pipe(v.string('Las notas deben ser texto.'), v.trim(), v.maxLength(1000))),
);

const optionalTags = v.optional(
  v.array(
    v.pipe(v.string('Cada etiqueta debe ser texto.'), v.trim(), v.minLength(1), v.maxLength(40)),
  ),
);

const optionalIdempotencyKey = v.optional(
  v.nullable(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(128))),
);

const coreTransactionTypes = ['INCOME', 'EXPENSE', 'TRANSFER'] as const;

export const createTransactionSchema = v.object({
  type: v.picklist(coreTransactionTypes, 'El tipo debe ser INCOME, EXPENSE o TRANSFER.'),
  status: v.optional(v.picklist(TRANSACTION_STATUSES, 'El estado debe ser DRAFT o POSTED.')),
  accountId: uuidString,
  destinationAccountId: v.optional(v.nullable(uuidString)),
  categoryId: v.optional(v.nullable(uuidString)),
  amount: safePositiveInt,
  occurredAt: isoDate,
  description,
  notes: optionalNotes,
  tags: optionalTags,
  idempotencyKey: optionalIdempotencyKey,
});

export type CreateTransactionRequest = v.InferOutput<typeof createTransactionSchema>;

export const updateDraftSchema = v.pipe(
  v.object({
    accountId: v.optional(uuidString),
    destinationAccountId: v.optional(v.nullable(uuidString)),
    categoryId: v.optional(v.nullable(uuidString)),
    amount: v.optional(safePositiveInt),
    occurredAt: v.optional(isoDate),
    description: v.optional(description),
    notes: optionalNotes,
    tags: optionalTags,
  }),
  v.check(
    (input) =>
      input.accountId !== undefined ||
      input.destinationAccountId !== undefined ||
      input.categoryId !== undefined ||
      input.amount !== undefined ||
      input.occurredAt !== undefined ||
      input.description !== undefined ||
      input.notes !== undefined ||
      input.tags !== undefined,
    'Debes enviar al menos un campo para actualizar el borrador.',
  ),
);

export type UpdateDraftRequest = v.InferOutput<typeof updateDraftSchema>;

export const reverseTransactionSchema = v.object({
  reason: v.pipe(
    v.string('El motivo es obligatorio.'),
    v.trim(),
    v.minLength(2, 'El motivo debe tener al menos 2 caracteres.'),
    v.maxLength(240, 'El motivo no puede superar los 240 caracteres.'),
  ),
  idempotencyKey: optionalIdempotencyKey,
  replacement: v.optional(
    v.object({
      type: v.picklist(coreTransactionTypes, 'El tipo debe ser INCOME, EXPENSE o TRANSFER.'),
      accountId: uuidString,
      destinationAccountId: v.optional(v.nullable(uuidString)),
      categoryId: v.optional(v.nullable(uuidString)),
      amount: safePositiveInt,
      occurredAt: isoDate,
      description,
      notes: optionalNotes,
      tags: optionalTags,
    }),
  ),
});

export type ReverseTransactionRequest = v.InferOutput<typeof reverseTransactionSchema>;

export const adjustBalanceSchema = v.object({
  targetBalance: safeInt,
  reason: v.pipe(
    v.string('El motivo del ajuste es obligatorio.'),
    v.trim(),
    v.minLength(2, 'El motivo debe tener al menos 2 caracteres.'),
    v.maxLength(240, 'El motivo no puede superar los 240 caracteres.'),
  ),
  occurredAt: v.optional(isoDate),
  idempotencyKey: optionalIdempotencyKey,
});

export type AdjustBalanceRequest = v.InferOutput<typeof adjustBalanceSchema>;

export const creditCardPurchaseSchema = v.object({
  categoryId: uuidString,
  amount: safePositiveInt,
  installments: v.optional(
    v.pipe(
      v.number('Las cuotas deben ser un entero.'),
      v.integer('Las cuotas deben ser un entero.'),
      v.minValue(1, 'Mínimo 1 cuota.'),
      v.maxValue(120, 'Máximo 120 cuotas.'),
    ),
  ),
  occurredAt: isoDate,
  description,
  notes: optionalNotes,
  tags: optionalTags,
  status: v.optional(v.picklist(TRANSACTION_STATUSES, 'El estado debe ser DRAFT o POSTED.')),
  idempotencyKey: optionalIdempotencyKey,
});

export type CreditCardPurchaseRequest = v.InferOutput<typeof creditCardPurchaseSchema>;

export const creditCardPaymentSchema = v.object({
  sourceAccountId: uuidString,
  amount: safePositiveInt,
  occurredAt: isoDate,
  description,
  notes: optionalNotes,
  idempotencyKey: optionalIdempotencyKey,
});

export type CreditCardPaymentRequest = v.InferOutput<typeof creditCardPaymentSchema>;

export const listTransactionsQuerySchema = v.object({
  from: v.optional(isoDate),
  to: v.optional(isoDate),
  type: v.optional(v.picklist(TRANSACTION_TYPES, 'Tipo de transacción inválido.')),
  accountId: v.optional(uuidString),
  categoryId: v.optional(uuidString),
  status: v.optional(v.picklist(TRANSACTION_STATUSES, 'Estado de transacción inválido.')),
  search: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120))),
  sortBy: v.optional(v.picklist(['occurredAt', 'amount'], 'sortBy inválido.'), 'occurredAt'),
  sortDir: v.optional(v.picklist(['asc', 'desc'], 'sortDir inválido.'), 'desc'),
  limit: v.optional(
    v.pipe(
      v.string(),
      v.transform((value) => Number(value)),
      v.check((value) => Number.isInteger(value), 'Debe ser entero.'),
      v.check((value) => value >= 1 && value <= 100, 'Debe estar entre 1 y 100.'),
    ),
    '20',
  ),
  cursor: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1))),
});

export type ListTransactionsQuery = v.InferOutput<typeof listTransactionsQuerySchema>;

export const balancesQuerySchema = v.object({
  asOf: v.optional(isoDate),
});

export type BalancesQuery = v.InferOutput<typeof balancesQuerySchema>;
