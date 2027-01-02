import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { ScriptEntity } from '../../entities/script.entity';

@Injectable()
export class ScriptsEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  /**
   * Catalog script CRUD (admin scripts and integrated scripts of the integrated stacks); never templates, environment
   * variables, default values or images.
   */
  publishScript(
    type: 'script.created' | 'script.updated' | 'script.deleted',
    script: Pick<ScriptEntity, 'id'> &
      Partial<Pick<ScriptEntity, 'key' | 'name' | 'provisioningMode' | 'isActive' | 'isIntegrated' | 'moduleKey'>>,
  ): void {
    this.events.publish(type, {
      id: script.id,
      key: script.key ?? null,
      name: script.name ?? null,
      provisioningMode: script.provisioningMode ?? null,
      isActive: script.isActive ?? null,
      integrated: script.isIntegrated === true,
      moduleKey: script.moduleKey ?? null,
    });
  }
}
