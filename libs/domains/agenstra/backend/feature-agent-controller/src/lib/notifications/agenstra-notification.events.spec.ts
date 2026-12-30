import { readFileSync } from 'fs';
import { join } from 'path';

import { findWebhookEventCatalogViolations } from '@forepath/shared/backend';

import { AGENSTRA_NOTIFICATION_EVENTS } from './agenstra-notification.events';

describe('AGENSTRA_NOTIFICATION_EVENTS', () => {
  it('no longer exposes the removed filter rule CRUD events', () => {
    expect(AGENSTRA_NOTIFICATION_EVENTS).not.toEqual(
      expect.arrayContaining([
        'filter_rule.created',
        'filter_rule.updated',
        'filter_rule.deleted',
        'filter_rule.triggered',
      ]),
    );
  });

  it('follows the shared webhook event naming convention', () => {
    expect(findWebhookEventCatalogViolations(AGENSTRA_NOTIFICATION_EVENTS)).toEqual({ invalid: [], duplicates: [] });
  });

  it('no longer exposes legacy names (renamed by UnifyAgenstraWebhookEventNames1793800000000)', () => {
    for (const legacy of [
      'agent.chat.failed',
      'agent.isolation_override',
      'environment.created',
      'environment.updated',
      'environment.deleted',
    ]) {
      expect(AGENSTRA_NOTIFICATION_EVENTS).not.toContain(legacy);
    }
  });

  it('includes agent and knowledge node lifecycle events', () => {
    expect(AGENSTRA_NOTIFICATION_EVENTS).toEqual(
      expect.arrayContaining([
        'agent.created',
        'agent.updated',
        'agent.deleted',
        'knowledge_node.created',
        'knowledge_node.updated',
        'knowledge_node.deleted',
        'search.document.sync_failed',
      ]),
    );
  });

  it('includes scheduled task, handoff and ticket automation run events', () => {
    expect(AGENSTRA_NOTIFICATION_EVENTS).toEqual(
      expect.arrayContaining([
        'agent_task.created',
        'agent_task.updated',
        'agent_task.deleted',
        'agent_task_run.created',
        'agent_task_run.completed',
        'agent_handoff.created',
        'agent_handoff.completed',
        'agent_handoff.delivery_failed',
        'ticket_automation_run.created',
        'ticket_automation_run.completed',
      ]),
    );
  });

  it('includes agent state, connection, import, plan, graph, relation, setting and deprovision events', () => {
    expect(AGENSTRA_NOTIFICATION_EVENTS).toEqual(
      expect.arrayContaining([
        'agent.started',
        'agent.stopped',
        'agent.restarted',
        'agent.autonomy_updated',
        'agent_config.sync_failed',
        'client.deprovision_failed',
        'connection.created',
        'connection.updated',
        'connection.deleted',
        'connection.test_failed',
        'import_config.created',
        'import_config.updated',
        'import_config.deleted',
        'import_config.run_completed',
        'import_config.run_failed',
        'chat_plan.created',
        'chat_plan.updated',
        'chat_plan.executed',
        'chat_plan.failed',
        'chat_plan.canceled',
        'graph.build_failed',
        'knowledge_relation.created',
        'knowledge_relation.deleted',
        'setting.updated',
        'setting.deleted',
      ]),
    );
  });

  it.each(['en', 'de'])('documents every catalog event in docs/agenstra/%s/features/webhooks.md', (locale) => {
    const doc = readFileSync(
      join(__dirname, `../../../../../../../../docs/agenstra/${locale}/features/webhooks.md`),
      'utf8',
    );
    const undocumented = AGENSTRA_NOTIFICATION_EVENTS.filter((type) => !doc.includes(`\`${type}\``));

    expect(undocumented).toEqual([]);
  });

  it('lists every catalog event in the OpenAPI AgenstraWebhookEventType enum', () => {
    const spec = readFileSync(join(__dirname, '../../../spec/openapi.yaml'), 'utf8');
    const block =
      spec.split('    AgenstraWebhookEventType:\n')[1]?.split('\n    WebhookEventTypeResponseDto:')[0] ?? '';
    const documented = [...block.matchAll(/^ {8}- ([a-z_.]+)$/gm)].map((match) => match[1]);

    expect([...documented].sort()).toEqual([...AGENSTRA_NOTIFICATION_EVENTS].sort());
  });

  it('contains unique event type strings', () => {
    expect(new Set(AGENSTRA_NOTIFICATION_EVENTS).size).toBe(AGENSTRA_NOTIFICATION_EVENTS.length);
  });

  it('includes identity, chat, filter trigger, and environment lifecycle events', () => {
    expect(AGENSTRA_NOTIFICATION_EVENTS).toEqual(
      expect.arrayContaining([
        'user.created',
        'user.updated',
        'user.deleted',
        'mcp.settings_updated',
        'client_user.created',
        'client_user.deleted',
        'chat_message.created',
        'agent.session_failed',
        'agent.permission_denied',
        'agent.chat_failed',
        'message_filter.triggered',
        'agent_config.updated',
        'egress.blocked',
        'egress.observed',
        'egress.guard_failed',
        'egress.policy_applied',
        'egress.policy_failed',
        'isolation.sandbox_available',
        'isolation.sandbox_unavailable',
        'isolation.baseline_failed',
        'agent.isolation_overridden',
        'agent.sandbox_creation_failed',
        'environment_variable.created',
        'environment_variable.updated',
        'environment_variable.deleted',
        'chat_session.created',
        'chat_session.updated',
        'chat_session.deleted',
        'ticket.comment.created',
        'attachment.created',
        'attachment.deleted',
        'application.update_available',
        'application.update_check_failed',
        'application.instance_outdated',
        'application.dependency_health_changed',
      ]),
    );
  });
});
