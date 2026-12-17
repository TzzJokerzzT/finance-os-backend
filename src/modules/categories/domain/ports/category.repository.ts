import type { CategoryRecord, CategoryType } from '../entities/category.js';

export interface CreateCategoryInput {
  workspaceId: string;
  name: string;
  type: CategoryType;
  parentId: string | null;
  currency: string;
}

export interface UpdateCategoryInput {
  workspaceId: string;
  categoryId: string;
  name?: string;
  parentId?: string | null;
  isActive?: boolean;
}

export interface CategoryRepository {
  ensureDefaultCategories(workspaceId: string, baseCurrency: string): Promise<void>;

  listForWorkspace(
    workspaceId: string,
    filter?: { type?: CategoryType; includeInactive?: boolean },
  ): Promise<CategoryRecord[]>;

  findByIdInWorkspace(workspaceId: string, categoryId: string): Promise<CategoryRecord | null>;

  create(input: CreateCategoryInput): Promise<CategoryRecord>;

  update(input: UpdateCategoryInput): Promise<CategoryRecord | null>;
}

export const CATEGORY_REPOSITORY = Symbol('CATEGORY_REPOSITORY');
