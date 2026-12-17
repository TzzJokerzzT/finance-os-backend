import { DomainError } from '../../../../shared/domain/domain-error.js';

export class UnbalancedJournalEntriesError extends DomainError {
  readonly code = 'UNBALANCED_JOURNAL_ENTRIES';

  constructor(message = 'Los asientos contables no están balanceados.') {
    super(message);
  }
}
