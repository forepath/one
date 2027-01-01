import { parse } from 'yaml';

import { ownedStackDeployScript, ownedStackFile, parseSwarmRuntime } from './container-swarm-owned.utils';

const file = (text: string, env: Array<[string, string]> = []) => ownedStackFile(text, env, 'as-shop', 1024 * 1024);

describe('files of stacks of add-ons', () => {
  const text = (content: string) =>
    `services: { a: { image: b } }\nconfigs: { conf: { content: ${JSON.stringify(content)} } }\n`;

  it('gives a config a name that changes with its content and the values in it', () => {
    const [one, two, three] = [
      file(text('x=${A}'), [['A', '1']]),
      file(text('x=${A}'), [['A', '2']]),
      file(text('x=${A}'), [['A', '1']]),
    ];

    expect(one.configs).toEqual([{ name: expect.any(String), content: 'x=1' }]);
    expect(one.configs[0]?.name).not.toBe(two.configs[0]?.name);
    expect(one.configs).toEqual(three.configs);
    expect(one.composeYaml).not.toContain('content');
    expect(file(text('cost $$5')).configs[0]?.content).toBe('cost $5');
  });

  it('lists the services that must not gain privileges and refuses what would get lost', () => {
    const owned = file('services: { a: { image: b, security_opt: ["no-new-privileges:true"] }, c: { image: d } }');

    expect(owned.noNewPrivileges).toEqual(['as-shop_a']);
    expect(parse(owned.composeYaml).services.a.security_opt).toBeUndefined();
    expect(() => file('services: { a: { image: b, security_opt: ["seccomp:x"] } }')).toThrow('seccomp:x');
    expect(() => file('services: { a: { image: b } }\nconfigs: { c: { external: true } }')).toThrow('no content');
  });

  it('creates networks of add-ons, waits for those of other stacks, and only uses the helper when it is needed', () => {
    const options = { configs: [], noNewPrivileges: [], networks: ['decabill-swarm-x', 'as-pg_default'], mtu: 1400 };
    const script = ownedStackDeployScript('as-shop', [], options);

    expect(script).toContain(
      "docker network create --driver overlay --attachable --opt com.docker.network.driver.mtu=1400 'decabill-swarm-x'",
    );
    expect(script).not.toContain(
      "create --driver overlay --attachable --opt com.docker.network.driver.mtu=1400 'as-pg",
    );
    expect(script).toContain('exit 46');
    expect(script).not.toContain('python3');
    expect(ownedStackDeployScript('as-shop', [], { ...options, noNewPrivileges: ['as-shop_a'] })).toContain('python3');
    expect(
      ownedStackDeployScript('as-shop', [], { ...options, owner: { module: 'application-store', ref: 'i1' } }),
    ).toContain("--label 'io.decabill.owner=application-store' --label 'io.decabill.owner-ref=i1' 'decabill-swarm-x'");
  });

  it('deploys a stack once at a time and tidies up after a deployment that was killed', () => {
    const script = ownedStackDeployScript('as-shop', [], { configs: [], noNewPrivileges: [], networks: [], mtu: null });
    const at = (text: string) => script.indexOf(text);

    expect(at('flock -n 9')).toBeGreaterThan(at('exec 9>/run/dcb-stack-as-shop.lock'));
    expect(at('/dcb-stack.as-shop.*')).toBeGreaterThan(at('flock -n 9'));
    expect(at('mktemp -d')).toBeGreaterThan(at('/dcb-stack.as-shop.*'));
  });

  it('asks for a docker command that knows the setting, and removes a new stack that runs without it', () => {
    const script = ownedStackDeployScript('as-shop', [], {
      configs: [],
      noNewPrivileges: ['as-shop_a'],
      networks: [],
      mtu: null,
    });

    expect(script.indexOf('.Client.APIVersion')).toBeLessThan(script.indexOf('stack deploy'));
    expect(script.indexOf('_dcb_had=')).toBeLessThan(script.indexOf('_dcb_through stack deploy'));
    expect(script).toContain(`[ -n "$_dcb_had" ] || docker stack rm 'as-shop'`);
  });
});

