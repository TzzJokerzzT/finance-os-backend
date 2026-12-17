import type { Request } from 'express';
import type { WorkspaceMembership } from '../../../../shared/authz/require-workspace.js';
import type { SessionIdentity } from '../../application/dto/auth.dto.js';

/** `cookies` lo declara `@types/cookie-parser`; aquí se añaden identidad y tenencia resueltas. */
export interface RequestWithIdentity extends Request {
  identity?: SessionIdentity;
  workspace?: WorkspaceMembership;
}
