import { effect, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import type { UpdateManagerAutomaticMode } from '../../types/update-manager.types';

/** What the person has chosen for the automatic updates. It stays while something else is open. */
@Injectable()
export class UpdateManagerTabStore {
  private readonly overview = toSignal(inject(UpdateManagerFacade).overview$, { initialValue: null });
  private filledFrom: UpdateManagerAutomaticMode | null | undefined = undefined;

  readonly automaticMode = signal<UpdateManagerAutomaticMode>('security');

  constructor() {
    // Follows the server until the person changes it.
    effect(() => {
      const mode = this.overview()?.automaticUpdates;

      if (mode === this.filledFrom) return;

      this.filledFrom = mode;
      this.automaticMode.set(mode ?? 'security');
    });
  }
}
