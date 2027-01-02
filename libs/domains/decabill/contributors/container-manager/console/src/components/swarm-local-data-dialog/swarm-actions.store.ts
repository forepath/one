import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import { containersErrorMessage } from '../../labels/container-swarms.labels';
import type { SwarmAffectedVolume } from '../../types/container-swarm-volumes.types';
import { type LocalDataQuestion } from '../../types/swarm-actions.types';

interface RunOptions<T> {
  success?: string | ((result: T) => string);
  done?: (result: T) => void;
  /** True: the error is a question of its own, no toast. */
  asks?: (error: unknown) => boolean;
  /** After the toast with the error. */
  failed?: (error: unknown) => void;
}

/** Affected volumes and the token that confirms exactly these. */
function localDataError(error: unknown): { volumes: SwarmAffectedVolume[]; confirm: string } | null {
  const body = (error as { error?: { code?: string; volumes?: SwarmAffectedVolume[]; confirm?: string } } | null)
    ?.error;

  return body?.code === 'CONTAINER_SWARM_LOCAL_DATA' && Array.isArray(body.volumes) && body.confirm
    ? { volumes: body.volumes, confirm: body.confirm }
    : null;
}

/** One action at a time with a toast for its outcome (provided per component). */
@Injectable()
export class SwarmActionsStore {
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly busy = signal(false);
  /** Shown by `decabill-swarm-local-data-dialog`. */
  readonly localData = signal<LocalDataQuestion | null>(null);

  run<T>(request: Observable<T>, options: RunOptions<T>): void {
    this.start(request, options, (error) => {
      if (options.asks?.(error)) return;

      this.notify.error(containersErrorMessage(error));
      options.failed?.(error);
    });
  }

  /**
   * Like `run`, for changes that can stop services with local data: those are listed and confirmed first, and again if
   * others are affected by then.
   */
  runConfirmed<T>(request: (confirm?: string) => Observable<T>, options: RunOptions<T>, confirm?: string): void {
    this.start(request(confirm), options, (error) => {
      const refused = localDataError(error);

      if (refused) {
        this.localData.set({
          volumes: refused.volumes,
          changed: !!confirm,
          confirm: () => this.runConfirmed(request, options, refused.confirm),
        });
      } else this.notify.error(containersErrorMessage(error));
    });
  }

  private start<T>(request: Observable<T>, options: RunOptions<T>, failed: (error: unknown) => void): void {
    if (this.busy()) return;

    this.busy.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.busy.set(false);

        if (options.success) {
          this.notify.success(typeof options.success === 'string' ? options.success : options.success(result));
        }

        options.done?.(result);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        failed(error);
      },
    });
  }
}
