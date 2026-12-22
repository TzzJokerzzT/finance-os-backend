import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import {
  ApiForbiddenErrorResponse,
  ApiTooManyRequestsErrorResponse,
  ApiUnauthorizedSessionResponse,
} from '../../../../shared/presentation/http/swagger/api-envelope.swagger.js';
import { SESSION_COOKIE_AUTH } from '../../../../shared/presentation/http/swagger/setup-swagger.js';
import { REPORT_FORMATS, REPORT_TYPES } from '../../domain/catalog/report-catalog.js';

function ApiProtectedReportsDocs(): MethodDecorator {
  return applyDecorators(
    ApiCookieAuth(SESSION_COOKIE_AUTH),
    ApiUnauthorizedSessionResponse(),
    ApiForbiddenErrorResponse(),
    ApiTooManyRequestsErrorResponse(),
  );
}

export function ApiGetReportCatalogDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedReportsDocs(),
    ApiOperation({
      summary: 'Consultar catálogo declarativo de reportes',
      description:
        'Devuelve los 8 tipos de reporte disponibles (XLSX y PDF), sus columnas tipadas, filtros permitidos y límites operativos.',
    }),
    ApiResponse({ status: 200, description: 'Catálogo declarativo de reportes.' }),
  );
}

export function ApiPreviewReportDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedReportsDocs(),
    ApiOperation({
      summary: 'Previsualizar conteo, totales y muestra de un reporte',
      description:
        'Calcula el conteo de filas, totales por moneda y filas de muestra usando exactamente las mismas consultas que alimentan los archivos XLSX y PDF.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['reportType'],
        properties: {
          reportType: { type: 'string', enum: [...REPORT_TYPES] },
          filters: { type: 'object', additionalProperties: true },
        },
        example: {
          reportType: 'TRANSACTIONS',
          filters: { preset: 'THIS_MONTH', currency: 'COP' },
        },
      },
    }),
    ApiResponse({ status: 200, description: 'Vista previa calculada con totales reconciliados.' }),
    ApiResponse({ status: 422, description: 'Filtros inválidos o rango de fechas excedido.' }),
  );
}

export function ApiExportReportDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedReportsDocs(),
    ApiOperation({
      summary: 'Generar y almacenar exportación de reporte (XLSX o PDF)',
      description:
        'Genera el reporte en el servidor, lo almacena en Cloudflare R2 bajo `reports/history/{workspaceId}/{exportId}.{ext}`, registra la auditoría en PostgreSQL y devuelve una URL prefirmada corta de descarga.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['reportType', 'format'],
        properties: {
          reportType: { type: 'string', enum: [...REPORT_TYPES] },
          format: { type: 'string', enum: [...REPORT_FORMATS] },
          filters: { type: 'object', additionalProperties: true },
        },
        example: {
          reportType: 'FINANCIAL_SUMMARY',
          format: 'PDF',
          filters: { preset: 'THIS_MONTH' },
        },
      },
    }),
    ApiResponse({ status: 201, description: 'Reporte generado con URL prefirmada de descarga.' }),
    ApiResponse({
      status: 422,
      description: 'Límites de filas/rango excedidos o filtros inválidos.',
    }),
    ApiResponse({ status: 503, description: 'Almacenamiento R2 no configurado.' }),
  );
}

export function ApiExportAnnualReportDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedReportsDocs(),
    ApiOperation({
      summary: 'Generar reporte anual consolidado (XLSX o PDF)',
      description:
        'Consolida mes a mes ingresos, gastos, flujo neto, evolución patrimonial, deudas y ahorro del año calendario en la zona horaria del workspace. Rechaza años futuros con 422.',
    }),
    ApiBody({
      schema: {
        type: 'object',
        required: ['year', 'format'],
        properties: {
          year: { type: 'integer', example: 2025 },
          format: { type: 'string', enum: [...REPORT_FORMATS] },
          currency: { type: 'string', example: 'COP' },
        },
      },
    }),
    ApiResponse({ status: 201, description: 'Reporte anual generado y almacenado en R2.' }),
    ApiResponse({ status: 422, description: 'Año futuro no permitido o parámetro inválido.' }),
  );
}

export function ApiListReportExportsDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedReportsDocs(),
    ApiOperation({
      summary: 'Listar historial de exportaciones del espacio de trabajo',
      description:
        'Lista los reportes generados en el workspace (compartidos entre miembros con `reports:export`), indicando autor, filtros, totales y estado (`READY`, `EXPIRED`, `FAILED`).',
    }),
    ApiQuery({ name: 'reportType', required: false, enum: [...REPORT_TYPES] }),
    ApiQuery({ name: 'format', required: false, enum: [...REPORT_FORMATS] }),
    ApiQuery({ name: 'status', required: false, enum: ['READY', 'EXPIRED', 'FAILED'] }),
    ApiQuery({ name: 'limit', required: false, type: Number, example: 20 }),
    ApiQuery({ name: 'offset', required: false, type: Number, example: 0 }),
    ApiResponse({ status: 200, description: 'Historial paginado de exportaciones.' }),
  );
}

export function ApiDownloadReportExportDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedReportsDocs(),
    ApiOperation({
      summary: 'Obtener URL prefirmada de descarga para un reporte existente',
      description:
        'Valida pertenencia al workspace y vigencia del archivo (retención 90 días) y genera una nueva URL prefirmada temporal en Cloudflare R2.',
    }),
    ApiParam({ name: 'id', description: 'UUID de la exportación.' }),
    ApiResponse({ status: 200, description: 'URL prefirmada temporal generada.' }),
    ApiResponse({ status: 404, description: 'Exportación no encontrada en el workspace.' }),
    ApiResponse({
      status: 410,
      description:
        'Archivo expirado tras la retención; utiliza /regenerate para crear una nueva copia.',
    }),
  );
}

export function ApiRegenerateReportExportDocs(): MethodDecorator {
  return applyDecorators(
    ApiProtectedReportsDocs(),
    ApiOperation({
      summary: 'Regenerar una exportación previa con los datos actuales',
      description:
        'Reutiliza el tipo de reporte, formato y filtros guardados de una exportación anterior (p. ej. expirada) y genera una nueva foto contra el libro actual.',
    }),
    ApiParam({ name: 'id', description: 'UUID de la exportación origen.' }),
    ApiResponse({ status: 201, description: 'Nueva exportación generada con URL prefirmada.' }),
    ApiResponse({ status: 404, description: 'Exportación origen no encontrada.' }),
  );
}
