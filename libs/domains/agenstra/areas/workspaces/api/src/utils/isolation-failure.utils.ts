import { isIsolationLevel, ISOLATION_RUNTIME_FAILURE_CODE } from '@agenstra/containers-api';

/** Answer to a 400 of the agent manager. */
export interface IsolationFailureBody {
  statusCode: number;
  error: string;
  message: string;
  code: string;
  isolationLevel?: string;
}

/**
 * For `describeBadRequest`: when a container with gVisor or a virtual machine did not start, the fields for programs are
 * passed on. `null` for every other error, which only passes its message on.
 */
export function describeIsolationFailure(data: unknown, message: string): IsolationFailureBody | null {
  if (!data || typeof data !== 'object' || (data as { code?: unknown }).code !== ISOLATION_RUNTIME_FAILURE_CODE) {
    return null;
  }

  const isolationLevel = (data as { isolationLevel?: unknown }).isolationLevel;

  return {
    statusCode: 400,
    error: 'Bad Request',
    message,
    code: ISOLATION_RUNTIME_FAILURE_CODE,
    ...(isIsolationLevel(isolationLevel) ? { isolationLevel } : {}),
  };
}
