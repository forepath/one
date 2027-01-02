import { swarmTabLink } from './app-store-links.utils';

describe('swarmTabLink', () => {
  it('leads to a tab of the swarm, in the area of the reader', () => {
    expect(swarmTabLink('swarm-1', 'volumes', false)).toEqual({
      commands: ['/addons', 'swarms', 'swarm-1'],
      queryParams: { tab: 'volumes' },
    });
    expect(swarmTabLink('swarm-1', 'volumes', true).commands).toEqual([
      '/administration',
      'extensions',
      'swarms',
      'swarm-1',
    ]);
  });
});
