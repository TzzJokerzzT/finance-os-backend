import { Global, Module } from '@nestjs/common';
import { FILE_SECURITY_VALIDATOR } from '../../application/ports/file-security-validator.port.js';
import { OBJECT_STORAGE_PORT } from '../../application/ports/object-storage.port.js';
import { FileSecurityValidatorService } from './file-security-validator.service.js';
import { R2ObjectStorageAdapter } from './r2-object-storage.adapter.js';

@Global()
@Module({
  providers: [
    { provide: OBJECT_STORAGE_PORT, useClass: R2ObjectStorageAdapter },
    { provide: FILE_SECURITY_VALIDATOR, useClass: FileSecurityValidatorService },
  ],
  exports: [OBJECT_STORAGE_PORT, FILE_SECURITY_VALIDATOR],
})
export class StorageModule {}
