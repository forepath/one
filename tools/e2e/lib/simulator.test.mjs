import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  createCertificate,
  createComposeOverride,
  Simulator,
} from './simulator.mjs';

const createSimulator = () =>
  new Simulator({
    state: { servers: [] },
    routes: {
      'POST /v1/servers': ({ body, state }) => {
        const server = { id: state.servers.length + 1, name: body.name };

        state.servers.push(server);

        return { status: 201, body: { server } };
      },
      'GET /v1/servers/:id': ({ params, state }) =>
        state.servers.find(({ id }) => String(id) === params.id) ?? {
          status: 404,
          body: { error: 'not found' },
        },
      'GET /v1/health.txt': () => 'ok',
      'GET /v1/broken': () => {
        throw new Error('broken');
      },
    },
  });

test('keeps what was created, and remembers the requests', async () => {
  const simulator = createSimulator();
  const base = `http://127.0.0.1:${await simulator.listen()}`;
  const created = await fetch(`${base}/v1/servers`, {
    method: 'POST',
    body: '{"name":"web"}',
  });

  assert.equal(created.status, 201);
  assert.deepEqual(
    await (await fetch(`${base}/v1/servers/1?full=yes`)).json(),
    { id: 1, name: 'web' },
  );
  assert.equal((await fetch(`${base}/v1/servers/2`)).status, 404);
  assert.equal(await (await fetch(`${base}/v1/health.txt`)).text(), 'ok');
  assert.equal((await fetch(`${base}/v1/broken`)).status, 500);
  assert.deepEqual(simulator.requests[1].query, { full: 'yes' });
  await simulator.stop();
});

test('does not hide a request that it does not know', async () => {
  const simulator = createSimulator();
  const answer = await simulator.handle({
    method: 'GET',
    url: '/v1/healthXtxt',
    text: '',
  });

  assert.equal(answer.status, 501);
  assert.equal(simulator.requests[0].isUnknown, true);
});

test('answers under the name of the other system', async () => {
  const simulator = createSimulator();
  const { key, cert } = createCertificate(mkdtempSync(join(tmpdir(), 'e2e-')), [
    'api.provider.test',
  ]);
  const port = await simulator.listen({ tls: { key, cert } });
  const status = await new Promise((resolve, reject) =>
    httpsRequest(
      {
        host: '127.0.0.1',
        port,
        path: '/v1/health.txt',
        servername: 'api.provider.test',
        ca: cert,
        headers: { host: 'api.provider.test' },
      },
      (answer) => {
        answer.resume();
        resolve(answer.statusCode);
      },
    )
      .on('error', reject)
      .end(),
  );

  assert.equal(status, 200);
  assert.equal(simulator.requests[0].host, 'api.provider.test');
  await simulator.stop();
});

test('joins the network of the backend under the names of the other systems', () => {
  const text = createComposeOverride({
    workspace: '/repo',
    file: 'provider.mjs',
    services: ['api', 'worker'],
    network: 'billing-network',
    hosts: ['api.provider.test'],
    image: 'sha256:1',
    certificate: '/state/certificate',
  });

  assert.equal(text.match(/NODE_EXTRA_CA_CERTS/g).length, 2);
  assert.match(
    text,
    /billing-network: \{ aliases: \["api\.provider\.test"\] \}/,
  );
  assert.match(text, /"\/workspace\/\.e2e\/cases\/provider\.mjs"/);
  assert.doesNotMatch(text, /"\/repo:/);
});
