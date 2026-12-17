import { BudgetNotFoundError } from '../../domain/errors/budget.errors.js';
import type { BudgetRepository } from '../../domain/ports/budget.repository.js';
import { type BudgetView, toBudgetView } from '../dto/budget.dto.js';

export class GetBudgetUseCase {
  constructor(private readonly budgets: BudgetRepository) {}

  async execute(input: { workspaceId: string; budgetId: string }): Promise<BudgetView> {
    const budget = await this.budgets.findByIdInWorkspace(input.workspaceId, input.budgetId);
    if (!budget) {
      throw new BudgetNotFoundError();
    }

    return toBudgetView(budget);
  }
}
