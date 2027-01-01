import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
  Req,
  StreamableFile,
  UnauthorizedException,
} from '@nestjs/common';

import { DocumentStatus } from '../constants/document.constants';
import type { CustomerDocumentDetailResponseDto, PaginatedCustomerDocumentsResponseDto } from '../dto/document.dto';
import { DocumentsCustomerService } from '../services/documents-customer.service';

const MAX_LIST_LIMIT = 100;
const UUID = new ParseUUIDPipe({ version: '4' });

function requireUserId(req: RequestWithUser): string {
  const userId = getUserFromRequest(req).userId;

  if (!userId) throw new UnauthorizedException('User not authenticated');

  return userId;
}

/** Documents of the signed-in customer (signer, copy recipient, shared with the customer). */
@SignedIn()
@Controller('documents')
export class DocumentsController {
  constructor(private readonly service: DocumentsCustomerService) {}

  @Get()
  @RequireScopes('documents:read')
  async list(
    @Req() req: RequestWithUser,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ): Promise<PaginatedCustomerDocumentsResponseDto> {
    if (status && !(Object.values(DocumentStatus) as string[]).includes(status)) {
      throw new BadRequestException('Unknown status');
    }

    return await this.service.list(requireUserId(req), {
      limit: Math.min(Math.max(limit ?? 20, 1), MAX_LIST_LIMIT),
      offset: Math.max(offset ?? 0, 0),
      status: status as DocumentStatus | undefined,
      search,
    });
  }

  @Get(':id')
  @RequireScopes('documents:read')
  async get(@Req() req: RequestWithUser, @Param('id', UUID) id: string): Promise<CustomerDocumentDetailResponseDto> {
    return await this.service.get(requireUserId(req), id);
  }

  @Get(':id/content')
  @RequireScopes('documents:read')
  async content(@Req() req: RequestWithUser, @Param('id', UUID) id: string): Promise<StreamableFile> {
    const { buffer, filename } = await this.service.readContent(requireUserId(req), id);

    return new StreamableFile(buffer, { type: 'application/pdf', disposition: `attachment; filename="${filename}"` });
  }

  @Get(':id/final')
  @RequireScopes('documents:read')
  async final(@Req() req: RequestWithUser, @Param('id', UUID) id: string): Promise<StreamableFile> {
    const { buffer, filename } = await this.service.readFinal(requireUserId(req), id);

    return new StreamableFile(buffer, { type: 'application/pdf', disposition: `attachment; filename="${filename}"` });
  }
}
