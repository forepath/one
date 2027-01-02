import type { BillingModuleNotice } from '@forepath/decabill/backend/util-contributor-host';
import {
  IN_APP_NOTIFICATION_SEVERITIES,
  IN_APP_NOTIFICATION_TYPE_PATTERN,
  sanitizeInAppParams,
} from '@forepath/notification-delivery-api';

/** Keys reserved for the core in `addon.notice` params (module params never override them). */
const RESERVED_PARAM_KEYS = ['moduleKey', 'code', 'subscriptionId', 'itemId'] as const;

/** Code namespace of a module key (`update-manager` → `update_manager`): codes are `<namespace>.<code>`. */
function moduleNoticeNamespace(moduleKey: string): string {
  return moduleKey.trim().toLowerCase().replace(/-/g, '_');
}

/**
 * Resolve key of a module notice: `module:<moduleKey>:<code>:<itemId | subscriptionId | 'tenant'>`. The `module:` origin
 * keeps module keys apart from the core rules' keys (`<event type>:<id>`), the module key apart from other modules.
 */
export function moduleNoticeResolveKey(
  moduleKey: string,
  code: string,
  target: { subscriptionId?: string | null; itemId?: string | null },
): string {
  return `module:${moduleKey.trim().toLowerCase()}:${code}:${target.itemId || target.subscriptionId || 'tenant'}`;
}

/** Validated notice of a module, or `null` (wrong namespace / pattern / severity). */
export function validateModuleNotice(
  moduleKey: string,
  notice: BillingModuleNotice | null | undefined,
): BillingModuleNotice | null {
  if (!notice || typeof notice !== 'object' || typeof notice.code !== 'string' || !moduleKey) {
    return null;
  }

  const code = notice.code.trim();

  if (
    code.length > 120 ||
    !IN_APP_NOTIFICATION_TYPE_PATTERN.test(code) ||
    !code.startsWith(`${moduleNoticeNamespace(moduleKey)}.`) ||
    !IN_APP_NOTIFICATION_SEVERITIES.includes(notice.severity)
  ) {
    return null;
  }

  return { ...notice, code };
}

/** Values of a module for a text. Names that Decabill sets itself are dropped. */
export function toModuleNoticeParams(params: BillingModuleNotice['params']): ReturnType<typeof sanitizeInAppParams> {
  const allowed = sanitizeInAppParams(params);

  for (const key of RESERVED_PARAM_KEYS) delete allowed[key];

  return allowed;
}
