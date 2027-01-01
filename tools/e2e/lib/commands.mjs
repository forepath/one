import { z } from 'zod';

import { PRODUCTS } from './products.mjs';

const product = z.enum(Object.keys(PRODUCTS));
const session = z
  .string()
  .describe('Name of the session, as e2e_user returns it');
const path = z.string().startsWith('/');
const label = z.string().describe('Name of the recording, such as before');

/**
 * The one list of what the tools can do. The command line and the MCP server are both built from it, so neither can
 * miss something. `positional` is the order of the values on the command line.
 */
export const COMMANDS = {
  check: {
    description:
      'Say which local applications of a product run, and how to start what is missing. Starts nothing itself.',
    input: z.object({ product }),
    positional: ['product'],
    run: (e2e, input) => e2e.check(input.product),
  },
  user: {
    description:
      'Create a temporary user with a role and sign in. The session works for requests and for pages.',
    input: z.object({
      product,
      role: z.enum(['user', 'manager', 'admin']).optional(),
      tenant: z.string().optional().describe('Only for products with tenants'),
    }),
    positional: ['product', 'role', 'tenant'],
    run: (e2e, input) => e2e.user(input),
  },
  sessions: {
    description: 'List the sessions that exist.',
    input: z.object({}),
    positional: [],
    run: async (e2e) => e2e.sessions.list(),
  },
  request: {
    description:
      'Send one request to the API as a temporary user. What it creates is not removed later, use create for that.',
    input: z.object({
      session,
      method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
      path: path.describe('Path below /api, such as /offers'),
      body: z.unknown().optional(),
    }),
    positional: ['session', 'method', 'path', 'body'],
    run: (e2e, input) =>
      e2e.request(input.session, input.method, input.path, input.body),
  },
  create: {
    description:
      'Create test data through the API and remember to delete it again in clean-up.',
    input: z.object({
      session,
      path,
      body: z.unknown(),
      remove: path
        .optional()
        .describe('Path that deletes the entry, if it is not <path>/<id>'),
    }),
    positional: ['session', 'path', 'body', 'remove'],
    run: (e2e, input) =>
      e2e.create(input.session, input.path, input.body, input.remove),
  },
  page: {
    description:
      'Open a page of the console as a temporary user. Returns its contents as text, a picture and its errors.',
    input: z.object({
      session,
      path,
      language: z.enum(['en', 'de']).optional(),
    }),
    positional: ['session', 'path', 'language'],
    run: (e2e, input) =>
      e2e.page(input.session, input.path, { language: input.language }),
  },
  record: {
    description:
      'Store API answers and pages under a label, to compare them after a change.',
    input: z.object({
      label,
      session,
      targets: z
        .array(z.string())
        .min(1)
        .describe('"GET /offers" for an API answer, "/offers" for a page'),
    }),
    positional: ['label', 'session', 'targets'],
    run: (e2e, input) => e2e.record(input.label, input.session, input.targets),
  },
  compare: {
    description:
      'Show what differs between two recordings. Ids and times do not count.',
    input: z.object({ before: label, after: label }),
    positional: ['before', 'after'],
    run: (e2e, input) => e2e.compare(input.before, input.after),
  },
  run: {
    description: 'Run a case from .e2e/cases, see tools/e2e/README.md.',
    input: z.object({ file: z.string() }),
    positional: ['file'],
    run: (e2e, input) => e2e.run(input.file),
  },
  'clean-up': {
    description:
      'Remove everything that these tools created, also after a run that failed.',
    input: z.object({}),
    positional: [],
    run: (e2e) => e2e.cleanUp(),
  },
};

const readJson = (value) => {
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`This is not valid JSON: ${value}`);
  }
};

/** Turns the words of a command line into the input of a command. */
export function readInput(name, values) {
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;

  if (!command) throw new Error(`Unknown command "${name}"`);

  const input = {};

  command.positional.forEach((key, index) => {
    if (key === 'targets') input[key] = values.slice(index);
    else if (values[index] !== undefined)
      input[key] = key === 'body' ? readJson(values[index]) : values[index];
  });

  const result = command.input.safeParse(input);

  if (!result.success) {
    throw new Error(
      result.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('\n'),
    );
  }

  return result.data;
}

export function usage() {
  return Object.entries(COMMANDS)
    .map(([name, { positional, input, description }]) => {
      const values = positional.map((key) =>
        input.shape[key].safeParse(undefined).success && key !== 'body'
          ? `[${key}]`
          : `<${key}>`,
      );

      return `  ${[name, ...values].join(' ')}\n      ${description}`;
    })
    .join('\n');
}

/** A command is successful if nothing is left to do for the caller. */
export function isSuccessful(name, result) {
  if (name === 'check') return result.isReady;
  if (name === 'run') return result.passed;
  if (name === 'record') return result.failed.length === 0;
  if (name === 'clean-up') return result.left.length === 0;

  return true;
}
