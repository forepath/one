import { LiveModule } from '@forepath/shared/backend/util-live';
import { Controller, type DynamicModule, Module, type Provider } from '@nestjs/common';

import { QUEUES_LIVE } from './constants/queues-live.constants';
import { QUEUE_SERVICE_GROUPS, QUEUES_ACCESS } from './constants/queues.tokens';
import { QueuesController } from './controllers/queues.controller';
import { QueuesGuard } from './guards/queues.guard';
import { QueueJobsService } from './services/queue-jobs.service';
import { QueueNoticesService } from './services/queue-notices.service';
import { QueueOverviewService } from './services/queue-overview.service';
import { QueueSchedulesService } from './services/queue-schedules.service';
import type { QueuesAreaOptions } from './types/queues-area.types';

/** What the queues, the schedules and the services of an application are doing, for administrators. */
@Module({})
export class QueuesArea {
  static register(options: QueuesAreaOptions): DynamicModule {
    const access: Provider = { provide: QUEUES_ACCESS, useClass: options.access };

    for (const decorate of [Controller(options.controllerPath), ...options.decorators]) decorate(QueuesController);

    return {
      module: QueuesArea,
      imports: [...options.imports, LiveModule.forArea([QUEUES_LIVE], options.imports, [access])],
      controllers: [QueuesController],
      providers: [
        access,
        ...(options.groups ? [{ provide: QUEUE_SERVICE_GROUPS, useClass: options.groups }] : []),
        QueuesGuard,
        QueueOverviewService,
        QueueJobsService,
        QueueSchedulesService,
        QueueNoticesService,
      ],
    };
  }
}
