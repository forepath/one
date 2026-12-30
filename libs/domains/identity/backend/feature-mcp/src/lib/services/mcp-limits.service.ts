import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

import { MCP_MAX_OPEN_UPLOADS, MCP_MAX_PARALLEL_CALLS } from '../constants/mcp.constants';
import { McpInputError } from '../dispatch/mcp-call.types';

/** Caps what one user does at the same time. Counted per user: more tokens must not buy more capacity. */
@Injectable()
export class McpLimitsService {
  private readonly calls = new Slots(MCP_MAX_PARALLEL_CALLS);
  private readonly uploads = new Slots(MCP_MAX_OPEN_UPLOADS);

  /** Run an operation (live event waits included). */
  async run<T>(userId: string, call: () => Promise<T>): Promise<T> {
    return await this.calls.use(userId, call, () => {
      throw new McpInputError(
        `You already run ${MCP_MAX_PARALLEL_CALLS} operations. Wait for one of them to finish and try again.`,
      );
    });
  }

  /** Receive a request body. */
  async receive<T>(userId: string, read: () => Promise<T>): Promise<T> {
    return await this.uploads.use(userId, read, () => {
      throw new HttpException('Too many open requests.', HttpStatus.TOO_MANY_REQUESTS);
    });
  }
}

class Slots {
  private readonly used = new Map<string, number>();

  constructor(private readonly max: number) {}

  async use<T>(key: string, work: () => Promise<T>, onFull: () => never): Promise<T> {
    const count = this.used.get(key) ?? 0;

    if (count >= this.max) {
      onFull();
    }

    this.used.set(key, count + 1);

    try {
      return await work();
    } finally {
      const left = (this.used.get(key) ?? 1) - 1;

      if (left > 0) {
        this.used.set(key, left);
      } else {
        this.used.delete(key);
      }
    }
  }
}
