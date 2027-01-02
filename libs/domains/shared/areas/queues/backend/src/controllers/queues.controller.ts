import {
  QUEUES_ADMIN_SCOPE,
  QUEUES_READ_SCOPE,
  type QueueJobDetails,
  type QueueJobList,
  type QueueSchedule,
  type QueuesOverview,
} from '@forepath/queues-api';
import { REQUIRE_SCOPES_KEY } from '@forepath/shared/backend/util-access';
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Param,
  Post,
  Query,
  Req,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import { QUEUES_ACCESS } from '../constants/queues.tokens';
import { ListQueueJobsDto } from '../dto/list-queue-jobs.dto';
import { QueuesGuard } from '../guards/queues.guard';
import { QueueJobsService } from '../services/queue-jobs.service';
import { QueueOverviewService } from '../services/queue-overview.service';
import { QueueSchedulesService } from '../services/queue-schedules.service';
import type { QueueAction, QueuesAccess } from '../types/queues-area.types';

/**
 * The product sets the path and who may call it, see `QueuesArea`. `schedules` comes before `:queue`, and no queue may
 * have that name.
 */
@Controller()
@SetMetadata(REQUIRE_SCOPES_KEY, [QUEUES_READ_SCOPE])
@UseGuards(QueuesGuard)
export class QueuesController {
  private readonly logger = new Logger(QueuesController.name);

  constructor(
    private readonly overview: QueueOverviewService,
    private readonly jobs: QueueJobsService,
    private readonly schedules: QueueSchedulesService,
    @Inject(QUEUES_ACCESS) private readonly access: QueuesAccess,
  ) {}

  @Get()
  async getOverview(): Promise<QueuesOverview> {
    return await this.overview.read();
  }

  @Get('schedules')
  async listSchedules(): Promise<QueueSchedule[]> {
    return await this.schedules.list();
  }

  @Post('schedules/:name/run')
  @HttpCode(HttpStatus.ACCEPTED)
  @SetMetadata(REQUIRE_SCOPES_KEY, [QUEUES_ADMIN_SCOPE])
  async runSchedule(@Param('name') name: string, @Req() request: Request): Promise<void> {
    await this.record(await this.schedules.runNow(name, await this.access.nameOf(request)), request);
  }

  @Get(':queue/jobs')
  async listJobs(@Param('queue') queue: string, @Query() query: ListQueueJobsDto): Promise<QueueJobList> {
    return await this.jobs.list(queue, query);
  }

  @Get(':queue/jobs/:id')
  async getJob(@Param('queue') queue: string, @Param('id') id: string): Promise<QueueJobDetails> {
    return await this.jobs.get(queue, id);
  }

  @Post(':queue/jobs/:id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  @SetMetadata(REQUIRE_SCOPES_KEY, [QUEUES_ADMIN_SCOPE])
  async retryJob(@Param('queue') queue: string, @Param('id') id: string, @Req() request: Request): Promise<void> {
    await this.record(await this.jobs.retry(queue, id, await this.access.nameOf(request)), request);
  }

  private async record(action: QueueAction, request: Request): Promise<void> {
    this.logger.log(
      `${await this.access.nameOf(request)}: ${action.kind} ${action.jobName} (${action.queue}, ${action.jobId})`,
    );
    await this.access.record?.(action, request);
  }
}
