import {
  inAppUserRoom,
  type InAppNotificationDraft,
  type InAppNotificationSeverity,
} from '@forepath/notification-delivery-api';

import type { AgenstraNotificationEventType } from './agenstra-notification.events';

/** Room of everyone with access to a workspace (members, creator). Admins / managers are in {@link AGENSTRA_STAFF_ROOM}. */
export function agenstraClientRoom(clientId: string): string {
  return `client:${clientId}`;
}

/**
 * Room of console admins and managers. They may access every workspace, so every workspace event is also sent here
 * (instead of joining them to the room of every workspace).
 */
export const AGENSTRA_STAFF_ROOM = 'staff:admins';

/**
 * Recipients of an event:
 * - `workspace`: everyone with access to the event's workspace (staff only when the event has none)
 * - `staff`: admins and managers
 * - `{ initiator }`: the user named in that payload field (personal outcomes); the workspace when it is empty
 */
export type AgenstraInAppAudienceRule = 'workspace' | 'staff' | { initiator: string };

type Data = Readonly<Record<string, unknown>>;

export interface AgenstraInAppNotificationRule {
  /** Severity; `null` skips the event (e.g. routine outcomes nobody waits for). */
  severity: InAppNotificationSeverity | ((data: Data) => InAppNotificationSeverity | null);
  /** Payload fields copied into the event params (ids, names, statuses, counts; never texts, secrets or URLs). */
  params: readonly string[];
  audience: AgenstraInAppAudienceRule;
  /** Rate limit (chatty sources): key and limit per window. */
  limit?: { key: (clientId: string | undefined, data: Data) => string; events: number; windowMs: number };
  /** Problem events: key of the condition (`<code>:<target>`), stored so a later event can resolve it. */
  resolveKey?: (data: Data, clientId: string | undefined) => string | null;
  /** "Back to normal" events: key of the condition they clear (`relay.resolve`, in addition to their own event). */
  resolves?: (data: Data, clientId: string | undefined) => string | null;
  /**
   * Severity of the recovery sent when the event clears an open condition but is not relayed on its own (severity
   * `null` or a rule that is only a recovery, see {@link AgenstraInAppNotificationRule.recoveryOnly}).
   */
  recovery?: InAppNotificationSeverity;
  /** The event is relayed only as the recovery of an open condition (never on its own). */
  recoveryOnly?: boolean;
}

/** Resolved notification: target rooms (without scope prefix), the draft and an optional rate limit. */
export interface AgenstraInAppNotification {
  rooms: string[];
  draft: InAppNotificationDraft;
  limit?: { key: string; events: number; windowMs: number };
  /** Key of the condition this event clears (`relay.resolve`). */
  resolves?: string;
  /** The draft is only the recovery of {@link resolves}: sent when something was open, never on its own. */
  recoveryOnly?: boolean;
}

const MINUTE = 60_000;
const text = (data: Data, key: string): string => (typeof data[key] === 'string' ? (data[key] as string) : '');
const PLAN_PARAMS = ['id', 'clientId', 'agentId', 'chatId', 'status', 'phase', 'failureCode'] as const;
const ISOLATION_PARAMS = [
  'clientId',
  'clientName',
  'level',
  'runtime',
  'state',
  'previousState',
  'reasonCode',
  'recommendedLevel',
] as const;
const IMPORT_PARAMS = ['id', 'connectionId', 'provider', 'importKind', 'clientId'] as const;
/** `<prefix>:<payload field>`, `null` without the field. */
const keyOf =
  (prefix: string, field: string) =>
  (data: Data): string | null =>
    text(data, field) ? `${prefix}:${text(data, field)}` : null;
/** Isolation level per workspace host: `isolation.<kind>:<clientId>`. */
const isolationKey =
  (kind: string) =>
  (data: Data, clientId: string | undefined): string | null => {
    const id = clientId ?? text(data, 'clientId');

    return id ? `isolation.${kind}:${id}` : null;
  };
const DEPLOYMENT_FAILED = new Set(['failure', 'timed_out']);
const AUTOMATION_FAILED = new Set(['failed', 'timed_out']);
const deploymentKey = keyOf('deployment_run.failed', 'workflowId');
const taskRunKey = keyOf('agent_task_run.failed', 'taskId');
const automationKey = keyOf('ticket_automation_run.failed', 'ticketId');
const importKey = keyOf('import_config.run_failed', 'id');
const egressPolicyKey = keyOf('egress.policy_failed', 'agentId');

