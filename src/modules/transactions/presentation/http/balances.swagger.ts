import { applyDecorators } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  type SchemaObject,
} from '@nestjs/swagger';
import {
  ApiForbiddenErrorResponse,
  ApiTooManyRequestsErrorResponse,
  ApiUnauthorizedSessionResponse,
  apiSuccessEnvelopeSchema,
} from '../../../../shared/presentation/http/swagger/api-envelope.swagger.js';
import { SESSION_COOKIE_AUTH } from '../../../../shared/presentation/http/swagger/setup-swagger.js';
import { TRANSACTIONS_MESSAGES } from './transactions.messages.js';

const netWorthSummarySchema: SchemaObject = {
  type: 'object',
  required: ['asOf', 'accounts', 'byCurrency'],
  properties: {
    asOf: { type: 'string', format: 'date-time', nullable: true },
    accounts: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'accountId',
          'name',
          'type',
          'nature',
          'currency',
          'initialBalance',
          'balance',
          'creditLimit',
          'availableCredit',
          'isActive',
        ],
        properties: {
          accountId: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          type: { type: 'string' },
          nature: { type: 'string', enum: ['ASSET', 'LIABILITY'] },
          currency: { type: 'string' },
          initialBalance: { type: 'integer', format: 'int64' },
          balance: { type: 'integer', format: 'int64' },
          creditLimit: { type: 'integer', format: 'int64', nullable: true },
          availableCredit: { type: 'integer', format: 'int64', nullable: true },
          isActive: { type: 'boolean' },
        },
      },
    },
    byCurrency: {
      type: 'array',
      items: {
        type: 'object',
        required: ['currency', 'totalAssets', 'totalLiabilities', 'netWorth'],
        properties: {
          currency: { type: 'string', example: 'COP' },
          totalAssets: { type: 'integer', format: 'int64', example: 2000000 },
          totalLiabilities: { type: 'integer', format: 'int64', example: 300000 },
          netWorth: { type: 'integer', format: 'int64', example: 1700000 },
        },
      },
    },
  },
};

export function ApiBalancesDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiQuery({
      name: 'asOf',
      required: false,
      description: 'Fecha de corte ISO 8601 para reconstruir saldos históricos desde el libro.',
      type: String,
    }),
    ApiOperation({
      summary: 'Consultar saldos por cuenta derivados del libro contable',
      description:
        'Reconstruye los saldos de todas las cuentas del espacio desde `initialBalance` más los `journal_entries` publicados hasta `asOf` (si se especifica).',
    }),
    ApiOkResponse({
      description: 'Saldos calculados.',
      schema: apiSuccessEnvelopeSchema(netWorthSummarySchema, TRANSACTIONS_MESSAGES.balances, {
        asOf: null,
        accounts: [],
        byCurrency: [
          { currency: 'COP', totalAssets: 2000000, totalLiabilities: 300000, netWorth: 1700000 },
        ],
      }),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiNetWorthDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiQuery({
      name: 'asOf',
      required: false,
      description: 'Fecha de corte ISO 8601 para calcular el patrimonio neto histórico.',
      type: String,
    }),
    ApiOperation({
      summary: 'Consultar patrimonio neto (activos menos pasivos)',
      description:
        'Clasifica activos y pasivos (tarjetas de crédito) y calcula el patrimonio neto agrupado por moneda a la fecha solicitada.',
    }),
    ApiOkResponse({
      description: 'Patrimonio neto calculado.',
      schema: apiSuccessEnvelopeSchema(netWorthSummarySchema, TRANSACTIONS_MESSAGES.netWorth, {
        asOf: null,
        accounts: [],
        byCurrency: [
          { currency: 'COP', totalAssets: 2000000, totalLiabilities: 300000, netWorth: 1700000 },
        ],
      }),
    }),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}
