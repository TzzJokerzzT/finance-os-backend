import type { DomainError } from '../../../domain/domain-error.js';

export interface HttpErrorDescriptor {
  status: number;
  message: string;
}

/**
 * Traducción de errores de dominio a HTTP. El dominio no sabe qué es un 409 ni escribe
 * mensajes para el usuario; esta tabla es la única que lo decide.
 */
const DOMAIN_ERROR_CATALOG: Record<string, HttpErrorDescriptor> = {
  EMAIL_TAKEN: { status: 409, message: 'Ya existe una cuenta con este correo.' },
  INVALID_CREDENTIALS: { status: 401, message: 'Correo o contraseña incorrectos.' },
  SESSION_REUSED: {
    status: 401,
    message: 'La sesión fue reemplazada. Inicia sesión de nuevo.',
  },
  SESSION_EXPIRED: {
    status: 401,
    message: 'La sesión expiró por inactividad. Inicia sesión de nuevo.',
  },
  UNAUTHENTICATED: { status: 401, message: 'La sesión no es válida o expiró.' },
  INVALID_EMAIL: { status: 400, message: 'El correo no tiene un formato válido.' },
  WEAK_PASSWORD: { status: 400, message: 'La contraseña no cumple la política mínima.' },
  INVALID_DISPLAY_NAME: { status: 400, message: 'El nombre no tiene una longitud válida.' },
  ACCOUNT_NAME_TAKEN: {
    status: 409,
    message: 'Ya existe una cuenta con ese nombre en el espacio.',
  },
  ACCOUNT_INACTIVE: { status: 409, message: 'La cuenta está inactiva y no admite operaciones.' },
  ACCOUNT_FORBIDDEN: { status: 403, message: 'No tienes permisos para acceder a este recurso.' },
  INVALID_ACCOUNT_CONFIG: { status: 400, message: 'La configuración de la cuenta no es válida.' },
  INVALID_MONEY_AMOUNT: {
    status: 400,
    message: 'El monto debe ser un entero válido en unidades menores.',
  },
  CURRENCY_MISMATCH: {
    status: 400,
    message: 'Las monedas de las cuentas o categorías involucradas no coinciden.',
  },
  UNBALANCED_JOURNAL_ENTRIES: {
    status: 400,
    message: 'Los asientos contables no están balanceados.',
  },
  CATEGORY_NOT_FOUND: { status: 404, message: 'La categoría solicitada no existe.' },
  CATEGORY_TYPE_MISMATCH: {
    status: 400,
    message: 'El tipo de la categoría no coincide con la operación o su categoría padre.',
  },
  CATEGORY_CYCLE_DETECTED: {
    status: 400,
    message: 'La jerarquía de categorías no puede formar un ciclo.',
  },
  CATEGORY_INACTIVE: {
    status: 409,
    message: 'La categoría está inactiva y no puede usarse en movimientos nuevos.',
  },
  CATEGORY_NAME_TAKEN: {
    status: 409,
    message: 'Ya existe una categoría con ese nombre en el mismo nivel y tipo.',
  },
  SAME_ACCOUNT_TRANSFER: {
    status: 400,
    message: 'La cuenta de origen y la de destino deben ser distintas.',
  },
  ZERO_ADJUSTMENT_DELTA: {
    status: 400,
    message: 'El saldo objetivo coincide con el saldo actual; no hay diferencia para ajustar.',
  },
  TRANSACTION_NOT_FOUND: { status: 404, message: 'La transacción solicitada no existe.' },
  TRANSACTION_IMMUTABLE: {
    status: 409,
    message: 'Una transacción publicada es inmutable; crea una reversión si necesitas corregirla.',
  },
  INVALID_TRANSACTION_TRANSITION: {
    status: 409,
    message: 'La transición de estado de la transacción no está permitida.',
  },
  TRANSACTION_ALREADY_REVERSED: {
    status: 409,
    message: 'La transacción ya fue revertida anteriormente.',
  },
  CREDIT_LIMIT_EXCEEDED: {
    status: 409,
    message: 'La compra excede el cupo disponible de la tarjeta de crédito.',
  },
  CREDIT_PAYMENT_EXCEEDS_DEBT: {
    status: 409,
    message: 'El pago no puede superar la deuda actual de la tarjeta de crédito.',
  },
  NOT_A_CREDIT_CARD: {
    status: 400,
    message: 'La cuenta indicada no es una tarjeta de crédito.',
  },
  CREDIT_CARD_SOURCE_NOT_ALLOWED: {
    status: 400,
    message:
      'El pago de tarjeta debe realizarse desde una cuenta de activo, no desde otra tarjeta.',
  },
  BUDGET_NOT_FOUND: { status: 404, message: 'El presupuesto solicitado no existe.' },
  BUDGET_OVERLAP: {
    status: 409,
    message: 'Ya existe un presupuesto activo para esta categoría en un periodo superpuesto.',
  },
  BUDGET_ALREADY_CONSUMED: {
    status: 409,
    message: 'No es posible modificar el monto límite de un presupuesto que ya tiene consumo.',
  },
  BUDGET_CATEGORY_INVALID: {
    status: 400,
    message: 'Los presupuestos solo pueden asociarse a una categoría de gastos activa.',
  },
  BUDGET_PERIOD_NOT_ENDED: {
    status: 409,
    message: 'Solo se puede cerrar y calcular rollover una vez finalizado el periodo.',
  },
  BUDGET_INVALID_CONFIG: {
    status: 400,
    message: 'La configuración del presupuesto no es válida.',
  },
  NOTIFICATION_NOT_FOUND: { status: 404, message: 'La notificación solicitada no existe.' },
  DEBT_NOT_FOUND: { status: 404, message: 'La deuda solicitada no existe.' },
  DEBT_INVALID_CONFIG: { status: 400, message: 'La configuración de la deuda no es válida.' },
  DEBT_INSTALLMENT_BELOW_INTEREST: {
    status: 400,
    message: 'La cuota debe ser mayor al interés del primer periodo para poder amortizar la deuda.',
  },
  DEBT_PAYMENT_EXCEEDS_PRINCIPAL: {
    status: 409,
    message: 'El abono a capital supera el capital pendiente de la deuda.',
  },
  DEBT_PAYMENT_BREAKDOWN_INVALID: {
    status: 400,
    message: 'El desglose de capital, interés, seguros y comisiones no es coherente.',
  },
  DEBT_NOT_ACTIVE: {
    status: 409,
    message: 'La deuda no está activa y no admite nuevos pagos.',
  },
  SAVINGS_GOAL_NOT_FOUND: { status: 404, message: 'La meta de ahorro solicitada no existe.' },
  SAVINGS_GOAL_INVALID_CONFIG: {
    status: 400,
    message: 'La configuración de la meta de ahorro no es válida.',
  },
  GOAL_ALLOCATION_EXCEEDS_AVAILABLE: {
    status: 409,
    message: 'El monto asignado supera el saldo disponible sin comprometer en la cuenta.',
  },
  GOAL_WITHDRAWAL_EXCEEDS_ACCUMULATED: {
    status: 409,
    message: 'El monto a retirar supera el saldo acumulado en la meta de ahorro.',
  },
  GOAL_TRANSACTION_INVALID: {
    status: 400,
    message: 'La transacción asociada al aporte no es válida para esta meta de ahorro.',
  },
  RECURRING_RULE_NOT_FOUND: { status: 404, message: 'La regla recurrente solicitada no existe.' },
  RECURRING_RULE_INVALID_CONFIG: {
    status: 400,
    message: 'La configuración de la regla recurrente no es válida.',
  },
  RECURRING_EXECUTION_NOT_FOUND: {
    status: 404,
    message: 'La ejecución pendiente solicitada no existe.',
  },
  RECURRING_EXECUTION_ALREADY_RESOLVED: {
    status: 409,
    message: 'La ejecución recurrente ya fue confirmada o descartada.',
  },
  INVALID_PERIOD_RANGE: {
    status: 400,
    message: 'El periodo o rango de fechas indicado no es válido.',
  },
  INVALID_ANALYTICS_QUERY: {
    status: 400,
    message: 'Los parámetros de consulta analítica no son válidos.',
  },
  INVALID_NOTIFICATION_CONFIG: {
    status: 400,
    message: 'La configuración de la alerta o notificación no es válida.',
  },
  OBJECT_STORAGE_NOT_CONFIGURED: {
    status: 503,
    message: 'El almacenamiento de objetos (Cloudflare R2) no está configurado en este entorno.',
  },
  OBJECT_STORAGE_ERROR: {
    status: 502,
    message: 'No se pudo completar la operación en el almacenamiento de objetos.',
  },
  REPORT_NOT_FOUND: {
    status: 404,
    message: 'El tipo de reporte solicitado no existe en el catálogo.',
  },
  REPORT_EXPORT_NOT_FOUND: {
    status: 404,
    message: 'La exportación solicitada no existe en este espacio de trabajo.',
  },
  REPORT_EXPORT_EXPIRED: {
    status: 410,
    message:
      'El archivo expiró tras el periodo de retención. Genera una nueva copia con los filtros guardados.',
  },
  REPORT_INVALID_FILTERS: {
    status: 422,
    message: 'Los filtros indicados no son válidos para el tipo de reporte seleccionado.',
  },
  REPORT_RANGE_LIMIT_EXCEEDED: {
    status: 422,
    message:
      'El rango de fechas supera el límite permitido para una exportación. Reduce el rango o aplica más filtros.',
  },
  REPORT_ROW_LIMIT_EXCEEDED: {
    status: 422,
    message:
      'La exportación supera el límite máximo de filas permitido. Reduce el rango o aplica más filtros.',
  },
  REPORT_FUTURE_YEAR_NOT_ALLOWED: {
    status: 422,
    message: 'No es posible generar un reporte anual para un año futuro.',
  },
  FILE_TOO_LARGE: {
    status: 422,
    message: 'El archivo supera el tamaño máximo permitido.',
  },
  UNSUPPORTED_FILE_TYPE: {
    status: 422,
    message: 'El tipo de archivo no está permitido.',
  },
  INVALID_FILE_CONTENT: {
    status: 422,
    message: 'El archivo está corrupto o su contenido real no coincide con un formato válido.',
  },
  MALICIOUS_FILE_DETECTED: {
    status: 422,
    message:
      'El archivo fue rechazado por contener código activo, scripts o contenido potencialmente malicioso.',
  },
  ATTACHMENT_NOT_FOUND: {
    status: 404,
    message: 'El adjunto solicitado no existe en este espacio de trabajo.',
  },
  ATTACHMENT_LIMIT_EXCEEDED: {
    status: 422,
    message: 'El movimiento ya alcanzó el número máximo de adjuntos permitido.',
  },
  ATTACHMENT_UPLOAD_EXPIRED: {
    status: 410,
    message:
      'La ventana temporal de subida expiró o el archivo no se subió a R2. Solicita una nueva URL.',
  },
  ATTACHMENT_NOT_ALLOWED_FOR_TRANSACTION: {
    status: 422,
    message:
      'Solo se permiten adjuntos en movimientos de ingreso, gasto, transferencia o ajuste de saldo.',
  },
  ATTACHMENT_TRANSACTION_REVERSED: {
    status: 409,
    message: 'No se pueden agregar ni eliminar adjuntos en un movimiento revertido.',
  },
  AVATAR_UPLOAD_NOT_FOUND: {
    status: 410,
    message: 'No se encontró la foto temporal en R2 o el enlace expiró. Solicita una nueva subida.',
  },
  INVALID_CURRENT_PASSWORD: {
    status: 400,
    message: 'La contraseña actual no es correcta.',
  },
  SAME_PASSWORD_NOT_ALLOWED: {
    status: 400,
    message: 'La nueva contraseña debe ser diferente a la contraseña actual.',
  },
};

export function describeDomainError(error: DomainError): HttpErrorDescriptor {
  return (
    DOMAIN_ERROR_CATALOG[error.code] ?? { status: 400, message: 'La solicitud no pudo procesarse.' }
  );
}

/** Códigos por estado HTTP, para lo que no viene del dominio (throttler, 404 de NestJS…). */
const STATUS_CATALOG: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  410: 'GONE',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
  500: 'INTERNAL_ERROR',
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
};

export function codeForStatus(status: number): string {
  return STATUS_CATALOG[status] ?? 'ERROR';
}
