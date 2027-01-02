import { swarmNodeUpdateScript } from './swarm-node-scripts.utils';

const NODE = 'nbl4cs7p7qqj1qsuy71vl6pmr';

describe('swarm-node-scripts.utils', () => {
  it('changes role and availability in one step', () => {
    expect(swarmNodeUpdateScript(NODE, { role: 'worker', availability: 'drain' })).toBe(
      `docker node update --role worker --availability drain ${NODE} >/dev/null`,
    );
  });
});
