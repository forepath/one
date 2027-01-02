import {
  containerState,
  hostLimitsText,
  limitText,
  lockedTitle,
  networkReach,
  originTitle,
  ownerTitle,
  resourceTypeTitles,
} from './container-resources.labels';

const GIB = 1024 ** 3;
const OWNER = { module: 'application-store', label: 'Applications' };
const HOST = {
  cpus: 2,
  memoryBytes: 4 * GIB,
  limitedCpus: 0,
  limitedMemoryBytes: 5 * GIB,
  unlimitedCount: 1,
  memoryOvercommitted: true,
};

describe('labels of resources', () => {
  it('name kinds, states and the reach of networks', () => {
    expect(resourceTypeTitles().compose).toBe('Compose projects');
    expect(containerState({ state: 'exited', status: '' })).toEqual({
      label: 'Stopped',
      tone: 'danger',
      icon: 'stop-fill',
    });
    expect(networkReach({ internal: true, driver: 'bridge', name: 'a' }).label).toBe('Internal');
    expect(networkReach({ internal: false, driver: 'bridge', name: 'a' }).label).toBe('External');
  });

  it('say who manages something, and what is left over', () => {
    expect(ownerTitle(OWNER)).toBe('Managed by Applications. Change it there.');
    expect(ownerTitle({ ...OWNER, leftOver: true })).toContain('Left over from Applications');
    expect(lockedTitle({ owner: OWNER, swarm: null })).toBe(ownerTitle(OWNER));
    expect(lockedTitle({ owner: null, swarm: { stack: 'shop', service: 'shop_web', task: 't' } })).toContain(
      'belongs to a swarm',
    );
    expect(lockedTitle({ owner: null, swarm: null })).toBeNull();
  });

  it('add up limits', () => {
    expect(hostLimitsText(HOST)).toBe('Memory limits: 5.0 GB of 4.0 GB, without a limit: 1');
    expect(hostLimitsText({ ...HOST, unlimitedCount: 0 })).toBe('Memory limits: 5.0 GB of 4.0 GB');
    expect(hostLimitsText({ ...HOST, unlimitedCount: 0, limitedMemoryBytes: 0 })).toBeNull();
    expect(hostLimitsText(undefined)).toBeNull();
    expect([limitText('1.5'), limitText(null)]).toEqual(['limit 1.5', 'no limit']);
  });

  it('name the template of a draft', () => {
    expect(originTitle('application-store:ghost@1.0.0')).toContain('from the template ghost 1.0.0.');
  });
});
