import { containerManagerNotices } from './container-manager.notices';

const WITH_END = [
  'swarm_node_problem',
  'swarm_stack_failed',
  'swarm_unreachable',
  'swarm_majority_at_risk',
  'swarm_volume_waiting',
  'swarm_volume_missing',
  'swarm_volume_outdated',
];

describe('containerManagerNotices', () => {
  const codes = (isStaff = false) =>
    containerManagerNotices({ isStaff: () => isStaff, serviceLink: () => null }).codes ?? {};
  const message = (code: string, params: object): unknown => {
    const text: unknown = codes()[`container_manager.${code}`].message;

    return typeof text === 'function' ? text({ params }, {}) : text;
  };

  it('cover every notice of the backend', () => {
    expect(Object.keys(codes()).sort()).toEqual(
      [
        'container_manager.swarm_started',
        'container_manager.swarm_recovered',
        ...WITH_END.flatMap((code) => [`container_manager.${code}`, `container_manager.${code}.resolved`]),
      ].sort(),
    );
  });

  it('name what has the problem', () => {
    expect(message('swarm_stack_failed', { swarm: 'production', stack: 'shop' })).toBe(
      'The stack shop could not be deployed to the swarm production.',
    );
    expect(message('swarm_stack_failed', { swarm: 'production', stack: 'shop', waiting: true })).toContain(
      'waits for containers that do not stop',
    );
    expect(message('swarm_unreachable', { swarm: 'production', cause: 'majority_lost' })).toContain(
      'lost their majority',
    );
    expect(message('swarm_unreachable', { swarm: 'production' })).toBe('No manager of the swarm production answers.');
  });

  it('open the swarm in the area of the reader', () => {
    const link = (isStaff: boolean, params: object) =>
      codes(isStaff)['container_manager.swarm_started'].link?.({ params } as never);

    expect(link(false, { swarmId: 's1' })).toEqual({ commands: ['/addons', 'swarms', 's1'] });
    expect(link(false, {})).toEqual({ commands: ['/addons', 'swarms'] });
    expect(link(true, { swarmId: 's1' })?.commands.at(-1)).toBe('s1');
    expect(link(true, {})?.commands).not.toEqual(['/addons', 'swarms']);
  });
});
