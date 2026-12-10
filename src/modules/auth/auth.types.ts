import type { WorkspaceRole } from '../../database/schema';

export interface SessionMeta {
  userAgent?: string | null;
  ipAddress?: string | null;
}

/** Proyección pública: nunca contiene el hash de la contraseña ni el id de sesión. */
export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  createdAt: Date;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  role: WorkspaceRole;
}

export interface AuthenticatedUser extends PublicUser {
  sessionId: string;
  workspace: WorkspaceSummary | null;
}

export interface IssuedSession {
  token: string;
  expiresAt: Date;
}

export interface AuthOutcome {
  user: PublicUser;
  workspace: WorkspaceSummary | null;
  session: IssuedSession;
}

export function toPublicUser(user: PublicUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    createdAt: user.createdAt,
  };
}
