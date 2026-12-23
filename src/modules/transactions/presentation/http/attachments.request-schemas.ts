import * as v from 'valibot';
import { ALLOWED_ATTACHMENT_MIME_TYPES } from '../../../../shared/application/ports/file-security-validator.port.js';

export const attachmentUploadIntentSchema = v.object({
  filename: v.pipe(
    v.string('El nombre de archivo es obligatorio.'),
    v.trim(),
    v.minLength(1, 'El nombre de archivo no puede estar vacío.'),
    v.maxLength(255, 'El nombre de archivo no puede superar los 255 caracteres.'),
  ),
  contentType: v.pipe(
    v.string('El tipo MIME del archivo es obligatorio.'),
    v.trim(),
    v.toLowerCase(),
    v.picklist(
      ALLOWED_ATTACHMENT_MIME_TYPES,
      'Solo se permiten imágenes (JPEG, PNG, WebP) o documentos PDF.',
    ),
  ),
  sizeBytes: v.pipe(
    v.number('El tamaño del archivo debe ser un número entero en bytes.'),
    v.integer('El tamaño del archivo debe ser un entero.'),
    v.minValue(1, 'El archivo no puede estar vacío.'),
    v.maxValue(52_428_800, 'El tamaño declarado supera el máximo procesable.'),
  ),
});

export type AttachmentUploadIntentRequest = v.InferOutput<typeof attachmentUploadIntentSchema>;
