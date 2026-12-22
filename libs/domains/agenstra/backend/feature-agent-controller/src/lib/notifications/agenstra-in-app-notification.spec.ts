import { AgenstraNotificationsGateway } from '../gateways/agenstra-notifications.gateway';
import { createProviderNotifySink, qualifyProviderNoticeCode } from '../providers/provider-notice';

import { AgenstraInAppNotificationRegistrar } from './agenstra-in-app-notification.registrar';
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

  it('publishes provider.notice_resolved only when the resolver resolved something', async () => {
    const dispatcher = { publishFireAndForget: jest.fn() };
    const publisher = new AgenstraNotificationPublisher(dispatcher as never);
    const resolver = jest.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(2);
    const flush = () => new Promise((resolve) => setImmediate(resolve));
    const sink = createProviderNotifySink(publisher, 'hetzner', { clientId: 'c-1' });

    sink.resolve?.({ code: 'quota_low' });
    await flush();
    expect(dispatcher.publishFireAndForget).not.toHaveBeenCalled();

    const unregister = publisher.setProviderNoticeResolver(resolver);

    sink.resolve?.({ code: 'quota_low' });
    await flush();
    sink.resolve?.({ code: 'quota_low' });
    await flush();

    expect(resolver).toHaveBeenCalledTimes(2);
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledTimes(1);
    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'provider.notice_resolved',
        clientId: 'c-1',
        data: {
          providerKey: 'hetzner',
          code: 'hetzner.quota_low',
          clientId: 'c-1',
          resolveKey: 'provider:hetzner.quota_low:c-1',
          resolvedCount: 2,
        },
      }),
    );

    unregister();
    sink.resolve?.({ code: 'quota_low' });
    await flush();
    expect(resolver).toHaveBeenCalledTimes(2);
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
    const dispatcher = { publishFireAndForget: jest.fn() };
    const publisher = new AgenstraNotificationPublisher(dispatcher as never);
    const listener = jest.fn();

    publisher.addListener(listener);
    createProviderNotifySink(
      publisher,
      'hetzner',
    )({ code: 'quota_low', severity: 'warning', params: { remaining: 1 } });

    const expected = {
      providerKey: 'hetzner',
      code: 'hetzner.quota_low',
      severity: 'warning',
      clientId: null,
      params: { remaining: 1 },
    };

    expect(dispatcher.publishFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'provider.notice', clientId: undefined, data: expected }),
    );
    expect(listener).toHaveBeenCalledWith('provider.notice', undefined, expected);
  });
});

