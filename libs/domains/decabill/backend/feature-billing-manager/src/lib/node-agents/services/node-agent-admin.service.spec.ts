import { NotFoundException } from '@nestjs/common';

import { NodeAgentAdminService } from './node-agent-admin.service';

const action = {
  id: 'a1',
  kind: 'exec',
  mode: 'durable',
  purpose: 'provisioning-script',
  status: 'failed',
  createdAt: new Date('2026-12-14T10:00:00Z'),
  dispatchedAt: null,
  startedAt: null,
  finishedAt: null,
  exitCode: 1,
  error: 'boom',
  output: JSON.stringify({ stdout: 'secret-ish output', stderr: '', truncated: false }),
};

function setup(owner = 'user-1') {
  const actionRows = { pageForItem: jest.fn(async () => [[action], 120]) };
  const agents = { findForItem: jest.fn(async () => ({ id: 'agent-1' })) };
  const subscriptions = { findById: jest.fn(async () => ({ id: 'sub-1', userId: owner, status: 'active' })) };
  const items = { findByIdAndSubscriptionId: jest.fn(async () => ({ id: 'item-1' })) };
  const service = new NodeAgentAdminService(
    agents as never,
    actionRows as never,
    {} as never,
    items as never,
    subscriptions as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  return { service, actionRows, agents };
}

describe('NodeAgentAdminService.listActions', () => {
  it('pages with clamped sizes and passes the search', async () => {
    const t = setup();
    const page = await t.service.listActions(
      'sub-1',
      'item-1',
      { asAdmin: true },
      { page: 3, pageSize: 500, search: 'provisioning' },
    );

    expect(t.actionRows.pageForItem).toHaveBeenCalledWith('item-1', { skip: 200, take: 100, search: 'provisioning' });
    expect(page).toMatchObject({ total: 120, page: 3, pageSize: 100 });
    expect(page.items[0]).toMatchObject({ error: 'boom', stdout: 'secret-ish output' });
  });

  it('ignores a repeated search parameter (array) instead of treating it as a string', async () => {
    const t = setup();

    await t.service.listActions('sub-1', 'item-1', { asAdmin: true }, { page: 1, pageSize: 25, search: ['a', 'b'] });

    expect(t.actionRows.pageForItem).toHaveBeenCalledWith('item-1', { skip: 0, take: 25, search: undefined });
  });

  it('hides output and errors from customers and checks ownership', async () => {
    const t = setup();
    const page = await t.service.listActions(
      'sub-1',
      'item-1',
      { userId: 'user-1', asAdmin: false },
      { page: 0, pageSize: 0 },
    );

    expect(t.actionRows.pageForItem).toHaveBeenCalledWith('item-1', { skip: 0, take: 25, search: undefined });
    expect(page.items[0]).not.toHaveProperty('stdout');
    expect(page.items[0]).not.toHaveProperty('error');
    await expect(
      t.service.listActions('sub-1', 'item-1', { userId: 'someone-else', asAdmin: false }, { page: 1, pageSize: 25 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('answers 404 without an agent', async () => {
    const t = setup();

    t.agents.findForItem.mockResolvedValueOnce(null as never);
    await expect(
      t.service.listActions('sub-1', 'item-1', { asAdmin: true }, { page: 1, pageSize: 25 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
