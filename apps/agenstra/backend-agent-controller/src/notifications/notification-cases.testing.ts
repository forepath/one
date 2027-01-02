import type { AgenstraEventsApi } from '@agenstra/notifications-api';
import { IdentityEventsService, type ProviderNoticesService } from '@agenstra/notifications-controller';
import { toDeprovisionFailedEvent } from '@agenstra/provisioning-controller';
import {
  toClientEvent,
  toIsolationEvent,
  toIsolationOverrideEvent,
  toSandboxCreationFailedEvent,
} from '@agenstra/workspaces-controller';
import {
  ConfigurationNoticesService,
  toAgentChatProblemEvent,
  toAgentEvent,
  toAgentHandoffEvent,
  toAgentTaskEvent,
  toAgentTaskRunEvent,
  toAttachmentEvent,
  toAutonomyUpdatedEvent,
  toChatMessageEvent,
  toChatPlanEvent,
  toChatSessionEvent,
  toConnectionEvent,
  toDeploymentRunEvent,
  toDeploymentWorkflowEvent,
  toEgressDecisionEvent,
  toEgressGuardFailedEvent,
  toEnvironmentVariableEvent,
  toGraphBuildFailedEvent,
  toImportConfigEvent,
  toKnowledgeNodeEvent,
  toKnowledgeRelationEvent,
  toMessageFilterEvent,
  toSettingEvent,
  toTicketAutomationRunEvent,
  toTicketCommentEvent,
  toTicketEvent,
} from '@forepath/agenstra/backend/feature-agent-controller';

import { ControllerSettingsNotices } from '../settings/controller-settings.notices';

import { FULL, WORKSPACE_ID } from './notification-inputs.testing';

type Inputs = { [Key in keyof typeof FULL]: never };
type Send = (events: AgenstraEventsApi, inputs: Inputs) => void;

/** Sends each of the events in the way the services do. */
const each = <Type extends string>(
  types: readonly Type[],
  send: (events: AgenstraEventsApi, type: Type, inputs: Inputs) => void,
): [string, Send][] => types.map((type) => [type, (events, inputs) => send(events, type, inputs)]);

