import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';

import { LiveBusService } from './live-bus.service';
import { LIVE_COLLECT_MS, LIVE_MAX_CHANGES_PER_MESSAGE, LIVE_MODULE_OPTIONS } from './live.constants';
import type { LiveChange, LiveDefinition, LiveModuleOptions, LiveNotice } from './live.types';

type Collected = LiveNotice & { userIds?: readonly string[] };

/** Tells the open consoles that something has changed. Works in requests, jobs, webhooks and every other process. */
@Injectable()
export class LiveService implements OnModuleDestroy {
  private readonly collected = new Map<string, Map<string, Collected>>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly bus: LiveBusService,
    @Inject(LIVE_MODULE_OPTIONS) private readonly options: LiveModuleOptions,
  ) {}

  /** Call it after the change is saved, otherwise the console may still read the old state. */
  changed({ area }: LiveDefinition, { id, action, userIds }: LiveChange, scopeKey = this.options.currentScope()): void {
    if (!scopeKey) return;

    const ofScope = this.collected.get(scopeKey) ?? new Map<string, Collected>();
    const key = `${area}:${id ?? ''}`;
    const before = ofScope.get(key);

    // A new entry that changes at once is still a new entry for the console
    ofScope.set(key, {
      area,
      ...(id ? { id } : {}),
      action: before?.action === 'created' && action === 'updated' ? 'created' : action,
      ...(userIds ? { userIds } : {}),
    });
    this.collected.set(scopeKey, ofScope);
    this.timer ??= setTimeout(() => this.flush(), LIVE_COLLECT_MS);
  }

  /** Checks the open connections of a user at once, for example after the account was locked or has a new role. */
  recheck(scopeKey: string, userId: string): void {
    this.bus.publish({ kind: 'recheck', scopeKey, userId });
  }

  onModuleDestroy(): void {
    this.flush();
  }

  private flush(): void {
    if (this.timer) clearTimeout(this.timer);

    this.timer = null;

    for (const [scopeKey, changes] of this.collected) {
      const all = [...changes.values()];

      for (let start = 0; start < all.length; start += LIVE_MAX_CHANGES_PER_MESSAGE) {
        this.bus.publish({
          kind: 'changes',
          scopeKey,
          changes: all.slice(start, start + LIVE_MAX_CHANGES_PER_MESSAGE),
        });
      }
    }

    this.collected.clear();
  }
}
