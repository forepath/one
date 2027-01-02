import { parseSwarmServices } from './swarm-services.utils';

const NODE_1 = 'nbl4cs7p7qqj1qsuy71vl6pmr';
const NODE_2 = 'zfgo8kzitv0wfalp1zaiumgg4';

describe('swarm-services.utils', () => {
  it('lists services with their tasks per node', () => {
    const [web, agent] = parseSwarmServices(
      [
        '@@services',
        JSON.stringify({
          ID: 'yiga87hdqkl4a7m2sgri3rtl2',
          Spec: {
            Name: 'shop_web',
            Labels: { 'com.docker.stack.namespace': 'shop' },
            Mode: { Replicated: { Replicas: 2 } },
            TaskTemplate: {
              ContainerSpec: { Image: 'nginx:1@sha256:abc' },
              Resources: { Limits: { NanoCPUs: 200000000, MemoryBytes: 67108864 } },
            },
          },
          Endpoint: { Ports: [{ Protocol: 'tcp', TargetPort: 80, PublishedPort: 8088 }] },
        }),
        JSON.stringify({ ID: 'a', Spec: { Name: 'agent', Mode: { Global: {} }, TaskTemplate: {} } }),
        '@@tasks',
        JSON.stringify({
          ID: 't1',
          Name: 'shop_web.1',
          Node: 'web-1',
          CurrentState: 'Running 5 minutes ago',
          DesiredState: 'Running',
          Error: '',
        }),
        JSON.stringify({
          ID: 't2',
          Name: 'shop_web.2',
          Node: 'twin',
          CurrentState: 'Preparing 1 second ago',
          DesiredState: 'Running',
          Error: '',
        }),
        JSON.stringify({
          ID: 't3',
          Name: 'shop_web.2',
          Node: 'twin',
          CurrentState: 'Failed 1 minute ago',
          DesiredState: 'Shutdown',
          Error: 'boom',
        }),
        JSON.stringify({
          ID: 't4',
          Name: 'shop_web.2',
          Node: 'twin',
          CurrentState: 'Shutdown 1 minute ago',
          DesiredState: 'Shutdown',
          Error: '',
        }),
        '@@nodes',
        JSON.stringify({ ID: NODE_1, Hostname: 'web-1' }),
        JSON.stringify({ ID: NODE_2, Hostname: 'twin' }),
        JSON.stringify({ ID: 'other', Hostname: 'twin' }),
      ].join('\n'),
    ).reverse();

    expect(web).toMatchObject({
      name: 'shop_web',
      stack: 'shop',
      image: 'nginx:1',
      mode: 'replicated',
      replicas: 2,
      running: 1,
      ports: [{ protocol: 'tcp', target: 80, published: 8088 }],
      limits: { cpus: 0.2, memoryBytes: 67108864, pids: null },
    });
    expect(web.tasks.map((task) => [task.id, task.dockerNodeId, task.state, task.since])).toEqual([
      ['t1', NODE_1, 'running', '5 minutes ago'],
      ['t2', null, 'preparing', '1 second ago'],
      ['t3', null, 'failed', '1 minute ago'],
    ]);
    expect(agent).toMatchObject({ mode: 'global', stack: null, replicas: 0, tasks: [] });
  });
});
