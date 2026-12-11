import { createHash, randomBytes } from 'node:crypto';
import type { IssuedToken, SessionTokenService } from '../../domain/ports/session-token.port.js';

/** Token opaco de 32 bytes; en la base solo queda su SHA-256. */
export class CryptoSessionTokenService implements SessionTokenService {
  issue(): IssuedToken {
    const token = randomBytes(32).toString('base64url');

    return { token, hash: this.hash(token) };
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
