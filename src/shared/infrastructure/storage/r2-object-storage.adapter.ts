import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type GetObjectBufferInput,
  type GetObjectBufferResult,
  type HeadObjectResult,
  ObjectStorageNotConfiguredError,
  ObjectStorageOperationError,
  type ObjectStoragePort,
  ObjectStorageSizeExceededError,
  type PresignedDownloadUrlInput,
  type PresignedDownloadUrlResult,
  type PresignedUploadUrlInput,
  type PresignedUploadUrlResult,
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

async function readBoundedStream(body: unknown, maxBytes: number): Promise<Buffer> {
  if (!body) {
    return Buffer.alloc(0);
  }

  if (Buffer.isBuffer(body)) {
    if (body.byteLength > maxBytes) {
      throw new ObjectStorageSizeExceededError(maxBytes);
    }
    return body;
  }

  if (body instanceof Uint8Array) {
    if (body.byteLength > maxBytes) {
      throw new ObjectStorageSizeExceededError(maxBytes);
    }
    return Buffer.from(body);
  }

  const asyncIterable = body as AsyncIterable<Uint8Array>;
  if (typeof asyncIterable[Symbol.asyncIterator] === 'function') {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of asyncIterable) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.byteLength;
      if (total > maxBytes) {
        throw new ObjectStorageSizeExceededError(maxBytes);
      }
      chunks.push(buf);
    }
    return Buffer.concat(chunks, total);
  }

  const byteArrayReader = body as { transformToByteArray?: () => Promise<Uint8Array> };
  if (typeof byteArrayReader.transformToByteArray === 'function') {
    const bytes = await byteArrayReader.transformToByteArray();
    if (bytes.byteLength > maxBytes) {
      throw new ObjectStorageSizeExceededError(maxBytes);
    }
    return Buffer.from(bytes);
  }

  throw new ObjectStorageOperationError('Formato de cuerpo de respuesta de R2 no soportado.');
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

  async getPresignedUploadUrl(input: PresignedUploadUrlInput): Promise<PresignedUploadUrlResult> {
    const { client, bucket } = this.requireClient();

    try {
      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: input.key,
        ContentType: input.contentType,
        ContentLength: input.contentLength,
      });

      const url = await getSignedUrl(client, command, {
        expiresIn: input.expiresInSeconds,
      });

      return {
        url,
        expiresAt: new Date(Date.now() + input.expiresInSeconds * 1000),
        requiredHeaders: {
          'Content-Type': input.contentType,
        },
      };
    } catch (error) {
      this.logger.error(
        `Error generando URL prefirmada de subida para ${input.key}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new ObjectStorageOperationError(
        'No se pudo generar el enlace temporal de subida en Cloudflare R2.',
      );
    }
  }

  async getPresignedDownloadUrl(
    input: PresignedDownloadUrlInput,
  ): Promise<PresignedDownloadUrlResult> {
    const { client, bucket } = this.requireClient();
    const safeFilename = sanitizeDownloadFilename(input.filename);
    const disposition = input.disposition ?? 'attachment';

    try {
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: input.key,
        ResponseContentDisposition: `${disposition}; filename="${safeFilename}"`,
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

  async getObjectBuffer(input: GetObjectBufferInput): Promise<GetObjectBufferResult | null> {
    const { client, bucket } = this.requireClient();

    try {
      const response = await client.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: input.key,
        }),
      );

      if (typeof response.ContentLength === 'number' && response.ContentLength > input.maxBytes) {
        throw new ObjectStorageSizeExceededError(input.maxBytes);
      }

      const body = await readBoundedStream(response.Body, input.maxBytes);

      return {
        body,
        contentType: response.ContentType ?? null,
        sizeBytes: body.byteLength,
      };
    } catch (error) {
      if (error instanceof ObjectStorageSizeExceededError) {
        throw error;
      }

      if (isNotFoundS3Error(error)) {
        return null;
      }

      this.logger.error(
        `Error descargando objeto ${input.key} desde Cloudflare R2`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new ObjectStorageOperationError(
        'No se pudo leer el archivo temporal desde el almacenamiento de objetos.',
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

  async deleteObject(key: string): Promise<void> {
    const { client, bucket } = this.requireClient();

    try {
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );
    } catch (error) {
      if (isNotFoundS3Error(error)) {
        return;
      }

      this.logger.error(
        `Error eliminando objeto ${key} en Cloudflare R2`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new ObjectStorageOperationError(
        'No se pudo eliminar el archivo del almacenamiento de objetos.',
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
