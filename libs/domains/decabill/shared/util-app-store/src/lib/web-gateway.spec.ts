import { parse } from 'yaml';

import {
  renderWebGateway,
  swarmWebNetworkName,
  webGatewayLabel,
  webGatewayProject,
  type WebRoute,
  webRouteHost,
} from './web-gateway';

const ID = '11111111-2222-4333-8444-555555555555';
const OTHER = '11111111-2222-4333-8444-666666666666';
const SWARM = 'aaaaaaaa-2222-4333-8444-555555555555';
const KEY = 'ab'.repeat(32);
const route: WebRoute = { name: 'web', fqdn: 'shop.example.com', host: webRouteHost(ID, 'web'), port: 8080 };
const api: WebRoute = {
  name: 'api',
  fqdn: 'api.example.com',
  host: webRouteHost(ID, 'api'),
  port: 80,
  pathPrefix: '/v1',
};
const text = (routes: WebRoute[], more: object = {}) =>
  renderWebGateway({ image: 'traefik:v3.8.3', installationId: ID, swarmId: SWARM, key: KEY, routes, ...more });
const render = (...routes: WebRoute[]) => {
  const compose = parse(text(routes));
  const gateway = compose.services['decabill-web-gateway'];

  return { compose, gateway, http: parse(Buffer.from(gateway.environment.ROUTES, 'base64').toString('utf8')).http };
};

describe('renderWebGateway', () => {
  it('leads the ingress of the server to the gateway, and the gateway to the service', () => {
    const { compose, gateway, http } = render(route, api);
    const own = `swarm-${ID.replaceAll('-', '')}`;

    expect(gateway.labels[`traefik.http.routers.${own}-web.rule`]).toBe('Host(`shop.example.com`)');
    expect(gateway.labels[`traefik.http.routers.${own}-web.tls.certresolver`]).toBe('letsencrypt');
    expect(http.services.web.loadBalancer.servers).toEqual([{ url: `http://${route.host}:8080` }]);
    expect(compose.networks).toEqual({
      ingress: { external: true, name: 'decabill-ingress' },
      overlay: { external: true, name: swarmWebNetworkName(ID) },
    });
    // Docker on a worker cannot start a container whose first network is one of the swarm.
    expect(gateway.networks).toEqual({ ingress: { priority: 1 }, overlay: {} });
  });

  it('only answers requests of the ingress, and keeps the proof to itself', () => {
    const { gateway, http } = render(route, api);

    for (const { rule, middlewares } of Object.values<{ rule: string; middlewares: string[] }>(http.routers)) {
      expect(rule).toContain(`&& Header(\`X-Decabill-Gateway\`, \`${KEY}\`)`);
      expect(middlewares).toEqual(['proof']);
    }

    // The list of client addresses is that of the ingress, as on a single server.
    expect(gateway.command).toContain('--entrypoints.web.forwardedheaders.notappendxforwardedfor=true');
    expect(http.middlewares.proof.headers.customRequestHeaders).toEqual({ 'X-Decabill-Gateway': '', Forwarded: '' });
    expect(
      Object.entries(gateway.labels).filter(([key, value]) => key.includes('customrequestheaders') && value === KEY),
    ).toHaveLength(1);
  });

  it('is a small container without rights, ports or an interface to manage it', () => {
    const { gateway } = render(route);

    expect(gateway).toMatchObject({
      cap_drop: ['ALL'],
      user: '65532:65532',
      security_opt: ['no-new-privileges:true'],
      read_only: true,
      sysctls: { 'net.ipv4.ip_forward': '0' },
      deploy: { resources: { limits: { memory: '128M' } } },
    });
    expect(gateway.ports).toBeUndefined();
    expect(gateway.volumes).toBeUndefined();
    expect(gateway.command.join(' ')).not.toMatch(/api|ping|metrics/);
  });

  it('is the same for the same routes in any order, and refuses two that are equal', () => {
    expect(text([route, api])).toBe(text([api, route]));
    expect(() => text([route, route])).toThrow('Duplicate');
    expect(() => text([route, { ...route, name: 'api', host: api.host }])).toThrow('Duplicate');
  });

  it('names nothing like that of another application', () => {
    for (const name of [swarmWebNetworkName, webGatewayProject, (id: string) => webRouteHost(id, 'web')]) {
      expect(name(ID)).not.toBe(name(OTHER.replace('11111111', '21111111')));
    }

    // Endpoints may contain hyphens as well: the id in front has a fixed length.
    expect(webRouteHost(ID, 'a-b')).toMatch(/^r[0-9a-f]{24}-a-b$/);
    expect(webRouteHost(ID, 'a'.repeat(32)).length).toBeLessThanOrEqual(63);
    expect(webGatewayLabel(SWARM)).toMatch(/^[0-9a-f]{32}$/);
    expect(() => swarmWebNetworkName('shop')).toThrow('Invalid id');
  });

  it.each<[string, Partial<WebRoute>]>([
    ['a rule in the hostname', { fqdn: 'a.com`) || Host(`b.com' }],
    ['an interpolated hostname', { fqdn: '${X}.example.com' }],
    ['a line break in the name', { name: 'a\nb' }],
    ['another address as service', { host: 'as-a:80/@evil' }],
    ['the service of another application', { host: webRouteHost(SWARM, 'web') }],
    ['a rule in the path', { pathPrefix: '/a`) || Path(`/' }],
    ['a port out of range', { port: 70000 }],
  ])('refuses %s', (_, change) => {
    expect(() => text([{ ...route, ...change }])).toThrow('Invalid');
  });

  it('refuses a key or an image that could bring something along', () => {
    expect(() => text([route], { key: 'x`' })).toThrow('Invalid key');
    expect(() => text([route], { image: 'a b' })).toThrow('Invalid image');
  });
});
