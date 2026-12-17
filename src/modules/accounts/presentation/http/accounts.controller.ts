import { Body, Controller, Get, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { CurrentWorkspace } from '../../../../shared/authz/presentation/current-workspace.decorator.js';
import {
  UUID_REGEX,
  type WorkspaceMembership,
} from '../../../../shared/authz/require-workspace.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import type { AccountView } from '../../application/dto/account.dto.js';
import { CreateAccountUseCase } from '../../application/use-cases/create-account.use-case.js';
import { GetAccountUseCase } from '../../application/use-cases/get-account.use-case.js';
import { ListAccountsUseCase } from '../../application/use-cases/list-accounts.use-case.js';
import { UpdateAccountUseCase } from '../../application/use-cases/update-account.use-case.js';
import { AccountForbiddenError } from '../../domain/errors/account.errors.js';
import { ACCOUNTS_MESSAGES } from './accounts.messages.js';
import {
  type CreateAccountRequest,
  createAccountSchema,
  type ListAccountsQuery,
  listAccountsQuerySchema,
  type UpdateAccountRequest,
  updateAccountSchema,
} from './accounts.request-schemas.js';
import {
  ApiCreateAccountDocs,
  ApiGetAccountDocs,
  ApiListAccountsDocs,
  ApiUpdateAccountDocs,
} from './accounts.swagger.js';

@ApiTags('Accounts')
@Controller('accounts')
export class AccountsController {
  constructor(
    @Inject(ListAccountsUseCase) private readonly listAccounts: ListAccountsUseCase,
    @Inject(CreateAccountUseCase) private readonly createAccount: CreateAccountUseCase,
    @Inject(GetAccountUseCase) private readonly getAccount: GetAccountUseCase,
    @Inject(UpdateAccountUseCase) private readonly updateAccount: UpdateAccountUseCase,
  ) {}

  @Get()
  @Authorize({ permission: 'accounts:read', resource: 'account' })
  @ApiListAccountsDocs()
  @ResponseMessage(ACCOUNTS_MESSAGES.listed)
  async list(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(listAccountsQuerySchema)) query: ListAccountsQuery,
  ): Promise<{
    items: AccountView[];
    pagination: { total: number; limit: number; offset: number };
  }> {
    return this.listAccounts.execute({
      workspaceId: workspace.workspaceId,
      type: query.type,
      includeInactive: query.includeInactive,
      limit: query.limit,
      offset: query.offset,
    });
  }

  @Post()
  @Authorize({ permission: 'accounts:write', resource: 'account' })
  @ApiCreateAccountDocs()
  @ResponseMessage(ACCOUNTS_MESSAGES.created)
  async create(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Body(new ValibotValidationPipe(createAccountSchema)) body: CreateAccountRequest,
  ): Promise<AccountView> {
    return this.createAccount.execute({
      workspaceId: workspace.workspaceId,
      baseCurrency: workspace.baseCurrency,
      ...body,
    });
  }

  @Get(':id')
  @Authorize({ permission: 'accounts:read', resource: 'account' })
  @ApiGetAccountDocs()
  @ResponseMessage(ACCOUNTS_MESSAGES.detail)
  async findOne(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<AccountView> {
    if (!UUID_REGEX.test(id)) {
      throw new AccountForbiddenError();
    }

    return this.getAccount.execute({
      workspaceId: workspace.workspaceId,
      accountId: id,
    });
  }

  @Patch(':id')
  @Authorize({ permission: 'accounts:write', resource: 'account' })
  @ApiUpdateAccountDocs()
  @ResponseMessage(ACCOUNTS_MESSAGES.updated)
  async update(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(updateAccountSchema)) body: UpdateAccountRequest,
  ): Promise<AccountView> {
    if (!UUID_REGEX.test(id)) {
      throw new AccountForbiddenError();
    }

    return this.updateAccount.execute({
      workspaceId: workspace.workspaceId,
      accountId: id,
      ...body,
    });
  }
}
