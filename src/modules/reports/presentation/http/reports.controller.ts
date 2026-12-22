import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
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
import type { SessionIdentity } from '../../../auth/application/dto/auth.dto.js';
import { CurrentIdentity } from '../../../auth/presentation/http/current-identity.decorator.js';
import type {
  ReportCatalogView,
  ReportExportCreatedView,
  ReportExportDownloadView,
  ReportExportHistoryView,
  ReportPreviewView,
} from '../../application/dto/report.dto.js';
import { DownloadReportExportUseCase } from '../../application/use-cases/download-report-export.use-case.js';
import { ExportReportUseCase } from '../../application/use-cases/export-report.use-case.js';
import { GetReportCatalogUseCase } from '../../application/use-cases/get-report-catalog.use-case.js';
import { ListReportExportsUseCase } from '../../application/use-cases/list-report-exports.use-case.js';
import { PreviewReportUseCase } from '../../application/use-cases/preview-report.use-case.js';
import { RegenerateReportExportUseCase } from '../../application/use-cases/regenerate-report-export.use-case.js';
import { ReportExportNotFoundError } from '../../domain/errors/report.errors.js';
import { REPORTS_MESSAGES } from './reports.messages.js';
import {
  type ExportAnnualReportBody,
  type ExportReportBody,
  exportAnnualReportBodySchema,
  exportReportBodySchema,
  type ListReportExportsQuery,
  listReportExportsQuerySchema,
  type PreviewReportBody,
  previewReportBodySchema,
} from './reports.request-schemas.js';
import {
  ApiDownloadReportExportDocs,
  ApiExportAnnualReportDocs,
  ApiExportReportDocs,
  ApiGetReportCatalogDocs,
  ApiListReportExportsDocs,
  ApiPreviewReportDocs,
  ApiRegenerateReportExportDocs,
} from './reports.swagger.js';

function assertUuidParam(id: string): void {
  if (!UUID_REGEX.test(id)) {
    throw new ReportExportNotFoundError();
  }
}

function requestMetadata(req: Request): { ipAddress: string | null; userAgent: string | null } {
  const userAgent = req.headers['user-agent'];
  return {
    ipAddress: req.ip ?? null,
    userAgent: typeof userAgent === 'string' ? userAgent : null,
  };
}

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(
    @Inject(GetReportCatalogUseCase) private readonly getCatalog: GetReportCatalogUseCase,
    @Inject(PreviewReportUseCase) private readonly previewReport: PreviewReportUseCase,
    @Inject(ExportReportUseCase) private readonly exportReport: ExportReportUseCase,
    @Inject(ListReportExportsUseCase) private readonly listExports: ListReportExportsUseCase,
    @Inject(DownloadReportExportUseCase)
    private readonly downloadExport: DownloadReportExportUseCase,
    @Inject(RegenerateReportExportUseCase)
    private readonly regenerateExport: RegenerateReportExportUseCase,
  ) {}

  @Get('catalog')
  @Authorize({ permission: 'reports:export', resource: 'report' })
  @ApiGetReportCatalogDocs()
  @ResponseMessage(REPORTS_MESSAGES.catalog)
  catalog(): ReportCatalogView {
    return this.getCatalog.execute();
  }

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @Authorize({ permission: 'reports:export', resource: 'report' })
  @ApiPreviewReportDocs()
  @ResponseMessage(REPORTS_MESSAGES.preview)
  async preview(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Body(new ValibotValidationPipe(previewReportBodySchema)) body: PreviewReportBody,
  ): Promise<ReportPreviewView> {
    return this.previewReport.execute({
      workspaceId: workspace.workspaceId,
      workspaceName: workspace.workspaceName,
      baseCurrency: workspace.baseCurrency,
      timezone: workspace.timezone,
      reportType: body.reportType,
      filters: body.filters,
    });
  }

  @Post('export')
  @HttpCode(HttpStatus.CREATED)
  @Authorize({ permission: 'reports:export', resource: 'report' })
  @ApiExportReportDocs()
  @ResponseMessage(REPORTS_MESSAGES.exported)
  async export(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(exportReportBodySchema)) body: ExportReportBody,
    @Req() req: Request,
  ): Promise<ReportExportCreatedView> {
    const meta = requestMetadata(req);
    return this.exportReport.execute({
      workspaceId: workspace.workspaceId,
      workspaceName: workspace.workspaceName,
      baseCurrency: workspace.baseCurrency,
      timezone: workspace.timezone,
      actorUserId: identity.user.id,
      actorDisplayName: identity.user.displayName,
      actorEmail: identity.user.email,
      reportType: body.reportType,
      format: body.format,
      filters: body.filters,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }

  @Post('annual/export')
  @HttpCode(HttpStatus.CREATED)
  @Authorize({ permission: 'reports:export', resource: 'report' })
  @ApiExportAnnualReportDocs()
  @ResponseMessage(REPORTS_MESSAGES.annualExported)
  async exportAnnual(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(exportAnnualReportBodySchema)) body: ExportAnnualReportBody,
    @Req() req: Request,
  ): Promise<ReportExportCreatedView> {
    const meta = requestMetadata(req);
    return this.exportReport.execute({
      workspaceId: workspace.workspaceId,
      workspaceName: workspace.workspaceName,
      baseCurrency: workspace.baseCurrency,
      timezone: workspace.timezone,
      actorUserId: identity.user.id,
      actorDisplayName: identity.user.displayName,
      actorEmail: identity.user.email,
      reportType: 'ANNUAL_CONSOLIDATED',
      format: body.format,
      filters: {
        year: body.year,
        ...(body.currency ? { currency: body.currency } : {}),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }

  @Get('exports')
  @Authorize({ permission: 'reports:export', resource: 'report' })
  @ApiListReportExportsDocs()
  @ResponseMessage(REPORTS_MESSAGES.history)
  async history(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Query(new ValibotValidationPipe(listReportExportsQuerySchema)) query: ListReportExportsQuery,
  ): Promise<ReportExportHistoryView> {
    return this.listExports.execute({
      workspaceId: workspace.workspaceId,
      reportType: query.reportType,
      format: query.format,
      status: query.status,
      limit: query.limit,
      offset: query.offset,
    });
  }

  @Get('exports/:id/download')
  @Authorize({ permission: 'reports:export', resource: 'report' })
  @ApiDownloadReportExportDocs()
  @ResponseMessage(REPORTS_MESSAGES.download)
  async download(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @Param('id') id: string,
  ): Promise<ReportExportDownloadView> {
    assertUuidParam(id);
    return this.downloadExport.execute({
      workspaceId: workspace.workspaceId,
      exportId: id,
    });
  }

  @Post('exports/:id/regenerate')
  @HttpCode(HttpStatus.CREATED)
  @Authorize({ permission: 'reports:export', resource: 'report' })
  @ApiRegenerateReportExportDocs()
  @ResponseMessage(REPORTS_MESSAGES.regenerated)
  async regenerate(
    @CurrentWorkspace() workspace: WorkspaceMembership,
    @CurrentIdentity() identity: SessionIdentity,
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<ReportExportCreatedView> {
    assertUuidParam(id);
    const meta = requestMetadata(req);
    return this.regenerateExport.execute({
      workspaceId: workspace.workspaceId,
      workspaceName: workspace.workspaceName,
      baseCurrency: workspace.baseCurrency,
      timezone: workspace.timezone,
      exportId: id,
      actorUserId: identity.user.id,
      actorDisplayName: identity.user.displayName,
      actorEmail: identity.user.email,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }
}
