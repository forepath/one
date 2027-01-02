import type { CustomerEventEmailDetails } from '@forepath/decabill/backend/util-contributor-host';

import { APP_OPERATION_TEXT_PREFIX } from '../constants/application-store-emails.constants';
import { APP_OPERATION_KINDS } from '../constants/application-store.constants';
import type { AppInstallationFailureNames } from '../types/app-store-events.types';

/** Email to the owner of an application that failed. */
export function toFailureEmail(
  userId: string,
  { appTitle, installationName, serviceName, operation, inSwarm }: AppInstallationFailureNames,
): CustomerEventEmailDetails {
  const kind = APP_OPERATION_KINDS.find((known) => known === operation) ?? 'install';

  return {
    userId,
    context: {
      appTitle,
      installationName,
      serviceName,
      operationText: `${APP_OPERATION_TEXT_PREFIX}.${kind}`,
      ...(inSwarm ? { inSwarm: true } : {}),
      // Nothing was changed: what ran has a problem.
      ...(operation === 'status' ? { hasProblem: true } : {}),
    },
  };
}
