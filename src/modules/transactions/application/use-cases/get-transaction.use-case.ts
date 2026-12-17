import { TransactionNotFoundError } from '../../domain/errors/transaction.errors.js';
import type { TransactionRepository } from '../../domain/ports/transaction.repository.js';
import { type TransactionView, toTransactionView } from '../dto/transaction.dto.js';

export class GetTransactionUseCase {
  constructor(private readonly transactions: TransactionRepository) {}

  async execute(input: { workspaceId: string; transactionId: string }): Promise<TransactionView> {
    const found = await this.transactions.findByIdInWorkspace(
      input.workspaceId,
      input.transactionId,
    );

    if (!found) {
      throw new TransactionNotFoundError();
    }

    return toTransactionView(found);
  }
}
