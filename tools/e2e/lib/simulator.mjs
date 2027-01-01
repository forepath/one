import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { join } from 'node:path';

const MAX_BODY = 5_000_000;

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    request.on('data', (chunk) => {
      size += chunk.length;

      if (size > MAX_BODY)
        request.destroy(new Error('The request is too large'));
      else chunks.push(chunk);
    });
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Plays another system, such as a cloud provider, a registrar or a payment provider. So nothing is ordered and nothing
 * costs money. Everything is in memory.
 *
 * A route is `'GET /v1/servers/:id': ({ params, query, body, state }) => answer`. The answer is the body, or
 * `{ status, body, headers }`. A request without a route gets 501, and both are in `requests`.
 */
export class Simulator {
  constructor({ routes, state = {} }) {
    this.state = state;
    this.requests = [];
    this.routes = Object.entries(routes).map(([route, answer]) => {
      const [method, path] = route.split(' ');
      const names = [...path.matchAll(/:(\w+)/g)].map(([, name]) => name);
      const pattern = new RegExp(
        `^${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:\w+/g, '([^/]+)')}$`,
      );

      return { method, pattern, names, answer };
    });
  }

  async handle({ method, url, host, text }) {
    const { pathname, searchParams } = new URL(url, 'http://simulator');
    const request = {
      method,
      path: pathname,
      host,
      query: Object.fromEntries(searchParams),
      body: parse(text),
    };

    this.requests.push(request);

    for (const { method: expected, pattern, names, answer } of this.routes) {
      const match = expected === method && pattern.exec(pathname);

      if (match) {
        const params = Object.fromEntries(
          names.map((name, index) => [
            name,
            decodeURIComponent(match[index + 1]),
          ]),
        );
        const result = await answer({ ...request, params, state: this.state });

        return Number.isInteger(result?.status) && 'body' in result
          ? result
          : { status: 200, body: result };
      }
    }

    request.isUnknown = true;

    return {
      status: 501,
      body: { error: `The simulator does not know ${method} ${pathname}` },
    };
  }

  /** With `tls`, real clients can use it under the name of the other system. Port 0 takes a free one. */
  async listen({ port = 0, host = '127.0.0.1', tls } = {}) {
    const listener = async (request, response) => {
      try {
        const {
          status,
          body,
          headers = {},
        } = await this.handle({
          method: request.method,
          url: request.url,
          host: request.headers.host,
          text: await readBody(request),
        });
        const isText = typeof body === 'string';

        response.writeHead(status, {
          'content-type': isText ? 'text/plain' : 'application/json',
          ...headers,
        });
        response.end(
          body === undefined || body === null
            ? ''
            : isText
              ? body
              : JSON.stringify(body),
        );
      } catch (error) {
        response.writeHead(500, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: error.message }));
      }
    };

    this.server = tls
      ? createHttpsServer(tls, listener)
      : createHttpServer(listener);
    await new Promise((resolve, reject) =>
      this.server.once('error', reject).listen(port, host, resolve),
    );

    return this.server.address().port;
  }

  async stop() {
    await new Promise((resolve) =>
      this.server ? this.server.close(resolve) : resolve(),
    );
  }
}

/** A certificate for the names of the other systems. Only containers that get the file trust it. */
export function createCertificate(folder, hosts) {
  const files = {
    key: join(folder, 'key.pem'),
    cert: join(folder, 'cert.pem'),
  };

  mkdirSync(folder, { recursive: true, mode: 0o700 });

  if (!existsSync(files.cert)) {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '30',
        '-subj',
        '/CN=e2e simulator',
        '-keyout',
        files.key,
        '-out',
        files.cert,
        '-addext',
        `subjectAltName=${hosts.map((host) => `DNS:${host}`).join(',')}`,
      ],
      { stdio: 'pipe' },
    );
  }

  return { key: readFileSync(files.key), cert: readFileSync(files.cert) };
}

/**
 * Compose file that puts the simulator into the network of a local backend, under the names of the other systems.
 * Adding it restarts the backend, so the person or agent who owns the containers does that. The container only sees the
 * tools and the cases, no settings of the workspace.
 */
export function createComposeOverride({
  workspace,
  file,
  services,
  network,
  hosts,
  image,
  certificate,
}) {
  const quote = (text) => JSON.stringify(text);
  const trust = services.map(
    (service) =>
      `  ${service}:\n    environment: { NODE_EXTRA_CA_CERTS: /certificate/cert.pem }\n    volumes: [${quote(`${certificate}/cert.pem:/certificate/cert.pem:ro`)}]\n`,
  );

  return `services:
${trust.join('')}  e2e-simulator:
    image: ${quote(image)}
    container_name: e2e-simulator
    user: '0'
    entrypoint: ['node', ${quote(`/workspace/.e2e/cases/${file}`)}]
    environment: { E2E_SIMULATOR_PORT: '443', E2E_SIMULATOR_CERTIFICATE: /certificate }
    volumes:
      - ${quote(`${workspace}/tools/e2e:/workspace/tools/e2e:ro`)}
      - ${quote(`${workspace}/.e2e/cases:/workspace/.e2e/cases:ro`)}
      - ${quote(`${certificate}:/certificate:ro`)}
    networks: { ${network}: { aliases: [${hosts.map(quote).join(', ')}] } }
`;
}
