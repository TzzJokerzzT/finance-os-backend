import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiUnprocessableEntityResponse,
  type SchemaObject,
} from '@nestjs/swagger';
import { ALLOWED_ATTACHMENT_MIME_TYPES } from '../../../../shared/application/ports/file-security-validator.port.js';
import {
  ApiForbiddenErrorResponse,
  ApiTooManyRequestsErrorResponse,
  ApiUnauthorizedSessionResponse,
  apiErrorExample,
  apiErrorSchema,
  apiSuccessEnvelopeSchema,
} from '../../../../shared/presentation/http/swagger/api-envelope.swagger.js';
import { SESSION_COOKIE_AUTH } from '../../../../shared/presentation/http/swagger/setup-swagger.js';
import { ATTACHMENTS_MESSAGES } from './attachments.messages.js';

export const transactionAttachmentViewSchema: SchemaObject = {
  type: 'object',
  required: [
    'id',
    'transactionId',
    'originalFilename',
    'contentType',
    'sizeBytes',
    'sha256',
    'uploadedBy',
    'confirmedAt',
    'createdAt',
    'canDelete',
  ],
  properties: {
    id: { type: 'string', format: 'uuid', example: '0195c3a8-7b1e-7a2c-9d4e-aaaaaaaaaaaa' },
    transactionId: {
      type: 'string',
      format: 'uuid',
      example: '0195c3a8-7b1e-7a2c-9d4e-555555555555',
    },
    originalFilename: { type: 'string', example: 'factura-supermercado.pdf' },
    contentType: {
      type: 'string',
      enum: [...ALLOWED_ATTACHMENT_MIME_TYPES],
      example: 'application/pdf',
    },
    sizeBytes: { type: 'integer', example: 358400 },
    sha256: {
      type: 'string',
      nullable: true,
      example: 'a3b1f2c9d8e7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1',
    },
    uploadedBy: {
      type: 'object',
      nullable: true,
      required: ['id', 'displayName', 'email'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        displayName: { type: 'string', nullable: true, example: 'Ana Pérez' },
        email: {
          type: 'string',
          format: 'email',
          nullable: true,
          example: 'ana.perez@example.com',
        },
      },
    },
    confirmedAt: { type: 'string', format: 'date-time', nullable: true },
    createdAt: { type: 'string', format: 'date-time' },
    canDelete: {
      type: 'boolean',
      description: 'Es `false` cuando el movimiento ya fue revertido (solo lectura contable).',
      example: true,
    },
  },
};

export const ATTACHMENT_VIEW_EXAMPLE = {
  id: '0195c3a8-7b1e-7a2c-9d4e-aaaaaaaaaaaa',
  transactionId: '0195c3a8-7b1e-7a2c-9d4e-555555555555',
  originalFilename: 'factura-supermercado.pdf',
  contentType: 'application/pdf',
  sizeBytes: 358400,
  sha256: 'a3b1f2c9d8e7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1',
  uploadedBy: {
    id: '0195c3a8-7b1e-7a2c-9d4e-123456789abc',
    displayName: 'Ana Pérez',
    email: 'ana.perez@example.com',
  },
  confirmedAt: '2026-12-23T18:05:10.000Z',
  createdAt: '2026-12-23T18:05:00.000Z',
  canDelete: true,
};

const attachmentUploadIntentSchema: SchemaObject = {
  type: 'object',
  required: [
    'attachmentId',
    'transactionId',
    'originalFilename',
    'uploadUrl',
    'expiresAt',
    'maxSizeBytes',
    'requiredHeaders',
  ],
  properties: {
    attachmentId: { type: 'string', format: 'uuid' },
    transactionId: { type: 'string', format: 'uuid' },
    originalFilename: { type: 'string', example: 'factura-supermercado.pdf' },
    uploadUrl: { type: 'string', format: 'uri' },
    expiresAt: { type: 'string', format: 'date-time' },
    maxSizeBytes: { type: 'integer', example: 10485760 },
    requiredHeaders: {
      type: 'object',
      additionalProperties: { type: 'string' },
      example: { 'Content-Type': 'application/pdf' },
    },
  },
};

