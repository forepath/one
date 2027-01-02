import { computed, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { CONSOLE_FRAME_HOST } from '@forepath/decabill/frontend/util-contributor-host';
import { ActionCenterFacade } from '@forepath/shared/frontend/data-access-action-center';
import { NotificationCenterFacade } from '@forepath/shared/frontend/data-access-notification-center';
import { combineLatest, distinctUntilChanged, map, startWith } from 'rxjs';

import { isCheckoutUrl } from '../../utils/frame-url.utils';

import { FrameUrlStore } from './frame-url.store';

/** Cart, to-dos and notifications share the place on the right: the one opened last closes the others. */
@Injectable()
export class SidePanelsStore {
  private readonly host = inject(CONSOLE_FRAME_HOST);
  private readonly actionCenter = inject(ActionCenterFacade);
  private readonly notificationCenter = inject(NotificationCenterFacade);
  private readonly location = inject(FrameUrlStore);
  private readonly isCheckoutOpen$ = this.location.opened$.pipe(
    startWith(inject(Router).url),
    map(isCheckoutUrl),
    distinctUntilChanged(),
  );
  private readonly cartOpen = toSignal(this.host.isCartOpen$, { initialValue: false });

  readonly areTasksOpen = toSignal(this.actionCenter.panelOpen$, { initialValue: false });
  readonly areNotificationsOpen = toSignal(this.notificationCenter.panelOpen$, { initialValue: false });
  /** The checkout shows the whole cart, so the panel never opens there. */
  readonly isCartOpen = computed(() => this.cartOpen() && !isCheckoutUrl(this.location.url()));

  constructor() {
    const closers = [
      () => this.host.closeCart(),
      () => this.actionCenter.setPanelOpen(false),
      () => this.notificationCenter.setPanelOpen(false),
    ];
    let before: readonly boolean[] = [false, false, false];

    combineLatest([this.host.isCartOpen$, this.actionCenter.panelOpen$, this.notificationCenter.panelOpen$])
      .pipe(takeUntilDestroyed())
      .subscribe((open) => {
        const opened = open.findIndex((isOpen, index) => isOpen && !before[index]);

        before = open;

        if (opened >= 0) closers.filter((_, index) => open[index] && index !== opened).forEach((close) => close());
      });
    combineLatest([this.host.isCartOpen$, this.isCheckoutOpen$])
      .pipe(takeUntilDestroyed())
      .subscribe(([isCartOpen, isCheckoutOpen]) => {
        if (isCartOpen && isCheckoutOpen) this.host.closeCart();
      });
  }
}
