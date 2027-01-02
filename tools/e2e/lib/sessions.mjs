import { randomBytes, randomUUID } from 'node:crypto';

import bcrypt from 'bcrypt';

import { Api, ApiError } from './api.mjs';
import { query } from './database.mjs';
import { Mailbox } from './mailbox.mjs';
import { productOf } from './products.mjs';

const FILE = 'sessions.json';
const ROLES = ['user', 'manager', 'admin'];
const RENEW_BEFORE_MS = 60_000;
const COOKIE = '__Host-fp_session';

const readCookie = (headers) =>
  headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith(`${COOKIE}=`))
    ?.split(';')[0]
    .slice(COOKIE.length + 1);

/**
 * Temporary users of the local applications and their sessions. One sign-in serves the API and the browser. A user who
 * is blocked after too many sign-ins is replaced by a new one, because waiting takes up to an hour.
 */
export class Sessions {
  constructor(
    state,
    journal,
    { request = fetch, sql = query, now = Date.now } = {},
  ) {
    Object.assign(this, { state, journal, request, sql, now });
  }

  list() {
    return Object.values(this.state.read(FILE, {})).map(
      ({ name, product, role, tenant, email }) => ({
        name,
        product,
        role,
        tenant,
        email,
      }),
    );
  }

  /** Creates a user with a confirmed email address and signs in. */
  async create({ product, role = 'user', tenant = 'default' }) {
    if (!ROLES.includes(role))
      throw new Error(`Unknown role "${role}". Use ${ROLES.join(', ')}`);

    const { database } = productOf(product);
    const id = randomUUID();
    const name = `${product}-${role}-${id.slice(0, 8)}`;
    const session = {
      name,
      product,
      role,
      tenant,
      id,
      email: `${name}@e2e.test`,
      password: randomBytes(18).toString('base64url'),
    };

    // First the journal: whatever happens next, the user gets removed
    this.journal.add({ kind: 'user', product, id, email: session.email });
    await this.sql(
      database,
      `INSERT INTO users (id, tenant_id, email, password_hash, role, email_confirmed_at)
       VALUES (:'id', :'tenant', :'email', :'hash', :'role', now())`,
      {
        id,
        tenant,
        email: session.email,
        hash: await bcrypt.hash(session.password, 10),
        role,
      },
    );

    return await this.signIn(session);
  }

  /** A session that is ready for requests, with a new access token if the last one ends soon. */
  async use(name) {
    const session = this.state.read(FILE, {})[name];

    if (!session)
      throw new Error(`There is no session "${name}". Create one first`);
    if (session.expiresAt - this.now() > RENEW_BEFORE_MS) return session;

    try {
      const answer = await this.api(session).call(
        'POST',
        '/auth/refresh',
        {},
        {
          cookie: `${COOKIE}=${session.cookie}`,
          origin: productOf(session.product).console,
          'x-csrf-token': session.csrf,
        },
      );

      return this.remember(session, answer);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;

      return await this.signIn(session);
    }
  }

  /** The browser renews the session as well, and every renewal changes the cookie. */
  updateFromBrowser(name, { cookie, csrf }) {
    const sessions = this.state.read(FILE, {});

    this.state.write(FILE, {
      ...sessions,
      [name]: { ...sessions[name], cookie, csrf },
    });
  }

  api(session) {
    return new Api(productOf(session.product).api, {
      request: this.request,
      headers: {
        ...(productOf(session.product).tenants
          ? { 'x-tenant': session.tenant }
          : {}),
        ...(session.token ? { authorization: `Bearer ${session.token}` } : {}),
      },
    });
  }

  async remove({ product, id, email }) {
    const { database } = productOf(product);

    await this.sql(
      database,
      `DELETE FROM users WHERE id = :'id' AND email = :'email'`,
      { id, email },
    );
    this.state.write(
      FILE,
      Object.fromEntries(
        Object.entries(this.state.read(FILE, {})).filter(
          ([, session]) => session.id !== id,
        ),
      ),
    );
  }

  async signIn(session) {
    const { mailbox } = productOf(session.product);
    const api = this.api({ ...session, token: undefined });
    const credentials = { email: session.email, password: session.password };
    const startedAt = this.now() - 1_000;

    try {
      return this.remember(
        session,
        await api.call('POST', '/auth/login', credentials),
      );
    } catch (error) {
      if (error.status === 429) {
        return await this.create({
          product: session.product,
          role: session.role,
          tenant: session.tenant,
        });
      }

      if (error.body?.code !== 'LOGIN_2FA_REQUIRED') throw error;
    }

    const code = await new Mailbox(mailbox, this.request).waitForCode(
      session.email,
      startedAt,
    );

    return this.remember(
      session,
      await api.call('POST', '/auth/login', {
        ...credentials,
        method: 'email',
        code,
      }),
    );
  }

  remember(session, { body, headers }) {
    const next = {
      ...session,
      token: body.access_token,
      csrf: body.csrf_token ?? session.csrf,
      cookie: readCookie(headers) ?? session.cookie,
      expiresAt: this.now() + (body.expires_in ?? 900) * 1_000,
    };

    this.state.write(FILE, {
      ...this.state.read(FILE, {}),
      [session.name]: next,
    });

    return next;
  }
}
