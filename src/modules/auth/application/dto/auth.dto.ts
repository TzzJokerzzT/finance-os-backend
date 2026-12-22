import type { PublicUser } from '../../domain/entities/user.js';
import type { WorkspaceSummary } from '../../domain/entities/workspace.js';

export interface SessionContext {
  userAgent: string | null;
  ipAddress: string | null;
}

export interface RegisterUserInput extends SessionContext {
  email: string;
  password: string;
  displayName: string;
  /** Token de la sesión que el cliente ya traía, si la hay: se rota al autenticarse. */
  currentSessionToken: string | null;
}

export interface LoginInput extends SessionContext {
  email: string;
  password: string;
  currentSessionToken: string | null;
}

export interface IssuedSession {
  token: string;
  expiresAt: Date;
}

export interface AuthResult {
  user: PublicUser;
  workspace: WorkspaceSummary | null;
  session: IssuedSession;
}

export interface SessionIdentity {
  user: PublicUser;
  workspace: WorkspaceSummary | null;
  /** Instante ISO 8601 UTC de expiración por inactividad de la sesión actual. */
  expiresAt: string;
  /** Ventana deslizante de inactividad configurada en segundos (p. ej. 1800 = 30 min). */
  idleTimeoutSeconds: number;
}
