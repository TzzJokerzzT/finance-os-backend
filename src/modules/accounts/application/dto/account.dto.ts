import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import type { LedgerAccountSum } from '../../../ledger/domain/services/net-worth.service.js';
import { deriveAccountBalance } from '../../../ledger/domain/services/net-worth.service.js';
import type { AccountRecord, AccountType } from '../../domain/entities/account.js';

export interface AccountView {
  id: string;
  workspaceId: string;
  ledgerAccountId: string;
  name: string;
  institution: string | null;
  type: AccountType;
  nature: 'ASSET' | 'LIABILITY';
  currency: string;
  initialBalance: number;
  currentBalance: number;
  openedAt: Date;
  isActive: boolean;
  creditLimit: number | null;
  availableCredit: number | null;
  billingDay: number | null;
  paymentDueDay: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toAccountView(account: AccountRecord, sums?: LedgerAccountSum): AccountView {
  const derived = deriveAccountBalance(account, sums);

  return {
    id: account.id,
    workspaceId: account.workspaceId,
    ledgerAccountId: account.ledgerAccountId,
    name: account.name,
    institution: account.institution,
    type: account.type,
    nature: derived.nature,
    currency: account.currency,
    initialBalance: bigintToSafeNumber(account.initialBalance),
    currentBalance: bigintToSafeNumber(derived.balance),
    openedAt: account.openedAt,
    isActive: account.isActive,
    creditLimit: account.creditLimit !== null ? bigintToSafeNumber(account.creditLimit) : null,
    availableCredit:
      derived.availableCredit !== null ? bigintToSafeNumber(derived.availableCredit) : null,
    billingDay: account.billingDay,
    paymentDueDay: account.paymentDueDay,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}
