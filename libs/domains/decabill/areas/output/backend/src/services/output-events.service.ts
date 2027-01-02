import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Inject, Injectable } from '@nestjs/common';

import type { PostalLetterEntity } from '../entities/postal-letter.entity';
import type { SpoolJobEntity } from '../entities/spool-job.entity';
import type { LetterEventType, SpoolJobEventType, SpoolJobFailureCode } from '../types/output-events.types';

interface LetterChange {
  previousStatus?: string | null;
  documentEffect?: string | null;
}

interface SpoolJobEnd {
  status: string;
  finishedAt?: Date | null;
  errorCode?: SpoolJobFailureCode | null;
}

/** Tells others about letters and jobs. Letters are sent and jobs are done, whether others hear of it or not. */
@Injectable()
export class OutputEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  /** Never with the address or the reason of the postal service. */
  publishLetter(type: LetterEventType, letter: PostalLetterEntity, change: LetterChange = {}): void {
    this.publish(
      letter.tenantId,
      type,
      {
        letterId: letter.id,
        provider: letter.provider,
        externalId: letter.externalId,
        status: letter.status,
        previousStatus: change.previousStatus ?? null,
        documentType: letter.documentType,
        documentId: letter.documentId,
        documentNumber: letter.documentNumber ?? null,
        supplementary: letter.supplementary === true,
        pageCount: letter.pageCount ?? null,
        documentEffect: change.documentEffect ?? null,
      },
      letter.userId,
    );
  }

  /** Never with the title, the input, the name of the file or the text of the error. */
  publishSpoolJob(type: SpoolJobEventType, job: SpoolJobEntity, end: SpoolJobEnd): void {
    this.publish(job.tenantId, type, {
      spoolJobId: job.id,
      kind: job.kind,
      outputTarget: job.outputTarget,
      status: end.status,
      documentType: job.documentType ?? null,
      documentId: job.documentId ?? null,
      attempts: job.attempts,
      createdByUserId: job.createdByUserId ?? null,
      finishedAt: end.finishedAt?.toISOString() ?? null,
      ...(type === 'spool_job.failed' ? { errorCode: end.errorCode ?? null } : {}),
    });
  }

  private publish(tenantId: string, type: string, data: Record<string, unknown>, userId?: string): void {
    try {
      if (userId === undefined) this.events.publishInTenant(tenantId, type, data);
      else this.events.publishInTenant(tenantId, type, data, userId);
    } catch {
      // See above
    }
  }
}
