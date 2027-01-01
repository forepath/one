import { defineJobTarget } from '@forepath/shared/backend/util-queue';

/** Loads the catalog again. Started by a schedule, and at the first start while there is none. */
export const opencodeProvidersRefreshTarget = defineJobTarget<{ reason?: string }>({
  name: 'opencode-providers.refresh',
  unitName: 'opencode-providers.refresh',
  queue: 'maintenance',
});

/** Default models.dev catalog URL. */
export const OPENCODE_PROVIDERS_MODELS_DEV_URL = 'https://models.dev/api.json';

/** Default refresh interval: 24 hours. */
export const OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS_DEFAULT = 86_400_000;

/** Default page size for GET /opencode/providers typeahead/list. */
export const OPENCODE_PROVIDERS_LIST_LIMIT_DEFAULT = 20;

/** Max page size for GET /opencode/providers. */
export const OPENCODE_PROVIDERS_LIST_LIMIT_MAX = 100;
