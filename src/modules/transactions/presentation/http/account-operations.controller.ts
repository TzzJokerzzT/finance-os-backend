import { Body, Controller, HttpCode, HttpStatus, Inject, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { CurrentWorkspace } from '../../../../shared/authz/presentation/current-workspace.decorator.js';
import {
  UUID_REGEX,
  type WorkspaceMembership,
} from '../../../../shared/authz/require-workspace.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import { AccountForbiddenError } from '../../../accounts/domain/errors/account.errors.js';
import type { SessionIdentity } from '../../../auth/application/dto/auth.dto.js';
import { CurrentIdentity } from '../../../auth/presentation/http/current-identity.decorator.js';
import type { TransactionView } from '../../application/dto/transaction.dto.js';
import { AdjustAccountBalanceUseCase } from '../../application/use-cases/adjust-account-balance.use-case.js';
import { CreditCardPaymentUseCase } from '../../application/use-cases/credit-card-payment.use-case.js';
import { CreditCardPurchaseUseCase } from '../../application/use-cases/credit-card-purchase.use-case.js';
import { TRANSACTIONS_MESSAGES } from './transactions.messages.js';
import {
  type AdjustBalanceRequest,
  adjustBalanceSchema,
  type CreditCardPaymentRequest,
  type CreditCardPurchaseRequest,
  creditCardPaymentSchema,
  creditCardPurchaseSchema,
} from './transactions.request-schemas.js';
import {
  ApiAdjustAccountDocs,
  ApiCreditCardPaymentDocs,
  ApiCreditCardPurchaseDocs,
} from './transactions.swagger.js';

@ApiTags('Accounts')
@Controller('accounts')
export class AccountOperationsController {
  constructor(
    @Inject(AdjustAccountBalanceUseCase)
    private readonly adjustAccountBalance: AdjustAccountBalanceUseCase,
    @Inject(CreditCardPurchaseUseCase)
    private readonly creditCardPurchase: CreditCardPurchaseUseCase,
    @Inject(CreditCardPaymentUseCase)
    private readonly creditCardPayment: CreditCardPaymentUseCase,
  ) {}

  @Post(':id/adjust')
  @Authorize({ permission: 'accounts:write', resource: 'account_adjustment' })
  @ApiAdjustAccountDocs()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(TRANSACTIONS_MESSAGES.adjusted)
  async adjust(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(adjustBalanceSchema)) body: AdjustBalanceRequest,
    @Req() request: Request,
  ): Promise<TransactionView> {
    if (!UUID_REGEX.test(id)) {
      throw new AccountForbiddenError();
    }

    const ua = request.headers['user-agent'];

    return this.adjustAccountBalance.execute({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      accountId: id,
      ...body,
      ipAddress: request.ip ?? null,
      userAgent: typeof ua === 'string' ? ua : null,
    });
  }

  @Post(':id/credit-card/purchase')
  @Authorize({ permission: 'transactions:write', resource: 'credit_card_purchase' })
  @ApiCreditCardPurchaseDocs()
  @ResponseMessage(TRANSACTIONS_MESSAGES.creditCardPurchase)
  async purchase(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(creditCardPurchaseSchema)) body: CreditCardPurchaseRequest,
  ): Promise<TransactionView> {
    if (!UUID_REGEX.test(id)) {
      throw new AccountForbiddenError();
    }

    return this.creditCardPurchase.execute({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      accountId: id,
      ...body,
    });
  }

  @Post(':id/credit-card/payment')
  @Authorize({ permission: 'transactions:write', resource: 'credit_card_payment' })
  @ApiCreditCardPaymentDocs()
  @ResponseMessage(TRANSACTIONS_MESSAGES.creditCardPayment)
  async payment(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(creditCardPaymentSchema)) body: CreditCardPaymentRequest,
  ): Promise<TransactionView> {
    if (!UUID_REGEX.test(id)) {
      throw new AccountForbiddenError();
    }

    return this.creditCardPayment.execute({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      creditCardAccountId: id,
      ...body,
    });
  }
}
