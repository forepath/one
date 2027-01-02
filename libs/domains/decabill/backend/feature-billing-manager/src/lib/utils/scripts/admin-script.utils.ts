import { BadRequestException } from '@nestjs/common';

import type { ScriptEntity } from '../../entities/script.entity';

/**
 * `custom` provisioning options must name an admin script: an integrated script (provisioning mode `module`) is offered
 * as `integrated:<stackKey>` and never rendered as a template.
 */
export function assertAdminScript(
  config: Pick<ScriptEntity, 'id' | 'isIntegrated' | 'provisioningMode' | 'moduleKey'>,
): void {
  if (config.isIntegrated || config.provisioningMode === 'module') {
    throw new BadRequestException(
      `script ${config.id} is integrated; offer it as the integrated option ${config.moduleKey ?? ''}`.trim(),
    );
  }
}
