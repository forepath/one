import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { PostalLetterEntity } from '../../entities/postal-letter.entity';
import type { SpoolJobEntity } from '../../spooler/entities/spool-job.entity';
import { toIsoString } from '../utils/event-values.utils';

import type { LetterWebhookEventType, SpoolJobFailureCode } from './output-events.types';

@Injectable()
export class OutputEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  /**
   * Postal letter lifecycle (one event per status), in the letter's tenant. Never the recipient address, country or
   * the provider's status reason.
   */
  publishLetter(
    type: LetterWebhookEventType,
    letter: Pick<
      PostalLetterEntity,
      | 'id'
      | 'tenantId'
      | 'userId'
      | 'provider'
      | 'externalId'
      | 'status'
      | 'documentType'
      | 'documentId'
      | 'documentNumber'
      | 'supplementary'
      | 'pageCount'
    >,
    context: { previousStatus?: string | null; documentEffect?: string | null } = {},
  ): void {
    this.events.publishInTenant(
      letter.tenantId,
      type,
      {
        letterId: letter.id,
        provider: letter.provider,
        externalId: letter.externalId,
        status: letter.status,
        previousStatus: context.previousStatus ?? null,
        documentType: letter.documentType,
        documentId: letter.documentId,
        documentNumber: letter.documentNumber ?? null,
        supplementary: letter.supplementary === true,
        pageCount: letter.pageCount ?? null,
        documentEffect: context.documentEffect ?? null,
      },
      letter.userId,
    );
  }

  /** Spool job reached a final state. No title, payload or file name; failures carry a generic code only. */
  publishSpoolJob(
    type: 'spool_job.completed' | 'spool_job.failed' | 'spool_job.canceled',
    job: Pick<
      SpoolJobEntity,
      'id' | 'tenantId' | 'kind' | 'outputTarget' | 'documentType' | 'documentId' | 'attempts' | 'createdByUserId'
    >,
    context: { status: string; finishedAt?: Date | string | null; errorCode?: SpoolJobFailureCode | null },
  ): void {
    this.events.publishInTenant(job.tenantId, type, {
      spoolJobId: job.id,
      kind: job.kind,
      outputTarget: job.outputTarget,
      status: context.status,
      documentType: job.documentType ?? null,
      documentId: job.documentId ?? null,
      attempts: job.attempts,
      createdByUserId: job.createdByUserId ?? null,
      finishedAt: toIsoString(context.finishedAt ?? null),
      ...(type === 'spool_job.failed' ? { errorCode: context.errorCode ?? null } : {}),
    });
  }
}
