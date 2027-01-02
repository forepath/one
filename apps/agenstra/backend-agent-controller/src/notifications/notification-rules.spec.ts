import { toInAppNotice } from '@agenstra/notifications-controller';
import {
  AGENSTRA_NOTICE_RULES,
  AGENSTRA_NOTIFICATION_EVENTS,
} from '@forepath/agenstra/backend/feature-agent-controller';

/** Events that only go to webhooks. A new event needs a rule or a line here. */
const WITHOUT_NOTICE = [
  'user.created',
  'user.updated',
  'user.deleted',
  'mcp.settings_updated',
  'client.created',
  'client.updated',
  'client.deleted',
  'ticket.created',
  'ticket.updated',
  'ticket.deleted',
  'ticket.comment.created',
  'deployment_workflow.created',
  'deployment_workflow.updated',
  'deployment_workflow.deleted',
  'deployment_run.created',
  'agent_task.created',
  'agent_task.updated',
  'agent_task.deleted',
  'agent_task_run.created',
  'agent_handoff.created',
  'agent_handoff.completed',
  'ticket_automation_run.created',
  'attachment.created',
  'attachment.deleted',
  'knowledge_node.created',
  'knowledge_node.updated',
  'knowledge_node.deleted',
  'knowledge_relation.created',
  'knowledge_relation.deleted',
  'chat_message.created',
  'agent.created',
  'agent.updated',
  'agent.deleted',
  'agent.started',
  'agent.stopped',
  'agent.restarted',
  'agent.autonomy_updated',
  'agent.permission_denied',
  'agent.chat_failed',
  'message_filter.triggered',
  'agent_config.updated',
  'egress.observed',
  'agent.isolation_overridden',
  'environment_variable.created',
  'environment_variable.updated',
  'environment_variable.deleted',
  'chat_session.created',
  'chat_session.updated',
  'chat_session.deleted',
  'client_user.created',
  'client_user.deleted',
  'connection.created',
  'connection.updated',
  'connection.deleted',
  'import_config.created',
  'import_config.updated',
  'import_config.deleted',
  'chat_plan.created',
  'chat_plan.updated',
  'chat_plan.canceled',
  'setting.updated',
  'setting.deleted',
  'provider.notice_resolved',
  'application.update_available',
  'application.update_check_failed',
  'application.instance_outdated',
  'application.dependency_health_changed',
  'action_center.silence.created',
  'action_center.silence.removed',
  'search.reindex.started',
  'search.reindex.completed',
  'search.reindex.failed',
  'search.document.sync_failed',
];
/** The notice in one level, without the fields that have no value. */
const resolve = (type: string, clientId: string | undefined, data: Record<string, unknown>) => {
  const rule = AGENSTRA_NOTICE_RULES[type];
  const notice = rule && toInAppNotice(rule, { type, scopeKey: 'instance', clientId, data });

  return notice?.message
    ? (JSON.parse(JSON.stringify({ ...notice.message, resolves: notice.resolves })) as typeof notice.message & {
        resolves?: string;
      })
    : null;
};

