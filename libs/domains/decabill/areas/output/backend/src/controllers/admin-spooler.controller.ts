import { type SpoolJob, type SpoolJobList, SPOOLER_ADMIN_SCOPE } from '@decabill/output-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { getMissingPatScopes, RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import {
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';

import { SpoolJobsQueryDto } from '../dto/spool-jobs-query.dto';
import type { SpoolJobEntity } from '../entities/spool-job.entity';
import { SpoolJobPermissionsService } from '../services/spool-job-permissions.service';
import { SpoolerService } from '../services/spooler.service';
import { toSpoolJob } from '../utils/spool-jobs.utils';

const UUID = new ParseUUIDPipe({ version: '4' });

/** All jobs of the tenant with their files. Tokens only see jobs that they could have created themselves. */
@Controller('admin/billing/spooler/jobs')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminSpoolerController {
  constructor(
    private readonly spooler: SpoolerService,
    private readonly permissions: SpoolJobPermissionsService,
  ) {}

  @RequireScopes(SPOOLER_ADMIN_SCOPE)
  @Get()
  async list(@Query() query: SpoolJobsQueryDto, @Req() req: RequestWithUser): Promise<SpoolJobList> {
    const { status, kind, documentType, documentId, limit = 25, offset = 0 } = query;
    const scopes = this.scopesOfToken(req);
    const visibility = scopes ? this.permissions.getVisibility(scopes) : undefined;
    const [{ items, total }, counts] = await Promise.all([
      this.spooler.list({ status, kind, documentType, documentId, visibility, limit, offset }),
      this.spooler.countByStatus(visibility),
    ]);

    return { items: items.map(toSpoolJob), total, limit, offset, counts };
  }

  @RequireScopes(SPOOLER_ADMIN_SCOPE)
  @Get(':id')
  async get(@Param('id', UUID) id: string, @Req() req: RequestWithUser): Promise<SpoolJob> {
    return toSpoolJob(await this.getAllowed(id, req));
  }

  @RequireScopes(SPOOLER_ADMIN_SCOPE)
  @Get(':id/file')
  async file(
    @Param('id', UUID) id: string,
    @Res({ passthrough: true }) res: Response,
    @Req() req: RequestWithUser,
  ): Promise<StreamableFile> {
    await this.getAllowed(id, req);

    const { content, fileName, contentType } = await this.spooler.getOutput(id);

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName.replace(/[^A-Za-z0-9._-]/g, '_')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');

    return new StreamableFile(content);
  }

  @RequireScopes(SPOOLER_ADMIN_SCOPE)
  @Post(':id/retry')
  @HttpCode(200)
  @Unprotected('Only runs a failed job again')
  async retry(@Param('id', UUID) id: string, @Req() req: RequestWithUser): Promise<SpoolJob> {
    await this.getAllowed(id, req);

    return toSpoolJob(await this.spooler.retry(id, getUserFromRequest(req).userId));
  }

  @RequireScopes(SPOOLER_ADMIN_SCOPE)
  @Post(':id/cancel')
  @HttpCode(200)
  @Unprotected('Only stops a job that has not started')
  async cancel(@Param('id', UUID) id: string, @Req() req: RequestWithUser): Promise<SpoolJob> {
    await this.getAllowed(id, req);

    return toSpoolJob(await this.spooler.cancel(id, getUserFromRequest(req).userId));
  }

  private async getAllowed(id: string, req: RequestWithUser): Promise<SpoolJobEntity> {
    const job = await this.spooler.get(id);
    const scopes = this.scopesOfToken(req);
    const missing = scopes ? getMissingPatScopes(scopes, [...this.permissions.listScopes(job)]) : [];

    if (missing.length > 0) {
      throw new ForbiddenException(`Insufficient token scope. Missing: ${missing.join(', ')}`);
    }

    return job;
  }

  /** `null` for people, who only need their role. */
  private scopesOfToken(req: RequestWithUser): string[] | null {
    const { amr, scopes } = getUserFromRequest(req);

    return (amr ?? []).includes('pat') ? (scopes ?? []) : null;
  }
}
