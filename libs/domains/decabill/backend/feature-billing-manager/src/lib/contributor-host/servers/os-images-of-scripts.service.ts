import { normalizeOsImagePatterns } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { ScriptsRepository } from '../../repositories/scripts.repository';
import type { ScriptOsImagesApi } from '../../servers/types/script-os-images.types';
import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';

/** Tells the area servers where scripts and stacks run. Goes with the area scripts. */
@Injectable()
export class OsImagesOfScriptsService implements ScriptOsImagesApi {
  constructor(
    private readonly scripts: ScriptsRepository,
    private readonly stacks: IntegratedStackRegistryService,
  ) {}

  listForStack(stackKey: string): string[] {
    return normalizeOsImagePatterns(this.stacks.resolve(stackKey)?.compatibleOsImages);
  }

  async listForScript(scriptId: string): Promise<string[]> {
    return normalizeOsImagePatterns((await this.scripts.findById(scriptId))?.compatibleOsImages);
  }
}
