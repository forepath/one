import { RESOURCES } from '../testing/container-manager.testing';

import { composeFacts, containerFacts, imageFacts, networkFacts, volumeFacts } from './container-facts.labels';

describe('facts of resources', () => {
  const value = (facts: ReturnType<typeof composeFacts>, key: string) => facts.find((fact) => fact.key === key)?.value;
  const has = (facts: ReturnType<typeof composeFacts>, key: string) => facts.some((fact) => fact.key === key);

  it('tell about a container, and about its service in a swarm', () => {
    const [container] = RESOURCES.containers;
    const facts = containerFacts({ ...container, createdAt: '2026-05-13 12:21:49 +0000 UTC' }, 'en-US');

    expect(value(facts, 'state')).toBe('Up 2 hours');
    expect(value(facts, 'restarts')).toBe(0);
    expect(value(facts, 'created')).toContain('May 13, 2026');
    expect([has(facts, 'compose'), has(facts, 'swarm')]).toEqual([true, false]);

    const task = containerFacts({ ...container, swarm: { stack: 'shop', service: 'shop_web', task: 't' } }, 'en-US');

    expect(value(task, 'swarm')).toBe('shop_web');
    expect(has(task, 'compose')).toBe(false);
  });

  it('tell about projects, images and volumes', () => {
    expect(value(composeFacts(RESOURCES.composeProjects[0]), 'running')).toBe('1 / 1');
    expect(value(imageFacts({ ...RESOURCES.images[0], tags: [] }, 'en-US'), 'tags')).toBe('Untagged');
    expect(value(volumeFacts(RESOURCES.volumes[0], 'en-US'), 'driver')).toBe('local');
  });

  it('tell more about the networks of swarms', () => {
    const [network] = RESOURCES.networks;
    const overlay = networkFacts({ ...network, driver: 'overlay', attachable: true, stack: 'shop' });

    expect([value(overlay, 'attachable'), value(overlay, 'stack')]).toEqual(['Yes', 'shop']);
    expect([has(networkFacts(network), 'attachable'), has(networkFacts(network), 'stack')]).toEqual([false, false]);
  });
});
