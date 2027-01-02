import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { ScriptDeliveryService } from '../services/script-delivery.service';

@Injectable()
export class ScriptPayloadCleanupRunner implements JobRunner<object> {
  constructor(private readonly service: ScriptDeliveryService) {}

  async run(): Promise<void> {
    await this.service.wipeExpired();
  }
}

/** Deletes the contents and token of scripts whose delivery time is over. */
export const scriptPayloadCleanupJob = defineJob({
  name: 'script-payload-cleanup',
  unitName: 'script-payload-cleanup.coordinator',
  queue: 'maintenance',
  schedule: { every: '5m', setting: 'SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL' },
  run: ScriptPayloadCleanupRunner,
  lock: () => 'script-payload-cleanup',
  timeout: '10m',
});
