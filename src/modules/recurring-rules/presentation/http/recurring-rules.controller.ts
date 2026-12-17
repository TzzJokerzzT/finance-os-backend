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
import type {
  RecurringExecutionView,
  RecurringRuleView,
} from '../../application/dto/recurring-rule.dto.js';
import { ManageRecurringRulesUseCase } from '../../application/use-cases/manage-recurring-rules.use-case.js';
import { ProcessRecurringExecutionsUseCase } from '../../application/use-cases/process-recurring-executions.use-case.js';
import { RecurringRuleNotFoundError } from '../../domain/errors/recurring-rule.errors.js';
import { RECURRING_MESSAGES } from './recurring-rules.messages.js';
import {
  type CreateRecurringRuleRequest,
  createRecurringRuleSchema,
  type GeneratePendingRequest,
  generatePendingSchema,
  type ListRulesQuery,
  listRulesQuerySchema,
  type UpdateRecurringRuleRequest,
  updateRecurringRuleSchema,
} from './recurring-rules.request-schemas.js';
import {
  ApiCreateRecurringRuleDocs,
  ApiGeneratePendingDocs,
  ApiGetRecurringRuleDocs,
  ApiListRecurringRulesDocs,
  ApiUpdateRecurringRuleDocs,
} from './recurring-rules.swagger.js';

@ApiTags('Recurring Rules')
@Controller('recurring-rules')
export class RecurringRulesController {
  constructor(
    @Inject(ManageRecurringRulesUseCase) private readonly manageRules: ManageRecurringRulesUseCase,
    @Inject(ProcessRecurringExecutionsUseCase)
    private readonly executions: ProcessRecurringExecutionsUseCase,
  ) {}

  @Get()
  @Authorize({ permission: 'transactions:read', resource: 'recurring_rule' })
  @ApiListRecurringRulesDocs()
  @ResponseMessage(RECURRING_MESSAGES.rulesListed)
  async list(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(listRulesQuerySchema)) query: ListRulesQuery,
  ): Promise<{ items: RecurringRuleView[] }> {
    return this.manageRules.list({
      workspaceId: workspace.workspaceId,
      status: query.status,
    });
  }

  @Post()
  @Authorize({ permission: 'transactions:write', resource: 'recurring_rule' })
  @ApiCreateRecurringRuleDocs()
  @ResponseMessage(RECURRING_MESSAGES.ruleCreated)
  async create(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(createRecurringRuleSchema)) body: CreateRecurringRuleRequest,
  ): Promise<RecurringRuleView> {
    return this.manageRules.create({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      ...body,
    });
  }

  @Post('generate-pending')
  @Authorize({ permission: 'transactions:write', resource: 'recurring_execution' })
  @ApiGeneratePendingDocs()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(RECURRING_MESSAGES.generated)
  async generatePending(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(generatePendingSchema)) body: GeneratePendingRequest,
  ): Promise<{ generated: RecurringExecutionView[]; skippedCount: number }> {
    return this.executions.generatePending({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      upTo: body.upTo,
    });
  }

  @Get(':id')
  @Authorize({ permission: 'transactions:read', resource: 'recurring_rule' })
  @ApiGetRecurringRuleDocs()
  @ResponseMessage(RECURRING_MESSAGES.ruleDetail)
  async findOne(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<RecurringRuleView> {
    if (!UUID_REGEX.test(id)) {
      throw new RecurringRuleNotFoundError();
    }

    return this.manageRules.getOne({
      workspaceId: workspace.workspaceId,
      ruleId: id,
    });
  }

  @Patch(':id')
  @Authorize({ permission: 'transactions:write', resource: 'recurring_rule' })
  @ApiUpdateRecurringRuleDocs()
  @ResponseMessage(RECURRING_MESSAGES.ruleUpdated)
  async update(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(updateRecurringRuleSchema)) body: UpdateRecurringRuleRequest,
  ): Promise<RecurringRuleView> {
    if (!UUID_REGEX.test(id)) {
      throw new RecurringRuleNotFoundError();
    }

    return this.manageRules.update({
      workspaceId: workspace.workspaceId,
      ruleId: id,
      ...body,
    });
  }
}
