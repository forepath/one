import { stringify } from 'yaml';

import { APP_STORE_MODULE_KEY, INGRESS_NETWORK_NAME, OWNER_LABEL, OWNER_REF_LABEL } from './constants';
import { HOSTNAME_PATTERN } from './render';

/**
 * Web gateway of an application in a swarm: a small Traefik beside the shared ingress of the entry server. It joins the
 * ingress network of the server (where the ingress finds it by its labels, like every other application) and an overlay
 * network that only the HTTP services of its application share with it.
 *
 * One per application: Docker gives services their short name on every network they join, so applications on one common
 * network would answer for each other. It also means that a change, or a mistake, only touches the application it
 * belongs to. The ingress itself never joins an overlay network: a container on one does not start while the managers of
 * the swarm do not answer, and would take every web address of the server down with it.
 */

const GATEWAY_PORT = 8080;
/** Not `gateway`: this is a name on the network of the application, which may have a service of that name. */
const GATEWAY_SERVICE = 'decabill-web-gateway';
/** It only passes requests on: Go tidies up early, and far below the limit of the container. */
const GATEWAY_MEMORY_TARGET = '40MiB';
const GATEWAY_LIMITS = { cpus: '1', memory: '128M', pids: 256 };
const ROUTES_FILE = '/run/routes.yaml';

/** Marks the gateways of a swarm. */
export const WEB_GATEWAY_LABEL = 'io.decabill.web-gateway';
/**
 * The ingress proves with this header that a request came through it. Everything else on the networks of the gateway
 * could claim any client address.
 */
const PROOF_HEADER = 'X-Decabill-Gateway';

export interface WebRoute {
  /** Name of the endpoint. */
  name: string;
  fqdn: string;
  pathPrefix?: string;
  /** DNS name of the service on the network of the gateway (see {@link webRouteHost}). */
  host: string;
  port: number;
}

/** Everything that ends up in a rule or an address of Traefik is checked here again, whoever built the route. */
const ROUTE_NAME_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;
const PATH_PATTERN = /^\/[A-Za-z0-9._~/-]{0,127}$/;
const IMAGE_PATTERN = /^[a-z0-9][A-Za-z0-9._:/@-]{0,255}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEY_PATTERN = /^[0-9a-f]{32,128}$/;

function compact(id: string): string {
  if (!UUID_PATTERN.test(id)) throw new Error(`Invalid id ${id}`);

  return id.replaceAll('-', '');
}

/** Network between the HTTP services of an installation and its gateway. */
export function swarmWebNetworkName(installationId: string): string {
  return `decabill-swarm-web-${compact(installationId)}`;
}

/** Compose project of the gateway: without the prefix of installations, so no installation can have the name. */
export function webGatewayProject(installationId: string): string {
  return `decabill-web-${compact(installationId)}`;
}

/**
 * Name of the service behind an endpoint. The gateway looks for it on the ingress network of the server too: the id
 * keeps any other container from having it. At most 63 characters, the limit of a DNS label.
 */
export function webRouteHost(installationId: string, endpoint: string): string {
  return `r${compact(installationId).slice(0, 24)}-${endpoint}`;
}

/** Value of {@link WEB_GATEWAY_LABEL}. */
export function webGatewayLabel(swarmId: string): string {
  return compact(swarmId);
}

function checked(route: WebRoute, installationId: string): WebRoute {
  if (!ROUTE_NAME_PATTERN.test(route.name)) throw new Error(`Invalid route ${route.name}`);

  if (!HOSTNAME_PATTERN.test(route.fqdn)) throw new Error(`Invalid hostname ${route.fqdn}`);

  if (route.host !== webRouteHost(installationId, route.name)) throw new Error(`Invalid service ${route.host}`);

  if (route.pathPrefix !== undefined && !PATH_PATTERN.test(route.pathPrefix)) {
    throw new Error(`Invalid path ${route.pathPrefix}`);
  }

  if (!Number.isInteger(route.port) || route.port < 1 || route.port > 65535) {
    throw new Error(`Invalid port ${route.port}`);
  }

  return route;
}

function ruleOf(route: WebRoute): string {
  return route.pathPrefix
    ? `Host(\`${route.fqdn}\`) && PathPrefix(\`${route.pathPrefix}\`)`
    : `Host(\`${route.fqdn}\`)`;
}

