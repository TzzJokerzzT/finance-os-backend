import {
  CategoryHierarchyValidator,
  type CategoryRecord,
  type CategoryType,
} from '../../domain/entities/category.js';
import {
  CategoryNameTakenError,
  CategoryNotFoundError,
} from '../../domain/errors/category.errors.js';
import type { CategoryRepository } from '../../domain/ports/category.repository.js';

export class CreateCategoryUseCase {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(input: {
    workspaceId: string;
    baseCurrency: string;
    name: string;
    type: CategoryType;
    parentId?: string | null;
  }): Promise<CategoryRecord> {
    await this.categories.ensureDefaultCategories(input.workspaceId, input.baseCurrency);

    const normalizedName = input.name.trim();
    const parentId = input.parentId ?? null;
    const all = await this.categories.listForWorkspace(input.workspaceId, {
      includeInactive: true,
    });

    if (parentId !== null && !all.some((cat) => cat.id === parentId)) {
      throw new CategoryNotFoundError();
    }

    CategoryHierarchyValidator.assertValidParent({
      categoryType: input.type,
      parentId,
      allWorkspaceCategories: all,
    });

    const duplicate = all.some(
      (cat) =>
        cat.type === input.type &&
        cat.parentId === parentId &&
        cat.name.toLowerCase() === normalizedName.toLowerCase(),
    );

    if (duplicate) {
      throw new CategoryNameTakenError();
    }

    return this.categories.create({
      workspaceId: input.workspaceId,
      name: normalizedName,
      type: input.type,
      parentId,
      currency: input.baseCurrency,
    });
  }
}
