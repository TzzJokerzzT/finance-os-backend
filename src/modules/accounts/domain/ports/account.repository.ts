import type { AccountRecord, AccountType } from '../entities/account.js';

export interface CreateAccountInput {
  workspaceId: string;
  name: string;
  institution: string | null;
  type: AccountType;
  currency: string;
  initialBalance: bigint;
  openedAt: Date;
  creditLimit: bigint | null;
  billingDay: number | null;
  paymentDueDay: number | null;
}

export interface UpdateAccountInput {
  workspaceId: string;
  accountId: string;
  name?: string;
  institution?: string | null;
  isActive?: boolean;
  creditLimit?: bigint | null;
  billingDay?: number | null;
  paymentDueDay?: number | null;
}

export interface AccountRepository {
  create(input: CreateAccountInput): Promise<AccountRecord>;

  findByIdInWorkspace(workspaceId: string, accountId: string): Promise<AccountRecord | null>;

  listPaginated(input: {
    workspaceId: string;
    type?: AccountType;
    includeInactive?: boolean;
    limit: number;
    offset: number;
  }): Promise<{ items: AccountRecord[]; total: number }>;

  listAllForWorkspace(workspaceId: string): Promise<AccountRecord[]>;

  update(input: UpdateAccountInput): Promise<AccountRecord | null>;
}

export const ACCOUNT_REPOSITORY = Symbol('ACCOUNT_REPOSITORY');
