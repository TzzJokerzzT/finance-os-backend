import type { PublicUser } from '../../domain/entities/user';
import type { WorkspaceSummary } from '../../domain/entities/workspace';

export interface SessionContext {
  userAgent: string | null;
  ipAddress: string | null;
}

export interface RegisterUserInput extends SessionContext {
  email: string;
  password: string;
  displayName: string;
}

export interface LoginInput extends SessionContext {
  email: string;
  password: string;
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
}
