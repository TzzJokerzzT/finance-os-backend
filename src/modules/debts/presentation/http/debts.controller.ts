import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { CurrentWorkspace } from '../../../../shared/authz/presentation/current-workspace.decorator.js';
import {
  UUID_REGEX,
  type WorkspaceMembership,
} from '../../../../shared/authz/require-workspace.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import type { SessionIdentity } from '../../../auth/application/dto/auth.dto.js';
import { CurrentIdentity } from '../../../auth/presentation/http/current-identity.decorator.js';
import type {
  AmortizationScheduleView,
  DebtPaymentView,
  DebtView,
  ExtraPaymentSimulationView,
} from '../../application/dto/debt.dto.js';
import { AnalyzeDebtScheduleUseCase } from '../../application/use-cases/analyze-debt-schedule.use-case.js';
import { CreateDebtUseCase } from '../../application/use-cases/create-debt.use-case.js';
import { ManageDebtsUseCase } from '../../application/use-cases/manage-debts.use-case.js';
import { RegisterDebtPaymentUseCase } from '../../application/use-cases/register-debt-payment.use-case.js';
import { DebtNotFoundError } from '../../domain/errors/debt.errors.js';
import { DEBTS_MESSAGES } from './debts.messages.js';
import {
  type CreateDebtRequest,
  createDebtSchema,
  type ListDebtsQuery,
  listDebtsQuerySchema,
  type RegisterDebtPaymentRequest,
  registerDebtPaymentSchema,
  type SimulateDebtRequest,
  simulateDebtSchema,
  type UpdateDebtRequest,
  updateDebtSchema,
} from './debts.request-schemas.js';
import {
  ApiCreateDebtDocs,
  ApiDebtAmortizationDocs,
  ApiGetDebtDocs,
  ApiListDebtPaymentsDocs,
  ApiListDebtsDocs,
  ApiRegisterDebtPaymentDocs,
  ApiSimulateDebtDocs,
  ApiUpdateDebtDocs,
} from './debts.swagger.js';

@ApiTags('Debts')
@Controller('debts')
export class DebtsController {
  constructor(
    @Inject(ManageDebtsUseCase) private readonly manageDebts: ManageDebtsUseCase,
    @Inject(CreateDebtUseCase) private readonly createDebt: CreateDebtUseCase,
    @Inject(RegisterDebtPaymentUseCase)
    private readonly debtPayments: RegisterDebtPaymentUseCase,
    @Inject(AnalyzeDebtScheduleUseCase)
    private readonly scheduleAnalyzer: AnalyzeDebtScheduleUseCase,
  ) {}

  @Get()
  @Authorize({ permission: 'debts:read', resource: 'debt' })
  @ApiListDebtsDocs()
  @ResponseMessage(DEBTS_MESSAGES.listed)
  async list(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(listDebtsQuerySchema)) query: ListDebtsQuery,
  ): Promise<{ items: DebtView[] }> {
    return this.manageDebts.list({
      workspaceId: workspace.workspaceId,
      status: query.status,
    });
  }

  @Post()
  @Authorize({ permission: 'debts:write', resource: 'debt' })
  @ApiCreateDebtDocs()
  @ResponseMessage(DEBTS_MESSAGES.created)
  async create(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Body(new ValibotValidationPipe(createDebtSchema)) body: CreateDebtRequest,
  ): Promise<DebtView> {
    return this.createDebt.execute({
      workspaceId: workspace.workspaceId,
      baseCurrency: workspace.baseCurrency,
      ...body,
    });
  }

  @Get(':id')
  @Authorize({ permission: 'debts:read', resource: 'debt' })
  @ApiGetDebtDocs()
  @ResponseMessage(DEBTS_MESSAGES.detail)
  async findOne(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<DebtView> {
    if (!UUID_REGEX.test(id)) {
      throw new DebtNotFoundError();
    }

    return this.manageDebts.getOne({
      workspaceId: workspace.workspaceId,
      debtId: id,
    });
  }

  @Patch(':id')
  @Authorize({ permission: 'debts:write', resource: 'debt' })
  @ApiUpdateDebtDocs()
  @ResponseMessage(DEBTS_MESSAGES.updated)
  async update(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(updateDebtSchema)) body: UpdateDebtRequest,
  ): Promise<DebtView> {
    if (!UUID_REGEX.test(id)) {
      throw new DebtNotFoundError();
    }

    return this.manageDebts.update({
      workspaceId: workspace.workspaceId,
      debtId: id,
      ...body,
    });
  }

  @Get(':id/payments')
  @Authorize({ permission: 'debts:read', resource: 'debt_payment' })
  @ApiListDebtPaymentsDocs()
  @ResponseMessage(DEBTS_MESSAGES.paymentsListed)
  async listPayments(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<{ items: DebtPaymentView[] }> {
    if (!UUID_REGEX.test(id)) {
      throw new DebtNotFoundError();
    }

    return this.debtPayments.list({
      workspaceId: workspace.workspaceId,
      debtId: id,
    });
  }

  @Post(':id/payments')
  @Authorize({ permission: 'debts:write', resource: 'debt_payment' })
  @ApiRegisterDebtPaymentDocs()
  @ResponseMessage(DEBTS_MESSAGES.paymentRegistered)
  async registerPayment(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(registerDebtPaymentSchema)) body: RegisterDebtPaymentRequest,
  ): Promise<DebtPaymentView> {
    if (!UUID_REGEX.test(id)) {
      throw new DebtNotFoundError();
    }

    return this.debtPayments.execute({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      debtId: id,
      ...body,
    });
  }

  @Get(':id/amortization')
  @Authorize({ permission: 'debts:read', resource: 'debt_amortization' })
  @ApiDebtAmortizationDocs()
  @ResponseMessage(DEBTS_MESSAGES.amortization)
  async amortization(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<AmortizationScheduleView> {
    if (!UUID_REGEX.test(id)) {
      throw new DebtNotFoundError();
    }

    return this.scheduleAnalyzer.getAmortization({
      workspaceId: workspace.workspaceId,
      debtId: id,
    });
  }

  @Post(':id/simulate')
  @Authorize({ permission: 'debts:read', resource: 'debt_simulation' })
  @ApiSimulateDebtDocs()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(DEBTS_MESSAGES.simulated)
  async simulate(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(simulateDebtSchema)) body: SimulateDebtRequest,
  ): Promise<ExtraPaymentSimulationView> {
    if (!UUID_REGEX.test(id)) {
      throw new DebtNotFoundError();
    }

    return this.scheduleAnalyzer.simulateExtraPayment({
      workspaceId: workspace.workspaceId,
      debtId: id,
      ...body,
    });
  }
}
