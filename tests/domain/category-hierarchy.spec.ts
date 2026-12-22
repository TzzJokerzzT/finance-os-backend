import { describe, expect, it } from 'vitest';
import {
  CategoryHierarchyValidator,
  type CategoryRecord,
} from '../../src/modules/categories/domain/entities/category.js';
import {
  CategoryCycleDetectedError,
  CategoryTypeMismatchError,
} from '../../src/modules/categories/domain/errors/category.errors.js';

function makeCat(input: Partial<CategoryRecord> & { id: string; name: string }): CategoryRecord {
  return {
    id: input.id,
    workspaceId: 'ws-1',
    parentId: input.parentId ?? null,
    ledgerAccountId: `ledger-${input.id}`,
    name: input.name,
    type: input.type ?? 'EXPENSE',
    isSystem: false,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('CategoryHierarchyValidator', () => {
  const root = makeCat({ id: 'c1', name: 'Alimentación', type: 'EXPENSE' });
  const child = makeCat({ id: 'c2', name: 'Mercado', type: 'EXPENSE', parentId: 'c1' });
  const grandChild = makeCat({ id: 'c3', name: 'Frutas', type: 'EXPENSE', parentId: 'c2' });
  const income = makeCat({ id: 'c4', name: 'Salario', type: 'INCOME' });
  const all = [root, child, grandChild, income];

  it('permite jerarquía válida del mismo tipo y construye el árbol', () => {
    expect(() =>
      CategoryHierarchyValidator.assertValidParent({
        categoryType: 'EXPENSE',
        parentId: 'c1',
        allWorkspaceCategories: all,
      }),
    ).not.toThrow();

    const tree = CategoryHierarchyValidator.buildTree([root, child, grandChild]);
    expect(tree).toHaveLength(1);
    expect(tree[0]?.children[0]?.children[0]?.id).toBe('c3');
  });

  it('rechaza autorreferencia y ciclos indirectos', () => {
    expect(() =>
      CategoryHierarchyValidator.assertValidParent({
        categoryId: 'c1',
        categoryType: 'EXPENSE',
        parentId: 'c1',
        allWorkspaceCategories: all,
      }),
    ).toThrow(CategoryCycleDetectedError);

    expect(() =>
      CategoryHierarchyValidator.assertValidParent({
        categoryId: 'c1',
        categoryType: 'EXPENSE',
        parentId: 'c3',
        allWorkspaceCategories: all,
      }),
    ).toThrow(CategoryCycleDetectedError);
  });

  it('rechaza padre de tipo distinto (INCOME vs EXPENSE)', () => {
    expect(() =>
      CategoryHierarchyValidator.assertValidParent({
        categoryType: 'EXPENSE',
        parentId: 'c4',
        allWorkspaceCategories: all,
      }),
    ).toThrow(CategoryTypeMismatchError);
  });
});
