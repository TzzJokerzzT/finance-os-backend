import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { CurrentWorkspace } from '../../../../shared/authz/presentation/current-workspace.decorator.js';
import {
  UUID_REGEX,
  type WorkspaceMembership,
} from '../../../../shared/authz/require-workspace.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import type { SessionIdentity } from '../../../auth/application/dto/auth.dto.js';
import { CurrentIdentity } from '../../../auth/presentation/http/current-identity.decorator.js';
import type { BudgetProgressView, BudgetView } from '../../application/dto/budget.dto.js';
import {
  CloseBudgetPeriodUseCase,
  type ClosedBudgetPeriodResponse,
} from '../../application/use-cases/close-budget-period.use-case.js';
import { CreateBudgetUseCase } from '../../application/use-cases/create-budget.use-case.js';
import { GetBudgetUseCase } from '../../application/use-cases/get-budget.use-case.js';
import { GetBudgetProgressUseCase } from '../../application/use-cases/get-budget-progress.use-case.js';
import { ListBudgetsUseCase } from '../../application/use-cases/list-budgets.use-case.js';
import { UpdateBudgetUseCase } from '../../application/use-cases/update-budget.use-case.js';
import { BudgetNotFoundError } from '../../domain/errors/budget.errors.js';
import { BUDGETS_MESSAGES } from './budgets.messages.js';
import {
  type BudgetProgressQuery,
  budgetProgressQuerySchema,
  type CreateBudgetRequest,
  createBudgetSchema,
  type ListBudgetsQuery,
  listBudgetsQuerySchema,
  type UpdateBudgetRequest,
  updateBudgetSchema,
} from './budgets.request-schemas.js';
import {
  ApiCloseBudgetPeriodDocs,
  ApiCloseExpiredPeriodsDocs,
  ApiCreateBudgetDocs,
  ApiGetBudgetDocs,
  ApiGetBudgetProgressDocs,
  ApiListBudgetsDocs,
  ApiListBudgetsProgressDocs,
  ApiUpdateBudgetDocs,
} from './budgets.swagger.js';

@ApiTags('Budgets')
@Controller('budgets')
export class BudgetsController {
  constructor(
    @Inject(ListBudgetsUseCase) private readonly listBudgets: ListBudgetsUseCase,
    @Inject(CreateBudgetUseCase) private readonly createBudget: CreateBudgetUseCase,
    @Inject(GetBudgetUseCase) private readonly getBudget: GetBudgetUseCase,
    @Inject(UpdateBudgetUseCase) private readonly updateBudget: UpdateBudgetUseCase,
    @Inject(GetBudgetProgressUseCase) private readonly budgetProgress: GetBudgetProgressUseCase,
    @Inject(CloseBudgetPeriodUseCase) private readonly closePeriod: CloseBudgetPeriodUseCase,
  ) {}

  @Get()
  @Authorize({ permission: 'budgets:read', resource: 'budget' })
  @ApiListBudgetsDocs()
  @ResponseMessage(BUDGETS_MESSAGES.listed)
  async list(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(listBudgetsQuerySchema)) query: ListBudgetsQuery,
  ): Promise<{ items: BudgetView[] }> {
    return this.listBudgets.execute({
      workspaceId: workspace.workspaceId,
      status: query.status,
      categoryId: query.categoryId,
    });
  }

  @Post()
  @Authorize({ permission: 'budgets:write', resource: 'budget' })
  @ApiCreateBudgetDocs()
  @ResponseMessage(BUDGETS_MESSAGES.created)
  async create(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Body(new ValibotValidationPipe(createBudgetSchema)) body: CreateBudgetRequest,
  ): Promise<BudgetView> {
    return this.createBudget.execute({
      workspaceId: workspace.workspaceId,
      baseCurrency: workspace.baseCurrency,
      ...body,
    });
  }

  @Get('progress')
  @Authorize({ permission: 'budgets:read', resource: 'budget_progress' })
  @ApiListBudgetsProgressDocs()
  @ResponseMessage(BUDGETS_MESSAGES.progress)
  async listProgress(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Query(new ValibotValidationPipe(budgetProgressQuerySchema)) query: BudgetProgressQuery,
  ): Promise<{ items: BudgetProgressView[] }> {
    return this.budgetProgress.executeForList({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      status: query.status,
      categoryId: query.categoryId,
      from: query.from,
      to: query.to,
    });
  }

  @Post('close-expired-periods')
  @Authorize({ permission: 'budgets:write', resource: 'budget_rollover' })
  @ApiCloseExpiredPeriodsDocs()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(BUDGETS_MESSAGES.expiredClosed)
  async closeExpired(
    @CurrentWorkspace() workspace: WorkspaceMembership,
  ): Promise<{ closed: ClosedBudgetPeriodResponse[] }> {
    return this.closePeriod.executeExpired({
      workspaceId: workspace.workspaceId,
      timezone: workspace.timezone,
    });
  }

  @Get(':id')
  @Authorize({ permission: 'budgets:read', resource: 'budget' })
  @ApiGetBudgetDocs()
  @ResponseMessage(BUDGETS_MESSAGES.detail)
  async findOne(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<BudgetView> {
    if (!UUID_REGEX.test(id)) {
      throw new BudgetNotFoundError();
    }

    return this.getBudget.execute({
      workspaceId: workspace.workspaceId,
      budgetId: id,
    });
  }

  @Patch(':id')
  @Authorize({ permission: 'budgets:write', resource: 'budget' })
  @ApiUpdateBudgetDocs()
  @ResponseMessage(BUDGETS_MESSAGES.updated)
  async update(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(updateBudgetSchema)) body: UpdateBudgetRequest,
  ): Promise<BudgetView> {
    if (!UUID_REGEX.test(id)) {
      throw new BudgetNotFoundError();
    }

    return this.updateBudget.execute({
      workspaceId: workspace.workspaceId,
      budgetId: id,
      ...body,
    });
  }

  @Get(':id/progress')
  @Authorize({ permission: 'budgets:read', resource: 'budget_progress' })
  @ApiGetBudgetProgressDocs()
  @ResponseMessage(BUDGETS_MESSAGES.progress)
  async progressOne(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
  ): Promise<BudgetProgressView> {
    if (!UUID_REGEX.test(id)) {
      throw new BudgetNotFoundError();
    }

    return this.budgetProgress.executeForOne({
      workspaceId: workspace.workspaceId,
      budgetId: id,
      actorUserId: identity.user.id,
    });
  }

  @Post(':id/close-period')
  @Authorize({ permission: 'budgets:write', resource: 'budget_rollover' })
  @ApiCloseBudgetPeriodDocs()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(BUDGETS_MESSAGES.closed)
  async closeOne(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<ClosedBudgetPeriodResponse> {
    if (!UUID_REGEX.test(id)) {
      throw new BudgetNotFoundError();
    }

    return this.closePeriod.executeOne({
      workspaceId: workspace.workspaceId,
      budgetId: id,
      timezone: workspace.timezone,
    });
  }
}