/** Deployment conclusion → severity. */
function deploymentSeverity(data: Data): InAppNotificationSeverity {
  switch (text(data, 'conclusion')) {
    case 'success':
      return 'success';
    case 'failure':
    case 'timed_out':
      return 'danger';
    case 'cancelled':
      return 'warning';
    default:
      return 'info';
  }
}

/** Ticket automation run status → severity. */
function ticketAutomationSeverity(data: Data): InAppNotificationSeverity {
  switch (text(data, 'status')) {
    case 'succeeded':
      return 'success';
    case 'failed':
    case 'timed_out':
      return 'danger';
    case 'escalated':
      return 'warning';
    default:
      return 'info';
  }
}

const isolationUnavailable = (kind: string): AgenstraInAppNotificationRule => ({
  severity: 'warning',
  params: ISOLATION_PARAMS,
  audience: 'staff',
  resolveKey: isolationKey(kind),
});
/** Isolation available again: only reported when it clears an open "unavailable" notification. */
const isolationAvailable = (kind: string): AgenstraInAppNotificationRule => ({
  severity: 'success',
  params: ISOLATION_PARAMS,
  audience: 'staff',
  resolves: isolationKey(kind),
  recoveryOnly: true,
});

/**
 * Which Agenstra events reach the consoles (toast + notification center), how severe they are, which payload fields
 * they carry and who receives them. Everything else (CRUD, chat traffic, `chat_message.created`: the status socket
 * already tracks unread messages) is not relayed.
 */
export const AGENSTRA_IN_APP_NOTIFICATION_RULES: Readonly<
  Partial<Record<AgenstraNotificationEventType, AgenstraInAppNotificationRule>>
> = {
  'chat_plan.executed': { severity: 'success', params: PLAN_PARAMS, audience: { initiator: 'createdByUserId' } },
  'chat_plan.failed': { severity: 'danger', params: PLAN_PARAMS, audience: { initiator: 'createdByUserId' } },
  'deployment_run.completed': {
    severity: deploymentSeverity,
    params: ['id', 'clientId', 'workflowId', 'workflowName', 'agentId', 'status', 'conclusion', 'triggeredBy'],
    audience: { initiator: 'triggeredByUserId' },
    // A failed run stays open until a later run of the same workflow succeeds.
    resolveKey: (data) => (DEPLOYMENT_FAILED.has(text(data, 'conclusion')) ? deploymentKey(data) : null),
    resolves: (data) => (text(data, 'conclusion') === 'success' ? deploymentKey(data) : null),
  },
  'agent_task_run.completed': {
    // Scheduled successes are routine; failures and manual runs ("run now") are reported.
    severity: (data) =>
      text(data, 'status') === 'failed'
        ? 'danger'
        : text(data, 'status') === 'succeeded' && text(data, 'trigger') === 'manual'
          ? 'success'
          : null,
    params: ['id', 'taskId', 'clientId', 'agentId', 'trigger', 'status'],
    audience: 'workspace',
    // A failed run stays open until a later run of the same task succeeds (a scheduled one as recovery).
    resolveKey: (data) => (text(data, 'status') === 'failed' ? taskRunKey(data) : null),
    resolves: (data) => (text(data, 'status') === 'succeeded' ? taskRunKey(data) : null),
    recovery: 'success',
  },
  'ticket_automation_run.completed': {
    severity: ticketAutomationSeverity,
    params: [
      'id',
      'ticketId',
      'clientId',
      'agentId',
      'status',
      'phase',
      'failureCode',
      'iterationCount',
      'verificationPassed',
    ],
    audience: 'workspace',
    // Automation runs belong to a ticket: a failure stays open until a later run on the same ticket succeeds.
    resolveKey: (data) => (AUTOMATION_FAILED.has(text(data, 'status')) ? automationKey(data) : null),
    resolves: (data) => (text(data, 'status') === 'succeeded' ? automationKey(data) : null),
  },
  'agent_handoff.delivery_failed': {
    severity: 'danger',
    params: ['id', 'clientId', 'sourceAgentId', 'targetAgentId', 'sourceChatId', 'targetChatId', 'deliveryAttempts'],
    audience: 'workspace',
  },
  'egress.blocked': {
    severity: 'warning',
    params: ['agentId', 'kind', 'decision', 'host', 'count', 'omittedDecisions'],
    audience: 'workspace',
    limit: {
      key: (clientId, data) => `egress.blocked:${clientId ?? ''}:${text(data, 'agentId')}`,
      events: 3,
      windowMs: 10 * MINUTE,
    },
  },
  'egress.guard_failed': { severity: 'danger', params: ['agentId'], audience: 'workspace' },
  'egress.policy_failed': {
    severity: 'danger',
    params: ['agentId', 'mode', 'revision'],
    audience: 'workspace',
    resolveKey: egressPolicyKey,
  },
  // Applied policies are routine: only reported when they clear an open failure of the same environment.
  'egress.policy_applied': {
    severity: 'success',
    params: ['agentId', 'mode', 'revision'],
    audience: 'workspace',
    resolves: egressPolicyKey,
    recoveryOnly: true,
  },
  'isolation.sandbox_unavailable': isolationUnavailable('sandbox'),
  'isolation.sandbox_available': isolationAvailable('sandbox'),
  'isolation.sandbox_kvm_unavailable': isolationUnavailable('sandbox_kvm'),
  'isolation.sandbox_kvm_available': isolationAvailable('sandbox_kvm'),
  'isolation.microvm_unavailable': isolationUnavailable('microvm'),
  'isolation.microvm_available': isolationAvailable('microvm'),
  'isolation.baseline_failed': { severity: 'danger', params: ISOLATION_PARAMS, audience: 'staff' },
  'agent.sandbox_creation_failed': {
    severity: 'danger',
    params: ['agentName', 'isolationLevel', 'runtime'],
    audience: 'workspace',
  },
  'agent.session_failed': {
    severity: 'danger',
    params: ['agentId', 'code'],
    audience: 'workspace',
    limit: {
      key: (clientId, data) => `agent.session_failed:${clientId ?? ''}:${text(data, 'agentId')}`,
      events: 3,
      windowMs: 10 * MINUTE,
    },
  },
  'agent_config.sync_failed': {
    severity: 'danger',
    params: ['clientId', 'agentId', 'target', 'code'],
    audience: 'workspace',
  },
  'client.deprovision_failed': {
    severity: 'danger',
    params: ['clientId', 'providerType', 'serverId', 'reason'],
    audience: 'staff',
  },
  'graph.build_failed': { severity: 'warning', params: ['clientId', 'scope'], audience: 'workspace' },
  'import_config.run_failed': {
    severity: 'danger',
    params: IMPORT_PARAMS,
    // Import configurations are administered by admins (the linked page is admin-only).
    audience: 'staff',
    // Scheduled imports retry every few minutes: report a lasting failure at most hourly.
    limit: {
      key: (_clientId, data) => `import_config.run_failed:${text(data, 'id')}`,
      events: 1,
      windowMs: 60 * MINUTE,
    },
    resolveKey: importKey,
  },
  'import_config.run_completed': {
    // Only the recovery of an open failure (successful scheduled runs are routine).
    severity: 'success',
    params: IMPORT_PARAMS,
    audience: 'staff',
    resolves: importKey,
    recoveryOnly: true,
  },
  'connection.test_failed': { severity: 'danger', params: ['id', 'kind', 'provider'], audience: 'staff' },
};

