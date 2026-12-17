import { Body, Controller, Get, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { CurrentWorkspace } from '../../../../shared/authz/presentation/current-workspace.decorator.js';
import type { WorkspaceMembership } from '../../../../shared/authz/require-workspace.js';
import { UUID_REGEX } from '../../../../shared/authz/require-workspace.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import { CreateCategoryUseCase } from '../../application/use-cases/create-category.use-case.js';
import { ListCategoriesUseCase } from '../../application/use-cases/list-categories.use-case.js';
import { UpdateCategoryUseCase } from '../../application/use-cases/update-category.use-case.js';
import type { CategoryRecord, CategoryTreeNode } from '../../domain/entities/category.js';
import { CategoryNotFoundError } from '../../domain/errors/category.errors.js';
import { CATEGORIES_MESSAGES } from './categories.messages.js';
import {
  type CreateCategoryRequest,
  createCategorySchema,
  type ListCategoriesQuery,
  listCategoriesQuerySchema,
  type UpdateCategoryRequest,
  updateCategorySchema,
} from './categories.request-schemas.js';
import {
  ApiCreateCategoryDocs,
  ApiListCategoriesDocs,
  ApiUpdateCategoryDocs,
} from './categories.swagger.js';

@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
  constructor(
    @Inject(ListCategoriesUseCase) private readonly listCategories: ListCategoriesUseCase,
    @Inject(CreateCategoryUseCase) private readonly createCategory: CreateCategoryUseCase,
    @Inject(UpdateCategoryUseCase) private readonly updateCategory: UpdateCategoryUseCase,
  ) {}

  @Get()
  @Authorize({ permission: 'categories:read', resource: 'category' })
  @ApiListCategoriesDocs()
  @ResponseMessage(CATEGORIES_MESSAGES.listed)
  async list(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(listCategoriesQuerySchema)) query: ListCategoriesQuery,
  ): Promise<{ items: CategoryRecord[]; tree: CategoryTreeNode[] }> {
    return this.listCategories.execute({
      workspaceId: workspace.workspaceId,
      baseCurrency: workspace.baseCurrency,
      type: query.type,
      includeInactive: query.includeInactive,
    });
  }

  @Post()
  @Authorize({ permission: 'categories:write', resource: 'category' })
  @ApiCreateCategoryDocs()
  @ResponseMessage(CATEGORIES_MESSAGES.created)
  async create(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Body(new ValibotValidationPipe(createCategorySchema)) body: CreateCategoryRequest,
  ): Promise<CategoryRecord> {
    return this.createCategory.execute({
      workspaceId: workspace.workspaceId,
      baseCurrency: workspace.baseCurrency,
      name: body.name,
      type: body.type,
      parentId: body.parentId ?? null,
    });
  }

  @Patch(':id')
  @Authorize({ permission: 'categories:write', resource: 'category' })
  @ApiUpdateCategoryDocs()
  @ResponseMessage(CATEGORIES_MESSAGES.updated)
  async update(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(updateCategorySchema)) body: UpdateCategoryRequest,
  ): Promise<CategoryRecord> {
    if (!UUID_REGEX.test(id)) {
      throw new CategoryNotFoundError();
    }

    return this.updateCategory.execute({
      workspaceId: workspace.workspaceId,
      categoryId: id,
      ...body,
    });
  }
}
