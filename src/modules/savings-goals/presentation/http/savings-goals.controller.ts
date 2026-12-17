import { Body, Controller, Get, Inject, Param, Patch, Post, Query } from '@nestjs/common';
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
import type {
  GoalContributionView,
  SavingsGoalView,
} from '../../application/dto/savings-goal.dto.js';
import { GoalContributionsUseCase } from '../../application/use-cases/goal-contributions.use-case.js';
import { ManageSavingsGoalsUseCase } from '../../application/use-cases/manage-savings-goals.use-case.js';
import { SavingsGoalNotFoundError } from '../../domain/errors/savings-goal.errors.js';
import { SAVINGS_GOALS_MESSAGES } from './savings-goals.messages.js';
import {
  type ContributeGoalRequest,
  type CreateGoalRequest,
  contributeGoalSchema,
  createGoalSchema,
  type ListGoalsQuery,
  listGoalsQuerySchema,
  type UpdateGoalRequest,
  updateGoalSchema,
  type WithdrawGoalRequest,
  withdrawGoalSchema,
} from './savings-goals.request-schemas.js';
import {
  ApiContributeGoalDocs,
  ApiCreateGoalDocs,
  ApiGetGoalDocs,
  ApiListGoalContributionsDocs,
  ApiListGoalsDocs,
  ApiUpdateGoalDocs,
  ApiWithdrawGoalDocs,
} from './savings-goals.swagger.js';

@ApiTags('Savings Goals')
@Controller('savings-goals')
export class SavingsGoalsController {
  constructor(
    @Inject(ManageSavingsGoalsUseCase) private readonly manageGoals: ManageSavingsGoalsUseCase,
    @Inject(GoalContributionsUseCase)
    private readonly contributions: GoalContributionsUseCase,
  ) {}

  @Get()
  @Authorize({ permission: 'goals:read', resource: 'savings_goal' })
  @ApiListGoalsDocs()
  @ResponseMessage(SAVINGS_GOALS_MESSAGES.listed)
  async list(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(listGoalsQuerySchema)) query: ListGoalsQuery,
  ): Promise<{ items: SavingsGoalView[] }> {
    return this.manageGoals.list({
      workspaceId: workspace.workspaceId,
      status: query.status,
    });
  }

  @Post()
  @Authorize({ permission: 'goals:write', resource: 'savings_goal' })
  @ApiCreateGoalDocs()
  @ResponseMessage(SAVINGS_GOALS_MESSAGES.created)
  async create(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Body(new ValibotValidationPipe(createGoalSchema)) body: CreateGoalRequest,
  ): Promise<SavingsGoalView> {
    return this.manageGoals.create({
      workspaceId: workspace.workspaceId,
      ...body,
    });
  }

  @Get(':id')
  @Authorize({ permission: 'goals:read', resource: 'savings_goal' })
  @ApiGetGoalDocs()
  @ResponseMessage(SAVINGS_GOALS_MESSAGES.detail)
  async findOne(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<SavingsGoalView> {
    if (!UUID_REGEX.test(id)) {
      throw new SavingsGoalNotFoundError();
    }

    return this.manageGoals.getOne({
      workspaceId: workspace.workspaceId,
      goalId: id,
    });
  }

  @Patch(':id')
  @Authorize({ permission: 'goals:write', resource: 'savings_goal' })
  @ApiUpdateGoalDocs()
  @ResponseMessage(SAVINGS_GOALS_MESSAGES.updated)
  async update(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(updateGoalSchema)) body: UpdateGoalRequest,
  ): Promise<SavingsGoalView> {
    if (!UUID_REGEX.test(id)) {
      throw new SavingsGoalNotFoundError();
    }

    return this.manageGoals.update({
      workspaceId: workspace.workspaceId,
      goalId: id,
      ...body,
    });
  }

  @Get(':id/contributions')
  @Authorize({ permission: 'goals:read', resource: 'goal_contribution' })
  @ApiListGoalContributionsDocs()
  @ResponseMessage(SAVINGS_GOALS_MESSAGES.contributionsListed)
  async listContributions(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<{ items: GoalContributionView[] }> {
    if (!UUID_REGEX.test(id)) {
      throw new SavingsGoalNotFoundError();
    }

    return this.contributions.list({
      workspaceId: workspace.workspaceId,
      goalId: id,
    });
  }

  @Post(':id/contributions')
  @Authorize({ permission: 'goals:write', resource: 'goal_contribution' })
  @ApiContributeGoalDocs()
  @ResponseMessage(SAVINGS_GOALS_MESSAGES.contributed)
  async contribute(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(contributeGoalSchema)) body: ContributeGoalRequest,
  ): Promise<GoalContributionView> {
    if (!UUID_REGEX.test(id)) {
      throw new SavingsGoalNotFoundError();
    }

    return this.contributions.contribute({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      goalId: id,
      ...body,
    });
  }

  @Post(':id/withdrawals')
  @Authorize({ permission: 'goals:write', resource: 'goal_contribution' })
  @ApiWithdrawGoalDocs()
  @ResponseMessage(SAVINGS_GOALS_MESSAGES.withdrawn)
  async withdraw(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(withdrawGoalSchema)) body: WithdrawGoalRequest,
  ): Promise<GoalContributionView> {
    if (!UUID_REGEX.test(id)) {
      throw new SavingsGoalNotFoundError();
    }

    return this.contributions.withdraw({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      goalId: id,
      ...body,
    });
  }
}
