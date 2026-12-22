import {
  Body,
  Controller,
  Delete,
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
import type { TransactionView } from '../../application/dto/transaction.dto.js';
import { CreateTransactionUseCase } from '../../application/use-cases/create-transaction.use-case.js';
import { DiscardDraftTransactionUseCase } from '../../application/use-cases/discard-draft-transaction.use-case.js';
import { GetTransactionUseCase } from '../../application/use-cases/get-transaction.use-case.js';
import { ListTransactionsUseCase } from '../../application/use-cases/list-transactions.use-case.js';
import { PublishTransactionUseCase } from '../../application/use-cases/publish-transaction.use-case.js';
import { ReverseTransactionUseCase } from '../../application/use-cases/reverse-transaction.use-case.js';
import { UpdateDraftTransactionUseCase } from '../../application/use-cases/update-draft-transaction.use-case.js';
import { TransactionNotFoundError } from '../../domain/errors/transaction.errors.js';
import { TRANSACTIONS_MESSAGES } from './transactions.messages.js';
import {
  type CreateTransactionRequest,
  createTransactionSchema,
  type ListTransactionsQuery,
  listTransactionsQuerySchema,
  type ReverseTransactionRequest,
  reverseTransactionSchema,
  type UpdateDraftRequest,
  updateDraftSchema,
} from './transactions.request-schemas.js';
import {
  ApiCreateTransactionDocs,
  ApiDiscardDraftDocs,
  ApiGetTransactionDocs,
  ApiListTransactionsDocs,
  ApiPublishTransactionDocs,
  ApiReverseTransactionDocs,
  ApiUpdateDraftDocs,
} from './transactions.swagger.js';

@ApiTags('Transactions')
@Controller('transactions')
export class TransactionsController {
  constructor(
    @Inject(ListTransactionsUseCase) private readonly listTransactions: ListTransactionsUseCase,
    @Inject(GetTransactionUseCase) private readonly getTransaction: GetTransactionUseCase,
    @Inject(CreateTransactionUseCase) private readonly createTransaction: CreateTransactionUseCase,
    @Inject(UpdateDraftTransactionUseCase)
    private readonly updateDraft: UpdateDraftTransactionUseCase,
    @Inject(DiscardDraftTransactionUseCase)
    private readonly discardDraft: DiscardDraftTransactionUseCase,
    @Inject(PublishTransactionUseCase)
    private readonly publishTransaction: PublishTransactionUseCase,
    @Inject(ReverseTransactionUseCase)
    private readonly reverseTransaction: ReverseTransactionUseCase,
  ) {}

  @Get()
  @Authorize({ permission: 'transactions:read', resource: 'transaction' })
  @ApiListTransactionsDocs()
  @ResponseMessage(TRANSACTIONS_MESSAGES.listed)
  async list(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(listTransactionsQuerySchema)) query: ListTransactionsQuery,
  ): Promise<{ items: TransactionView[]; nextCursor: string | null }> {
    return this.listTransactions.execute({
      workspaceId: workspace.workspaceId,
      filter: {
        from: query.from,
        to: query.to,
        type: query.type,
        accountId: query.accountId,
        categoryId: query.categoryId,
        status: query.status,
        search: query.search,
        sortBy: query.sortBy,
        sortDir: query.sortDir,
        limit: query.limit,
        cursor: query.cursor,
      },
    });
  }

  @Get(':id')
  @Authorize({ permission: 'transactions:read', resource: 'transaction' })
  @ApiGetTransactionDocs()
  @ResponseMessage(TRANSACTIONS_MESSAGES.detail)
  async findOne(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<TransactionView> {
    if (!UUID_REGEX.test(id)) {
      throw new TransactionNotFoundError();
    }

    return this.getTransaction.execute({
      workspaceId: workspace.workspaceId,
      transactionId: id,
    });
  }

  @Post()
  @Authorize({ permission: 'transactions:write', resource: 'transaction' })
  @ApiCreateTransactionDocs()
  @ResponseMessage(TRANSACTIONS_MESSAGES.created)
  async create(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(createTransactionSchema)) body: CreateTransactionRequest,
  ): Promise<TransactionView> {
    return this.createTransaction.execute({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      ...body,
    });
  }

  @Patch(':id')
  @Authorize({ permission: 'transactions:write', resource: 'transaction' })
  @ApiUpdateDraftDocs()
  @ResponseMessage(TRANSACTIONS_MESSAGES.updated)
  async update(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(updateDraftSchema)) body: UpdateDraftRequest,
  ): Promise<TransactionView> {
    if (!UUID_REGEX.test(id)) {
      throw new TransactionNotFoundError();
    }

    return this.updateDraft.execute({
      workspaceId: workspace.workspaceId,
      transactionId: id,
      ...body,
    });
  }

  @Delete(':id')
  @Authorize({ permission: 'transactions:write', resource: 'transaction' })
  @ApiDiscardDraftDocs()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<void> {
    if (!UUID_REGEX.test(id)) {
      throw new TransactionNotFoundError();
    }

    await this.discardDraft.execute({
      workspaceId: workspace.workspaceId,
      transactionId: id,
    });
  }

  @Post(':id/publish')
  @Authorize({ permission: 'transactions:write', resource: 'transaction' })
  @ApiPublishTransactionDocs()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(TRANSACTIONS_MESSAGES.published)
  async publish(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<TransactionView> {
    if (!UUID_REGEX.test(id)) {
      throw new TransactionNotFoundError();
    }

    return this.publishTransaction.execute({
      workspaceId: workspace.workspaceId,
      transactionId: id,
    });
  }

  @Post(':id/reverse')
  @Authorize({ permission: 'transactions:reverse', resource: 'transaction' })
  @ApiReverseTransactionDocs()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(TRANSACTIONS_MESSAGES.reversed)
  async reverse(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(reverseTransactionSchema)) body: ReverseTransactionRequest,
  ): Promise<{ reversal: TransactionView; replacement: TransactionView | null }> {
    if (!UUID_REGEX.test(id)) {
      throw new TransactionNotFoundError();
    }

    return this.reverseTransaction.execute({
      workspaceId: workspace.workspaceId,
      actorUserId: identity.user.id,
      transactionId: id,
      ...body,
    });
  }
}