function pickParams(data: Data, keys: readonly string[]): Record<string, unknown> {
  const params: Record<string, unknown> = {};

  for (const key of keys) {
    const value = data[key];

    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
      params[key] = value;
    }
  }

  return params;
}

function audienceRooms(audience: AgenstraInAppAudienceRule, clientId: string | undefined, data: Data): string[] {
  if (typeof audience === 'object') {
    const userId = text(data, audience.initiator);

    if (userId) {
      return [inAppUserRoom(userId)];
    }
  }

  if (audience === 'staff' || !clientId) {
    return [AGENSTRA_STAFF_ROOM];
  }

  return [agenstraClientRoom(clientId), AGENSTRA_STAFF_ROOM];
}

/** Resolve key of a provider notice: `provider:<qualified code>:<clientId | 'instance'>` (origin apart from core keys). */
export function providerNoticeResolveKey(code: string, clientId: string | null | undefined): string {
  return `provider:${code}:${clientId || 'instance'}`;
}

/**
 * `provider.notice`: module notice with the provider as source, rate limited per provider and workspace. Warnings and
 * errors carry a resolve key (see {@link providerNoticeResolveKey}) so the provider can resolve them later.
 */
function resolveProviderNotice(clientId: string | undefined, data: Data): AgenstraInAppNotification | null {
  const providerKey = text(data, 'providerKey');
  const code = text(data, 'code');
  const rawSeverity = text(data, 'severity') as InAppNotificationSeverity;

  if (!providerKey || !code) {
    return null;
  }

  const severity = ['success', 'info', 'warning', 'danger'].includes(rawSeverity) ? rawSeverity : 'info';
  const rawParams = data['params'] && typeof data['params'] === 'object' ? (data['params'] as Data) : {};
  const message =
    data['defaultMessage'] && typeof data['defaultMessage'] === 'object' ? (data['defaultMessage'] as Data) : null;

  return {
    rooms: audienceRooms('workspace', clientId, data),
    draft: {
      type: 'provider.notice',
      severity,
      source: providerKey,
      params: { ...pickParams(rawParams, Object.keys(rawParams)), providerKey, code, clientId: clientId ?? null },
      ...(message
        ? { defaultMessage: { en: text(message, 'en') || undefined, de: text(message, 'de') || undefined } }
        : {}),
      ...(severity === 'warning' || severity === 'danger'
        ? { resolveKey: providerNoticeResolveKey(code, clientId) }
        : {}),
    },
    limit: { key: `${providerKey}:${clientId ?? ''}`, events: 20, windowMs: MINUTE },
  };
}

