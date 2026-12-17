import type {
  ListTransactionsFilter,
  TransactionRepository,
} from '../../domain/ports/transaction.repository.js';
import { type TransactionView, toTransactionView } from '../dto/transaction.dto.js';

export class ListTransactionsUseCase {
  constructor(private readonly transactions: TransactionRepository) {}

  async execute(input: {
    workspaceId: string;
    filter: ListTransactionsFilter;
  }): Promise<{ items: TransactionView[]; nextCursor: string | null }> {
    const result = await this.transactions.listPaginated(input.workspaceId, input.filter);

    return {
      items: result.items.map(toTransactionView),
      nextCursor: result.nextCursor,
    };
  }
}
