import type {
  HeadObjectResult,
  ObjectStoragePort,
  PresignedDownloadUrlInput,
  PresignedDownloadUrlResult,
  PutObjectInput,
  PutObjectResult,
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

  async getPresignedDownloadUrl(
    input: PresignedDownloadUrlInput,
  ): Promise<PresignedDownloadUrlResult> {
    const expiresAt = new Date(Date.now() + input.expiresInSeconds * 1000);
    const encodedKey = encodeURIComponent(input.key);
    const encodedFilename = encodeURIComponent(input.filename);

    return {
      url: `https://r2.test.local/${encodedKey}?filename=${encodedFilename}&expires=${Math.floor(expiresAt.getTime() / 1000)}`,
      expiresAt,
    };
  }

  async headObject(key: string): Promise<HeadObjectResult> {
    const found = this.objects.get(key);
    if (!found) {
      return { exists: false };
    }

    return { exists: true, sizeBytes: found.body.byteLength };
  }

  getStoredObject(key: string): StoredMemoryObject | undefined {
    return this.objects.get(key);
  }

  deleteObject(key: string): void {
    this.objects.delete(key);
  }

  clear(): void {
    this.objects.clear();
  }
}
