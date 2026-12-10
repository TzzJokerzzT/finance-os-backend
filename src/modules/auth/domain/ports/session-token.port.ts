export interface IssuedToken {
  /** Valor que viaja al cliente en la cookie. Nunca se guarda en la base. */
  token: string;
  /** SHA-256 del token: lo único que se persiste. */
  hash: string;
}

export interface SessionTokenService {
  issue(): IssuedToken;
  hash(token: string): string;
}

export const SESSION_TOKEN_SERVICE = Symbol('SESSION_TOKEN_SERVICE');
