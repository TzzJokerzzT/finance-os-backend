import { Inject, Injectable } from '@nestjs/common';
import bcrypt from 'bcrypt';
import { AppConfig } from '../../../../shared/infrastructure/config/app-config.js';
import type { PasswordHasher } from '../../domain/ports/password-hasher.port.js';

@Injectable()
export class BcryptPasswordHasher implements PasswordHasher {
  constructor(@Inject(AppConfig) private readonly config: AppConfig) {}

  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, this.config.bcryptCost);
  }

  verify(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }
}
