import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { OUTPUT_LANGUAGES, type OutputLanguage } from '@forepath/shared/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';

import {
  CreateDocumentTemplateDto,
  PreviewDocumentTemplateDto,
  UpdateDocumentTemplateDto,
  type DocumentTemplateResponseDto,
  type DocumentTemplateVersionResponseDto,
  type PaginatedDocumentTemplatesResponseDto,
} from '../dto/document-template.dto';
import { DocumentTemplatesService } from '../services/document-templates.service';

import { ensureDocumentsFullAdmin } from './document-admin-only.util';

function parseLanguage(value: string | undefined): OutputLanguage {
  if (!value || !(OUTPUT_LANGUAGES as readonly string[]).includes(value)) {
    throw new BadRequestException(`language must be one of ${OUTPUT_LANGUAGES.join(', ')}`);
  }

  return value as OutputLanguage;
}

/** Document templates (admins and managers; publishing admins only). */
@Controller('admin/billing/document-templates')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminDocumentTemplatesController {
  constructor(private readonly service: DocumentTemplatesService) {}

  @Get()
  @RequireScopes('documents:admin')
  async list(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
    @Query('includeArchived', new ParseBoolPipe({ optional: true })) includeArchived?: boolean,
  ): Promise<PaginatedDocumentTemplatesResponseDto> {
    return await this.service.list({ limit, offset, search, includeArchived });
  }

  @Post()
  @RequireScopes('documents:admin')
  async create(
    @Body() dto: CreateDocumentTemplateDto,
    @Req() req: RequestWithUser,
  ): Promise<DocumentTemplateResponseDto> {
    return await this.service.create(dto, getUserFromRequest(req).userId);
  }

  @Get(':id')
  @RequireScopes('documents:admin')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<DocumentTemplateResponseDto> {
    return await this.service.get(id);
  }

  @Put(':id')
  @RequireScopes('documents:admin')
  async update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateDocumentTemplateDto,
  ): Promise<DocumentTemplateResponseDto> {
    return await this.service.update(id, dto);
  }

  /** Publishes the draft (specimen PDFs + definition JSON archived per language; admins only). */
  @Post(':id/publish')
  @RequireScopes('documents:admin')
  async publish(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: RequestWithUser,
  ): Promise<DocumentTemplateVersionResponseDto> {
    const user = getUserFromRequest(req);

    ensureDocumentsFullAdmin(user);

    return await this.service.publish(id, user.userId);
  }

  @Post(':id/archive')
  @RequireScopes('documents:admin')
  async archive(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<DocumentTemplateResponseDto> {
    return await this.service.archive(id);
  }

  @Post(':id/unarchive')
  @RequireScopes('documents:admin')
  async unarchive(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<DocumentTemplateResponseDto> {
    return await this.service.unarchive(id);
  }

  /** Specimen PDF of the draft in one language (not archived). */
  @Post(':id/preview')
  @HttpCode(200)
  @RequireScopes('documents:admin')
  async preview(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: PreviewDocumentTemplateDto,
  ): Promise<StreamableFile> {
    const pdf = await this.service.preview(id, parseLanguage(dto.language));

    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: 'inline; filename="template-preview.pdf"',
    });
  }

  @Get(':id/versions')
  @RequireScopes('documents:admin')
  async versions(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<DocumentTemplateVersionResponseDto[]> {
    return await this.service.listVersions(id);
  }

  @Get(':id/versions/:versionId')
  @RequireScopes('documents:admin')
  async version(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('versionId', new ParseUUIDPipe({ version: '4' })) versionId: string,
  ): Promise<DocumentTemplateVersionResponseDto> {
    return await this.service.getVersion(id, versionId);
  }

  /** Archived (sealed) specimen PDF of a version (`?language=en`). */
  @Get(':id/versions/:versionId/specimen')
  @RequireScopes('documents:admin')
  async specimen(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('versionId', new ParseUUIDPipe({ version: '4' })) versionId: string,
    @Query('language') language?: string,
  ): Promise<StreamableFile> {
    const { content, fileName } = await this.service.specimen(id, versionId, parseLanguage(language));

    return new StreamableFile(content, {
      type: 'application/pdf',
      disposition: `attachment; filename="${fileName}"`,
    });
  }
}
