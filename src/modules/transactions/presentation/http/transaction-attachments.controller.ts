import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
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
import type { RequestWithIdentity } from '../../../auth/presentation/http/request-with-identity.js';
import type {
  AttachmentDownloadView,
  AttachmentUploadIntentView,
  TransactionAttachmentView,
} from '../../application/dto/attachment.dto.js';
import {
  ManageTransactionAttachmentsUseCase,
  type RequestAuditMeta,
} from '../../application/use-cases/manage-transaction-attachments.use-case.js';
import { AttachmentNotFoundError } from '../../domain/errors/attachment.errors.js';
import { TransactionNotFoundError } from '../../domain/errors/transaction.errors.js';
import { ATTACHMENTS_MESSAGES } from './attachments.messages.js';
import {
  type AttachmentUploadIntentRequest,
  attachmentUploadIntentSchema,
} from './attachments.request-schemas.js';
import {
  ApiConfirmAttachmentUploadDocs,
  ApiCreateAttachmentUploadIntentDocs,
  ApiDeleteTransactionAttachmentDocs,
  ApiDownloadTransactionAttachmentDocs,
  ApiListTransactionAttachmentsDocs,
} from './attachments.swagger.js';

function extractAuditMeta(request: RequestWithIdentity): RequestAuditMeta {
  const userAgent = request.headers['user-agent'];
  return {
    ipAddress: request.ip ?? null,
    userAgent: typeof userAgent === 'string' ? userAgent : null,
  };
}

@ApiTags('Transactions')
@Controller('transactions/:id/attachments')
export class TransactionAttachmentsController {
  constructor(
    @Inject(ManageTransactionAttachmentsUseCase)
    private readonly attachments: ManageTransactionAttachmentsUseCase,
  ) {}

  @Post('upload-intent')
  @HttpCode(HttpStatus.CREATED)
  @Authorize({ permission: 'transactions:write', resource: 'transaction' })
  @ApiCreateAttachmentUploadIntentDocs()
  @ResponseMessage(ATTACHMENTS_MESSAGES.uploadIntent)
  async createUploadIntent(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
    @Body(new ValibotValidationPipe(attachmentUploadIntentSchema))
    body: AttachmentUploadIntentRequest,
  ): Promise<AttachmentUploadIntentView> {
    if (!UUID_REGEX.test(id)) {
      throw new TransactionNotFoundError();
    }

    return this.attachments.createUploadIntent({
      workspaceId: workspace.workspaceId,
      transactionId: id,
      actorUserId: identity.user.id,
      filename: body.filename,
      contentType: body.contentType,
      sizeBytes: body.sizeBytes,
    });
  }

  @Post(':attachmentId/confirm')
  @HttpCode(HttpStatus.OK)
  @Authorize({ permission: 'transactions:write', resource: 'transaction' })
  @ApiConfirmAttachmentUploadDocs()
  @ResponseMessage(ATTACHMENTS_MESSAGES.confirmed)
  async confirmUpload(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Req() request: RequestWithIdentity,
  ): Promise<TransactionAttachmentView> {
    if (!UUID_REGEX.test(id)) {
      throw new TransactionNotFoundError();
    }
    if (!UUID_REGEX.test(attachmentId)) {
      throw new AttachmentNotFoundError();
    }

    return this.attachments.confirmUpload({
      workspaceId: workspace.workspaceId,
      transactionId: id,
      attachmentId,
      actorUserId: identity.user.id,
      auditMeta: extractAuditMeta(request),
    });
  }

  @Get()
  @Authorize({ permission: 'transactions:read', resource: 'transaction' })
  @ApiListTransactionAttachmentsDocs()
  @ResponseMessage(ATTACHMENTS_MESSAGES.listed)
  async list(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<TransactionAttachmentView[]> {
    if (!UUID_REGEX.test(id)) {
      throw new TransactionNotFoundError();
    }

    return this.attachments.listAttachments({
      workspaceId: workspace.workspaceId,
      transactionId: id,
    });
  }

  @Get(':attachmentId/download')
  @Authorize({ permission: 'transactions:read', resource: 'transaction' })
  @ApiDownloadTransactionAttachmentDocs()
  @ResponseMessage(ATTACHMENTS_MESSAGES.download)
  async download(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
  ): Promise<AttachmentDownloadView> {
    if (!UUID_REGEX.test(id)) {
      throw new TransactionNotFoundError();
    }
    if (!UUID_REGEX.test(attachmentId)) {
      throw new AttachmentNotFoundError();
    }

    return this.attachments.getDownloadUrl({
      workspaceId: workspace.workspaceId,
      transactionId: id,
      attachmentId,
    });
  }

  @Delete(':attachmentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Authorize({ permission: 'transactions:write', resource: 'transaction' })
  @ApiDeleteTransactionAttachmentDocs()
  async remove(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Req() request: RequestWithIdentity,
  ): Promise<void> {
    if (!UUID_REGEX.test(id)) {
      throw new TransactionNotFoundError();
    }
    if (!UUID_REGEX.test(attachmentId)) {
      throw new AttachmentNotFoundError();
    }

    await this.attachments.deleteAttachment({
      workspaceId: workspace.workspaceId,
      transactionId: id,
      attachmentId,
      actorUserId: identity.user.id,
      auditMeta: extractAuditMeta(request),
    });
  }
}
