import type {
  ListTransactionsFilter,
  TransactionRepository,
} from '../../domain/ports/transaction.repository.js';
import type { TransactionAttachmentRepository } from '../../domain/ports/transaction-attachment.repository.js';
import { type TransactionView, toTransactionView } from '../dto/transaction.dto.js';

export class ListTransactionsUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly attachments?: TransactionAttachmentRepository,
  ) {}

  async execute(input: {
    workspaceId: string;
    filter: ListTransactionsFilter;
  }): Promise<{ items: TransactionView[]; nextCursor: string | null }> {
    const result = await this.transactions.listPaginated(input.workspaceId, input.filter);
    const counts =
      this.attachments && result.items.length > 0
        ? await this.attachments.countConfirmedByTransactionIds(
            input.workspaceId,
            result.items.map((item) => item.id),
          )
        : null;

    return {
      items: result.items.map((item) => {
        const view = toTransactionView(item);
        if (counts) {
          view.attachmentCount = counts.get(item.id) ?? 0;
        }
        return view;
      }),
      nextCursor: result.nextCursor,
    };
  }
}
