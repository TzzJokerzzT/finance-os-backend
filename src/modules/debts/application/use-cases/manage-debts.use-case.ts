import type { DebtStatus } from '../../domain/entities/debt.js';
import { DebtInvalidConfigError, DebtNotFoundError } from '../../domain/errors/debt.errors.js';
import type { DebtRepository } from '../../domain/ports/debt.repository.js';
import { type DebtView, toDebtView } from '../dto/debt.dto.js';

export class ManageDebtsUseCase {
  constructor(private readonly debts: DebtRepository) {}

  async list(input: { workspaceId: string; status?: DebtStatus }): Promise<{ items: DebtView[] }> {
    const rows = await this.debts.listForWorkspace(input);
    const stats = await this.debts.getPaidPrincipalByDebt(input.workspaceId);

    return {
      items: rows.map((debt) => toDebtView(debt, stats.get(debt.id))),
    };
  }

  async getOne(input: { workspaceId: string; debtId: string }): Promise<DebtView> {
    const debt = await this.debts.findByIdInWorkspace(input.workspaceId, input.debtId);
    if (!debt) {
      throw new DebtNotFoundError();
    }

    const stats = await this.debts.getPaidPrincipalByDebt(input.workspaceId);
    return toDebtView(debt, stats.get(debt.id));
  }

  async update(input: {
    workspaceId: string;
    debtId: string;
    name?: string;
    creditor?: string;
    status?: DebtStatus;
    notes?: string | null;
  }): Promise<DebtView> {
    if (
      input.name !== undefined &&
      (input.name.trim().length < 2 || input.name.trim().length > 80)
    ) {
      throw new DebtInvalidConfigError('El nombre de la deuda debe tener entre 2 y 80 caracteres.');
    }

    if (
      input.creditor !== undefined &&
      (input.creditor.trim().length < 2 || input.creditor.trim().length > 80)
    ) {
      throw new DebtInvalidConfigError('El acreedor debe tener entre 2 y 80 caracteres.');
    }

    const updated = await this.debts.update({
      workspaceId: input.workspaceId,
      debtId: input.debtId,
      name: input.name?.trim(),
      creditor: input.creditor?.trim(),
      status: input.status,
      notes: input.notes !== undefined ? input.notes?.trim() || null : undefined,
    });

    if (!updated) {
      throw new DebtNotFoundError();
    }

    const stats = await this.debts.getPaidPrincipalByDebt(input.workspaceId);
    return toDebtView(updated, stats.get(updated.id));
  }
}
