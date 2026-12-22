import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
  categories,
  ledgerAccounts,
} from '../../../../shared/infrastructure/database/schema/index.js';
import {
  type CategoryRecord,
  type CategoryType,
  DEFAULT_CATEGORY_SEEDS,
} from '../../domain/entities/category.js';
import type {
  CategoryRepository,
  CreateCategoryInput,
  UpdateCategoryInput,
} from '../../domain/ports/category.repository.js';

const CATEGORY_COLUMNS = {
  id: categories.id,
  workspaceId: categories.workspaceId,
  parentId: categories.parentId,
  ledgerAccountId: categories.ledgerAccountId,
  name: categories.name,
  type: categories.type,
  isSystem: categories.isSystem,
  isActive: categories.isActive,
  createdAt: categories.createdAt,
  updatedAt: categories.updatedAt,
};

@Injectable()
export class DrizzleCategoryRepository implements CategoryRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async ensureDefaultCategories(workspaceId: string, baseCurrency: string): Promise<void> {
    const existing = await this.db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.isSystem, true)))
      .limit(1);

    if (existing.length > 0) {
      return;
    }

    await this.db.transaction(async (tx) => {
      const checkAgain = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.workspaceId, workspaceId), eq(categories.isSystem, true)))
        .limit(1);

      if (checkAgain.length > 0) {
        return;
      }

      const rootLedgers = await tx
        .insert(ledgerAccounts)
        .values(
          DEFAULT_CATEGORY_SEEDS.map((seed) => ({
            workspaceId,
            name: `${seed.type}:${seed.name}`,
            kind: seed.type,
            currency: baseCurrency,
            isSystem: true,
          })),
        )
        .returning({ id: ledgerAccounts.id });

      const rootCategories = await tx
        .insert(categories)
        .values(
          DEFAULT_CATEGORY_SEEDS.map((seed, index) => ({
            workspaceId,
            parentId: null,
            ledgerAccountId: (rootLedgers[index] as { id: string }).id,
            name: seed.name,
            type: seed.type,
            isSystem: true,
            isActive: true,
          })),
        )
        .returning({ id: categories.id });

      const childSpecs: Array<{
        parentId: string;
        name: string;
        parentName: string;
        type: 'INCOME' | 'EXPENSE';
      }> = [];

      DEFAULT_CATEGORY_SEEDS.forEach((seed, index) => {
        const parentId = (rootCategories[index] as { id: string }).id;
        for (const childName of seed.children ?? []) {
          childSpecs.push({
            parentId,
            name: childName,
            parentName: seed.name,
            type: seed.type,
          });
        }
      });

      if (childSpecs.length > 0) {
        const childLedgers = await tx
          .insert(ledgerAccounts)
          .values(
            childSpecs.map((child) => ({
              workspaceId,
              name: `${child.type}:${child.parentName}:${child.name}`,
              kind: child.type,
              currency: baseCurrency,
              isSystem: true,
            })),
          )
          .returning({ id: ledgerAccounts.id });

        await tx.insert(categories).values(
          childSpecs.map((child, index) => ({
            workspaceId,
            parentId: child.parentId,
            ledgerAccountId: (childLedgers[index] as { id: string }).id,
            name: child.name,
            type: child.type,
            isSystem: true,
            isActive: true,
          })),
        );
      }
    });
  }

  async listForWorkspace(
    workspaceId: string,
    filter?: { type?: CategoryType; includeInactive?: boolean },
  ): Promise<CategoryRecord[]> {
    const conditions = [eq(categories.workspaceId, workspaceId)];

    if (filter?.type) {
      conditions.push(eq(categories.type, filter.type));
    }

    if (!filter?.includeInactive) {
      conditions.push(eq(categories.isActive, true));
    }

    return this.db
      .select(CATEGORY_COLUMNS)
      .from(categories)
      .where(and(...conditions))
      .orderBy(asc(categories.type), asc(categories.name));
  }

  async findByIdInWorkspace(
    workspaceId: string,
    categoryId: string,
  ): Promise<CategoryRecord | null> {
    const rows = await this.db
      .select(CATEGORY_COLUMNS)
      .from(categories)
      .where(and(eq(categories.workspaceId, workspaceId), eq(categories.id, categoryId)))
      .limit(1);

    return rows[0] ?? null;
  }

  async create(input: CreateCategoryInput): Promise<CategoryRecord> {
    return this.db.transaction(async (tx) => {
      const [ledger] = await tx
        .insert(ledgerAccounts)
        .values({
          workspaceId: input.workspaceId,
          name: `${input.type}:${input.name}`,
          kind: input.type,
          currency: input.currency,
          isSystem: false,
        })
        .returning({ id: ledgerAccounts.id });

      const [created] = await tx
        .insert(categories)
        .values({
          workspaceId: input.workspaceId,
          parentId: input.parentId,
          ledgerAccountId: (ledger as { id: string }).id,
          name: input.name,
          type: input.type,
          isSystem: false,
          isActive: true,
        })
        .returning(CATEGORY_COLUMNS);

      return created as CategoryRecord;
    });
  }

  async update(input: UpdateCategoryInput): Promise<CategoryRecord | null> {
    const patch: {
      name?: string;
      parentId?: string | null;
      isActive?: boolean;
      updatedAt: Date;
    } = { updatedAt: new Date() };

    if (input.name !== undefined) {
      patch.name = input.name;
    }

    if (input.parentId !== undefined) {
      patch.parentId = input.parentId;
    }

    if (input.isActive !== undefined) {
      patch.isActive = input.isActive;
    }

    const rows = await this.db
      .update(categories)
      .set(patch)
      .where(
        and(eq(categories.workspaceId, input.workspaceId), eq(categories.id, input.categoryId)),
      )
      .returning(CATEGORY_COLUMNS);

    return rows[0] ?? null;
  }
}
