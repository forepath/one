import { toInventory } from './container-inventory.utils';

describe('container-inventory.utils', () => {
  it('names projects, volumes and services of swarms', () => {
    const task = (state: string) => ({ state, swarm: { service: 'shop_web', stack: 'shop' } });

    expect(
      toInventory({
        composeProjects: [
          { name: 'shop', owner: { module: 'application-store', label: 'Applications' }, runningCount: 1 },
          { name: 'old', owner: null, runningCount: 0 },
        ],
        volumes: [
          { name: 'data', containerIds: ['a'] },
          { name: 'orphan', containerIds: [] },
        ],
        containers: [task('running'), task('exited'), { state: 'running', swarm: null }],
      } as never),
    ).toEqual({
      projects: [
        { name: 'shop', owner: 'application-store', running: true },
        { name: 'old', owner: null, running: false },
      ],
      volumes: [
        { name: 'data', inUse: true },
        { name: 'orphan', inUse: false },
      ],
      swarmServices: [{ name: 'shop_web', stack: 'shop', running: true }],
    });
  });
});