describe('notices for the events of Agenstra', () => {
  it('only have rules for events that exist, and never for chat messages', () => {
    for (const type of Object.keys(AGENSTRA_NOTICE_RULES)) {
      expect(AGENSTRA_NOTIFICATION_EVENTS).toContain(type);
    }

    expect(resolve('chat_message.created', 'c-1', { agentId: 'a-1', message: 'hello' })).toBeNull();
    expect(resolve('ticket.created', 'c-1', { id: 't-1' })).toBeNull();
  });

  it('sends personal outcomes to the initiator and whitelists params', () => {
    const result = resolve('chat_plan.failed', 'c-1', {
      id: 'p-1',
      clientId: 'c-1',
      agentId: 'a-1',
      status: 'failed',
      failureCode: 'agent_provider_error',
      createdByUserId: 'u-1',
      prompt: 'secret prompt',
    });

    expect(result?.rooms).toEqual(['user:u-1']);
    expect(result?.draft).toEqual(
      expect.objectContaining({ type: 'chat_plan.failed', severity: 'danger', source: 'platform' }),
    );
    expect(result?.draft.params).toEqual({
      id: 'p-1',
      clientId: 'c-1',
      agentId: 'a-1',
      status: 'failed',
      failureCode: 'agent_provider_error',
    });
  });

  it('falls back to the workspace and the staff without an initiator', () => {
    expect(resolve('chat_plan.executed', 'c-1', { id: 'p-1', createdByUserId: null })?.rooms).toEqual([
      'client:c-1',
      'staff:admins',
    ]);
  });

  it.each([
    ['success', 'success'],
    ['failure', 'danger'],
    ['timed_out', 'danger'],
    ['cancelled', 'warning'],
    ['skipped', 'info'],
  ])('maps deployment conclusion %s to %s and drops the run URL', (conclusion, severity) => {
    const result = resolve('deployment_run.completed', 'c-1', {
      id: 'r-1',
      workflowName: 'Deploy',
      conclusion,
      url: 'https://token@ci.example/run/1',
      triggeredByUserId: null,
    });

    expect(result?.draft.severity).toBe(severity);
    expect(result?.draft.params).not.toHaveProperty('url');
    expect(result?.rooms).toEqual(['client:c-1', 'staff:admins']);
  });

  it('reports failed and manual task runs, skips scheduled successes', () => {
    expect(resolve('agent_task_run.completed', 'c-1', { status: 'failed', trigger: 'schedule' })?.draft.severity).toBe(
      'danger',
    );
    expect(resolve('agent_task_run.completed', 'c-1', { status: 'succeeded', trigger: 'manual' })?.draft.severity).toBe(
      'success',
    );
    expect(resolve('agent_task_run.completed', 'c-1', { status: 'succeeded', trigger: 'schedule' })).toBeNull();
  });

  it('keys failed task runs and resolves them with a later success of the same task', () => {
    const failed = resolve('agent_task_run.completed', 'c-1', { taskId: 't-1', status: 'failed', trigger: 'schedule' });

    expect(failed?.draft.resolveKey).toBe('agent_task_run.failed:t-1');
    expect(failed?.resolves).toBeUndefined();

    const manual = resolve('agent_task_run.completed', 'c-1', {
      taskId: 't-1',
      status: 'succeeded',
      trigger: 'manual',
    });

    expect(manual).toEqual(expect.objectContaining({ resolves: 'agent_task_run.failed:t-1' }));
    expect(manual?.recoveryOnly).toBeUndefined();
    expect(manual?.draft.resolveKey).toBeUndefined();

    // A scheduled success is routine: it only resolves (with a recovery when a failure was open).
    expect(
      resolve('agent_task_run.completed', 'c-1', { taskId: 't-1', status: 'succeeded', trigger: 'schedule' }),
    ).toEqual(
      expect.objectContaining({
        resolves: 'agent_task_run.failed:t-1',
        recoveryOnly: true,
        draft: expect.objectContaining({ severity: 'success' }),
      }),
    );
  });

  it('resolves failed deployments per workflow and failed automations per ticket', () => {
    expect(
      resolve('deployment_run.completed', 'c-1', { workflowId: 'w-1', conclusion: 'timed_out' })?.draft.resolveKey,
    ).toBe('deployment_run.failed:w-1');
    expect(
      resolve('deployment_run.completed', 'c-1', { workflowId: 'w-1', conclusion: 'cancelled' })?.draft,
    ).not.toHaveProperty('resolveKey');

    const success = resolve('deployment_run.completed', 'c-1', { workflowId: 'w-1', conclusion: 'success' });

    expect(success?.resolves).toBe('deployment_run.failed:w-1');
    expect(success?.recoveryOnly).toBeUndefined();
    expect(
      resolve('ticket_automation_run.completed', 'c-1', { ticketId: 'k-1', status: 'failed' })?.draft.resolveKey,
    ).toBe('ticket_automation_run.failed:k-1');
    expect(resolve('ticket_automation_run.completed', 'c-1', { ticketId: 'k-1', status: 'succeeded' })?.resolves).toBe(
      'ticket_automation_run.failed:k-1',
    );
    expect(
      resolve('ticket_automation_run.completed', 'c-1', { ticketId: 'k-1', status: 'escalated' }),
    ).not.toHaveProperty('resolves');
  });

  it('resolves isolation and egress policy problems only through recoveries', () => {
    expect(resolve('isolation.sandbox_kvm_unavailable', 'c-1', { state: 'failed' })?.draft.resolveKey).toBe(
      'isolation.sandbox_kvm:c-1',
    );

    const available = resolve('isolation.sandbox_kvm_available', 'c-1', { level: 'sandboxed-kvm', state: 'ready' });

    expect(available).toEqual(
      expect.objectContaining({
        rooms: ['staff:admins'],
        resolves: 'isolation.sandbox_kvm:c-1',
        recoveryOnly: true,
        draft: expect.objectContaining({ type: 'isolation.sandbox_kvm_available', severity: 'success' }),
      }),
    );
    expect(resolve('egress.policy_failed', 'c-1', { agentId: 'a-1' })?.draft.resolveKey).toBe(
      'egress.policy_failed:a-1',
    );
    expect(resolve('egress.policy_applied', 'c-1', { agentId: 'a-1', mode: 'enforce' })).toEqual(
      expect.objectContaining({ resolves: 'egress.policy_failed:a-1', recoveryOnly: true }),
    );
    expect(resolve('egress.policy_applied', 'c-1', {})).toBeNull();
  });

  it('rate limits blocked egress per environment and keeps raw guard errors out', () => {
    const blocked = resolve('egress.blocked', 'c-1', { agentId: 'a-1', host: 'example.com', count: 3 });

    expect(blocked?.draft.severity).toBe('warning');
    expect(blocked?.limit).toEqual({ key: 'egress.blocked:c-1:a-1', events: 3, windowMs: 600_000 });
    expect(resolve('egress.guard_failed', 'c-1', { agentId: 'a-1', message: 'raw error' })?.draft.params).toEqual({
      agentId: 'a-1',
      clientId: 'c-1',
    });
  });

  it('sends isolation and deprovisioning problems to the staff only', () => {
    expect(resolve('isolation.sandbox_unavailable', 'c-1', { clientName: 'Prod', state: 'failed' })?.rooms).toEqual([
      'staff:admins',
    ]);
    expect(resolve('isolation.baseline_failed', 'c-1', {})?.draft.severity).toBe('danger');
    expect(resolve('client.deprovision_failed', 'c-1', { serverId: 's-1', reason: 'delete_failed' })?.rooms).toEqual([
      'staff:admins',
    ]);
    expect(resolve('connection.test_failed', undefined, { id: 'x', provider: 'github' })?.rooms).toEqual([
      'staff:admins',
    ]);
  });

  it('reports an import recovery only as the resolution of an open failure', () => {
    const failed = resolve('import_config.run_failed', 'c-1', { id: 'i-1' });

    expect(failed?.limit?.key).toBe('import_config.run_failed:i-1');
    expect(failed?.draft.resolveKey).toBe('import_config.run_failed:i-1');
    expect(resolve('import_config.run_completed', 'c-1', { id: 'i-1' })).toEqual(
      expect.objectContaining({
        resolves: 'import_config.run_failed:i-1',
        recoveryOnly: true,
        draft: expect.objectContaining({ severity: 'success' }),
      }),
    );
  });
});

describe('every event', () => {
  it('has a rule or is listed as one without a notice', () => {
    // The area for notifications builds the notices of providers itself
    const known = [...Object.keys(AGENSTRA_NOTICE_RULES), 'provider.notice', ...WITHOUT_NOTICE];

    expect([...AGENSTRA_NOTIFICATION_EVENTS].sort()).toEqual(known.sort());
  });
});
