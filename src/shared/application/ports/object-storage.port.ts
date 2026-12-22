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

export interface PresignedDownloadUrlInput {
  key: string;
  filename: string;
  contentType?: string;
  expiresInSeconds: number;
}

export interface PresignedDownloadUrlResult {
  url: string;
  expiresAt: Date;
}

export interface HeadObjectResult {
  exists: boolean;
  sizeBytes?: number;
}

/**
 * Puerto compartido de almacenamiento de objetos (Cloudflare R2 / S3).
 * Reutilizable por reportes, avatares y futuros adjuntos de transacciones.
 */
export interface ObjectStoragePort {
  isConfigured(): boolean;
  putObject(input: PutObjectInput): Promise<PutObjectResult>;
  getPresignedDownloadUrl(input: PresignedDownloadUrlInput): Promise<PresignedDownloadUrlResult>;
  headObject(key: string): Promise<HeadObjectResult>;
}

export const OBJECT_STORAGE_PORT = Symbol('OBJECT_STORAGE_PORT');
