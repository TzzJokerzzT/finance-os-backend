import * as v from 'valibot';
import { CATEGORY_TYPES } from '../../domain/entities/category.js';

const optionalBooleanQuery = v.optional(
  v.pipe(
    v.picklist(['true', 'false'], 'Debe ser true o false.'),
    v.transform((value) => value === 'true'),
  ),
);

export const listCategoriesQuerySchema = v.object({
  type: v.optional(v.picklist(CATEGORY_TYPES, 'El tipo debe ser INCOME o EXPENSE.')),
  includeInactive: optionalBooleanQuery,
});

export type ListCategoriesQuery = v.InferOutput<typeof listCategoriesQuerySchema>;

const categoryName = v.pipe(
  v.string('El nombre es obligatorio.'),
  v.trim(),
  v.minLength(2, 'El nombre de la categoría debe tener al menos 2 caracteres.'),
  v.maxLength(80, 'El nombre de la categoría no puede superar los 80 caracteres.'),
);

const uuidString = v.pipe(
  v.string('Debe ser un UUID válido.'),
  v.uuid('El identificador de categoría padre debe ser un UUID válido.'),
);

export const createCategorySchema = v.object({
  name: categoryName,
  type: v.picklist(CATEGORY_TYPES, 'El tipo debe ser INCOME o EXPENSE.'),
  parentId: v.optional(v.nullable(uuidString)),
});

export type CreateCategoryRequest = v.InferOutput<typeof createCategorySchema>;

export const updateCategorySchema = v.pipe(
  v.object({
    name: v.optional(categoryName),
    parentId: v.optional(v.nullable(uuidString)),
    isActive: v.optional(v.boolean('isActive debe ser booleano.')),
  }),
  v.check(
    (input) =>
      input.name !== undefined || input.parentId !== undefined || input.isActive !== undefined,
    'Debes enviar al menos un campo para actualizar la categoría.',
  ),
);

export type UpdateCategoryRequest = v.InferOutput<typeof updateCategorySchema>;
