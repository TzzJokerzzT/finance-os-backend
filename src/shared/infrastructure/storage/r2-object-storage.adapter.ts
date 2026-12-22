import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type HeadObjectResult,
  ObjectStorageNotConfiguredError,
  ObjectStorageOperationError,
  type ObjectStoragePort,
  type PresignedDownloadUrlInput,
  type PresignedDownloadUrlResult,
  type PutObjectInput,
  type PutObjectResult,
} from '../../application/ports/object-storage.port.js';
import { AppConfig } from '../config/app-config.js';

function sanitizeDownloadFilename(filename: string): string {
  return filename.replace(/["\\\r\n]/g, '_');
}

function isNotFoundS3Error(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const candidate = error as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };

  return (
    candidate.name === 'NotFound' ||
    candidate.name === 'NoSuchKey' ||
    candidate.Code === 'NoSuchKey' ||
    candidate.$metadata?.httpStatusCode === 404
  );
}

/**
 * Adaptador de almacenamiento de objetos sobre Cloudflare R2 mediante el SDK S3.
 */
@Injectable()
export class R2ObjectStorageAdapter implements ObjectStoragePort {
  private readonly logger = new Logger(R2ObjectStorageAdapter.name);
  private readonly client: S3Client | null;
  private readonly bucket: string | null;

  constructor(@Inject(AppConfig) config: AppConfig) {
    const r2 = config.r2;
    if (!r2) {
      this.client = null;
      this.bucket = null;
      return;
    }

    this.bucket = r2.bucket;
    this.client = new S3Client({
      region: r2.region,
      endpoint: r2.endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
      },
    });
  }

  isConfigured(): boolean {
    return this.client !== null && this.bucket !== null;
  }

  async putObject(input: PutObjectInput): Promise<PutObjectResult> {
    const { client, bucket } = this.requireClient();

    try {
      const response = await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: input.key,
          Body: input.body,
          ContentType: input.contentType,
          ContentDisposition: input.contentDisposition,
          Metadata: input.metadata,
        }),
      );

      return {
        key: input.key,
        sizeBytes: input.body.byteLength,
        etag: response.ETag ?? null,
      };
    } catch (error) {
      this.logger.error(
        `Error subiendo objeto ${input.key} a Cloudflare R2`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new ObjectStorageOperationError(
        'No se pudo almacenar el archivo generado en Cloudflare R2.',
      );
    }
  }

  async getPresignedDownloadUrl(
    input: PresignedDownloadUrlInput,
  ): Promise<PresignedDownloadUrlResult> {
    const { client, bucket } = this.requireClient();
    const safeFilename = sanitizeDownloadFilename(input.filename);

    try {
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: input.key,
        ResponseContentDisposition: `attachment; filename="${safeFilename}"`,
        ...(input.contentType ? { ResponseContentType: input.contentType } : {}),
      });

      const url = await getSignedUrl(client, command, {
        expiresIn: input.expiresInSeconds,
      });

      return {
        url,
        expiresAt: new Date(Date.now() + input.expiresInSeconds * 1000),
      };
    } catch (error) {
      this.logger.error(
        `Error generando URL prefirmada para ${input.key}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new ObjectStorageOperationError(
        'No se pudo generar el enlace temporal de descarga en Cloudflare R2.',
      );
    }
  }

  async headObject(key: string): Promise<HeadObjectResult> {
    const { client, bucket } = this.requireClient();

    try {
      const response = await client.send(
        new HeadObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );

      return {
        exists: true,
        sizeBytes: response.ContentLength,
      };
    } catch (error) {
      if (isNotFoundS3Error(error)) {
        return { exists: false };
      }

      this.logger.error(
        `Error verificando objeto ${key} en Cloudflare R2`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new ObjectStorageOperationError(
        'No se pudo verificar el archivo en el almacenamiento de objetos.',
      );
    }
  }

  private requireClient(): { client: S3Client; bucket: string } {
    if (!this.client || !this.bucket) {
      throw new ObjectStorageNotConfiguredError();
    }

    return { client: this.client, bucket: this.bucket };
  }
}
