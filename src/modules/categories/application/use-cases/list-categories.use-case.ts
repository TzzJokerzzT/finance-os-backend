import {
  CategoryHierarchyValidator,
  type CategoryRecord,
  type CategoryTreeNode,
  type CategoryType,
} from '../../domain/entities/category.js';
import type { CategoryRepository } from '../../domain/ports/category.repository.js';

export class ListCategoriesUseCase {
  constructor(private readonly categories: CategoryRepository) {}

  async execute(input: {
    workspaceId: string;
    baseCurrency: string;
    type?: CategoryType;
    includeInactive?: boolean;
  }): Promise<{ items: CategoryRecord[]; tree: CategoryTreeNode[] }> {
    await this.categories.ensureDefaultCategories(input.workspaceId, input.baseCurrency);

    const items = await this.categories.listForWorkspace(input.workspaceId, {
      type: input.type,
      includeInactive: input.includeInactive,
    });

    return {
      items,
      tree: CategoryHierarchyValidator.buildTree(items),
    };
  }
}
