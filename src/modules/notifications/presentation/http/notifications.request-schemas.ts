import * as v from 'valibot';
import { NOTIFICATION_SEVERITIES, NOTIFICATION_TYPES } from '../../domain/entities/notification.js';

const optionalBooleanQuery = v.optional(
  v.pipe(
    v.picklist(['true', 'false'], 'Debe ser true o false.'),
    v.transform((value) => value === 'true'),
  ),
);

const optionalLimitQuery = v.optional(
  v.pipe(
    v.string('limit debe ser un entero.'),
    v.regex(/^\d+$/, 'limit debe ser un entero válido.'),
    v.transform((value) => Number.parseInt(value, 10)),
    v.integer('limit debe ser un entero.'),
    v.minValue(1, 'limit debe ser mayor o igual a 1.'),
    v.maxValue(100, 'limit debe ser menor o igual a 100.'),
  ),
);

const optionalOffsetQuery = v.optional(
  v.pipe(
    v.string('offset debe ser un entero.'),
    v.regex(/^\d+$/, 'offset debe ser un entero válido.'),
    v.transform((value) => Number.parseInt(value, 10)),
    v.integer('offset debe ser un entero.'),
    v.minValue(0, 'offset debe ser mayor o igual a 0.'),
  ),
);

export const listNotificationsQuerySchema = v.object({
  unreadOnly: optionalBooleanQuery,
  severity: v.optional(v.picklist(NOTIFICATION_SEVERITIES, 'Severidad inválida.')),
  type: v.optional(v.picklist(NOTIFICATION_TYPES, 'Tipo de notificación inválido.')),
  includeResolved: optionalBooleanQuery,
  limit: optionalLimitQuery,
  offset: optionalOffsetQuery,
});
export type ListNotificationsQuery = v.InferOutput<typeof listNotificationsQuerySchema>;

export const createNotificationSchema = v.object({
  type: v.picklist(NOTIFICATION_TYPES, 'Tipo de notificación inválido.'),
  severity: v.optional(v.picklist(NOTIFICATION_SEVERITIES, 'Severidad inválida.')),
  title: v.pipe(
    v.string('El título es obligatorio.'),
    v.trim(),
    v.minLength(2, 'El título debe tener al menos 2 caracteres.'),
    v.maxLength(160, 'El título no puede superar los 160 caracteres.'),
  ),
  message: v.pipe(
    v.string('El mensaje es obligatorio.'),
    v.trim(),
    v.minLength(2, 'El mensaje debe tener al menos 2 caracteres.'),
    v.maxLength(1000, 'El mensaje no puede superar los 1000 caracteres.'),
  ),
  referenceType: v.optional(
    v.nullable(
      v.pipe(
        v.string('referenceType debe ser texto.'),
        v.trim(),
        v.minLength(1, 'referenceType no puede estar vacío.'),
        v.maxLength(64, 'referenceType no puede superar los 64 caracteres.'),
      ),
    ),
  ),
  referenceId: v.optional(
    v.nullable(
      v.pipe(
        v.string('referenceId debe ser texto.'),
        v.trim(),
        v.minLength(1, 'referenceId no puede estar vacío.'),
        v.maxLength(128, 'referenceId no puede superar los 128 caracteres.'),
      ),
    ),
  ),
  dedupeKey: v.optional(
    v.pipe(
      v.string('dedupeKey debe ser texto.'),
      v.trim(),
      v.minLength(1, 'dedupeKey no puede estar vacío.'),
      v.maxLength(200, 'dedupeKey no puede superar los 200 caracteres.'),
    ),
  ),
  metadata: v.optional(v.nullable(v.record(v.string(), v.unknown()))),
});
export type CreateNotificationRequest = v.InferOutput<typeof createNotificationSchema>;

export const evaluateAlertsSchema = v.optional(
  v.object({
    upcomingDays: v.optional(
      v.pipe(
        v.number('upcomingDays debe ser un número entero.'),
        v.integer('upcomingDays debe ser un entero.'),
        v.minValue(1, 'upcomingDays debe ser al menos 1.'),
        v.maxValue(30, 'upcomingDays no puede superar 30.'),
      ),
    ),
    stdDevMultiplier: v.optional(
      v.pipe(
        v.number('stdDevMultiplier debe ser un número.'),
        v.minValue(0.5, 'stdDevMultiplier debe ser al menos 0.5.'),
        v.maxValue(10, 'stdDevMultiplier no puede superar 10.'),
      ),
    ),
    minSampleSize: v.optional(
      v.pipe(
        v.number('minSampleSize debe ser un número entero.'),
        v.integer('minSampleSize debe ser un entero.'),
        v.minValue(1, 'minSampleSize debe ser al menos 1.'),
        v.maxValue(100, 'minSampleSize no puede superar 100.'),
      ),
    ),
    lookbackDays: v.optional(
      v.pipe(
        v.number('lookbackDays debe ser un número entero.'),
        v.integer('lookbackDays debe ser un entero.'),
        v.minValue(1, 'lookbackDays debe ser al menos 1.'),
        v.maxValue(365, 'lookbackDays no puede superar 365.'),
      ),
    ),
    baselineDays: v.optional(
      v.pipe(
        v.number('baselineDays debe ser un número entero.'),
        v.integer('baselineDays debe ser un entero.'),
        v.minValue(1, 'baselineDays debe ser al menos 1.'),
        v.maxValue(365, 'baselineDays no puede superar 365.'),
      ),
    ),
  }),
  {},
);
export type EvaluateAlertsRequest = v.InferOutput<typeof evaluateAlertsSchema>;

export const markAllReadSchema = v.optional(
  v.object({
    type: v.optional(v.picklist(NOTIFICATION_TYPES, 'Tipo de notificación inválido.')),
    severity: v.optional(v.picklist(NOTIFICATION_SEVERITIES, 'Severidad inválida.')),
  }),
  {},
);
export type MarkAllReadRequest = v.InferOutput<typeof markAllReadSchema>;
