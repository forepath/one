import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { Journal } from './journal.mjs';
import { Sessions } from './sessions.mjs';
import { State } from './state.mjs';

const answer = (status, body, cookie) => ({
  ok: status < 400,
  status,
  headers: new Headers({
    'content-type': 'application/json',
    ...(cookie
      ? { 'set-cookie': `__Host-fp_session=${cookie}; Path=/; Secure` }
      : {}),
  }),
  text: async () => JSON.stringify(body),
  json: async () => body,
});
const signedIn = (token, cookie) =>
  answer(
    200,
    { access_token: token, expires_in: 900, csrf_token: `csrf-${token}` },
    cookie,
  );

function createSessions(respond) {
  const state = new State(mkdtempSync(join(tmpdir(), 'e2e-')));
  const journal = new Journal(state);
  const clock = { now: 1_000_000 };
  const requests = [];
  const statements = [];
  const sessions = new Sessions(state, journal, {
    now: () => clock.now,
    sql: async (_container, sql, values) => statements.push({ sql, values }),
    request: async (address, options = {}) => {
      const request = {
        path: new URL(address).pathname,
        headers: options.headers,
        body: options.body && JSON.parse(options.body),
      };

      requests.push(request);

      return respond(request, requests.length, clock);
    },
  });

  return { sessions, journal, clock, requests, statements };
}

test('creates a user, signs in with the code from the email and reuses the session', async () => {
  const { sessions, journal, requests, statements } = createSessions(
    ({ path, body }, _count, clock) => {
      if (path.endsWith('/search')) {
        return answer(200, {
          items: [
            {
              Created: new Date(clock.now).toISOString(),
              Content: { Headers: {}, Body: 'Code\nA1B2C3' },
            },
          ],
        });
      }

      return body.code
        ? signedIn('t1', 'c1')
        : answer(401, { code: 'LOGIN_2FA_REQUIRED' });
    },
  );
  const session = await sessions.create({
    product: 'decabill',
    role: 'admin',
    tenant: 'acme',
  });

  assert.equal(requests.at(-1).body.code, 'A1B2C3');
  assert.equal(requests[0].headers['x-tenant'], 'acme');
  assert.notEqual(statements[0].values.hash, session.password);
  assert.deepEqual(
    journal.list().map(({ kind, id }) => [kind, id]),
    [['user', session.id]],
  );

  const count = requests.length;

  assert.equal((await sessions.use(session.name)).token, 't1');
  assert.equal(requests.length, count);
  assert.ok(!JSON.stringify(sessions.list()).includes(session.password));
});

test('renews a session that ends soon, with the cookie that the browser got last', async () => {
  const { sessions, clock, requests } = createSessions(({ path }) =>
    path.endsWith('/refresh') ? signedIn('t2', 'c3') : signedIn('t1', 'c1'),
  );
  const { name } = await sessions.create({ product: 'agenstra' });

  sessions.updateFromBrowser(name, { cookie: 'c2', csrf: 'from browser' });
  clock.now += 880_000;

  const session = await sessions.use(name);

  assert.deepEqual([session.token, session.cookie], ['t2', 'c3']);
  assert.equal(requests.at(-1).headers.cookie, '__Host-fp_session=c2');
  assert.equal(requests.at(-1).headers['x-csrf-token'], 'from browser');
  assert.equal(requests.at(-1).headers['x-tenant'], undefined);
});

test('takes a new user instead of waiting when one is blocked', async () => {
  const { sessions, journal, requests } = createSessions((_request, count) =>
    count === 1
      ? answer(429, { code: 'AUTH_THROTTLED' })
      : signedIn('t1', 'c1'),
  );

  await sessions.create({ product: 'agenstra' });

  assert.notEqual(requests[0].body.email, requests[1].body.email);
  assert.equal(journal.list().length, 2);
});

test('removes exactly the user that it created', async () => {
  const { sessions, statements } = createSessions(() => signedIn('t1', 'c1'));
  const { name, id, email, product } = await sessions.create({
    product: 'agenstra',
  });

  await sessions.remove({ id, email, product });

  assert.deepEqual(statements.at(-1).values, { id, email });
  await assert.rejects(sessions.use(name), /no session/);
});

test('refuses other roles', async () => {
  const { sessions } = createSessions(() => signedIn('t1', 'c1'));

  await assert.rejects(
    sessions.create({ product: 'agenstra', role: 'root' }),
    /Unknown role/,
  );
});
