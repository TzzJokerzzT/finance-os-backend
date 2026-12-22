import { Global, Module } from '@nestjs/common';
import { OBJECT_STORAGE_PORT } from '../../application/ports/object-storage.port.js';
import { R2ObjectStorageAdapter } from './r2-object-storage.adapter.js';

@Global()
@Module({
  providers: [{ provide: OBJECT_STORAGE_PORT, useClass: R2ObjectStorageAdapter }],
  exports: [OBJECT_STORAGE_PORT],
})
export class StorageModule {}
