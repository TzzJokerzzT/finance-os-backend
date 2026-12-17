import { Controller, Get, HttpCode, HttpStatus, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { CurrentWorkspace } from '../../../../shared/authz/presentation/current-workspace.decorator.js';
import {
  UUID_REGEX,
  type WorkspaceMembership,
} from '../../../../shared/authz/require-workspace.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import type { TransactionView } from '../../../transactions/application/dto/transaction.dto.js';
import type { RecurringExecutionView } from '../../application/dto/recurring-rule.dto.js';
import { ProcessRecurringExecutionsUseCase } from '../../application/use-cases/process-recurring-executions.use-case.js';
import { RecurringExecutionNotFoundError } from '../../domain/errors/recurring-rule.errors.js';
import { RECURRING_MESSAGES } from './recurring-rules.messages.js';
import {
  type ListExecutionsQuery,
  listExecutionsQuerySchema,
} from './recurring-rules.request-schemas.js';
import {
  ApiConfirmExecutionDocs,
  ApiDiscardExecutionDocs,
  ApiListExecutionsDocs,
} from './recurring-rules.swagger.js';

@ApiTags('Recurring Rules')
@Controller('recurring-executions')
export class RecurringExecutionsController {
  constructor(
    @Inject(ProcessRecurringExecutionsUseCase)
    private readonly executions: ProcessRecurringExecutionsUseCase,
  ) {}

  @Get()
  @Authorize({ permission: 'transactions:read', resource: 'recurring_execution' })
  @ApiListExecutionsDocs()
  @ResponseMessage(RECURRING_MESSAGES.executionsListed)
  async list(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(listExecutionsQuerySchema)) query: ListExecutionsQuery,
  ): Promise<{ items: RecurringExecutionView[] }> {
    return this.executions.listExecutions({
      workspaceId: workspace.workspaceId,
      status: query.status,
      ruleId: query.ruleId,
    });
  }

  @Post(':id/confirm')
  @Authorize({ permission: 'transactions:write', resource: 'recurring_execution' })
  @ApiConfirmExecutionDocs()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(RECURRING_MESSAGES.confirmed)
  async confirm(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<{ execution: RecurringExecutionView; transaction: TransactionView }> {
    if (!UUID_REGEX.test(id)) {
      throw new RecurringExecutionNotFoundError();
    }

    return this.executions.confirm({
      workspaceId: workspace.workspaceId,
      executionId: id,
    });
  }

  @Post(':id/discard')
  @Authorize({ permission: 'transactions:write', resource: 'recurring_execution' })
  @ApiDiscardExecutionDocs()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(RECURRING_MESSAGES.discarded)
  async discard(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<RecurringExecutionView> {
    if (!UUID_REGEX.test(id)) {
      throw new RecurringExecutionNotFoundError();
    }

    return this.executions.discard({
      workspaceId: workspace.workspaceId,
      executionId: id,
    });
  }
}
