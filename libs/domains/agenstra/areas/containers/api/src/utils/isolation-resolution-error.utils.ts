import type { IsolationResolutionErrorCode } from '../types/isolation.types';

/** A level that the host cannot offer, or capabilities that have changed since the form was opened. */
export class IsolationResolutionError extends Error {
  constructor(
    readonly code: IsolationResolutionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'IsolationResolutionError';
  }
}