/** Every event that the application sends, by its name. */
export const EVENT_CASES: readonly [type: string, send: Send][] = [
  ...each(['client.created', 'client.updated', 'client.deleted'], (events, type, { client }) =>
    events.publish(type, toClientEvent(client)),
  ),
  [
    'client.deprovision_failed',
    (events, { deprovision }) => events.publish('client.deprovision_failed', toDeprovisionFailedEvent(deprovision)),
  ],
  ...each(['ticket.created', 'ticket.updated', 'ticket.deleted'], (events, type, { ticket }) =>
    events.publish(type, toTicketEvent(ticket)),
  ),
  [
    'ticket.updated (from another workspace)',
    (events, { ticket }) =>
      events.publish('ticket.updated', toTicketEvent(ticket, { previousClientId: 'workspace-0' })),
  ],
  [
    'ticket.comment.created',
    (events, { comment }) => events.publish('ticket.comment.created', toTicketCommentEvent(WORKSPACE_ID, comment)),
  ],
  ...each(
    ['deployment_workflow.created', 'deployment_workflow.updated', 'deployment_workflow.deleted'],
    (events, type, { workflow }) => events.publish(type, toDeploymentWorkflowEvent(workflow)),
  ),
  ...each(['deployment_run.created', 'deployment_run.completed'], (events, type, { run }) =>
    events.publish(type, toDeploymentRunEvent(run)),
  ),
  ...each(['agent_task.created', 'agent_task.updated', 'agent_task.deleted'], (events, type, { task }) =>
    events.publish(type, toAgentTaskEvent(task)),
  ),
  ...each(['agent_task_run.created', 'agent_task_run.completed'], (events, type, { taskRun }) =>
    events.publish(type, toAgentTaskRunEvent(taskRun)),
  ),
  ...each(
    ['agent_handoff.created', 'agent_handoff.completed', 'agent_handoff.delivery_failed'],
    (events, type, { handoff }) => events.publish(type, toAgentHandoffEvent(handoff)),
  ),
  ...each(['ticket_automation_run.created', 'ticket_automation_run.completed'], (events, type, { automationRun }) =>
    events.publish(type, toTicketAutomationRunEvent(automationRun)),
  ),
  ...each(['attachment.created', 'attachment.deleted'], (events, type, { attachment }) =>
    events.publish(type, toAttachmentEvent(attachment)),
  ),
  ...each(['knowledge_node.created', 'knowledge_node.updated', 'knowledge_node.deleted'], (events, type, { node }) =>
    events.publish(type, toKnowledgeNodeEvent(node)),
  ),
  ...each(['knowledge_relation.created', 'knowledge_relation.deleted'], (events, type, { relation }) =>
    events.publish(type, toKnowledgeRelationEvent(relation)),
  ),
  [
    'chat_message.created',
    (events, { message }) => events.publish('chat_message.created', toChatMessageEvent(WORKSPACE_ID, message)),
  ],
  ...each(
    ['agent.created', 'agent.updated', 'agent.deleted', 'agent.started', 'agent.stopped', 'agent.restarted'],
    (events, type, { agent }) => events.publish(type, toAgentEvent(WORKSPACE_ID, agent)),
  ),
  [
    'agent.autonomy_updated',
    (events, { autonomy }) => events.publish('agent.autonomy_updated', toAutonomyUpdatedEvent(autonomy)),
  ],
  [
    'agent.session_failed',
    (events, { agentFailure }) =>
      events.publish('agent.session_failed', toAgentChatProblemEvent(WORKSPACE_ID, agentFailure)),
  ],
  [
    'agent.permission_denied',
    (events, { agentFailure }) =>
      events.publish('agent.permission_denied', toAgentChatProblemEvent(WORKSPACE_ID, agentFailure)),
  ],
  [
    'agent.chat_failed',
    (events, { agentFailure }) =>
      events.publish('agent.chat_failed', toAgentChatProblemEvent(WORKSPACE_ID, agentFailure)),
  ],
  [
    'message_filter.triggered',
    (events, { filter }) => events.publish('message_filter.triggered', toMessageFilterEvent(WORKSPACE_ID, filter)),
  ],
  [
    'agent_config.updated',
    (events, { configUpdate }) => new ConfigurationNoticesService(events).publishAgentConfigUpdated(configUpdate),
  ],
  [
    'agent_config.sync_failed',
    (events, { configFailure }) => new ConfigurationNoticesService(events).publishAgentConfigSyncFailed(configFailure),
  ],
  ...each(['egress.blocked', 'egress.observed'], (events, type, { egress }) =>
    events.publish(type, toEgressDecisionEvent(WORKSPACE_ID, egress)),
  ),
  [
    'egress.guard_failed',
    (events, { egressGuard }) =>
      events.publish('egress.guard_failed', toEgressGuardFailedEvent(WORKSPACE_ID, egressGuard)),
  ],
  ...each(['egress.policy_applied', 'egress.policy_failed'], (events, type, { egressPolicy }) =>
    new ConfigurationNoticesService(events).publishEgressPolicy(type, WORKSPACE_ID, egressPolicy),
  ),
  ...each(
    [
      'isolation.sandbox_available',
      'isolation.sandbox_unavailable',
      'isolation.sandbox_kvm_available',
      'isolation.sandbox_kvm_unavailable',
      'isolation.microvm_available',
      'isolation.microvm_unavailable',
      'isolation.baseline_failed',
    ],
    (events, type, { isolation }) => events.publish(type, toIsolationEvent(WORKSPACE_ID, isolation)),
  ),
  [
    'agent.isolation_overridden',
    (events, { isolationOverride }) =>
      events.publish('agent.isolation_overridden', toIsolationOverrideEvent(WORKSPACE_ID, isolationOverride)),
  ],
  [
    'agent.sandbox_creation_failed',
    (events, { sandboxFailure }) =>
      events.publish('agent.sandbox_creation_failed', toSandboxCreationFailedEvent(WORKSPACE_ID, sandboxFailure)),
  ],
  ...each(
    ['environment_variable.created', 'environment_variable.updated', 'environment_variable.deleted'],
    (events, type, { variable }) => events.publish(type, toEnvironmentVariableEvent(WORKSPACE_ID, variable)),
  ),
  ...each(['chat_session.created', 'chat_session.updated', 'chat_session.deleted'], (events, type, { session }) =>
    events.publish(type, toChatSessionEvent(WORKSPACE_ID, session)),
  ),
  [
    'client_user.created',
    (events, { member }) => new IdentityEventsService(events).publishClientUserCreated(member, WORKSPACE_ID),
  ],
  [
    'client_user.deleted',
    (events, { member }) => new IdentityEventsService(events).publishClientUserDeleted(member, WORKSPACE_ID),
  ],
  ...each(
    ['connection.created', 'connection.updated', 'connection.deleted', 'connection.test_failed'],
    (events, type, { connection }) => events.publish(type, toConnectionEvent(connection)),
  ),
  ...each(
    [
      'import_config.created',
      'import_config.updated',
      'import_config.deleted',
      'import_config.run_completed',
      'import_config.run_failed',
    ],
    (events, type, { importConfig }) => events.publish(type, toImportConfigEvent(importConfig)),
  ),
  ...each(
    ['chat_plan.created', 'chat_plan.updated', 'chat_plan.executed', 'chat_plan.failed', 'chat_plan.canceled'],
    (events, type, { chatPlan }) => events.publish(type, toChatPlanEvent(chatPlan)),
  ),
  ['graph.build_failed', (events, { graph }) => events.publish('graph.build_failed', toGraphBuildFailedEvent(graph))],
  ...each(['setting.updated', 'setting.deleted'], (events, type, { setting }) =>
    events.publish(type, toSettingEvent(setting)),
  ),
  ['user.created', (events, { account }) => new IdentityEventsService(events).publishUserCreated(account)],
  ['user.updated', (events, { account }) => new IdentityEventsService(events).publishUserUpdated(account)],
  ['user.deleted', (events, { account }) => new IdentityEventsService(events).publishUserDeleted(account)],
  [
    'mcp.settings_updated',
    (events, { account }) => new IdentityEventsService(events).publishMcpSettingsUpdated(account),
  ],
];

