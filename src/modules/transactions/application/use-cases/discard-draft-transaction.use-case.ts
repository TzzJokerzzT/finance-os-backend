import { TransactionNotFoundError } from '../../domain/errors/transaction.errors.js';
import type { TransactionRepository } from '../../domain/ports/transaction.repository.js';

export class DiscardDraftTransactionUseCase {
  constructor(private readonly transactions: TransactionRepository) {}

  async execute(input: { workspaceId: string; transactionId: string }): Promise<void> {
    const deleted = await this.transactions.deleteDraft(input.workspaceId, input.transactionId);

    if (!deleted) {
      throw new TransactionNotFoundError();
    }
  }
}
