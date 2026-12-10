export const WORKSPACE_ROLES = ['OWNER', 'ADMIN', 'MEMBER'] as const;

export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export interface WorkspaceSummary {
  id: string;
  name: string;
  role: WorkspaceRole;
}

export class Workspace {
  private constructor(private readonly props: { id: string; name: string }) {}

  /** Todo usuario recibe un espacio privado propio al registrarse. */
  static createForOwner(input: { id: string; ownerDisplayName: string }): Workspace {
    return new Workspace({ id: input.id, name: `Espacio de ${input.ownerDisplayName}` });
  }

  static fromPersistence(input: { id: string; name: string }): Workspace {
    return new Workspace(input);
  }

  get id(): string {
    return this.props.id;
  }

  get name(): string {
    return this.props.name;
  }
}
