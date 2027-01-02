import type { ChildAddonLink, ChildAddonLists } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import type { ScriptChildAddonsApi } from '../../scripts/types/script-child-addons.types';
import { AddonChildrenService } from '../../services/addon-children.service';

/** Checks and lists the add-ons that come with a script. Goes with the area catalog. */
@Injectable()
export class ChildAddonsOfScriptsService implements ScriptChildAddonsApi {
  constructor(private readonly children: AddonChildrenService) {}

  async validate(childAddonIds: unknown, mandatoryChildAddonIds: unknown): Promise<ChildAddonLists> {
    return await this.children.validateChildAddonLists(null, childAddonIds, mandatoryChildAddonIds);
  }

  async listDeclaredForScript(scriptKey: string): Promise<ChildAddonLink[]> {
    return await this.children.declaredChildLinksForScript({ key: scriptKey });
  }

  async listDeclaredForStack(stackKey: string): Promise<ChildAddonLink[]> {
    return await this.children.declaredChildLinksForIntegratedStack(stackKey);
  }
}
