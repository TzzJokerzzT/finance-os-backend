import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { CurrentWorkspace } from '../../../../shared/authz/presentation/current-workspace.decorator.js';
import type { WorkspaceMembership } from '../../../../shared/authz/require-workspace.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import {
  type DerivedBalanceItemView,
  GetBalancesAndNetWorthUseCase,
  type NetWorthCurrencySummaryView,
} from '../../application/use-cases/get-balances-and-net-worth.use-case.js';
import { ApiBalancesDocs, ApiNetWorthDocs } from './balances.swagger.js';
import { TRANSACTIONS_MESSAGES } from './transactions.messages.js';
import { type BalancesQuery, balancesQuerySchema } from './transactions.request-schemas.js';

@ApiTags('Balances')
@Controller()
export class BalancesController {
  constructor(
    @Inject(GetBalancesAndNetWorthUseCase)
    private readonly getBalancesAndNetWorth: GetBalancesAndNetWorthUseCase,
  ) {}

  @Get('balances')
  @Authorize({ permission: 'accounts:read', resource: 'balances' })
  @ApiBalancesDocs()
  @ResponseMessage(TRANSACTIONS_MESSAGES.balances)
  async balances(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(balancesQuerySchema)) query: BalancesQuery,
  ): Promise<{
    asOf: Date | null;
    accounts: DerivedBalanceItemView[];
    byCurrency: NetWorthCurrencySummaryView[];
  }> {
    return this.getBalancesAndNetWorth.execute({
      workspaceId: workspace.workspaceId,
      asOf: query.asOf,
    });
  }

  @Get('net-worth')
  @Authorize({ permission: 'accounts:read', resource: 'net_worth' })
  @ApiNetWorthDocs()
  @ResponseMessage(TRANSACTIONS_MESSAGES.netWorth)
  async netWorth(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(balancesQuerySchema)) query: BalancesQuery,
  ): Promise<{
    asOf: Date | null;
    accounts: DerivedBalanceItemView[];
    byCurrency: NetWorthCurrencySummaryView[];
  }> {
    return this.getBalancesAndNetWorth.execute({
      workspaceId: workspace.workspaceId,
      asOf: query.asOf,
    });
  }
}
