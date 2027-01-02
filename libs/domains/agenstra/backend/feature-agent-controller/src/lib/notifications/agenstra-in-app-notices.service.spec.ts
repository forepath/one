import { AgenstraInAppNoticesService } from './agenstra-in-app-notices.service';

describe('AgenstraInAppNoticesService', () => {
  const clients = { findOne: jest.fn() };
  let service: AgenstraInAppNoticesService;
  const find = (type: string, data: Record<string, unknown>, clientId?: string) =>
    service.find({ type, scopeKey: 'instance', clientId, data });

  beforeEach(() => {
    clients.findOne.mockReset().mockResolvedValue({ id: 'c-1', name: 'Workspace One' });
    service = new AgenstraInAppNoticesService(clients as never);
  });

  it('names the workspace, and looks it up once', async () => {
    const event = ['graph.build_failed', { clientId: 'c-1', scope: 'workspace' }, 'c-1'] as const;
    const notice = await find(...event);

    await find(...event);
    expect(notice?.message?.rooms).toEqual(['client:c-1', 'staff:admins']);
    expect(notice?.message?.draft).toMatchObject({
      type: 'graph.build_failed',
      severity: 'warning',
      params: { clientId: 'c-1', scope: 'workspace', clientName: 'Workspace One' },
    });
    expect(clients.findOne).toHaveBeenCalledTimes(1);
  });

  it('limits events that come often', async () => {
    const notice = await find('egress.blocked', { agentId: 'a-1', host: 'x.test', count: 1 }, 'c-1');

    expect(notice?.message?.limit).toEqual({ key: 'egress.blocked:c-1:a-1', events: 3, windowMs: 600_000 });
  });

  it('only checks the rooms again after a change of a membership or an account', async () => {
    await expect(find('client_user.created', { userId: 'u-9', clientId: 'c-1' }, 'c-1')).resolves.toEqual({
      refreshUserId: 'u-9',
    });
    await expect(find('user.updated', { id: 'u-8', changed: ['locked'] })).resolves.toEqual({ refreshUserId: 'u-8' });
    await expect(find('chat_message.created', { agentId: 'a-1', message: 'hi' }, 'c-1')).resolves.toBeNull();
  });

  it('keeps the key of a problem, and ends it with the event that follows', async () => {
    const failed = await find('egress.policy_failed', { agentId: 'a-1', mode: 'enforce' }, 'c-1');
    const completed = await find(
      'deployment_run.completed',
      { workflowId: 'w-1', conclusion: 'success', triggeredByUserId: 'u-1' },
      'c-1',
    );

    expect(failed?.message?.draft.resolveKey).toBe('egress.policy_failed:a-1');
    expect(failed?.resolves).toBeUndefined();
    expect(completed?.resolves).toBe('deployment_run.failed:w-1');
    expect(completed?.message).toMatchObject({ rooms: ['user:u-1'], draft: { severity: 'success' } });
  });

  it('marks recoveries that nobody gets without the problem', async () => {
    const notice = await find(
      'isolation.microvm_available',
      { clientId: 'c-1', level: 'microvm', state: 'ready' },
      'c-1',
    );

    expect(notice).toMatchObject({
      resolves: 'isolation.microvm:c-1',
      message: { rooms: ['staff:admins'], recoveryOnly: true, draft: { params: { clientName: 'Workspace One' } } },
    });
  });
});
