import { Module } from '@nestjs/common';
import { CreateCategoryUseCase } from './application/use-cases/create-category.use-case.js';
import { ListCategoriesUseCase } from './application/use-cases/list-categories.use-case.js';
import { UpdateCategoryUseCase } from './application/use-cases/update-category.use-case.js';
import {
  CATEGORY_REPOSITORY,
  type CategoryRepository,
} from './domain/ports/category.repository.js';
import { DrizzleCategoryRepository } from './infrastructure/persistence/drizzle-category.repository.js';
import { CategoriesController } from './presentation/http/categories.controller.js';

@Module({
  controllers: [CategoriesController],
  providers: [
    { provide: CATEGORY_REPOSITORY, useClass: DrizzleCategoryRepository },
    {
      provide: ListCategoriesUseCase,
      inject: [CATEGORY_REPOSITORY],
      useFactory: (categories: CategoryRepository): ListCategoriesUseCase =>
        new ListCategoriesUseCase(categories),
    },
    {
      provide: CreateCategoryUseCase,
      inject: [CATEGORY_REPOSITORY],
      useFactory: (categories: CategoryRepository): CreateCategoryUseCase =>
        new CreateCategoryUseCase(categories),
    },
    {
      provide: UpdateCategoryUseCase,
      inject: [CATEGORY_REPOSITORY],
      useFactory: (categories: CategoryRepository): UpdateCategoryUseCase =>
        new UpdateCategoryUseCase(categories),
    },
  ],
  exports: [CATEGORY_REPOSITORY],
})
export class CategoriesModule {}
