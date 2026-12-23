import { TransactionNotFoundError } from '../../domain/errors/transaction.errors.js';
import type { TransactionRepository } from '../../domain/ports/transaction.repository.js';
import type { TransactionAttachmentRepository } from '../../domain/ports/transaction-attachment.repository.js';
import { toAttachmentView } from '../dto/attachment.dto.js';
import { type TransactionView, toTransactionView } from '../dto/transaction.dto.js';

export class GetTransactionUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly attachments?: TransactionAttachmentRepository,
  ) {}

  async execute(input: { workspaceId: string; transactionId: string }): Promise<TransactionView> {
    const found = await this.transactions.findByIdInWorkspace(
      input.workspaceId,
      input.transactionId,
    );

    if (!found) {
      throw new TransactionNotFoundError();
    }

    const view = toTransactionView(found);

    if (this.attachments) {
      const records = await this.attachments.listConfirmedForTransaction(
        input.workspaceId,
        found.id,
      );
      const canDelete = found.reversedAt === null;
      view.attachments = records.map((record) => toAttachmentView(record, canDelete));
      view.attachmentCount = records.length;
    }

    return view;
  }
}
