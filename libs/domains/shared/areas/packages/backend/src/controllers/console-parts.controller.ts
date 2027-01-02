import type { AnnouncedConsolePart } from '@forepath/packages-api';
import { Public } from '@forepath/shared/backend/util-access';
import { Controller, Get, Header, Param, StreamableFile } from '@nestjs/common';

import { ConsolePartsService } from '../services/console-parts.service';

/**
 * The server of the console fetches the pages of packages here. Everybody who opens the console gets them, as with the
 * rest of its code, also before signing in.
 */
@Controller('console-parts')
@Public({ reason: 'The code of the console is not secret', protectedBy: 'only files for the browser from the list' })
export class ConsolePartsController {
  constructor(private readonly parts: ConsolePartsService) {}

  @Get()
  list(): AnnouncedConsolePart[] {
    return this.parts.list();
  }

  /** Always sent as a download, so a browser never runs it from this address. */
  @Get(':checksum/*path')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('X-Content-Type-Options', 'nosniff')
  download(@Param('checksum') checksum: string, @Param('path') path: string | string[]): StreamableFile {
    return new StreamableFile(this.parts.openFile(checksum, [path].flat().join('/')), {
      type: 'application/octet-stream',
      disposition: 'attachment',
    });
  }
}
