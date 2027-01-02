import type { AgenstraNoticeRules } from '@agenstra/notifications-api';

import { InAppNoticesService } from './in-app-notices.service';

const RULES: AgenstraNoticeRules = {
  'graph.build_failed': { severity: 'warning', params: ['scope'], audience: 'workspace' },
  'isolation.unavailable': { severity: 'warning', params: ['clientName'], audience: 'staff' },
};

describe('InAppNoticesService', () => {
  const findWorkspaceName = jest.fn();
  let service: InAppNoticesService;
  const find = (type: string, data: Record<string, unknown>, clientId?: string) =>
    service.find({ type, scopeKey: 'instance', clientId, data });

  beforeEach(() => {
    findWorkspaceName.mockReset().mockResolvedValue('Workspace One');
    service = new InAppNoticesService(RULES, { findWorkspaceName } as never);
  });

  it('names the workspace, and looks it up once', async () => {
    const notice = await find('graph.build_failed', { scope: 'workspace' }, 'c-1');

    await find('graph.build_failed', { scope: 'workspace' }, 'c-1');
    expect(notice?.message?.rooms).toEqual(['client:c-1', 'staff:admins']);
    expect(notice?.message?.draft).toMatchObject({
      type: 'graph.build_failed',
      severity: 'warning',
      params: { clientId: 'c-1', scope: 'workspace', clientName: 'Workspace One' },
    });
    expect(findWorkspaceName).toHaveBeenCalledTimes(1);
  });

  it('uses the name in the event', async () => {
    expect((await find('isolation.unavailable', { clientName: 'Shop' }, 'c-1'))?.message?.draft.params).toEqual({
      clientName: 'Shop',
      clientId: 'c-1',
    });
    expect(findWorkspaceName).not.toHaveBeenCalled();
  });

  it('works without the name', async () => {
    findWorkspaceName.mockRejectedValue(new Error('no database'));
    expect((await find('graph.build_failed', {}, 'c-1'))?.message?.draft.params).toEqual({ clientId: 'c-1' });
  });

  it('only checks the rooms again after a change of a membership or an account', async () => {
    await expect(find('client_user.created', { userId: 'u-9', clientId: 'c-1' }, 'c-1')).resolves.toEqual({
      refreshUserId: 'u-9',
    });
    await expect(find('user.updated', { id: 'u-8', changed: ['locked'] })).resolves.toEqual({ refreshUserId: 'u-8' });
  });

  it('shows notices of providers, and nothing for events without a rule', async () => {
    const notice = await find('provider.notice', { providerKey: 'example', code: 'example.quota', severity: 'info' });

    expect(notice?.message?.draft.source).toBe('example');
    await expect(find('chat_message.created', { message: 'hi' }, 'c-1')).resolves.toBeNull();
  });
});