describe('AgenstraInAppNotificationRegistrar', () => {
  function setup() {
    let listener: ((type: string, clientId: string | undefined, data: Record<string, unknown>) => void) | undefined;
    let resolver: ((payload: Record<string, unknown>) => Promise<number>) | undefined;
    const publisher = {
      addListener: jest.fn((l) => ((listener = l), () => undefined)),
      setProviderNoticeResolver: jest.fn((r) => ((resolver = r), () => undefined)),
    };
    const relay = {
      publish: jest.fn(),
      publishLimited: jest.fn(),
      refreshUser: jest.fn(),
      resolve: jest.fn().mockResolvedValue(1),
    };
    const clients = { findOne: jest.fn().mockResolvedValue({ id: 'c-1', name: 'Workspace One' }) };
    const registrar = new AgenstraInAppNotificationRegistrar(publisher as never, relay as never, clients as never);

    registrar.onModuleInit();

    return {
      publisher,
      relay,
      clients,
      registrar,
      emit: (...args: Parameters<NonNullable<typeof listener>>) => listener?.(...args),
      resolveNotice: (payload: Record<string, unknown>) => resolver?.(payload),
    };
  }

  const flush = () => new Promise((resolve) => setImmediate(resolve));

  it('wires each publisher once and publishes with the workspace name', async () => {
    const { publisher, relay, registrar, emit } = setup();

    new AgenstraInAppNotificationRegistrar(publisher as never, relay as never, {} as never).onModuleInit();
    expect(publisher.addListener).toHaveBeenCalledTimes(1);

    emit('graph.build_failed', 'c-1', { clientId: 'c-1', scope: 'workspace' });
    await flush();

    expect(relay.publish).toHaveBeenCalledWith(
      { scopeKey: 'instance', rooms: ['client:c-1', 'staff:admins'] },
      expect.objectContaining({
        type: 'graph.build_failed',
        severity: 'warning',
        params: { clientId: 'c-1', scope: 'workspace', clientName: 'Workspace One' },
      }),
    );
    registrar.onModuleDestroy();
  });

  it('uses the rate limit for chatty events and refreshes rooms after membership changes', async () => {
    const { relay, registrar, emit } = setup();

    emit('egress.blocked', 'c-1', { agentId: 'a-1', host: 'x.test', count: 1 });
    emit('client_user.created', 'c-1', { userId: 'u-9', clientId: 'c-1' });
    emit('user.updated', undefined, { id: 'u-8', changed: ['locked'] });
    emit('chat_message.created', 'c-1', { agentId: 'a-1', message: 'hi' });
    await flush();

    expect(relay.publishLimited).toHaveBeenCalledWith(
      'egress.blocked:c-1:a-1',
      { scopeKey: 'instance', rooms: ['client:c-1', 'staff:admins'] },
      expect.objectContaining({ type: 'egress.blocked' }),
      { events: 3, windowMs: 600_000 },
    );
    expect(relay.refreshUser).toHaveBeenCalledWith('instance', 'u-9');
    expect(relay.refreshUser).toHaveBeenCalledWith('instance', 'u-8');
    expect(relay.publish).not.toHaveBeenCalled();
    registrar.onModuleDestroy();
  });

  it('stores problem events with their resolve key', async () => {
    const { relay, registrar, emit } = setup();

    emit('egress.policy_failed', 'c-1', { agentId: 'a-1', mode: 'enforce' });
    await flush();

    expect(relay.publish).toHaveBeenCalledWith(
      { scopeKey: 'instance', rooms: ['client:c-1', 'staff:admins'] },
      expect.objectContaining({ type: 'egress.policy_failed', resolveKey: 'egress.policy_failed:a-1' }),
    );
    expect(relay.resolve).not.toHaveBeenCalled();
    registrar.onModuleDestroy();
  });

  it('sends recoveries only through the resolution', async () => {
    const { relay, registrar, emit } = setup();

    emit('isolation.microvm_available', 'c-1', { clientId: 'c-1', level: 'microvm', state: 'ready' });
    await flush();

    expect(relay.resolve).toHaveBeenCalledWith('instance', 'isolation.microvm:c-1', {
      audience: { scopeKey: 'instance', rooms: ['staff:admins'] },
      draft: expect.objectContaining({
        type: 'isolation.microvm_available',
        severity: 'success',
        params: expect.objectContaining({ clientName: 'Workspace One' }),
      }),
    });
    expect(relay.publish).not.toHaveBeenCalled();
    expect(relay.publishLimited).not.toHaveBeenCalled();
    registrar.onModuleDestroy();
  });

  it('resolves and still publishes success events that are relayed on their own', async () => {
    const { relay, registrar, emit } = setup();

    relay.resolve.mockRejectedValueOnce(new Error('db down'));
    emit('deployment_run.completed', 'c-1', { workflowId: 'w-1', conclusion: 'success', triggeredByUserId: 'u-1' });
    await flush();

    expect(relay.resolve).toHaveBeenCalledWith('instance', 'deployment_run.failed:w-1');
    expect(relay.publish).toHaveBeenCalledWith(
      { scopeKey: 'instance', rooms: ['user:u-1'] },
      expect.objectContaining({ type: 'deployment_run.completed', severity: 'success' }),
    );
    registrar.onModuleDestroy();
  });

  it('resolves provider notices with an optional recovery', async () => {
    const { relay, registrar, resolveNotice } = setup();

    await expect(
      resolveNotice({ providerKey: 'hetzner', code: 'hetzner.quota_low', clientId: null, resolveKey: 'k:instance' }),
    ).resolves.toBe(1);
    expect(relay.resolve).toHaveBeenLastCalledWith('instance', 'k:instance');

    await resolveNotice({
      providerKey: 'hetzner',
      code: 'hetzner.quota_low',
      clientId: 'c-1',
      resolveKey: 'provider:hetzner.quota_low:c-1',
      recovery: { defaultMessage: { en: 'Fine again' } },
    });
    expect(relay.resolve).toHaveBeenLastCalledWith('instance', 'provider:hetzner.quota_low:c-1', {
      audience: { scopeKey: 'instance', rooms: ['client:c-1', 'staff:admins'] },
      draft: expect.objectContaining({
        type: 'provider.notice',
        severity: 'success',
        defaultMessage: { en: 'Fine again' },
        params: expect.objectContaining({ resolved: true }),
      }),
    });
    registrar.onModuleDestroy();
  });
});