function twice(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

export interface WebGatewayInput {
  /** The Traefik image the ingress of the server runs. */
  image: string;
  installationId: string;
  swarmId: string;
  /** Secret the ingress sends along. */
  key: string;
  routes: readonly WebRoute[];
}

/** Compose file of the gateway. */
export function renderWebGateway(input: WebGatewayInput): string {
  if (!IMAGE_PATTERN.test(input.image)) throw new Error(`Invalid image ${input.image}`);

  if (!KEY_PATTERN.test(input.key)) throw new Error('Invalid key of the web gateway');

  const routes = input.routes
    .map((route) => checked(route, input.installationId))
    .sort((a, b) => (a.name < b.name ? -1 : 1));

  if (twice(routes.map(({ name }) => name)) || twice(routes.map(ruleOf))) throw new Error('Duplicate route');

  // The names in the ingress belong to all applications of the server.
  const own = `swarm-${compact(input.installationId)}`;
  const labels: Record<string, string> = {
    [OWNER_LABEL]: APP_STORE_MODULE_KEY,
    [OWNER_REF_LABEL]: input.installationId,
    [WEB_GATEWAY_LABEL]: webGatewayLabel(input.swarmId),
    'traefik.enable': 'true',
    'traefik.docker.network': INGRESS_NETWORK_NAME,
    [`traefik.http.services.${own}.loadbalancer.server.port`]: String(GATEWAY_PORT),
    [`traefik.http.middlewares.${own}.headers.customrequestheaders.${PROOF_HEADER}`]: input.key,
  };
  const routers: Record<string, unknown> = {};
  const services: Record<string, unknown> = {};

  for (const route of routes) {
    const router = `traefik.http.routers.${own}-${route.name}`;

    labels[`${router}.rule`] = ruleOf(route);
    labels[`${router}.entrypoints`] = 'websecure';
    labels[`${router}.tls`] = 'true';
    labels[`${router}.tls.certresolver`] = 'letsencrypt';
    labels[`${router}.middlewares`] = own;
    labels[`${router}.service`] = own;
    routers[route.name] = {
      rule: `${ruleOf(route)} && Header(\`${PROOF_HEADER}\`, \`${input.key}\`)`,
      entryPoints: ['web'],
      middlewares: ['proof'],
      service: route.name,
    };
    services[route.name] = { loadBalancer: { servers: [{ url: `http://${route.host}:${route.port}` }] } };
  }

  // The application does not get to see the key, nor an address the visitor claims: Traefik passes `Forwarded` on as is.
  const middlewares = { proof: { headers: { customRequestHeaders: { [PROOF_HEADER]: '', Forwarded: '' } } } };
  const dynamic = stringify({ http: { routers, services, middlewares } }, { lineWidth: 0 });
  const compose = {
    services: {
      [GATEWAY_SERVICE]: {
        image: input.image,
        // Compose does not put configs from the file into a container with a read-only file system.
        entrypoint: ['/bin/sh', '-c', `printf %s "$$ROUTES" | base64 -d > ${ROUTES_FILE} && exec traefik "$$@"`, '--'],
        command: [
          `--entrypoints.web.address=:${GATEWAY_PORT}`,
          // Only requests of the ingress get past the rules; it sets the address of the client and drops claimed ones.
          '--entrypoints.web.forwardedheaders.insecure=true',
          // Applications get the same list as on a single server: an address more, and those that count would be wrong.
          '--entrypoints.web.forwardedheaders.notappendxforwardedfor=true',
          '--entrypoints.web.transport.respondingtimeouts.readtimeout=0',
          `--providers.file.filename=${ROUTES_FILE}`,
          '--providers.file.watch=false',
          '--global.checknewversion=false',
          '--log.level=WARN',
        ],
        environment: { GOMEMLIMIT: GATEWAY_MEMORY_TARGET, ROUTES: Buffer.from(dynamic, 'utf8').toString('base64') },
        // The one of the server first: a worker only finds a network of the swarm when it is joined as a further one.
        networks: { ingress: { priority: 1 }, overlay: {} },
        user: '65532:65532',
        read_only: true,
        tmpfs: ['/run:size=1m,mode=1777'],
        cap_drop: ['ALL'],
        security_opt: ['no-new-privileges:true'],
        // It answers requests; it is no router between its two networks.
        sysctls: { 'net.ipv4.ip_forward': '0' },
        deploy: { resources: { limits: GATEWAY_LIMITS } },
        restart: 'unless-stopped',
        labels,
      },
    },
    networks: {
      ingress: { external: true, name: INGRESS_NETWORK_NAME },
      overlay: { external: true, name: swarmWebNetworkName(input.installationId) },
    },
  };

  return `# Managed by the Decabill Application Store: web addresses of an application in a swarm.\n${stringify(compose, { aliasDuplicateObjects: false, lineWidth: 0 })}`;
}
