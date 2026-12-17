import type {
  DebtFrequency,
  DebtPaymentRecord,
  DebtRecord,
  DebtStatus,
  DebtType,
  InterestMethod,
} from '../entities/debt.js';

export interface CreateDebtInput {
  workspaceId: string;
  name: string;
  creditor: string;
  type: DebtType;
  currency: string;
  initialPrincipal: bigint;
  annualRateBps: number;
  interestMethod: InterestMethod;
  installmentAmount: bigint | null;
  frequency: DebtFrequency;
  totalInstallments: number;
  startDate: Date;
  nextDueDate: Date;
  notes: string | null;
}

export interface UpdateDebtInput {
  workspaceId: string;
  debtId: string;
  name?: string;
  creditor?: string;
  status?: DebtStatus;
  notes?: string | null;
}

export interface RegisterDebtPaymentRepoInput {
  workspaceId: string;
  debtId: string;
  actorUserId: string;
  sourceAccountId: string;
  totalAmount: bigint;
  principalAmount: bigint;
  interestAmount: bigint;
  insuranceAmount: bigint;
  feesAmount: bigint;
  occurredAt: Date;
  description: string;
  notes: string | null;
  idempotencyKey: string | null;
  nextDueDate: Date;
  markPaidOff: boolean;
  journalLines: readonly {
    ledgerAccountId: string;
    debit: bigint;
    credit: bigint;
    currency: string;
  }[];
}

export const DEBT_REPOSITORY = Symbol('DEBT_REPOSITORY');

export interface DebtRepository {
  create(input: CreateDebtInput): Promise<DebtRecord>;

  findByIdInWorkspace(workspaceId: string, debtId: string): Promise<DebtRecord | null>;

  listForWorkspace(input: { workspaceId: string; status?: DebtStatus }): Promise<DebtRecord[]>;

  update(input: UpdateDebtInput): Promise<DebtRecord | null>;

  getPaidPrincipalByDebt(
    workspaceId: string,
  ): Promise<Map<string, { paidPrincipal: bigint; paymentCount: number }>>;

  listPayments(workspaceId: string, debtId: string): Promise<DebtPaymentRecord[]>;

  findPaymentByIdempotency(
    workspaceId: string,
    idempotencyKey: string,
  ): Promise<DebtPaymentRecord | null>;

  registerPaymentAtomic(input: RegisterDebtPaymentRepoInput): Promise<DebtPaymentRecord>;
}