describe('AgenstraNotificationsGateway', () => {
  function setup(userInfo: unknown, user: unknown, accessible: string[] = ['c-1', 'c-2']) {
    const socketAuthService = { validateAndGetUser: jest.fn().mockResolvedValue(userInfo) };
    const usersRepository = { findById: jest.fn().mockResolvedValue(user) };
    const clientsService = { getAccessibleClientIds: jest.fn().mockResolvedValue(accessible) };
    const gateway = new AgenstraNotificationsGateway(
      { subscribe: jest.fn() } as never,
      socketAuthService as never,
      usersRepository as never,
      clientsService as never,
    );
    const socket = { handshake: { headers: { authorization: 'Bearer t' }, auth: {} }, request: { socket: {} } };

    return {
      socketAuthService,
      clientsService,
      authenticate: () =>
        (
          gateway as unknown as {
            authenticate: (s: unknown) => Promise<{ viewer: unknown; revalidate: () => Promise<unknown> } | null>;
          }
        ).authenticate(socket),
    };
  }

  const interactive = { userId: 'u-1', userRole: 'user', isApiKeyAuth: false, amr: ['pwd'] };

  it('joins users to the rooms of their workspaces', async () => {
    const { authenticate, clientsService, socketAuthService } = setup(interactive, {
      id: 'u-1',
      role: 'user',
      lockedAt: null,
    });
    const result = await authenticate();

    expect(result?.viewer).toEqual({ userId: 'u-1', scopeKey: 'instance', rooms: ['client:c-1', 'client:c-2'] });
    expect(clientsService.getAccessibleClientIds).toHaveBeenCalledWith('u-1', 'user', false, { amr: ['pwd'] });
    expect(socketAuthService.validateAndGetUser).toHaveBeenCalledWith('Bearer t', undefined, { transportSocket: {} });
  });

  it('gives users without workspace access no workspace rooms', async () => {
    const result = await setup(interactive, { id: 'u-1', role: 'user', lockedAt: null }, []).authenticate();

    expect(result?.viewer).toEqual({ userId: 'u-1', scopeKey: 'instance', rooms: [] });
  });

  it.each(['admin', 'manager'])(
    'joins %s sessions to the staff room (current role from the users table)',
    async (role) => {
      const { authenticate, clientsService } = setup(interactive, { id: 'u-1', role, lockedAt: null });

      expect((await authenticate())?.viewer).toEqual({ userId: 'u-1', scopeKey: 'instance', rooms: ['staff:admins'] });
      expect(clientsService.getAccessibleClientIds).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['invalid tokens', null, { role: 'admin', lockedAt: null }],
    ['the static credential', { isApiKeyAuth: true }, { role: 'admin', lockedAt: null }],
    ['personal access tokens', { ...interactive, amr: ['pat'] }, { role: 'admin', lockedAt: null }],
    ['locked users', interactive, { role: 'user', lockedAt: new Date() }],
    ['deleted users', interactive, null],
  ])('rejects %s', async (_label, userInfo, user) => {
    expect(await setup(userInfo, user).authenticate()).toBeNull();
  });
});
