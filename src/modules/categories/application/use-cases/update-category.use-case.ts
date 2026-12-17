import { CategoryHierarchyValidator, type CategoryRecord } from '../../domain/entities/category.js';
import {
  CategoryNameTakenError,
  CategoryNotFoundError,
} from '../../domain/errors/category.errors.js';

import type { CategoryRepository } from '../../domain/ports/category.repository.js';

export class UpdateCategoryUseCase {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(input: {
    workspaceId: string;
    categoryId: string;
    name?: string;
    parentId?: string | null;
    isActive?: boolean;
  }): Promise<CategoryRecord> {
    const all = await this.categories.listForWorkspace(input.workspaceId, {
      includeInactive: true,
    });
    const current = all.find((cat) => cat.id === input.categoryId);

    if (!current) {
      throw new CategoryNotFoundError();
    }

    const nextParentId = input.parentId !== undefined ? input.parentId : current.parentId;
    const nextName = input.name !== undefined ? input.name.trim() : current.name;

    if (nextParentId !== null && !all.some((cat) => cat.id === nextParentId)) {
      throw new CategoryNotFoundError();
    }

    CategoryHierarchyValidator.assertValidParent({
      categoryId: current.id,
      categoryType: current.type,
      parentId: nextParentId,
      allWorkspaceCategories: all,
    });

    const duplicate = all.some(
      (cat) =>
        cat.id !== current.id &&
        cat.type === current.type &&
        cat.parentId === nextParentId &&
        cat.name.toLowerCase() === nextName.toLowerCase(),
    );

    if (duplicate) {
      throw new CategoryNameTakenError();
    }

    const updated = await this.categories.update({
      workspaceId: input.workspaceId,
      categoryId: input.categoryId,
      name: input.name !== undefined ? nextName : undefined,
      parentId: input.parentId,
      isActive: input.isActive,
    });

    if (!updated) {
      throw new CategoryNotFoundError();
    }

    return updated;
  }
}
