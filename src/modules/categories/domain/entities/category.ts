import {
  CategoryCycleDetectedError,
  CategoryTypeMismatchError,
} from '../errors/category.errors.js';

export const CATEGORY_TYPES = ['INCOME', 'EXPENSE'] as const;
export type CategoryType = (typeof CATEGORY_TYPES)[number];

export interface CategoryRecord {
  id: string;
  workspaceId: string;
  parentId: string | null;
  ledgerAccountId: string;
  name: string;
  type: CategoryType;
  isSystem: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CategoryTreeNode extends CategoryRecord {
  children: CategoryTreeNode[];
}

export interface DefaultCategorySeed {
  name: string;
  type: CategoryType;
  children?: readonly string[];
}

export const DEFAULT_CATEGORY_SEEDS: readonly DefaultCategorySeed[] = [
  { name: 'Salario', type: 'INCOME' },
  { name: 'Honorarios y freelance', type: 'INCOME' },
  { name: 'Rendimientos e intereses', type: 'INCOME' },
  { name: 'Otros ingresos', type: 'INCOME' },
  {
    name: 'Vivienda y servicios',
    type: 'EXPENSE',
    children: ['Arriendo o hipoteca', 'Servicios públicos'],
  },
  {
    name: 'Alimentación',
    type: 'EXPENSE',
    children: ['Mercado', 'Restaurantes'],
  },
  { name: 'Transporte', type: 'EXPENSE' },
  { name: 'Salud', type: 'EXPENSE' },
  { name: 'Educación', type: 'EXPENSE' },
  { name: 'Entretenimiento', type: 'EXPENSE' },
  { name: 'Otros gastos', type: 'EXPENSE' },
];

export const CategoryHierarchyValidator = {
  assertValidParent(input: {
    categoryId?: string;
    categoryType: CategoryType;
    parentId: string | null;
    allWorkspaceCategories: readonly CategoryRecord[];
  }): void {
    const { categoryId, categoryType, parentId, allWorkspaceCategories } = input;

    if (parentId === null) {
      return;
    }

    if (categoryId && parentId === categoryId) {
      throw new CategoryCycleDetectedError();
    }

    const byId = new Map(allWorkspaceCategories.map((cat) => [cat.id, cat]));
    const parent = byId.get(parentId);

    if (!parent) {
      throw new CategoryTypeMismatchError('La categoría padre no existe en el espacio.');
    }

    if (parent.type !== categoryType) {
      throw new CategoryTypeMismatchError(
        'La subcategoría debe tener el mismo tipo (INCOME o EXPENSE) que su categoría padre.',
      );
    }

    if (!categoryId) {
      return;
    }

    // Recorre ancestros desde el padre propuesto para detectar cualquier ciclo directo o indirecto.
    const visited = new Set<string>([categoryId]);
    let cursor: string | null = parent.id;

    while (cursor !== null) {
      if (visited.has(cursor)) {
        throw new CategoryCycleDetectedError();
      }

      visited.add(cursor);
      cursor = byId.get(cursor)?.parentId ?? null;
    }
  },

  buildTree(items: readonly CategoryRecord[]): CategoryTreeNode[] {
    const nodes = new Map<string, CategoryTreeNode>();

    for (const item of items) {
      nodes.set(item.id, { ...item, children: [] });
    }

    const roots: CategoryTreeNode[] = [];

    for (const item of items) {
      const node = nodes.get(item.id) as CategoryTreeNode;
      if (item.parentId && nodes.has(item.parentId)) {
        (nodes.get(item.parentId) as CategoryTreeNode).children.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  },
} as const;