const attachmentDownloadSchema: SchemaObject = {
  type: 'object',
  required: [
    'attachmentId',
    'transactionId',
    'originalFilename',
    'contentType',
    'sizeBytes',
    'downloadUrl',
    'downloadUrlExpiresAt',
  ],
  properties: {
    attachmentId: { type: 'string', format: 'uuid' },
    transactionId: { type: 'string', format: 'uuid' },
    originalFilename: { type: 'string', example: 'factura-supermercado.pdf' },
    contentType: { type: 'string', example: 'application/pdf' },
    sizeBytes: { type: 'integer', example: 358400 },
    downloadUrl: { type: 'string', format: 'uri' },
    downloadUrlExpiresAt: { type: 'string', format: 'date-time' },
  },
};

function ApiProtectedAttachmentDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
    ApiParam({
      name: 'id',
      description:
        'UUID del movimiento financiero (`INCOME`, `EXPENSE`, `TRANSFER` o `ADJUSTMENT`).',
      schema: { type: 'string', format: 'uuid' },
    }),
  );
}

const attachmentIdParam = ApiParam({
  name: 'attachmentId',
  description: 'UUID del adjunto de evidencia.',
  schema: { type: 'string', format: 'uuid' },
});

export function ApiCreateAttachmentUploadIntentDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAttachmentDocs(),
    ApiOperation({
      summary: 'Solicitar URL prefirmada para subir evidencia de un movimiento (Paso 1)',
      description:
        'Genera un enlace PUT temporal (5 min) hacia `staging/attachments/{workspaceId}/{attachmentId}` en Cloudflare R2. Máximo 10 MB por archivo y hasta 5 evidencias confirmadas por movimiento (JPEG, PNG, WebP o PDF). Permitido en `INCOME`, `EXPENSE`, `TRANSFER` y `ADJUSTMENT` no revertidos.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['filename', 'contentType', 'sizeBytes'],
        properties: {
          filename: { type: 'string', example: 'factura-supermercado.pdf' },
          contentType: { type: 'string', enum: [...ALLOWED_ATTACHMENT_MIME_TYPES] },
          sizeBytes: { type: 'integer', example: 358400 },
        },
      },
      examples: {
        facturaPdf: {
          summary: 'Factura en PDF',
          value: {
            filename: 'factura-supermercado.pdf',
            contentType: 'application/pdf',
            sizeBytes: 358400,
          },
        },
        fotoRecibo: {
          summary: 'Foto de comprobante en PNG',
          value: {
            filename: 'comprobante-pago.png',
            contentType: 'image/png',
            sizeBytes: 482190,
          },
        },
      },
    }),
    ApiCreatedResponse({
      description: 'URL prefirmada en cuarentena generada.',
      schema: apiSuccessEnvelopeSchema(
        attachmentUploadIntentSchema,
        ATTACHMENTS_MESSAGES.uploadIntent,
        {
          attachmentId: '0195c3a8-7b1e-7a2c-9d4e-aaaaaaaaaaaa',
          transactionId: '0195c3a8-7b1e-7a2c-9d4e-555555555555',
          originalFilename: 'factura-supermercado.pdf',
          uploadUrl:
            'https://<account>.r2.cloudflarestorage.com/finance-os/staging/attachments/...',
          expiresAt: '2026-12-23T18:10:00.000Z',
          maxSizeBytes: 10485760,
          requiredHeaders: { 'Content-Type': 'application/pdf' },
        },
      ),
    }),
    ApiBadRequestResponse({
      description: 'Cuerpo inválido o tipo MIME fuera de la lista permitida.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'VALIDATION_ERROR',
          message: 'Los datos enviados no son válidos.',
          fields: {
            contentType: ['Solo se permiten imágenes (JPEG, PNG, WebP) o documentos PDF.'],
          },
        }),
      },
    }),
    ApiNotFoundResponse({
      description: 'Movimiento no encontrado en el espacio activo.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'TRANSACTION_NOT_FOUND',
          message: 'La transacción solicitada no existe.',
        }),
      },
    }),
    ApiConflictResponse({
      description: 'El movimiento está revertido y es de solo lectura.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'ATTACHMENT_TRANSACTION_REVERSED',
          message: 'No se pueden agregar ni eliminar evidencias de un movimiento revertido.',
        }),
      },
    }),
    ApiUnprocessableEntityResponse({
      description: 'Límite de adjuntos excedido, tamaño > 10 MB o movimiento REVERSAL.',
      content: {
        'application/json': {
          schema: apiErrorSchema,
          examples: {
            limiteExcedido: {
              value: apiErrorExample({
                code: 'ATTACHMENT_LIMIT_EXCEEDED',
                message: 'El movimiento ya alcanzó el máximo permitido de 5 adjuntos.',
              }),
            },
            archivoMuyGrande: {
              value: apiErrorExample({
                code: 'FILE_TOO_LARGE',
                message: 'El archivo supera el tamaño máximo permitido (10 MB).',
              }),
            },
            tipoNoPermitidoEnReversion: {
              value: apiErrorExample({
                code: 'ATTACHMENT_NOT_ALLOWED_FOR_TRANSACTION',
                message: 'Este tipo de movimiento no admite archivos adjuntos.',
              }),
            },
          },
        },
      },
    }),
    ApiServiceUnavailableResponse({
      description: 'Cloudflare R2 no configurado.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'OBJECT_STORAGE_NOT_CONFIGURED',
          message: 'El almacenamiento de objetos no está configurado en el servidor.',
        }),
      },
    }),
  );
}

export function ApiConfirmAttachmentUploadDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAttachmentDocs(),
    attachmentIdParam,
    ApiOperation({
      summary: 'Validar, sanitizar y confirmar evidencia de un movimiento (Paso 2)',
      description:
        'Inspecciona magic bytes reales, bloquea SVG/HTML/ejecutables/PDFs con scripts o acciones peligrosas (`/JavaScript`, `/JS`, `/Launch`, `/OpenAction`, `/EmbeddedFile`, `/XFA`), re-codifica imágenes con `sharp` sin EXIF ni polyglots y promueve el archivo limpio a `workspaces/{workspaceId}/attachments/{attachmentId}.{ext}`.',
    }),
    ApiOkResponse({
      description: 'Evidencia validada y confirmada.',
      schema: apiSuccessEnvelopeSchema(
        transactionAttachmentViewSchema,
        ATTACHMENTS_MESSAGES.confirmed,
        ATTACHMENT_VIEW_EXAMPLE,
      ),
    }),
    ApiNotFoundResponse({
      description: 'Movimiento o adjunto no encontrado.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'ATTACHMENT_NOT_FOUND',
          message: 'El archivo adjunto solicitado no existe.',
        }),
      },
    }),
    ApiConflictResponse({
      description: 'El movimiento fue revertido.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'ATTACHMENT_TRANSACTION_REVERSED',
          message: 'No se pueden agregar ni eliminar evidencias de un movimiento revertido.',
        }),
      },
    }),
    ApiGoneResponse({
      description: 'La subida temporal en staging expiró o no existe.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'ATTACHMENT_UPLOAD_EXPIRED',
          message: 'La carga temporal del adjunto expiró o el archivo no fue subido.',
        }),
      },
    }),
    ApiUnprocessableEntityResponse({
      description: 'Archivo inválido, corrupto, malicioso o excede límite (eliminado de staging).',
      content: {
        'application/json': {
          schema: apiErrorSchema,
          examples: {
            archivoMalicioso: {
              value: apiErrorExample({
                code: 'MALICIOUS_FILE_DETECTED',
                message: 'El archivo contiene elementos activos o potencialmente maliciosos.',
              }),
            },
            archivoCorrupto: {
              value: apiErrorExample({
                code: 'INVALID_FILE_CONTENT',
                message:
                  'El contenido del archivo está corrupto o no corresponde a un formato válido.',
              }),
            },
          },
        },
      },
    }),
  );
}

export function ApiListTransactionAttachmentsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAttachmentDocs(),
    ApiOperation({
      summary: 'Listar evidencias confirmadas de un movimiento',
      description:
        'Devuelve todas las evidencias confirmadas del movimiento junto con metadatos (`sha256`, autor, tamaño y `canDelete`).',
    }),
    ApiOkResponse({
      description: 'Lista de evidencias confirmadas.',
      schema: {
        type: 'object',
        required: ['status', 'data', 'message'],
        properties: {
          status: { type: 'string', enum: ['success'], example: 'success' },
          data: { type: 'array', items: transactionAttachmentViewSchema },
          message: { type: 'string', example: ATTACHMENTS_MESSAGES.listed },
        },
        example: {
          status: 'success',
          data: [ATTACHMENT_VIEW_EXAMPLE],
          message: ATTACHMENTS_MESSAGES.listed,
        },
      },
    }),
    ApiNotFoundResponse({
      description: 'Movimiento no encontrado.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'TRANSACTION_NOT_FOUND',
          message: 'La transacción solicitada no existe.',
        }),
      },
    }),
  );
}

export function ApiDownloadTransactionAttachmentDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAttachmentDocs(),
    attachmentIdParam,
    ApiOperation({
      summary: 'Obtener URL prefirmada temporal de descarga para una evidencia',
      description:
        'Genera un enlace GET temporal (10 min por defecto) con `Content-Disposition: attachment` para descargar la evidencia desde Cloudflare R2.',
    }),
    ApiOkResponse({
      description: 'Enlace temporal de descarga generado.',
      schema: apiSuccessEnvelopeSchema(attachmentDownloadSchema, ATTACHMENTS_MESSAGES.download, {
        attachmentId: '0195c3a8-7b1e-7a2c-9d4e-aaaaaaaaaaaa',
        transactionId: '0195c3a8-7b1e-7a2c-9d4e-555555555555',
        originalFilename: 'factura-supermercado.pdf',
        contentType: 'application/pdf',
        sizeBytes: 358400,
        downloadUrl: 'https://<account>.r2.cloudflarestorage.com/finance-os/workspaces/...',
        downloadUrlExpiresAt: '2026-12-23T18:15:00.000Z',
      }),
    }),
    ApiNotFoundResponse({
      description: 'Evidencia confirmada no encontrada.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'ATTACHMENT_NOT_FOUND',
          message: 'El archivo adjunto solicitado no existe.',
        }),
      },
    }),
    ApiServiceUnavailableResponse({
      description: 'Cloudflare R2 no configurado.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'OBJECT_STORAGE_NOT_CONFIGURED',
          message: 'El almacenamiento de objetos no está configurado en el servidor.',
        }),
      },
    }),
  );
}

export function ApiDeleteTransactionAttachmentDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedAttachmentDocs(),
    attachmentIdParam,
    ApiOperation({
      summary: 'Eliminar una evidencia de un movimiento',
      description:
        'Elimina el archivo en Cloudflare R2 y su registro en base de datos, registrando el evento en `audit_logs`. Bloqueado en movimientos revertidos (`409 ATTACHMENT_TRANSACTION_REVERSED`).',
    }),
    ApiNoContentResponse({ description: 'Evidencia eliminada correctamente (sin cuerpo).' }),
    ApiNotFoundResponse({
      description: 'Movimiento o evidencia no encontrada.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'ATTACHMENT_NOT_FOUND',
          message: 'El archivo adjunto solicitado no existe.',
        }),
      },
    }),
    ApiConflictResponse({
      description: 'No se pueden eliminar evidencias de un movimiento revertido.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'ATTACHMENT_TRANSACTION_REVERSED',
          message: 'No se pueden agregar ni eliminar evidencias de un movimiento revertido.',
        }),
      },
    }),
  );
}
