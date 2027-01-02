import { IntegratedStacksController } from '../../controllers/integrated-stacks.controller';
import { ScriptsController } from '../../controllers/scripts.controller';
import { ScriptEntity } from '../../entities/script.entity';
import { ScriptsRepository } from '../../repositories/scripts.repository';
import { IntegratedStackSettingsService } from '../../scripts/services/integrated-stack-settings.service';
import { IntegratedScriptCatalogService } from '../../services/integrated-script-catalog.service';
import { ScriptDispatchService } from '../../services/script-dispatch.service';
import { ScriptService } from '../../services/script.service';
import type { AreaModuleParts } from '../types/area-module-parts.types';

/** Parts of the billing module for scripts and integrated stacks. */
export const SCRIPTS_PARTS = {
  controllers: { scripts: [ScriptsController, IntegratedStacksController] },
  entities: { scripts: [ScriptEntity] },
  providers: [
    ScriptService,
    IntegratedStackSettingsService,
    ScriptDispatchService,
    IntegratedScriptCatalogService,
    ScriptsRepository,
  ],
  exports: [],
} satisfies AreaModuleParts;
