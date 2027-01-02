import { createProviderNotifySink, qualifyProviderNoticeCode } from '../providers/provider-notice';

import {
  AGENSTRA_IN_APP_NOTIFICATION_RULES,
  providerNoticeRecovery,
  resolveAgenstraInAppNotification,
} from './agenstra-in-app-notification.rules';
import { AGENSTRA_NOTIFICATION_EVENTS } from './agenstra-notification.events';
import { AgenstraNotificationPublisher } from './agenstra-notification.publisher';

const resolve = (type: string, clientId: string | undefined, data: Record<string, unknown>) =>
  resolveAgenstraInAppNotification(type as never, clientId, data);

describe('Agenstra in-app notification rules', () => {
  it('only covers catalog events and never relays chat messages', () => {
    for (const type of Object.keys(AGENSTRA_IN_APP_NOTIFICATION_RULES)) {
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

  it('relays provider notices with the provider as source, rate limited per provider and workspace', () => {
    const result = resolve('provider.notice', undefined, {
      providerKey: 'hetzner',
      code: 'hetzner.quota_low',
      severity: 'warning',
      clientId: null,
      params: { remaining: 2, nested: { no: true } },
      defaultMessage: { en: 'Quota low', de: 'Kontingent knapp' },
    });

    expect(result?.rooms).toEqual(['staff:admins']);
    expect(result?.limit).toEqual({ key: 'hetzner:', events: 20, windowMs: 60_000 });
    expect(result?.draft).toEqual({
      type: 'provider.notice',
      severity: 'warning',
      source: 'hetzner',
      params: { remaining: 2, providerKey: 'hetzner', code: 'hetzner.quota_low', clientId: null },
      defaultMessage: { en: 'Quota low', de: 'Kontingent knapp' },
      resolveKey: 'provider:hetzner.quota_low:instance',
    });
    expect(
      resolve('provider.notice', 'c-1', { providerKey: 'x', code: 'x.y', severity: 'danger' })?.draft.resolveKey,
    ).toBe('provider:x.y:c-1');
    expect(
      resolve('provider.notice', 'c-1', { providerKey: 'x', code: 'x.y', severity: 'info' })?.draft,
    ).not.toHaveProperty('resolveKey');
    expect(resolve('provider.notice', 'c-1', { providerKey: 'x', code: 'x.y', severity: 'info' })?.rooms).toEqual([
      'client:c-1',
      'staff:admins',
    ]);
  });
});

describe('provider notify sink', () => {
  it('qualifies codes with the provider key', () => {
    expect(qualifyProviderNoticeCode('hetzner', 'quota_low')).toBe('hetzner.quota_low');
    expect(qualifyProviderNoticeCode('hetzner', 'hetzner.quota_low')).toBe('hetzner.quota_low');
    expect(qualifyProviderNoticeCode('digital-ocean', 'quota_low')).toBe('digital_ocean.quota_low');
    expect(qualifyProviderNoticeCode('hetzner', 'Bad Code!')).toBeNull();
  });

  it('publishes sanitized notices and never throws', () => {
    const publisher = { publishProviderNotice: jest.fn() };
    const notify = createProviderNotifySink(publisher, 'atlassian', { clientId: 'c-1' });

    notify({
      code: 'rate_limited',
      severity: 'bogus' as never,
      params: { issues: 4, nested: {} as never },
      defaultMessage: { en: '  Slow down  ' },
    });
    notify({ code: 'INVALID CODE', severity: 'info' });

    expect(publisher.publishProviderNotice).toHaveBeenCalledTimes(1);
    expect(publisher.publishProviderNotice).toHaveBeenCalledWith({
      providerKey: 'atlassian',
      code: 'atlassian.rate_limited',
      severity: 'info',
      clientId: 'c-1',
      params: { issues: 4 },
      defaultMessage: { en: 'Slow down' },
    });

    publisher.publishProviderNotice.mockImplementation(() => {
      throw new Error('boom');
    });
    expect(() => notify({ code: 'x', severity: 'info' })).not.toThrow();
    expect(() => createProviderNotifySink(undefined, 'atlassian')({ code: 'x', severity: 'info' })).not.toThrow();
  });

  it('resolves notices with the qualified code and the bound workspace', () => {
    const publisher = { publishProviderNotice: jest.fn(), resolveProviderNotice: jest.fn() };
    const bound = createProviderNotifySink(publisher, 'atlassian', { clientId: 'c-1' });

    bound.resolve?.({
      code: 'rate_limited',
      clientId: 'c-9',
      recovery: { defaultMessage: { en: '  Back to normal ', de: '' } },
    });
    createProviderNotifySink(publisher, 'hetzner').resolve?.({ code: 'hetzner.quota_low' });
    bound.resolve?.({ code: 'BAD CODE' });

    expect(publisher.resolveProviderNotice).toHaveBeenCalledTimes(2);
    expect(publisher.resolveProviderNotice).toHaveBeenNthCalledWith(1, {
      providerKey: 'atlassian',
      code: 'atlassian.rate_limited',
      clientId: 'c-1',
      resolveKey: 'provider:atlassian.rate_limited:c-1',
      recovery: { defaultMessage: { en: 'Back to normal' } },
    });
    expect(publisher.resolveProviderNotice).toHaveBeenNthCalledWith(2, {
      providerKey: 'hetzner',
      code: 'hetzner.quota_low',
      clientId: null,
      resolveKey: 'provider:hetzner.quota_low:instance',
    });

    publisher.resolveProviderNotice.mockImplementation(() => {
      throw new Error('boom');
    });
    expect(() => bound.resolve?.({ code: 'x' })).not.toThrow();
    expect(() => createProviderNotifySink(undefined, 'atlassian').resolve?.({ code: 'x' })).not.toThrow();
  });

  it('publishes provider.notice_resolved only when a stored notice was open', async () => {
    const events = { publish: jest.fn() };
    const notices = { resolve: jest.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(2) };
    const publisher = new AgenstraNotificationPublisher(events as never, notices as never);
    const flush = () => new Promise((resolve) => setImmediate(resolve));
    const sink = createProviderNotifySink(publisher, 'hetzner', { clientId: 'c-1' });

    sink.resolve?.({ code: 'quota_low' });
    await flush();
    expect(notices.resolve).toHaveBeenCalledWith('instance', 'provider:hetzner.quota_low:c-1', undefined);
    expect(events.publish).not.toHaveBeenCalled();

    sink.resolve?.({ code: 'quota_low' });
    await flush();
    expect(events.publish).toHaveBeenCalledTimes(1);
    expect(events.publish).toHaveBeenCalledWith({
      type: 'provider.notice_resolved',
      scopeKey: 'instance',
      clientId: 'c-1',
      data: {
        providerKey: 'hetzner',
        code: 'hetzner.quota_low',
        clientId: 'c-1',
        resolveKey: 'provider:hetzner.quota_low:c-1',
        resolvedCount: 2,
      },
    });
  });

  it('reports the recovery of a provider to the people who got the notice', async () => {
    const notices = { resolve: jest.fn().mockResolvedValue(0) };

    new AgenstraNotificationPublisher({ publish: jest.fn() } as never, notices as never).resolveProviderNotice({
      providerKey: 'hetzner',
      code: 'hetzner.quota_low',
      clientId: 'c-1',
      resolveKey: 'k',
      recovery: { defaultMessage: { en: 'Fine again' } },
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(notices.resolve).toHaveBeenCalledWith('instance', 'k', {
      audience: { scopeKey: 'instance', rooms: ['client:c-1', 'staff:admins'] },
      draft: expect.objectContaining({
        type: 'provider.notice',
        severity: 'success',
        defaultMessage: { en: 'Fine again' },
        params: expect.objectContaining({ resolved: true }),
      }),
    });
  });

  it('builds the recovery notice of a resolution', () => {
    expect(
      providerNoticeRecovery({
        providerKey: 'hetzner',
        code: 'hetzner.quota_low',
        clientId: null,
        defaultMessage: { en: 'Quota fine' },
      }),
    ).toEqual({
      rooms: ['staff:admins'],
      draft: {
        type: 'provider.notice',
        severity: 'success',
        source: 'hetzner',
        params: { providerKey: 'hetzner', code: 'hetzner.quota_low', clientId: null, resolved: true },
        defaultMessage: { en: 'Quota fine' },
      },
      resolves: 'provider:hetzner.quota_low:instance',
      recoveryOnly: true,
    });
  });

  it('becomes a provider.notice webhook event', () => {
    const events = { publish: jest.fn() };
    const publisher = new AgenstraNotificationPublisher(events as never, {} as never);

    createProviderNotifySink(
      publisher,
      'hetzner',
    )({
      code: 'quota_low',
      severity: 'warning',
      params: { remaining: 1 },
    });
    expect(events.publish).toHaveBeenCalledWith({
      type: 'provider.notice',
      scopeKey: 'instance',
      clientId: undefined,
      data: {
        providerKey: 'hetzner',
        code: 'hetzner.quota_low',
        severity: 'warning',
        clientId: null,
        params: { remaining: 1 },
      },
    });
  });
});
