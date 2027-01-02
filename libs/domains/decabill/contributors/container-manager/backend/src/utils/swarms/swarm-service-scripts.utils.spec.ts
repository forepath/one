import {
  swarmServiceLogsScript,
  swarmServiceRestartScript,
  swarmServiceScaleScript,
} from './swarm-service-scripts.utils';

const ID = 'nbl4cs7p7qqj1qsuy71vl6pmr';

describe('swarm-service-scripts.utils', () => {
  it('scales, restarts and reads the logs of one service', () => {
    expect(swarmServiceScaleScript(ID, 3)).toBe(`docker service scale --detach ${ID}=3 >/dev/null`);
    expect(swarmServiceRestartScript(ID)).toBe(`docker service update --detach --force ${ID} >/dev/null`);
    expect(swarmServiceLogsScript(ID, 50)).toContain(`--tail 50 ${ID} 2>&1`);
  });

  it('refuses everything else in the command', () => {
    expect(() => swarmServiceRestartScript('x; reboot')).toThrow();
    expect(() => swarmServiceScaleScript(ID, -1)).toThrow();
    expect(() => swarmServiceLogsScript(ID, 1_001)).toThrow();
  });
});
