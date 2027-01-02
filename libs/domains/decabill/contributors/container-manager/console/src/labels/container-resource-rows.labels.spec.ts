import { RESOURCES } from '../testing/container-manager.testing';
import { SERVICE_SWARM, swarmDetail } from '../testing/container-swarms.testing';

import { resourceRows, swarmRow } from './container-resource-rows.labels';

describe('rows of resources', () => {
  it('show a name, what matters most and the state', () => {
    const rows = resourceRows(RESOURCES);

    expect(rows.compose[0]).toMatchObject({ title: 'shop', meta: 'web', count: '1 / 1', state: { tone: 'success' } });
    expect(rows.container[0]).toMatchObject({ title: 'shop-web-1', meta: 'nginx', aside: null });
    expect(rows.image[0]).toMatchObject({ title: 'nginx:latest', meta: 'img', aside: '1 B' });
    expect(rows.volume[0]).toMatchObject({ title: 'shop_data', meta: 'shop', state: null });
    expect(rows.network[0]).toMatchObject({ title: 'shop_default', meta: 'bridge', state: { label: 'External' } });
  });

  it('warn about projects that run only partly', () => {
    const [project] = RESOURCES.composeProjects;
    const tone = (runningCount: number, containerIds: string[]) =>
      resourceRows({ ...RESOURCES, composeProjects: [{ ...project, runningCount, containerIds }] }).compose[0].state;

    expect(tone(1, ['a', 'b'])).toEqual({ label: 'Stopped', tone: 'warning', icon: 'stop-fill' });
    expect(tone(0, ['a'])?.tone).toBe('danger');
    expect(tone(0, [])?.tone).toBe('danger');
  });

  it('name the service of a container in a swarm', () => {
    const swarm = { stack: 'shop', service: 'shop_web', task: 't' };
    const [row] = resourceRows({ ...RESOURCES, containers: [{ ...RESOURCES.containers[0], swarm }] }).container;

    expect(row.meta).toBe('shop_web');
    expect(row.haystack).toContain('shop_web');
  });
});

describe('swarmRow', () => {
  it('names the swarm and the role of the server', () => {
    const swarm = swarmDetail();

    expect(swarmRow({ ...SERVICE_SWARM, swarm, node: swarm.nodes[1] }, undefined)).toMatchObject({
      title: 'production',
      meta: 'Worker',
    });
  });

  it('is there when the server can be in a swarm, or is in one of somebody else', () => {
    expect(swarmRow(SERVICE_SWARM, undefined)?.title).toBe('Not in a swarm');
    expect(swarmRow({ ...SERVICE_SWARM, available: false }, 'foreign')?.title).toBe('Set up outside of the console');
    expect(swarmRow({ ...SERVICE_SWARM, available: false }, undefined)).toBeNull();
    expect(swarmRow(null, 'foreign')).toBeNull();
  });
});
