import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  type SchemaObject,
} from '@nestjs/swagger';
import {
  ApiForbiddenErrorResponse,
  ApiTooManyRequestsErrorResponse,
  ApiUnauthorizedSessionResponse,
  apiErrorExample,
  apiErrorSchema,
  apiSuccessEnvelopeSchema,
} from '../../../../shared/presentation/http/swagger/api-envelope.swagger.js';
import { SESSION_COOKIE_AUTH } from '../../../../shared/presentation/http/swagger/setup-swagger.js';
import { CATEGORY_TYPES } from '../../domain/entities/category.js';
import { CATEGORIES_MESSAGES } from './categories.messages.js';

const categoryItemSchema: SchemaObject = {
  type: 'object',
  required: [
    'id',
    'workspaceId',
    'parentId',
    'ledgerAccountId',
    'name',
    'type',
    'isSystem',
    'isActive',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    workspaceId: { type: 'string', format: 'uuid' },
    parentId: { type: 'string', format: 'uuid', nullable: true },
    ledgerAccountId: { type: 'string', format: 'uuid' },
    name: { type: 'string', example: 'Suscripciones' },
    type: { type: 'string', enum: [...CATEGORY_TYPES], example: 'EXPENSE' },
    isSystem: { type: 'boolean', example: false },
    isActive: { type: 'boolean', example: true },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

const CATEGORY_EXAMPLE = {
  id: '0195c3a8-7b1e-7a2c-9d4e-111111111111',
  workspaceId: '0195c3a8-7b1e-7a2c-9d4e-abcdef123456',
  parentId: null,
  ledgerAccountId: '0195c3a8-7b1e-7a2c-9d4e-222222222222',
  name: 'Suscripciones',
  type: 'EXPENSE',
  isSystem: false,
  isActive: true,
  createdAt: '2026-12-16T18:00:00.000Z',
  updatedAt: '2026-12-16T18:00:00.000Z',
};

export function ApiListCategoriesDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiOperation({
      summary: 'Listar categorías jerárquicas del espacio',
      description:
        'Si el espacio aún no tiene categorías de sistema, siembra de forma idempotente las categorías por defecto de ingreso y gasto y devuelve la lista plana y el árbol padre-hijo.',
    }),
    ApiQuery({ name: 'type', required: false, enum: [...CATEGORY_TYPES] }),
    ApiQuery({ name: 'includeInactive', required: false, type: Boolean }),
    ApiOkResponse({
      description: 'Categorías del espacio.',
      schema: apiSuccessEnvelopeSchema(
        {
          type: 'object',
          required: ['items', 'tree'],
          properties: {
            items: { type: 'array', items: categoryItemSchema },
            tree: { type: 'array', items: categoryItemSchema },
          },
        },
        CATEGORIES_MESSAGES.listed,
        {
          items: [CATEGORY_EXAMPLE],
          tree: [{ ...CATEGORY_EXAMPLE, children: [] }],
        },
      ),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiCreateCategoryDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiOperation({
      summary: 'Crear categoría o subcategoría personalizada',
      description:
        'Crea una categoría (o subcategoría si `parentId` está presente, validando coincidencia de tipo y ausencia de ciclos) junto con su cuenta contable.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['name', 'type'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 80, example: 'Suscripciones' },
          type: { type: 'string', enum: [...CATEGORY_TYPES], example: 'EXPENSE' },
          parentId: { type: 'string', format: 'uuid', nullable: true, example: null },
        },
      },
      examples: {
        categoriaRaiz: {
          summary: 'Categoría de gasto personalizada',
          value: { name: 'Suscripciones', type: 'EXPENSE', parentId: null },
        },
      },
    }),
    ApiCreatedResponse({
      description: 'Categoría creada.',
      schema: apiSuccessEnvelopeSchema(
        categoryItemSchema,
        CATEGORIES_MESSAGES.created,
        CATEGORY_EXAMPLE,
      ),
    }),
    ApiBadRequestResponse({
      description: 'Validación o incoherencia de tipo con la categoría padre.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'CATEGORY_TYPE_MISMATCH',
          message: 'El tipo de la categoría no coincide con la operación o su categoría padre.',
        }),
      },
    }),
    ApiConflictResponse({
      description: 'Nombre de categoría duplicado en el mismo nivel.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'CATEGORY_NAME_TAKEN',
          message: 'Ya existe una categoría con ese nombre en el mismo nivel y tipo.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiUpdateCategoryDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiParam({
      name: 'id',
      description: 'UUID de la categoría.',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiOperation({
      summary: 'Renombrar, reubicar o desactivar una categoría',
      description:
        'Actualiza nombre, categoría padre (validando ciclos y tipo) o estado `isActive`. Desactivar conserva el historial previo.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 80, example: 'Streaming' },
          parentId: { type: 'string', format: 'uuid', nullable: true },
          isActive: { type: 'boolean', example: false },
        },
      },
      examples: {
        desactivar: {
          summary: 'Desactivar categoría',
          value: { isActive: false },
        },
      },
    }),
    ApiOkResponse({
      description: 'Categoría actualizada.',
      schema: apiSuccessEnvelopeSchema(categoryItemSchema, CATEGORIES_MESSAGES.updated, {
        ...CATEGORY_EXAMPLE,
        isActive: false,
      }),
    }),
    ApiBadRequestResponse({
      description: 'Ciclo detectado, tipo incompatible o datos inválidos.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'CATEGORY_CYCLE_DETECTED',
          message: 'La jerarquía de categorías no puede formar un ciclo.',
        }),
      },
    }),
    ApiNotFoundResponse({
      description: 'Categoría no encontrada en el espacio.',
      schema: {
        ...apiErrorSchema,
        example: apiErrorExample({
          code: 'CATEGORY_NOT_FOUND',
          message: 'La categoría solicitada no existe.',
        }),
      },
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}
