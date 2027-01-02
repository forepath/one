import { SpoolJobKind } from '@decabill/output-api';
import { Brackets, type WhereExpressionBuilder } from 'typeorm';

import type { SpoolJobVisibility } from '../types/spool-job-visibility.types';

/** Leaves only the jobs that a token may see. Without any permission that is none. */
export function restrictToVisible(where: WhereExpressionBuilder, visibility: SpoolJobVisibility): void {
  where.where('1 = 0');

  if (visibility.kinds.length > 0) {
    where.orWhere('job.kind IN (:...visibleKinds)', { visibleKinds: visibility.kinds });
  }

  if (visibility.sendDocumentTypes.length === 0) return;

  where.orWhere(
    new Brackets((send) => {
      send.where('job.kind = :sendKind', { sendKind: SpoolJobKind.DOCUMENT_SEND }).andWhere(
        new Brackets((types) => {
          types.where('1 = 0');

          const named = visibility.sendDocumentTypes.filter((type) => type !== 'invoice');

          if (named.length > 0) {
            types.orWhere('job.document_type IN (:...visibleSendTypes)', { visibleSendTypes: named });
          }

          if (visibility.sendDocumentTypes.includes('invoice')) {
            types.orWhere('(job.document_type IS NULL OR job.document_type NOT IN (:...nonInvoiceSendTypes))', {
              nonInvoiceSendTypes: visibility.ownScopeDocumentTypes,
            });
          }
        }),
      );

      if (!visibility.letters) {
        send.andWhere("COALESCE(job.payload ->> 'channel', '') <> 'letter'");
      }
    }),
  );
}
