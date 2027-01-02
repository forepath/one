import { WORKSPACE_DETAILS, WORKSPACE_LISTENERS, WORKSPACE_REMOVERS } from '@agenstra/workspaces-api';

import { WorkspaceHooksService } from './workspace-hooks.service';

const workspace = { id: 'w1', name: 'Main' } as never;

function createHooks(contributions: Record<string, object[]>) {
  return new WorkspaceHooksService({
    contributions: ({ id }: { id: string }) =>
      (contributions[id] ?? []).map((value, index) => ({ registration: { key: `area-${index}` }, value })),
  } as never);
}

describe('WorkspaceHooksService', () => {
  it('puts together what others know', async () => {
    const hooks = createHooks({
      [WORKSPACE_DETAILS.id]: [
        { describeWorkspace: async () => ({}) },
        { describeWorkspace: async (id: string) => ({ isAutoProvisioned: id === 'w1' }) },
      ],
    });

    await expect(hooks.describeWorkspace('w1')).resolves.toEqual({ isAutoProvisioned: true });
    await expect(createHooks({}).describeWorkspace('w1')).resolves.toEqual({});
  });

  it('does not hide that somebody cannot answer', async () => {
    const hooks = createHooks({
      [WORKSPACE_DETAILS.id]: [{ describeWorkspace: () => Promise.reject(new Error('database')) }],
    });

    await expect(hooks.describeWorkspace('w1')).rejects.toThrow('database');
  });

  it('tells the listeners in their order, with the account, and does not wait', () => {
    const heard: string[] = [];
    const listener = (name: string) => ({
      onCreated: async (_: unknown, userId?: string) => void heard.push(`${name} created ${userId}`),
      onUpdated: async () => void heard.push(`${name} updated`),
      onRemoved: async () => void heard.push(`${name} removed`),
    });
    const hooks = createHooks({ [WORKSPACE_LISTENERS.id]: [listener('first'), {}, listener('second')] });

    hooks.announceCreated(workspace, 'u1');
    hooks.announceUpdated(workspace);
    hooks.announceRemoved(workspace);

    expect(heard).toEqual([
      'first created u1',
      'second created u1',
      'first updated',
      'second updated',
      'first removed',
      'second removed',
    ]);
  });

  it('goes on when a listener fails', async () => {
    const onRemoved = jest.fn();
    const hooks = createHooks({
      [WORKSPACE_LISTENERS.id]: [
        {
          onRemoved: () => {
            throw new Error('at once');
          },
        },
        { onRemoved: () => Promise.reject(new Error('later')) },
        { onRemoved },
      ],
    });

    expect(() => hooks.announceRemoved(workspace)).not.toThrow();
    await new Promise(setImmediate);
    expect(onRemoved).toHaveBeenCalledWith(workspace, undefined);
  });

  it('asks for an owner until one has removed the workspace', async () => {
    const last = { removeWorkspace: jest.fn() };
    const hooks = createHooks({
      [WORKSPACE_REMOVERS.id]: [{ removeWorkspace: async () => false }, { removeWorkspace: async () => true }, last],
    });

    await expect(hooks.removeByOwner('w1')).resolves.toBe(true);
    expect(last.removeWorkspace).not.toHaveBeenCalled();
    await expect(createHooks({}).removeByOwner('w1')).resolves.toBe(false);
  });

  it('stops the removal when the owner fails', async () => {
    const hooks = createHooks({
      [WORKSPACE_REMOVERS.id]: [{ removeWorkspace: () => Promise.reject(new Error('provider')) }],
    });

    await expect(hooks.removeByOwner('w1')).rejects.toThrow('provider');
  });
});
