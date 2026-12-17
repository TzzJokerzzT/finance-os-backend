import type { WorkspaceRole } from '../domain/workspace-role.js';
import { hasAllPermissions, hasMinRole, type Permission } from './permissions.js';
import type { WorkspaceMembership } from './require-workspace.js';

export type AuthorizationDecision =
  | { allowed: true }
  | { allowed: false; reason: 'INSUFFICIENT_ROLE' };

export function evaluateAuthorization(input: {
  workspace: WorkspaceMembership;
  requiredPermissions?: readonly Permission[];
  minRole?: WorkspaceRole;
}): AuthorizationDecision {
  const { workspace, requiredPermissions = [], minRole } = input;

  if (minRole && !hasMinRole(workspace.role, minRole)) {
    return { allowed: false, reason: 'INSUFFICIENT_ROLE' };
  }

  if (requiredPermissions.length > 0 && !hasAllPermissions(workspace.role, requiredPermissions)) {
    return { allowed: false, reason: 'INSUFFICIENT_ROLE' };
  }

  return { allowed: true };
}
