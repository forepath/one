import { parse } from 'yaml';

import { WEB_COMPOSE, WEB_MANIFEST, webContext, webManifest } from './__fixtures__';
import { isInstallable, lintTemplateVersion } from './lint';
import { parseManifest, templateTargets } from './manifest';
import { renderSwarmInstallation, type SwarmRenderInput } from './render-swarm';

const ID = '11111111-2222-4333-8444-555555555555';
const install = { id: ID, name: 'shop', project: 'as-shop' };
const SWARM_MANIFEST = `${WEB_MANIFEST}targets: [server, swarm]\n`;

function render(composeYaml: string, overrides: Partial<SwarmRenderInput> = {}) {
  const result = renderSwarmInstallation({
    manifest: webManifest(),
    composeYaml,
    values: [['DB_PASSWORD', 'p$ss']],
    context: webContext({ install }),
    owner: { module: 'application-store', ref: ID },
    attachNetworks: [],
    dependencyNetworks: {},
    ...overrides,
  });

  return { ...result, compose: parse(result.composeYaml) };
}

function lint(composeYaml: string, manifestYaml = SWARM_MANIFEST, composeSwarmYaml?: string) {
  return lintTemplateVersion(composeYaml, parseManifest(manifestYaml), {
    trusted: true,
    license: 'MIT',
    composeSwarmYaml,
  });
}

describe('targets of a template', () => {
  it('are single servers without the key; unknown and duplicate ones are refused', () => {
    expect(templateTargets(webManifest())).toEqual(['server']);
    expect(templateTargets(parseManifest(SWARM_MANIFEST))).toEqual(['server', 'swarm']);
    expect(() => parseManifest(`${WEB_MANIFEST}targets: [swarm, swarm]\n`)).toThrow('duplicate target');
    expect(() => parseManifest(`${WEB_MANIFEST}targets: []\n`)).toThrow();
    expect(() => parseManifest(`${WEB_MANIFEST}targets: [cluster]\n`)).toThrow();
  });
});

describe('lint for swarms', () => {
  it('accepts what is translated and keeps server-only versions out of it', () => {
    expect(isInstallable(lint(WEB_COMPOSE))).toBe(true);
    expect(lint(WEB_COMPOSE.replace('depends_on: [db]', 'pull_policy: always'), WEB_MANIFEST)).toEqual(
      lint(WEB_COMPOSE, WEB_MANIFEST),
    );
  });

  it.each([
    ['network_mode: "service:db"', 'network_mode'],
    ['devices: ["/dev/fuse"]', 'devices'],
    ['pull_policy: always', 'pull_policy'],
    ['group_add: ["1000"]', 'group_add'],
    ['security_opt: ["seccomp:unconfined"]', 'security_opt'],
    ['tmpfs: ["/tmp:mode=1777"]', 'tmpfs'],
    ['extra_hosts: ["host.docker.internal:host-gateway"]', 'host-gateway'],
    ['volumes: ["/var/run/docker.sock:/var/run/docker.sock"]', 'host paths'],
    ['restart: sometimes', 'restart'],
    ['env_file: .env', 'env_file'],
  ])('refuses %s', (line, text) => {
    const issues = lint(WEB_COMPOSE.replace('depends_on: [db]', line)).filter((issue) => issue.rule === 'swarm');

    expect(issues.map((issue) => issue.message).join()).toContain(text);
    expect(issues.every((issue) => issue.severity === 'error' && issue.service === 'web')).toBe(true);
  });

  it('refuses several replicas on a volume, host preparations, reserved keys and other sources', () => {
    const messages = lint(
      `${WEB_COMPOSE.replace('image: postgres:16-alpine', 'image: postgres:16-alpine\n    deploy: { replicas: 2 }')}
secrets: { a: { environment: DB_PASSWORD } }
networks: { back: { driver: bridge } }
`,
      SWARM_MANIFEST.replace(
        'env:',
        'requires: { host: [vm-max-map-count] }\nenv:\n  - { key: PATH }\n  - { key: UID }',
      ),
    )
      .filter((issue) => issue.rule === 'swarm')
      .map((issue) => issue.message)
      .join('\n');

    for (const part of ['exactly once', 'vm-max-map-count', 'PATH', 'UID', 'secrets', 'network back']) {
      expect(messages).toContain(part);
    }
  });

  it('checks compose.swarm.yaml with all rules and only accepts it with the target', () => {
    expect(lint(WEB_COMPOSE, WEB_MANIFEST, WEB_COMPOSE).map((issue) => issue.rule)).toContain('swarm');
    // The file for servers may use what a swarm cannot, when a file for swarms replaces it.
    expect(
      isInstallable(
        lint(WEB_COMPOSE.replace('depends_on: [db]', 'init: true\n    group_add: ["1"]'), SWARM_MANIFEST, WEB_COMPOSE),
      ),
    ).toBe(true);
    expect(
      lint(WEB_COMPOSE, SWARM_MANIFEST, WEB_COMPOSE.replace('  web:', '  other:')).map((issue) => issue.message),
    ).toContain('compose.swarm.yaml: http web: service web not found');
  });
});

