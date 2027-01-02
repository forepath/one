import { SSH_HOST_KEY_MISMATCH_ERROR } from '@forepath/decabill/backend/util-contributor-host';

import { UNREACHABLE_RETRY_MS } from '../constants/background-work.constants';

import { background } from './background-work.utils';
import { ServerNotAskedError } from './server-not-asked-error.utils';

/** Servers nobody asked for this long are forgotten: they may not exist any more. */
const FORGET_MS = 60 * 60_000;

/** The command took too long, or the server is another one: both need an answer. */
function answered(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === SSH_HOST_KEY_MISMATCH_ERROR || /command timed out/i.test(error.message))
  );
}

/** Remembers which servers do not answer, in this process. */
export class ServerReachability {
  private readonly away = new Map<string, { failures: number; until: number }>();

  /** Asks the server, unless a job does so too soon after it did not answer. Any answer counts. */
  async ask<T>(itemId: string, work: () => Promise<T>, now = () => Date.now()): Promise<T> {
    if (background.getStore() && (this.away.get(itemId)?.until ?? 0) > now()) throw new ServerNotAskedError();

    try {
      const result = await work();

      this.away.delete(itemId);

      return result;
    } catch (error) {
      if (answered(error)) this.away.delete(itemId);
      else this.missed(itemId, now());

      throw error;
    }
  }

  /** It was seen: jobs ask it again at once. */
  isBack(itemId: string): void {
    this.away.delete(itemId);
  }

  private missed(itemId: string, now: number): void {
    for (const [id, { until }] of this.away) {
      if (until + FORGET_MS < now) this.away.delete(id);
    }

    const before = this.away.get(itemId);

    // Several at the same time count once.
    if (before && before.until > now) return;

    const failures = (before?.failures ?? 0) + 1;
    const wait = UNREACHABLE_RETRY_MS[Math.min(failures, UNREACHABLE_RETRY_MS.length) - 1] as number;

    this.away.set(itemId, { failures, until: now + wait });
  }
}
