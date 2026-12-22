import { DomainError } from '../../../../shared/domain/domain-error.js';

export class ReportNotFoundError extends DomainError {
  readonly code = 'REPORT_NOT_FOUND';

  constructor(message = 'El tipo de reporte solicitado no existe en el catálogo.') {
    super(message);
  }
}

export class ReportExportNotFoundError extends DomainError {
  readonly code = 'REPORT_EXPORT_NOT_FOUND';

  constructor(message = 'La exportación solicitada no existe en este espacio de trabajo.') {
    super(message);
  }
}

export class ReportExportExpiredError extends DomainError {
  readonly code = 'REPORT_EXPORT_EXPIRED';

  constructor(
    message = 'El archivo expiró tras el periodo de retención. Genera una nueva copia con los filtros guardados.',
  ) {
    super(message);
  }
}

export class ReportInvalidFiltersError extends DomainError {
  readonly code = 'REPORT_INVALID_FILTERS';

  constructor(message = 'Los filtros indicados no son válidos para este tipo de reporte.') {
    super(message);
  }
}

export class ReportRangeLimitExceededError extends DomainError {
  readonly code = 'REPORT_RANGE_LIMIT_EXCEEDED';

  constructor(maxRangeDays: number) {
    super(
      `El rango de fechas supera el límite máximo permitido de ${maxRangeDays} días. Reduce el rango o aplica más filtros.`,
    );
  }
}

export class ReportRowLimitExceededError extends DomainError {
  readonly code = 'REPORT_ROW_LIMIT_EXCEEDED';

  constructor(rowCount: number, maxRows: number) {
    super(
      `La exportación tiene ${rowCount} filas y supera el límite máximo permitido de ${maxRows}. Reduce el rango o aplica más filtros.`,
    );
  }
}

export class ReportFutureYearNotAllowedError extends DomainError {
  readonly code = 'REPORT_FUTURE_YEAR_NOT_ALLOWED';

  constructor(year: number) {
    super(`No es posible generar un reporte anual para el año futuro ${year}.`);
  }
}
