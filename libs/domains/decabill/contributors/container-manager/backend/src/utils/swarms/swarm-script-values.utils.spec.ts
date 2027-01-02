import { swarmNodeRemoveScript } from './swarm-node-scripts.utils';
import { swarmServiceLogsScript, swarmServiceScaleScript } from './swarm-service-scripts.utils';
import { swarmInitScript, swarmLeaveScript } from './swarm-setup-scripts.utils';
import { swarmStackDeployScript, swarmStackRemoveScript } from './swarm-stack-scripts.utils';

const SWARM = '11111111-1111-4111-8111-111111111111';
const NODE = 'nbl4cs7p7qqj1qsuy71vl6pmr';

describe('swarm-script-values.utils', () => {
  it('refuses values that do not belong into a command', () => {
    expect(() => swarmLeaveScript('x; rm -rf /')).toThrow();
    expect(() => swarmInitScript({ swarmId: SWARM, address: '$(id)', pool: '10.210.0.0/16', mtu: 1370 })).toThrow();
    expect(() => swarmInitScript({ swarmId: SWARM, address: '10.0.0.1', pool: 'x', mtu: 1370 })).toThrow();
    expect(() => swarmNodeRemoveScript('a b')).toThrow();
    expect(() => swarmStackDeployScript('A b', [])).toThrow();
    expect(() => swarmStackRemoveScript("x'y")).toThrow();
    expect(() => swarmServiceScaleScript(NODE, 1.5)).toThrow();
    expect(() => swarmServiceLogsScript(NODE, 100000)).toThrow();
  });
});
