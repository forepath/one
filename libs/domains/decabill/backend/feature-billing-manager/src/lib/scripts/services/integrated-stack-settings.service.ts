import { normalizeChildAddonLists, normalizeOsImagePatterns } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import type { IntegratedStackChildAddonsResponseDto } from '../../dto/child-addons.dto';
import type { ScriptEntity } from '../../entities/script.entity';
import { ScriptsRepository } from '../../repositories/scripts.repository';
import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';
import { SCRIPT_CHILD_ADDONS } from '../constants/scripts.tokens';
import type { ScriptChildAddonsApi } from '../types/script-child-addons.types';

/** Child add-ons of the integrated stacks. They are stored with the integrated script of the stack. */
@Injectable()
export class IntegratedStackSettingsService {
  constructor(
    private readonly scripts: ScriptsRepository,
    private readonly stacks: IntegratedStackRegistryService,
    @Inject(SCRIPT_CHILD_ADDONS) private readonly childAddons: ScriptChildAddonsApi,
  ) {}

  /** The script of a stack in the current tenant, `null` until the start has registered it. */
  async findScript(stackKey: string): Promise<ScriptEntity | null> {
    const rows = await this.scripts.findByModuleKey(stackKey);

    return rows.find((row) => row.isIntegrated) ?? null;
  }

  async list(): Promise<IntegratedStackChildAddonsResponseDto[]> {
    const settingsByKey = new Map(
      (await this.scripts.findIntegrated())
        .filter((row) => !!row.moduleKey)
        .map((row) => [row.moduleKey as string, row]),
    );
    const views: IntegratedStackChildAddonsResponseDto[] = [];

    for (const module of this.stacks.list()) {
      const editable = this.stacks.hasEditableChildAddons(module.key);
      const declared = await this.childAddons.listDeclaredForStack(module.key);
      const settings = editable ? settingsByKey.get(module.key) : undefined;
      const lists = normalizeChildAddonLists(settings?.childAddonIds, settings?.mandatoryChildAddonIds);

      views.push({
        key: module.key,
        displayName: module.displayName,
        external: this.stacks.isExternal(module.key),
        editable,
        childAddonIds: lists.childAddonIds,
        mandatoryChildAddonIds: lists.mandatoryChildAddonIds,
        declaredChildAddons: declared,
        compatibleOsImages: normalizeOsImagePatterns(module.compatibleOsImages),
      });
    }

    return views.sort((a, b) => a.key.localeCompare(b.key));
  }

  async updateChildAddons(
    stackKey: string,
    childAddonIds: unknown,
    mandatoryChildAddonIds: unknown,
  ): Promise<IntegratedStackChildAddonsResponseDto> {
    if (!this.stacks.has(stackKey)) {
      throw new BadRequestException(`Integrated stack "${stackKey}" is not registered`);
    }

    if (!this.stacks.hasEditableChildAddons(stackKey)) {
      throw new BadRequestException(
        `Child addons of integrated stack "${stackKey}" are declared by its module and cannot be edited`,
      );
    }

    const lists = await this.childAddons.validate(childAddonIds, mandatoryChildAddonIds);
    const script = await this.findScript(stackKey);

    if (!script) {
      throw new BadRequestException(`Integrated stack "${stackKey}" has no integrated script yet`);
    }

    await this.scripts.update(script.id, lists);

    const view = (await this.list()).find((entry) => entry.key === stackKey);

    if (!view) {
      throw new BadRequestException(`Integrated stack "${stackKey}" is not registered`);
    }

    return view;
  }
}
