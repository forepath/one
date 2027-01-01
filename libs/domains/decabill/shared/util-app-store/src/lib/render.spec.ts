import { parse } from 'yaml';

import { WEB_COMPOSE, webContext, webManifest } from './__fixtures__';
import { parseEnvFile } from './env-file';
import { renderInstallation } from './render';
import { renderSwarmInstallation } from './render-swarm';
import type { AppLimitOverrides } from './resources';

describe('renderInstallation', () => {
  const base = {
    manifest: webManifest(),
    composeYaml: WEB_COMPOSE,
    values: [
      ['DB_PASSWORD', 'p$ss'],
      ['PUBLIC_URL', 'https://shop.abc.spirde.com'],
    ] as Array<[string, string]>,
    context: webContext(),
    owner: { module: 'application-store', ref: 'inst-1' },
    role: 'app' as const,
    attachNetworks: [] as string[],
    dependencyNetworks: {},
  };

  it('adds aliases, ingress labels and owner labels; keeps values in the .env file', () => {
    const result = renderInstallation(base);
    const compose = parse(result.composeYaml);

    expect(compose.services.web.networks.default.aliases).toEqual(['as-shop-web']);
    expect(compose.services.web.networks['decabill-ingress']).toEqual({});
    expect(compose.services.web.labels['traefik.http.routers.as-shop-web.rule']).toBe('Host(`shop.abc.spirde.com`)');
    expect(compose.services.web.labels['io.decabill.owner']).toBe('application-store');
    expect(compose.volumes.db_data.labels['io.decabill.owner-ref']).toBe('inst-1');
    expect(compose.networks['decabill-ingress']).toEqual({ external: true, name: 'decabill-ingress' });
    expect(compose.services.web.ports).toBeUndefined();
    expect(result.composeYaml).not.toContain('p$ss');
    expect(parseEnvFile(result.env).get('DB_PASSWORD')).toBe('p$ss');
    expect(result.env).toContain("DB_PASSWORD='p$ss'");
  });

  it('applies the suggested limits, the overrides, or none for older installations', () => {
    const composeYaml = WEB_COMPOSE.replace(
      /^( {2}web:\n)/m,
      '$1    deploy: { resources: { limits: { cpus: "0.5", memory: 256M }, reservations: { memory: 64M } } }\n',
    );
    const deployOf = (limits?: AppLimitOverrides) =>
      parse(renderInstallation({ ...base, composeYaml, ...(limits ? { limits } : {}) }).composeYaml).services.web
        .deploy;

    expect(deployOf({}).resources).toEqual({
      limits: { cpus: '0.5', memory: '256M' },
      reservations: { memory: '64M' },
    });
    expect(deployOf({ web: { cpus: null, memoryBytes: 1024 ** 3, pids: 200 } }).resources.limits).toEqual({
      memory: '1G',
      pids: 200,
    });
    expect(deployOf().resources).toEqual({ reservations: { memory: '64M' } });
  });

  it('publishes ports as chosen', () => {
    const at = (mode: 'localhost' | 'address' | 'public') =>
      parse(
        renderInstallation({
          ...base,
          context: webContext({ ports: { api: { mode, hostPort: 18080, address: '10.0.0.5' } } }),
        }).composeYaml,
      ).services.web.ports[0];

    expect(at('localhost')).toEqual({
      target: 8080,
      published: '18080',
      protocol: 'tcp',
      host_ip: '127.0.0.1',
    });
    expect(at('address').host_ip).toBe('10.0.0.5');
    expect(at('public').host_ip).toBeUndefined();
  });

  it('publishes a range of ports one by one with the same numbers', () => {
    const manifest = webManifest();
    const [api] = manifest.ports;
    const ports = parse(
      renderInstallation({
        ...base,
        manifest: { ...manifest, ports: [{ ...api!, target: 10000, protocol: 'udp', count: 3 }] },
        context: webContext({ ports: { api: { mode: 'address', hostPort: 10000, address: '10.0.0.5' } } }),
      }).composeYaml,
    ).services.web.ports;

    expect(ports).toHaveLength(3);
    expect(ports[2]).toEqual({ target: 10002, published: '10002', protocol: 'udp', host_ip: '10.0.0.5' });
  });

  it('removes bundled dependencies satisfied by another installation and joins its network', () => {
    const compose = parse(
      renderInstallation({
        ...base,
        context: webContext({ dependencies: { postgres: { mode: 'app', outputs: {} } } }),
        dependencyNetworks: { postgres: 'as-db_default' },
        attachNetworks: ['overlay-net'],
      }).composeYaml,
    );

    expect(compose.services.db).toBeUndefined();
    expect(compose.volumes).toBeUndefined();
    expect(compose.services.web.depends_on).toBeUndefined();
    expect(compose.networks['dep-postgres']).toEqual({ external: true, name: 'as-db_default' });
    expect(compose.networks['ext-1']).toEqual({ external: true, name: 'overlay-net' });
    expect(Object.keys(compose.services.web.networks)).toEqual([
      'default',
      'decabill-ingress',
      'dep-postgres',
      'ext-1',
    ]);
  });

  it('marks services with a fingerprint of their config files, so that changed settings recreate them', () => {
    const composeYaml =
      `${WEB_COMPOSE}\nconfigs:\n  web_conf:\n    content: |\n      password=\${DB_PASSWORD}\n`.replace(
        /^( {2}web:\n)/m,
        '$1    configs:\n      - source: web_conf\n        target: /etc/web.conf\n',
      );
    const label = (over: Partial<typeof base> = {}, service = 'web') =>
      parse(renderInstallation({ ...base, composeYaml, ...over }).composeYaml).services[service].labels?.[
        'io.decabill.configs'
      ];
    const values = (password: string, url = 'https://shop.abc.spirde.com'): Array<[string, string]> => [
      ['DB_PASSWORD', password],
      ['PUBLIC_URL', url],
    ];

    expect(label()).toMatch(/^[0-9a-f]{32}$/);
    expect(label({ values: values('p$ss') })).toBe(label());
    expect(label({ values: values('p$ss', 'https://other.example') })).toBe(label());
    expect(label({ values: values('changed') })).not.toBe(label());
    expect(label({ composeYaml: composeYaml.replace('password=', 'secret=') })).not.toBe(label());
    expect(label({ owner: { module: 'application-store', ref: 'inst-2' } })).not.toBe(label());
    expect(label({}, 'db')).toBeUndefined();
    expect(label({ composeYaml: WEB_COMPOSE })).toBeUndefined();
  });

  it.each([
    ['service', WEB_COMPOSE.replace('\n  web:', '\n  As-victim-web: { image: x }\n  web:')],
    ['hostname', WEB_COMPOSE.replace('\n  web:', '\n  web:\n    hostname: as-victim-web')],
    ['hostname', WEB_COMPOSE.replace('\n  web:', '\n  web:\n    hostname: "{{.Node.Hostname}}"')],
    [
      'alias',
      WEB_COMPOSE.replace('\n  web:', '\n  web:\n    networks: { default: { aliases: [DECABILL-web-gateway] } }'),
    ],
  ])('never renders a name of another application: %s', (key, composeYaml) => {
    expect(() => renderInstallation({ ...base, composeYaml })).toThrow(`the ${key}`);
    expect(() => renderSwarmInstallation({ ...base, composeYaml })).toThrow(`the ${key}`);
  });

  it('renders detached projects without owner labels and refuses unsafe names', () => {
    const detached = parse(renderInstallation({ ...base, owner: null }).composeYaml);

    expect(detached.services.web.labels['io.decabill.owner']).toBeUndefined();
    expect(() =>
      renderInstallation({ ...base, context: webContext({ http: { web: { fqdn: 'x`) || Host(`evil' } } }) }),
    ).toThrow('Invalid hostname');
    expect(() => renderInstallation({ ...base, attachNetworks: ['bad name'] })).toThrow('Invalid network');
  });
});
