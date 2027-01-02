import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import { buildUploadLimits } from '@forepath/shared/backend/util-security';
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { ProjectTicketAttachmentResponseDto } from '../dto/project-ticket-attachment.dto';
import {
  MAX_ATTACHMENT_BYTES,
  ProjectTicketAttachmentsService,
  type UploadedProjectTicketAttachment,
} from '../services/project-ticket-attachments.service';
import { ProjectTicketsService } from '../services/project-tickets.service';

/**
 * Stored types served inline-capable with their own content type; everything else is served as
 * `application/octet-stream` (always as a download, never sniffed) so an uploaded HTML / SVG file cannot run script.
 */
export const SAFE_ATTACHMENT_CONTENT_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'text/plain',
]);

/** Response content type of a stored attachment (see {@link SAFE_ATTACHMENT_CONTENT_TYPES}). */
export function attachmentResponseContentType(storedType: string | null | undefined): string {
  const normalized = (storedType ?? '').split(';')[0].trim().toLowerCase();

  if (!SAFE_ATTACHMENT_CONTENT_TYPES.has(normalized)) {
    return 'application/octet-stream';
  }

  return normalized === 'text/plain' ? 'text/plain; charset=utf-8' : normalized;
}

export function contentDispositionAttachment(filename: string): string {
  const fallback = filename.replace(/[^A-Za-z0-9._-]/g, '_') || 'attachment';
  const encoded = encodeURIComponent(filename).replace(/['()]/g, escape).replace(/\*/g, '%2A');

  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

@SignedIn()
@Controller('projects/:projectId/tickets/:ticketId/attachments')
export class ProjectTicketAttachmentsController {
  private readonly logger = new Logger(ProjectTicketAttachmentsController.name);

  constructor(
    private readonly attachments: ProjectTicketAttachmentsService,
    private readonly tickets: ProjectTicketsService,
  ) {}

  @RequireScopes('attachments:read')
  @Get()
  async list(
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Param('ticketId', new ParseUUIDPipe({ version: '4' })) ticketId: string,
    @Req() req: RequestWithUser,
  ): Promise<ProjectTicketAttachmentResponseDto[]> {
    return await this.attachments.list(projectId, ticketId, req);
  }

  @RequireScopes('attachments:admin')
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: buildUploadLimits(MAX_ATTACHMENT_BYTES) }))
  async upload(
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Param('ticketId', new ParseUUIDPipe({ version: '4' })) ticketId: string,
    @UploadedFile() file: UploadedProjectTicketAttachment,
    @Req() req: RequestWithUser,
  ): Promise<ProjectTicketAttachmentResponseDto> {
    const created = await this.attachments.upload(projectId, ticketId, file, req);

    await this.broadcast(projectId, ticketId, req);

    return created;
  }

  @RequireScopes('attachments:admin')
  @Delete(':attachmentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Param('ticketId', new ParseUUIDPipe({ version: '4' })) ticketId: string,
    @Param('attachmentId', new ParseUUIDPipe({ version: '4' })) attachmentId: string,
    @Req() req: RequestWithUser,
  ): Promise<void> {
    await this.attachments.delete(projectId, ticketId, attachmentId, req);
    await this.broadcast(projectId, ticketId, req);
  }

  @RequireScopes('attachments:read')
  @Get(':attachmentId/download')
  async download(
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Param('ticketId', new ParseUUIDPipe({ version: '4' })) ticketId: string,
    @Param('attachmentId', new ParseUUIDPipe({ version: '4' })) attachmentId: string,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.attachments.download(projectId, ticketId, attachmentId, req);

    res.setHeader('Content-Type', attachmentResponseContentType(result.meta.contentType));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Length', String(result.buffer.length));
    res.setHeader('Content-Disposition', contentDispositionAttachment(result.meta.fileName));

    return new StreamableFile(result.buffer);
  }

  /**
   * Live board update after an attachment change: the ticket (its attachment list) and the new activity entry. The
   * tickets service owns the room payloads (it depends on the attachments service, so the call is made here). A failed
   * broadcast never fails the request: the attachment is stored and the next load shows it.
   */
  private async broadcast(projectId: string, ticketId: string, req: RequestWithUser): Promise<void> {
    try {
      await this.tickets.broadcastTicketChanged(projectId, ticketId, req);
    } catch (error) {
      this.logger.warn(`Attachment broadcast for ticket ${ticketId} failed: ${(error as Error).message}`);
    }
  }
}
