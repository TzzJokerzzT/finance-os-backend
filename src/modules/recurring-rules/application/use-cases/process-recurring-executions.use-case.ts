import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { TransactionView } from '../../../transactions/application/dto/transaction.dto.js';
import type { DiscardDraftTransactionUseCase } from '../../../transactions/application/use-cases/discard-draft-transaction.use-case.js';
import type { PublishTransactionUseCase } from '../../../transactions/application/use-cases/publish-transaction.use-case.js';
import type { RecurringExecutionStatus } from '../../domain/entities/recurring-rule.js';
import {
  RecurringExecutionAlreadyResolvedError,
  RecurringExecutionNotFoundError,
} from '../../domain/errors/recurring-rule.errors.js';
import type { RecurringRuleRepository } from '../../domain/ports/recurring-rule.repository.js';
import { RecurrenceScheduleService } from '../../domain/services/recurrence-schedule.service.js';
import {
  type RecurringExecutionView,
  toRecurringExecutionView,
} from '../dto/recurring-rule.dto.js';

const MAX_OCCURRENCES_PER_PASS = 120;

export class ProcessRecurringExecutionsUseCase {
  constructor(
    private readonly rules: RecurringRuleRepository,
    private readonly publishTransaction: PublishTransactionUseCase,
    private readonly discardDraft: DiscardDraftTransactionUseCase,
    private readonly clock: Clock,
  ) {}

  async generatePending(input: {
    workspaceId: string;
    actorUserId: string;
    upTo?: Date;
  }): Promise<{ generated: RecurringExecutionView[]; skippedCount: number }> {
    const upTo = input.upTo ?? this.clock.now();
    const activeRules = await this.rules.listRules({
      workspaceId: input.workspaceId,
      status: 'ACTIVE',
    });

    const generated: RecurringExecutionView[] = [];
    let skippedCount = 0;

    for (const rule of activeRules) {
      let cursor = rule.nextOccurrenceAt;
      let loops = 0;
      let ended = false;

      while (cursor.getTime() <= upTo.getTime() && loops < MAX_OCCURRENCES_PER_PASS) {
        if (rule.endDate && cursor.getTime() > rule.endDate.getTime()) {
          ended = true;
          break;
        }

        const executionKey = `${rule.id}:${cursor.toISOString()}`;
        const result = await this.rules.createPendingExecutionIdempotent({
          rule,
          scheduledFor: cursor,
          executionKey,
          actorUserId: input.actorUserId,
        });

        if (result.created) {
          generated.push(toRecurringExecutionView(result.execution));
        } else {
          skippedCount += 1;
        }

        cursor = RecurrenceScheduleService.nextOccurrence(
          cursor,
          rule.frequency,
          rule.intervalDays,
          rule.timezone,
        );
        loops += 1;
      }

      if (rule.endDate && cursor.getTime() > rule.endDate.getTime()) {
        ended = true;
      }

      if (loops > 0 || ended) {
        await this.rules.advanceRuleSchedule({
          ruleId: rule.id,
          nextOccurrenceAt: cursor,
          status: ended ? 'ENDED' : 'ACTIVE',
          updatedAt: this.clock.now(),
        });
      }
    }

    return { generated, skippedCount };
  }

  async listExecutions(input: {
    workspaceId: string;
    status?: RecurringExecutionStatus;
    ruleId?: string;
  }): Promise<{ items: RecurringExecutionView[] }> {
    const rows = await this.rules.listExecutions(input);
    return { items: rows.map(toRecurringExecutionView) };
  }

  async confirm(input: {
    workspaceId: string;
    executionId: string;
  }): Promise<{ execution: RecurringExecutionView; transaction: TransactionView }> {
    const execution = await this.rules.findExecutionByIdInWorkspace(
      input.workspaceId,
      input.executionId,
    );
    if (!execution) {
      throw new RecurringExecutionNotFoundError();
    }

    if (execution.status !== 'PENDING' || !execution.transactionId) {
      throw new RecurringExecutionAlreadyResolvedError();
    }

    const transaction = await this.publishTransaction.execute({
      workspaceId: input.workspaceId,
      transactionId: execution.transactionId,
    });

    const updated = await this.rules.markExecutionResolved({
      workspaceId: input.workspaceId,
      executionId: execution.id,
      status: 'CONFIRMED',
      resolvedAt: this.clock.now(),
    });

    return {
      execution: toRecurringExecutionView(updated ?? execution),
      transaction,
    };
  }

  async discard(input: {
    workspaceId: string;
    executionId: string;
  }): Promise<RecurringExecutionView> {
    const execution = await this.rules.findExecutionByIdInWorkspace(
      input.workspaceId,
      input.executionId,
    );
    if (!execution) {
      throw new RecurringExecutionNotFoundError();
    }

    if (execution.status !== 'PENDING') {
      throw new RecurringExecutionAlreadyResolvedError();
    }

    if (execution.transactionId) {
      await this.discardDraft.execute({
        workspaceId: input.workspaceId,
        transactionId: execution.transactionId,
      });
    }

    const updated = await this.rules.markExecutionResolved({
      workspaceId: input.workspaceId,
      executionId: execution.id,
      status: 'DISCARDED',
      resolvedAt: this.clock.now(),
    });

    return toRecurringExecutionView(updated ?? execution);
  }
}
