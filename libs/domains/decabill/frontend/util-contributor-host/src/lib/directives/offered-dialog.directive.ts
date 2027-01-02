import { DestroyRef, Directive, effect, inject, input, inputBinding, untracked, ViewContainerRef } from '@angular/core';
import type { ConsoleOffer } from '@forepath/shared/shared/util-contributor-contract';

import { CONTRIBUTOR_OFFERS } from '../constants/host-services.tokens';

/**
 * Shows a dialog of another contributor while it has a context. It is loaded when it is opened for the first time:
 * `<ng-container [decabillOfferedDialog]="SWARM_VOLUMES_DIALOG" [context]="question()" />`.
 */
@Directive({ selector: 'ng-container[decabillOfferedDialog]' })
export class OfferedDialogDirective<Context> {
  private readonly offers = inject(CONTRIBUTOR_OFFERS);
  private readonly container = inject(ViewContainerRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly decabillOfferedDialog = input.required<ConsoleOffer<Context>>();
  readonly context = input.required<Context | null>();

  constructor() {
    const opened = effect(() => {
      if (this.context() === null) return;

      opened.destroy();
      untracked(() => void this.createDialog());
    });
  }

  private async createDialog(): Promise<void> {
    const dialog = await this.offers.findDialog(this.decabillOfferedDialog());

    if (!dialog || this.destroyRef.destroyed) return;

    this.container.createComponent(dialog.component, {
      environmentInjector: dialog.environmentInjector,
      bindings: [inputBinding('context', this.context)],
    });
  }
}