describe('parseSwarmRuntime', () => {
  it('counts services, completed one-time services and failures by stack', () => {
    const runtime = parseSwarmRuntime(`@@stacks
as-shop_web|as-shop|completed
as-shop_init|as-shop|
as-shop_db|as-shop|updating
other||
@@services
as-shop_web|1/1 (max 1 per node)
as-shop_init|0/1 (1/1 completed)
as-shop_db|0/1
other|1/1
@@tasks
t1|as-shop_web.1|Running|Running 5 seconds ago|a|
t0|as-shop_web.1|Shutdown|Failed 1 minute ago|a|"task: non-zero exit (1)"
t2|as-shop_db.1|Running|Starting 1 second ago|a|
`);

    expect([...runtime.keys()]).toEqual(['as-shop']);
    expect(runtime.get('as-shop')).toMatchObject([
      { service: 'web', running: 1, wanted: 1, completed: null, updating: false, tasks: ['t1'] },
      { service: 'init', running: 0, wanted: 1, completed: true },
      { service: 'db', running: 0, wanted: 1, updating: true, tasks: [], error: null },
    ]);
    expect(runtime.get('as-shop')?.[0]?.error).toContain('non-zero exit');
  });

  const web = (replicas: string, tasks: string, nodes = 'a|Ready\nb|Down') =>
    parseSwarmRuntime(
      `@@stacks\nas-shop_web|as-shop|\n@@services\nas-shop_web|${replicas}\n@@tasks\n${tasks}\n@@nodes\n${nodes}\n`,
    ).get('as-shop')?.[0];

  it('does not count a container on a server that is lost, as Docker does', () => {
    expect(
      web(
        '1/1',
        `t2|as-shop_web.1|Running|Pending 2 minutes ago||"no suitable node (1 node not available for new tasks)"
t1|as-shop_web.1|Shutdown|Running 9 minutes ago|b|`,
      ),
    ).toMatchObject({ running: 0, wanted: 1, tasks: [], failures: [] });
  });

  it('tells what Docker still counts on servers that do not answer', () => {
    const tasks = ['a', 'b', 'c', 'd']
      .map((node, index) => `t${index}|as-shop_web.${index}|Running|Running 9 minutes ago|${node}|`)
      .join('\n');

    // Two servers can have the same host name.
    expect(web('4/4', tasks, 'a|Ready\nb|Down\nc|Unknown\nd|Down\nd|Ready')).toMatchObject({
      running: 2,
      wanted: 4,
      tasks: ['t0', 't3'],
      lost: { down: 1, unknown: 1 },
    });
  });

  it('tells containers that end by themselves from those Docker ended, and a service that only just runs again', () => {
    const failed = (id: string, ago: string, error = 'task: non-zero exit (7)') =>
      `${id}|as-shop_web.1|Shutdown|Failed ${ago} ago|a|"${error}"`;
    const up = (ago: string) => `t9|as-shop_web.1|Running|Running ${ago} ago|a|`;

    expect(
      web(
        '1/1',
        [
          up('3 seconds'),
          failed('t1', '9 seconds'),
          failed('t2', 'about a minute'),
          failed('t3', '2 minutes', 'task: non-zero exit (137): dockerexec: unhealthy container'),
          't4|as-shop_web.1|Shutdown|Shutdown 3 minutes ago|a|',
        ].join('\n'),
      ),
    ).toMatchObject({ running: 1, failures: ['t1', 't2'], unsteady: true });
    expect(
      web('1/1', [up('2 minutes'), failed('t1', '3 minutes'), failed('t2', '3 minutes')].join('\n')),
    ).toMatchObject({ unsteady: false });
    expect(web('1/1', [up('3 seconds'), failed('t1', '6 days'), failed('t2', '6 days')].join('\n'))).toMatchObject({
      unsteady: false,
    });
  });
});
