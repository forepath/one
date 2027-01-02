import type { InAppNotificationEvent, InAppNotificationStateChange } from '@forepath/notification-delivery-api';

import {
  IN_APP_MAX_MESSAGE_LENGTH,
  IN_APP_NOTIFICATION_STATE_MAX_IDS,
} from '../constants/in-app-notification.constants';

import { sanitizeInAppNotificationDraft } from './in-app-draft.utils';

/** Event ids remembered per namespace server (several gateway instances / bus subscriptions share one server). */
const EMITTED_ID_MEMORY = 1_000;
const emittedIds = new WeakMap<object, Set<string>>();
/** State messages already relayed per namespace server (the bus hands one parsed object to every subscriber). */
const relayedStates = new WeakMap<object, WeakSet<object>>();

/** `true` the first time a state bus message is relayed on a server; other gateway instances of it skip it. */
export function claimState(server: object, message: object): boolean {
  let seen = relayedStates.get(server);

  if (!seen) {
    seen = new WeakSet();
    relayedStates.set(server, seen);
  }

  if (seen.has(message)) {
    return false;
  }

  seen.add(message);

  return true;
}

/** `true` the first time an event id is emitted on a server; later calls (duplicates) return `false`. */
export function claimEmit(server: object, id: string): boolean {
  let ids = emittedIds.get(server);

  if (!ids) {
    ids = new Set();
    emittedIds.set(server, ids);
  }

  if (ids.has(id)) {
    return false;
  }

  ids.add(id);

  if (ids.size > EMITTED_ID_MEMORY) {
    const oldest = ids.values().next().value;

    if (oldest !== undefined) {
      ids.delete(oldest);
    }
  }

  return true;
}

const STATE_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A state change of a known action; `read`, `removed` and `resolved` need at least one notification id (capped). */
export function isStateChange(state: InAppNotificationStateChange): boolean {
  if (state.action === 'read_all' || state.action === 'cleared') {
    return true;
  }

  if (state.action !== 'read' && state.action !== 'removed' && state.action !== 'resolved') {
    return false;
  }

  const ids = (state as { ids?: unknown }).ids;

  return (
    Array.isArray(ids) &&
    ids.length > 0 &&
    ids.length <= IN_APP_NOTIFICATION_STATE_MAX_IDS &&
    ids.every((id) => typeof id === 'string' && STATE_UUID_PATTERN.test(id))
  );
}

/** Re-checks the shape of an event from the bus (another process or anyone able to publish on Valkey). */
export function toSafeEvent(event: unknown): InAppNotificationEvent | null {
  if (!event || typeof event !== 'object') {
    return null;
  }

  const candidate = event as Partial<InAppNotificationEvent>;

  if (typeof candidate.id !== 'string' || !candidate.id || candidate.id.length > 64) {
    return null;
  }

  let size = 0;

  try {
    size = JSON.stringify(candidate).length;
  } catch {
    return null;
  }

  if (size > IN_APP_MAX_MESSAGE_LENGTH) {
    return null;
  }

  const sanitized = sanitizeInAppNotificationDraft({
    type: candidate.type as string,
    severity: candidate.severity as InAppNotificationEvent['severity'],
    params: candidate.params as Record<string, unknown>,
    source: candidate.source,
    defaultMessage: candidate.defaultMessage,
    occurredAt: candidate.occurredAt,
  });

  // Keep the original id (all receivers of one event share it for deduplication).
  return sanitized ? { ...sanitized, id: candidate.id } : null;
}
