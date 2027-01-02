import { COMPOSE_JOBS } from '../../constants/compose-jobs.constants';

import { ComposeDocumentError } from './compose-document-error.utils';
import { ComposeTooComplexError } from './compose-too-complex-error.utils';
import { ComposeTooLargeError } from './compose-too-large-error.utils';
import { TooManyPortsError } from './too-many-ports-error.utils';

/** Error classes do not survive the way between threads. */
const ERROR_KINDS = {
  invalid: ComposeDocumentError,
  too_complex: ComposeTooComplexError,
  too_large: ComposeTooLargeError,
  too_many_ports: TooManyPortsError,
};

export type ComposeJobName = keyof typeof COMPOSE_JOBS;

export type ComposeJobArgs<K extends ComposeJobName> = Parameters<(typeof COMPOSE_JOBS)[K]>;

export type ComposeJobResult<K extends ComposeJobName> = ReturnType<(typeof COMPOSE_JOBS)[K]>;

export interface ComposeJobRequest {
  name: ComposeJobName;
  args: unknown[];
}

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
