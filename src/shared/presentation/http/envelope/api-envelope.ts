export type ApiStatus = 'success' | 'error';

/** Detalle de error: código estable para el cliente y, si aplica, errores por campo. */
export interface ApiErrorDetails {
  code: string;
  fields: Record<string, string[]> | null;
}

export interface ApiSuccessBody<T> {
  status: 'success';
  data: T;
  message: string;
}

export interface ApiErrorBody {
  status: 'error';
  data: null;
  message: string;
  errors: ApiErrorDetails;
}

export type ApiBody<T> = ApiSuccessBody<T> | ApiErrorBody;

export function successBody<T>(data: T, message: string): ApiSuccessBody<T> {
  return { status: 'success', data, message };
}

export function errorBody(
  code: string,
  message: string,
  fields: Record<string, string[]> | null = null,
): ApiErrorBody {
  return { status: 'error', data: null, message, errors: { code, fields } };
}
