import type { WorkspaceRole } from '../domain/workspace-role.js';

export interface WorkspaceMembership {
  workspaceId: string;
  workspaceName: string;
  baseCurrency: string;
  timezone: string;
  role: WorkspaceRole;
}

export interface WorkspaceMembershipReader {
  findMembership(userId: string, workspaceId: string): Promise<WorkspaceMembership | null>;
  findPrimaryMembership(userId: string): Promise<WorkspaceMembership | null>;
}

export const WORKSPACE_MEMBERSHIP_READER = Symbol('WORKSPACE_MEMBERSHIP_READER');

export type RequireWorkspaceResult =
  | { ok: true; workspace: WorkspaceMembership }
  | { ok: false; reason: 'WORKSPACE_FORBIDDEN' | 'NO_WORKSPACE_MEMBERSHIP' };

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resuelve el espacio de trabajo en el servidor a partir de la identidad autenticada.
 * Si llega un identificador en la ruta (`requestedWorkspaceId`), exige membresía explícita
 * y valida el formato UUID antes de tocar la base para evitar errores de sintaxis SQL.
 */
export async function requireWorkspace(input: {
  userId: string;
  requestedWorkspaceId?: string | null;
  reader: WorkspaceMembershipReader;
}): Promise<RequireWorkspaceResult> {
  const { userId, requestedWorkspaceId, reader } = input;

  if (requestedWorkspaceId !== undefined && requestedWorkspaceId !== null) {
    if (!UUID_REGEX.test(requestedWorkspaceId)) {
      return { ok: false, reason: 'WORKSPACE_FORBIDDEN' };
    }

    const membership = await reader.findMembership(userId, requestedWorkspaceId);

    if (!membership) {
      return { ok: false, reason: 'WORKSPACE_FORBIDDEN' };
    }

    return { ok: true, workspace: membership };
  }

  const primary = await reader.findPrimaryMembership(userId);

  if (!primary) {
    return { ok: false, reason: 'NO_WORKSPACE_MEMBERSHIP' };
  }

  return { ok: true, workspace: primary };
}