const SETTING = { key: 'EXAMPLE', category: 'general', sensitive: true } as never;
const MESSAGE = { en: ' Quota is low ', de: 'Kontingent ist knapp' };
const SCOPED = { clientId: WORKSPACE_ID };

/** Events that come from the system settings and from providers. Some of them send nothing. */
export const OTHER_CASES: readonly [
  name: string,
  send: (events: AgenstraEventsApi, providers: ProviderNoticesService) => void,
][] = [
  [
    'system setting changed',
    (events) => new ControllerSettingsNotices(events).settingUpdated(SETTING, {} as never, 'user-1'),
  ],
  ['system setting reset', (events) => new ControllerSettingsNotices(events).settingReset(SETTING, {} as never, null)],
  [
    'provider notice of the installation',
    (_events, providers) => providers.createSink('Example-Cloud')({ code: 'quota_low', severity: 'warning' }),
  ],
  [
    'provider notice of a workspace',
    (_events, providers) =>
      providers.createSink(
        'example',
        SCOPED,
      )({
        code: 'example.quota_low',
        severity: 'danger',
        clientId: 'workspace-9',
        params: { used: 9, full: true, name: 'zone', nothing: null, nested: {} as never },
        defaultMessage: MESSAGE,
      }),
  ],
  [
    'provider notice with a wrong severity and an empty message',
    (_events, providers) =>
      providers.createSink('example')({
        code: 'quota_ok',
        severity: 'other' as never,
        clientId: WORKSPACE_ID,
        defaultMessage: { en: ' ' },
      }),
  ],
  [
    'provider notice with a wrong code',
    (_events, providers) => providers.createSink('example')({ code: 'Not a code', severity: 'info' }),
  ],
  [
    'provider notice of a wrong provider',
    (_events, providers) => providers.createSink('---')({ code: 'quota_low', severity: 'info' }),
  ],
  ['provider notice that is missing', (_events, providers) => providers.createSink('example')(null as never)],
  [
    'provider notice resolved',
    (_events, providers) =>
      providers.createSink('example', SCOPED).resolve?.({
        code: 'quota_low',
        recovery: { defaultMessage: MESSAGE },
      }),
  ],
  [
    'provider notice of the installation resolved without a message',
    (_events, providers) => providers.createSink('example').resolve?.({ code: 'quota_low' }),
  ],
  [
    'provider notice resolved with a wrong code',
    (_events, providers) => providers.createSink('example').resolve?.({ code: '' }),
  ],
];
