import type { HttpErrorResponse } from '@angular/common/http';

import type { StoreErrorBody } from '../types/application-store.types';

import { entryNameReasons, entryProblemLabels, swarmBlockerLabels } from './app-store-swarms.labels';

/** Localized texts of errors by code (most of them only swarms have). */
function swarmErrorText(error: unknown, body: StoreErrorBody | null): string | undefined {
  switch (body?.code) {
    case 'APP_STORE_INSTALLATION_BUSY':
      return $localize`:@@application-store-errorBusy:An application is being changed right now. Try again once that is finished.`;
    case 'APP_STORE_TARGET_UNSUPPORTED':
      return $localize`:@@application-store-errorTarget:This version of the application cannot run there.`;
    case 'APP_STORE_SWARM_STORE_MISSING':
      return swarmBlockerLabels().store_missing;
    case 'APP_STORE_SWARM_ENTRY_MISSING':
      return $localize`:@@application-store-errorEntryMissing:The swarm has no entry server for web addresses yet. Choose one first.`;

    case 'APP_STORE_SWARM_ENTRY_INVALID': {
      const problem = body.problem ? entryProblemLabels()[body.problem] : undefined;
      const text = $localize`:@@application-store-errorEntryInvalid:This server cannot be the entry server.`;

      return problem ? `${text} (${problem})` : text;
    }

    case 'APP_STORE_SWARM_ENTRY_NAMES': {
      const reasons: Partial<Record<string, string>> = entryNameReasons();

      return [
        $localize`:@@application-store-errorEntryNames:These web addresses cannot move to the new server:`,
        ...(body.hostnames ?? []).map(
          ({ installationName, fqdn, reason, reasonCode }) =>
            `${fqdn} (${installationName}): ${reasons[reasonCode ?? ''] ?? reason}`,
        ),
      ].join('\n');
    }

    default:
      return undefined;
  }
}

/** Message of an API error (the store's 400s list every problem). */
export function appStoreErrorMessage(error: unknown): string {
  const response = error as HttpErrorResponse;
  const body = response?.error as
    | ({
        message?: string | string[];
        issues?: Array<{ key: string; message: string }>;
      } & StoreErrorBody)
    | null;
  const swarmError = swarmErrorText(error, body);

  if (swarmError) return swarmError;

  if (body?.issues?.length) {
    return body.issues.map((issue) => `${issue.key}: ${issue.message}`).join('\n');
  }

  if (Array.isArray(body?.message)) return body.message.join('\n');

  if (typeof body?.message === 'string' && body.message) return body.message;

  return $localize`:@@application-store-genericError:The request failed. Please try again.`;
}
