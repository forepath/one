/** Work on compose files that runs in the worker thread, and how its result travels back (pure; exported for tests). */
import {
  type ComposeLimitsInput,
  type ComposeServiceLimits,
  MAX_HINTS,
  type PublishedPortRange,
  publishedComposePorts,
  readComposeLimits,
  type StackHint,
  stackHints,
  TooManyPortsError,
  withOverlayMtu,
  writeComposeLimits,
} from './container-compose-document.utils';
import {
  type ComposeStorage,
  type ComposeStoragePlan,
  type ComposeVariables,
  readComposeStorage,
  storageHints,
  unprotectedService,
  withLocalStorage,
} from './container-compose-storage.utils';
import { moduleNetworkOf, setsOwnershipLabel } from './container-manager-compose.utils';
import { type OwnedStackFile, ownedStackFile } from './container-swarm-owned.utils';
import { ComposeDocumentError, ComposeTooComplexError, ComposeTooLargeError } from './container-yaml.utils';

/** Files after the references are written out, and as Docker resolves them. */
const RESOLVED_FILE_MAX_BYTES = 1024 * 1024;

export interface ComposeInspection {
  limits: ComposeServiceLimits[];
  hints: StackHint[];
}

/** Everything a stack is checked for before it is saved: one look at the file. */
export interface ComposeCheck extends ComposeInspection {
  /** Sets labels that are reserved for add-ons. */
  reserved: boolean;
  /** Joins or declares a network that belongs to an add-on. */
  moduleNetwork: string | null;
  ports: PublishedPortRange[];
  storage: ComposeStorage;
}

export interface ComposeCheckInput {
  envText: string;
  env: ComposeVariables;
  portLimit: number;
}

function inspect(text: string, env: ComposeVariables = []): ComposeInspection {
  return {
    limits: readComposeLimits(text),
    hints: [...storageHints(readComposeStorage(text, env)), ...stackHints(text)].slice(0, MAX_HINTS),
  };
}

function check(text: string, { envText, env, portLimit }: ComposeCheckInput): ComposeCheck {
  return {
    ...inspect(text, env),
    storage: readComposeStorage(text, env),
    ports: publishedComposePorts(text, portLimit),
    reserved: setsOwnershipLabel(text) || setsOwnershipLabel(envText),
    moduleNetwork: moduleNetworkOf(text, env, 'decabill-'),
  };
}

export const COMPOSE_JOBS = {
  inspect,
  check,
  /** Of a compose file and its `.env`. */
  ownershipLabel: (...texts: string[]): boolean => texts.some(setsOwnershipLabel),
  /** Network of an add-on a compose project joins. Those on single servers are open to projects of customers. */
  moduleNetwork: (text: string, env: ComposeVariables): string | null => moduleNetworkOf(text, env, 'decabill-swarm-'),
  writeLimits: (text: string, limits: ComposeLimitsInput): string => writeComposeLimits(text, limits),
  /** Limits of a stack: written and checked at once. */
  limitStack: (text: string, limits: ComposeLimitsInput, input: ComposeCheckInput) => {
    const composeYaml = writeComposeLimits(text, limits);

    return { composeYaml, check: check(composeYaml, input) };
  },
  storage: (text: string, env: ComposeVariables): ComposeStorage => readComposeStorage(text, env),
  /** The file as it is sent to a swarm. */
  deployFile: (text: string, env: ComposeVariables, plan: ComposeStoragePlan, mtu: number | null): string => {
    const file = withLocalStorage(text, env, plan);

    return mtu === null ? file : withOverlayMtu(file, mtu, RESOLVED_FILE_MAX_BYTES);
  },
  /** What Docker's stack files have no place for, taken out of the file of an add-on. */
  ownedFile: (text: string, env: ComposeVariables, stack: string): OwnedStackFile =>
    ownedStackFile(text, env, stack, RESOLVED_FILE_MAX_BYTES),
  unprotected: (text: string, plan: { ids: string[]; pluginKeys: string[] }): string | null =>
    unprotectedService(text, plan, RESOLVED_FILE_MAX_BYTES),
};

/** Largest first argument of jobs that do not read a file of a customer. */
export const COMPOSE_JOB_MAX_BYTES: Partial<Record<keyof typeof COMPOSE_JOBS, number>> = {
  unprotected: RESOLVED_FILE_MAX_BYTES,
  ownedFile: RESOLVED_FILE_MAX_BYTES,
};

export type ComposeJobName = keyof typeof COMPOSE_JOBS;
export type ComposeJobArgs<K extends ComposeJobName> = Parameters<(typeof COMPOSE_JOBS)[K]>;
export type ComposeJobResult<K extends ComposeJobName> = ReturnType<(typeof COMPOSE_JOBS)[K]>;

export interface ComposeJobRequest {
  name: ComposeJobName;
  args: unknown[];
}

/** Error classes do not survive the way between threads. */
const ERROR_KINDS = {
  invalid: ComposeDocumentError,
  too_complex: ComposeTooComplexError,
  too_large: ComposeTooLargeError,
  too_many_ports: TooManyPortsError,
};

export type ComposeJobReply =
  | { ok: true; value: unknown }
  | { ok: false; kind: keyof typeof ERROR_KINDS; message: string };

export function runComposeJob({ name, args }: ComposeJobRequest): ComposeJobReply {
  try {
    return { ok: true, value: (COMPOSE_JOBS[name] as (...values: unknown[]) => unknown)(...args) };
  } catch (error: unknown) {
    // Nested too deeply for the stack.
    if (error instanceof RangeError) return composeJobFailure(new ComposeTooComplexError());

    if (error instanceof ComposeDocumentError) return composeJobFailure(error);

    return composeJobFailure(new ComposeDocumentError('The compose file cannot be read'));
  }
}

export function composeJobFailure(error: ComposeDocumentError): ComposeJobReply {
  const kind = (['too_complex', 'too_large', 'too_many_ports'] as const).find(
    (entry) => error instanceof ERROR_KINDS[entry],
  );

  return { ok: false, kind: kind ?? 'invalid', message: error.message };
}

/** The value, or the error as it was thrown in the worker. */
export function composeJobValue(reply: ComposeJobReply): unknown {
  if ('kind' in reply) throw new ERROR_KINDS[reply.kind](reply.message);

  return reply.value;
}
