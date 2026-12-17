import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import { isUniqueViolation } from '../../../../shared/infrastructure/database/errors.js';
import {
  accounts,
  ledgerAccounts,
} from '../../../../shared/infrastructure/database/schema/index.js';
import {
  type AccountRecord,
  type AccountType,
  ledgerKindForAccountType,
} from '../../domain/entities/account.js';
import { AccountNameTakenError } from '../../domain/errors/account.errors.js';
import type {
  AccountRepository,
  CreateAccountInput,
  UpdateAccountInput,
} from '../../domain/ports/account.repository.js';

const ACCOUNT_COLUMNS = {
  id: accounts.id,
  workspaceId: accounts.workspaceId,
  ledgerAccountId: accounts.ledgerAccountId,
  name: accounts.name,
  institution: accounts.institution,
  type: accounts.type,
  currency: accounts.currency,
  initialBalance: accounts.initialBalance,
  openedAt: accounts.openedAt,
  isActive: accounts.isActive,
  creditLimit: accounts.creditLimit,
  billingDay: accounts.billingDay,
  paymentDueDay: accounts.paymentDueDay,
  createdAt: accounts.createdAt,
  updatedAt: accounts.updatedAt,
};

@Injectable()
export class DrizzleAccountRepository implements AccountRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async create(input: CreateAccountInput): Promise<AccountRecord> {
    try {
      return await this.db.transaction(async (tx) => {
        const [ledger] = await tx
          .insert(ledgerAccounts)
          .values({
            workspaceId: input.workspaceId,
            name: `${input.type}:${input.name}`,
            kind: ledgerKindForAccountType(input.type),
            currency: input.currency,
            isSystem: false,
          })
          .returning({ id: ledgerAccounts.id });

        const [created] = await tx
          .insert(accounts)
          .values({
            workspaceId: input.workspaceId,
            ledgerAccountId: (ledger as { id: string }).id,
            name: input.name,
            institution: input.institution,
            type: input.type,
            currency: input.currency,
            initialBalance: input.initialBalance,
            openedAt: input.openedAt,
            isActive: true,
            creditLimit: input.creditLimit,
            billingDay: input.billingDay,
            paymentDueDay: input.paymentDueDay,
          })
          .returning(ACCOUNT_COLUMNS);

        return created as AccountRecord;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AccountNameTakenError();
      }

      throw error;
    }
  }

  async findByIdInWorkspace(workspaceId: string, accountId: string): Promise<AccountRecord | null> {
    const rows = await this.db
      .select(ACCOUNT_COLUMNS)
      .from(accounts)
      .where(and(eq(accounts.workspaceId, workspaceId), eq(accounts.id, accountId)))
      .limit(1);

    return rows[0] ?? null;
  }

  async listPaginated(input: {
    workspaceId: string;
    type?: AccountType;
    includeInactive?: boolean;
    limit: number;
    offset: number;
  }): Promise<{ items: AccountRecord[]; total: number }> {
    const conditions = [eq(accounts.workspaceId, input.workspaceId)];

    if (input.type) {
      conditions.push(eq(accounts.type, input.type));
    }

    if (!input.includeInactive) {
      conditions.push(eq(accounts.isActive, true));
    }

    const where = and(...conditions);

    const items = await this.db
      .select(ACCOUNT_COLUMNS)
      .from(accounts)
      .where(where)
      .orderBy(asc(accounts.createdAt), asc(accounts.id))
      .limit(input.limit)
      .offset(input.offset);

    const countRows = await this.db
      .select({ count: sql<string>`count(*)::text` })
      .from(accounts)
      .where(where);

    return {
      items,
      total: Number(countRows[0]?.count ?? '0'),
    };
  }

  async listAllForWorkspace(workspaceId: string): Promise<AccountRecord[]> {
    return this.db
      .select(ACCOUNT_COLUMNS)
      .from(accounts)
      .where(eq(accounts.workspaceId, workspaceId))
      .orderBy(asc(accounts.createdAt), asc(accounts.id));
  }

  async update(input: UpdateAccountInput): Promise<AccountRecord | null> {
    const patch: {
      name?: string;
      institution?: string | null;
      isActive?: boolean;
      creditLimit?: bigint | null;
      billingDay?: number | null;
      paymentDueDay?: number | null;
      updatedAt: Date;
    } = { updatedAt: new Date() };

    if (input.name !== undefined) {
      patch.name = input.name;
    }

    if (input.institution !== undefined) {
      patch.institution = input.institution;
    }

    if (input.isActive !== undefined) {
      patch.isActive = input.isActive;
    }

    if (input.creditLimit !== undefined) {
      patch.creditLimit = input.creditLimit;
    }

    if (input.billingDay !== undefined) {
      patch.billingDay = input.billingDay;
    }

    if (input.paymentDueDay !== undefined) {
      patch.paymentDueDay = input.paymentDueDay;
    }

    try {
      const rows = await this.db
        .update(accounts)
        .set(patch)
        .where(and(eq(accounts.workspaceId, input.workspaceId), eq(accounts.id, input.accountId)))
        .returning(ACCOUNT_COLUMNS);

      return rows[0] ?? null;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AccountNameTakenError();
      }

      throw error;
    }
  }
}