describe('renderSwarmInstallation', () => {
  it('translates restart, start order, tmpfs and shared memory; keeps hardening and configs for the deployment', () => {
    const { compose } = render(`
x-common: &common { restart: unless-stopped }
services:
  web:
    <<: *common
    image: ghcr.io/acme/shop:2.0
    depends_on: { init: { condition: service_completed_successfully } }
    tmpfs: [/run, "/tmp:size=64m"]
    shm_size: 128mb
    security_opt: ["no-new-privileges:true"]
    configs: [{ source: conf, target: /etc/conf }]
  init: { image: "ghcr.io/acme/shop:2.0", restart: "no" }
  worker: { image: "ghcr.io/acme/shop:2.0", restart: "on-failure:3" }
  db: { image: "postgres:16-alpine", volumes: ["db_data:/data"] }
configs: { conf: { content: "a" } }
volumes: { db_data: {} }
`);

    expect(compose['x-common']).toBeUndefined();
    expect(compose.services.web).toMatchObject({
      deploy: { restart_policy: { condition: 'any', delay: '5s' } },
      security_opt: ['no-new-privileges:true'],
      volumes: [
        { type: 'tmpfs', target: '/run' },
        { type: 'tmpfs', target: '/tmp', tmpfs: { size: 64 * 1024 ** 2 } },
        { type: 'tmpfs', target: '/dev/shm', tmpfs: { size: 128 * 1024 ** 2 } },
      ],
    });

    for (const key of ['restart', 'depends_on', 'tmpfs', 'shm_size']) expect(compose.services.web[key]).toBeUndefined();

    expect(compose.services.init.deploy).toMatchObject({
      mode: 'replicated-job',
      restart_policy: { condition: 'on-failure' },
    });
    expect(compose.services.worker.deploy.restart_policy).toMatchObject({ condition: 'on-failure', max_attempts: 3 });
    // No restart policy, but nobody waits for its end: a service that keeps running.
    expect(compose.services.db.deploy.mode).toBeUndefined();
    expect(compose.configs.conf.content).toBe('a');
  });

  it('labels everything of the installation and returns the web routes instead of labels', () => {
    const { compose, routes, env, composeYaml } = render(WEB_COMPOSE);
    const host = `r${ID.replaceAll('-', '').slice(0, 24)}-web`;

    expect(routes).toEqual([{ name: 'web', fqdn: 'shop.abc.spirde.com', host, port: 8080 }]);
    expect(composeYaml).not.toContain('traefik');
    expect(compose.services.web.networks).toEqual({
      default: { aliases: ['as-shop-web'] },
      'decabill-web': { aliases: [host] },
    });
    expect(compose.networks['decabill-web']).toEqual({
      external: true,
      name: `decabill-swarm-web-${ID.replaceAll('-', '')}`,
    });
    expect(compose.services.web.deploy.labels['io.decabill.owner']).toBe('application-store');
    expect(compose.services.web.labels['io.decabill.owner-ref']).toBe(ID);
    expect(compose.volumes.db_data.labels['io.decabill.owner']).toBe('application-store');
    expect(compose.networks.default.labels['io.decabill.owner']).toBe('application-store');
    expect(composeYaml).not.toContain('p$ss');
    expect(env).toContain("DB_PASSWORD='p$ss'");

    // The customer's own stack: nobody leads visitors to it.
    const detached = render(WEB_COMPOSE, { owner: null });

    expect(detached.composeYaml).not.toMatch(/io\.decabill|decabill-web/);
    expect(detached.routes).toEqual([]);
  });

  it('takes networks of Decabill out of templates that were accepted before they were reserved', () => {
    const { compose, composeYaml } = render(
      `${WEB_COMPOSE.replace('image: postgres:16-alpine', 'image: postgres:16-alpine\n    networks: { default: {}, decabill-ingress: { aliases: [as-victim-web] }, decabill-web: {} }')}
networks: { decabill-ingress: {}, decabill-web: {} }
`,
    );

    expect(composeYaml).not.toContain('as-victim-web');
    expect(Object.keys(compose.services.db.networks)).toEqual(['default']);
    expect(Object.keys(compose.networks).sort()).toEqual(['decabill-web', 'default']);
  });

  it('publishes ports through the routing mesh and refuses addresses of a server', () => {
    const at = (mode: 'public' | 'localhost') =>
      render(WEB_COMPOSE, { context: webContext({ install, ports: { api: { mode, hostPort: 18080, address: '' } } }) });

    expect(at('public').compose.services.web.ports).toEqual([
      { target: 8080, published: 18080, protocol: 'tcp', mode: 'ingress' },
    ]);
    expect(() => at('localhost')).toThrow('does not exist in a swarm');
  });

  it('joins the network of a dependency instead of the bundled services, applies limits', () => {
    const { compose } = render(WEB_COMPOSE, {
      context: webContext({ install, dependencies: { postgres: { mode: 'app' } } }),
      dependencyNetworks: { postgres: 'as-pg_default' },
      attachNetworks: ['swarm-shared'],
      limits: { web: { cpus: 1, memoryBytes: 1024 ** 3, pids: null } },
    });

    expect(compose.services.db).toBeUndefined();
    expect(compose.volumes).toBeUndefined();
    expect(compose.networks['dep-postgres']).toEqual({ external: true, name: 'as-pg_default' });
    expect(compose.networks['ext-1']).toEqual({ external: true, name: 'swarm-shared' });
    expect(compose.services.web.deploy.resources.limits).toEqual({ cpus: '1', memory: '1G' });
    expect(compose.services.web.deploy.restart_policy.condition).toBe('any');
  });
});
