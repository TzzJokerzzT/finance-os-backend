import { DomainError } from '../../domain/domain-error.js';

export class ObjectStorageNotConfiguredError extends DomainError {
  readonly code = 'OBJECT_STORAGE_NOT_CONFIGURED';

  constructor(
    message = 'El almacenamiento de objetos (Cloudflare R2) no está configurado en este entorno.',
  ) {
    super(message);
  }
}

export class ObjectStorageOperationError extends DomainError {
  readonly code = 'OBJECT_STORAGE_ERROR';

  constructor(message = 'No se pudo completar la operación en el almacenamiento de objetos.') {
    super(message);
  }
}

export class ObjectStorageSizeExceededError extends DomainError {
  readonly code = 'FILE_TOO_LARGE';

  constructor(maxBytes: number) {
    super(`El archivo supera el tamaño máximo permitido de ${maxBytes} bytes.`);
  }
}

export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
  contentDisposition?: string;
  metadata?: Record<string, string>;
}

export interface PutObjectResult {
  key: string;
  sizeBytes: number;
  etag: string | null;
}

export interface PresignedUploadUrlInput {
  key: string;
  contentType: string;
  contentLength: number;
  expiresInSeconds: number;
}

export interface PresignedUploadUrlResult {
  url: string;
  expiresAt: Date;
  requiredHeaders: Record<string, string>;
}

export interface PresignedDownloadUrlInput {
  key: string;
  filename: string;
  contentType?: string;
  disposition?: 'attachment' | 'inline';
  expiresInSeconds: number;
}

export interface PresignedDownloadUrlResult {
  url: string;
  expiresAt: Date;
}

export interface GetObjectBufferInput {
  key: string;
  maxBytes: number;
}

export interface GetObjectBufferResult {
  body: Buffer;
  contentType: string | null;
  sizeBytes: number;
}

export interface HeadObjectResult {
  exists: boolean;
  sizeBytes?: number;
}

/**
 * Puerto compartido de almacenamiento de objetos (Cloudflare R2 / S3).
 * Reutilizable por reportes, avatares y adjuntos de movimientos.
 */
export interface ObjectStoragePort {
  isConfigured(): boolean;
  putObject(input: PutObjectInput): Promise<PutObjectResult>;
  getPresignedUploadUrl(input: PresignedUploadUrlInput): Promise<PresignedUploadUrlResult>;
  getPresignedDownloadUrl(input: PresignedDownloadUrlInput): Promise<PresignedDownloadUrlResult>;
  getObjectBuffer(input: GetObjectBufferInput): Promise<GetObjectBufferResult | null>;
  headObject(key: string): Promise<HeadObjectResult>;
  deleteObject(key: string): Promise<void>;
}

export const OBJECT_STORAGE_PORT = Symbol('OBJECT_STORAGE_PORT');
