import {
  type AddonMetricsContext,
  resolveItemProvider,
  type SubscriptionAddonRecord,
} from '@forepath/decabill/backend/util-contributor-host';

import type { AlertServiceContext } from '../types/alert-access.types';

const DATASET_TIMEOUT_MS = 20_000;

/** Gives up on an add-on that does not answer. */
export async function withDatasetTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out')), DATASET_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** What an add-on is told about the service. */
export function alertModuleContext(context: AlertServiceContext, row: SubscriptionAddonRecord): AddonMetricsContext {
  return {
    subscriptionId: context.subscription.id,
    subscriptionItemId: context.item.id,
    addonId: row.addonId,
    addonKey: row.addon?.key ?? '',
    provider: resolveItemProvider(context.item) ?? '',
    providerReference: context.item.providerReference ?? undefined,
    configSnapshot: row.configSnapshot,
    hostname: context.item.hostname,
  };
}