/**
 * Recovery of a resolved provider notice (`provider.notice`, severity `success`, param `resolved: true`): sent by
 * `relay.resolve` only when an open notice was resolved.
 */
export function providerNoticeRecovery(payload: {
  providerKey: string;
  code: string;
  clientId?: string | null;
  defaultMessage: { en?: string; de?: string };
}): AgenstraInAppNotification {
  const clientId = payload.clientId ?? undefined;

  return {
    rooms: audienceRooms('workspace', clientId, {}),
    draft: {
      type: 'provider.notice',
      severity: 'success',
      source: payload.providerKey,
      params: { providerKey: payload.providerKey, code: payload.code, clientId: clientId ?? null, resolved: true },
      defaultMessage: { ...payload.defaultMessage },
    },
    resolves: providerNoticeResolveKey(payload.code, clientId),
    recoveryOnly: true,
  };
}

/**
 * Maps a published Agenstra event to an in-app notification, `null` when the event is neither relayed nor clears a
 * condition. `resolves` names the condition the event clears; with `recoveryOnly` the draft is only sent (by
 * `relay.resolve`) when that condition was open. `extra` params (e.g. the workspace name resolved by the relay) are
 * added after the whitelist.
 */
export function resolveAgenstraInAppNotification(
  type: AgenstraNotificationEventType,
  clientId: string | undefined,
  data: Data,
  extra: Record<string, string | null> = {},
): AgenstraInAppNotification | null {
  if (type === 'provider.notice') {
    const notice = resolveProviderNotice(clientId, data ?? {});

    if (notice) {
      notice.draft.params = { ...notice.draft.params, ...extra };
    }

    return notice;
  }

  const rule = AGENSTRA_IN_APP_NOTIFICATION_RULES[type];

  if (!rule) {
    return null;
  }

  const payload = data ?? {};
  const workspaceId = clientId ?? (text(payload, 'clientId') || undefined);
  const resolves = rule.resolves?.(payload, workspaceId) ?? null;
  const ruleSeverity = typeof rule.severity === 'function' ? rule.severity(payload) : rule.severity;
  // Not relayed on its own: only as the recovery of an open condition.
  const recoveryOnly = Boolean(resolves) && (rule.recoveryOnly === true || (!ruleSeverity && Boolean(rule.recovery)));
  const severity = rule.recoveryOnly ? ruleSeverity : (ruleSeverity ?? (resolves ? rule.recovery : null));

  if (!severity || (rule.recoveryOnly && !resolves)) {
    return null;
  }

  const resolveKey = rule.resolveKey?.(payload, workspaceId) ?? null;

  return {
    rooms: audienceRooms(rule.audience, workspaceId, payload),
    draft: {
      type,
      severity,
      source: 'platform',
      params: { ...pickParams(payload, rule.params), ...(workspaceId ? { clientId: workspaceId } : {}), ...extra },
      ...(resolveKey ? { resolveKey } : {}),
    },
    ...(rule.limit && !recoveryOnly
      ? {
          limit: {
            key: rule.limit.key(workspaceId, payload),
            events: rule.limit.events,
            windowMs: rule.limit.windowMs,
          },
        }
      : {}),
    ...(resolves ? { resolves } : {}),
    ...(recoveryOnly ? { recoveryOnly: true } : {}),
  };
}

/** Event types the relay may publish (for the console presenters and docs). */
export const AGENSTRA_IN_APP_NOTIFICATION_TYPES: readonly string[] = [
  ...Object.keys(AGENSTRA_IN_APP_NOTIFICATION_RULES),
  'provider.notice',
];
