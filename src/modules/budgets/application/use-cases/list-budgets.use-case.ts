import type { BudgetStatus } from '../../domain/entities/budget.js';
import type { BudgetRepository } from '../../domain/ports/budget.repository.js';
import { type BudgetView, toBudgetView } from '../dto/budget.dto.js';

export class ListBudgetsUseCase {
  constructor(private readonly budgets: BudgetRepository) {}

  async execute(input: {
    workspaceId: string;
    status?: BudgetStatus;
    categoryId?: string;
  }): Promise<{ items: BudgetView[] }> {
    const rows = await this.budgets.listForWorkspace(input);
    return { items: rows.map(toBudgetView) };
  }
}
