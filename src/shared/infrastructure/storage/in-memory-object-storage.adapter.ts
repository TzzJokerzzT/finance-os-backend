import {
  type GetObjectBufferInput,
  type GetObjectBufferResult,
  type HeadObjectResult,
  type ObjectStoragePort,
  ObjectStorageSizeExceededError,
  type PresignedDownloadUrlInput,
  type PresignedDownloadUrlResult,
  type PresignedUploadUrlInput,
  type PresignedUploadUrlResult,
  type PutObjectInput,
  type PutObjectResult,
} from '../../application/ports/object-storage.port.js';

export interface StoredMemoryObject {
  key: string;
  body: Buffer;
  contentType: string;
  contentDisposition?: string;
  metadata?: Record<string, string>;
}

/**
 * Implementación en memoria de `ObjectStoragePort` para pruebas unitarias y de integración
 * sin dependencias externas de red.
 */
export class InMemoryObjectStorageAdapter implements ObjectStoragePort {
  private readonly objects = new Map<string, StoredMemoryObject>();

  isConfigured(): boolean {
    return true;
  }

  async putObject(input: PutObjectInput): Promise<PutObjectResult> {
    this.objects.set(input.key, {
      key: input.key,
      body: Buffer.from(input.body),
      contentType: input.contentType,
      contentDisposition: input.contentDisposition,
      metadata: input.metadata ? { ...input.metadata } : undefined,
    });

    return {
      key: input.key,
      sizeBytes: input.body.byteLength,
      etag: `"mem-${input.body.byteLength}"`,
    };
  }

  async getPresignedUploadUrl(input: PresignedUploadUrlInput): Promise<PresignedUploadUrlResult> {
    const expiresAt = new Date(Date.now() + input.expiresInSeconds * 1000);
    const encodedKey = encodeURIComponent(input.key);

    return {
      url: `https://r2.test.local/upload/${encodedKey}?len=${input.contentLength}&expires=${Math.floor(expiresAt.getTime() / 1000)}`,
      expiresAt,
      requiredHeaders: {
        'Content-Type': input.contentType,
      },
    };
  }

  async getPresignedDownloadUrl(
    input: PresignedDownloadUrlInput,
  ): Promise<PresignedDownloadUrlResult> {
    const expiresAt = new Date(Date.now() + input.expiresInSeconds * 1000);
    const encodedKey = encodeURIComponent(input.key);
    const encodedFilename = encodeURIComponent(input.filename);
    const disposition = input.disposition ?? 'attachment';

    return {
      url: `https://r2.test.local/${encodedKey}?filename=${encodedFilename}&disposition=${disposition}&expires=${Math.floor(expiresAt.getTime() / 1000)}`,
      expiresAt,
    };
  }

  async getObjectBuffer(input: GetObjectBufferInput): Promise<GetObjectBufferResult | null> {
    const found = this.objects.get(input.key);
    if (!found) {
      return null;
    }

    if (found.body.byteLength > input.maxBytes) {
      throw new ObjectStorageSizeExceededError(input.maxBytes);
    }

    return {
      body: Buffer.from(found.body),
      contentType: found.contentType,
      sizeBytes: found.body.byteLength,
    };
  }

  async headObject(key: string): Promise<HeadObjectResult> {
    const found = this.objects.get(key);
    if (!found) {
      return { exists: false };
    }

    return { exists: true, sizeBytes: found.body.byteLength };
  }

  async deleteObject(key: string): Promise<void> {
    this.objects.delete(key);
  }

  getStoredObject(key: string): StoredMemoryObject | undefined {
    return this.objects.get(key);
  }

  listKeys(): string[] {
    return Array.from(this.objects.keys());
  }

  clear(): void {
    this.objects.clear();
  }
}
