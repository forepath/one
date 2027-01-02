import { WORKSPACE_ACCESS, type WorkspaceAccessApi } from '@forepath/agenstra/backend/util-contributor-host';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
import { Body, Controller, Get, Inject, Put, Req } from '@nestjs/common';

import { OpencodeConfigResponseDto, UpsertOpencodeConfigDto } from '../dto/opencode-config.dto';
import { OpencodeConfigEditorService } from '../services/opencode-config-editor.service';

@SignedIn()
@Controller('admin/opencode/config')
@RequireScopes('clients:admin')
export class AdminOpencodeConfigController {
  constructor(
    private readonly editor: OpencodeConfigEditorService,
    @Inject(WORKSPACE_ACCESS) private readonly access: WorkspaceAccessApi,
  ) {}

  @Get()
  async get(@Req() req?: object): Promise<OpencodeConfigResponseDto> {
    this.access.ensureAdministrator(req);

    return await this.editor.getGlobal();
  }

  @Put()
  async put(@Body() dto: UpsertOpencodeConfigDto, @Req() req?: object): Promise<OpencodeConfigResponseDto> {
    this.access.ensureAdministrator(req);

    return await this.editor.putGlobal(dto, this.access.findUserId(req));
  }
}
